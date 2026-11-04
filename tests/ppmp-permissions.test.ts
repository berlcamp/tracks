// The client-safe mirrors of the PPMP rules. They have to agree with 14_ppmp.sql
// and with 0024/0026: a button that appears and then fails is worse than none.

import { describe, expect, it } from 'vitest'
import {
  canAddPpmpItem, canBacAct, canEditPpmpItem, canOpenPpmp, canRecallPpmp,
  canRecordEnactment, canReviewPpmpItem, canStartPpmpUpdate, canSubmitPpmp,
  canWithdrawPpmpApproval, PPMP_STATUS_LABELS, PPMP_TYPE_LABELS,
  type PpmpContext, type PpmpLineLock,
} from '@/lib/auth/permissions'

const ME = 'profile-me'
const OTHER = 'profile-other'

function ctx(overrides: Partial<PpmpContext> = {}): PpmpContext {
  return {
    role: 'dept_encoder',
    isSuperAdmin: false,
    profileId: ME,
    departmentId: 'dep-cmo',
    plan: { status: 'draft', departmentId: 'dep-cmo' },
    aipStatus: 'accepted',
    periodStatus: 'approved',
    ...overrides,
  }
}

function row(overrides: Partial<PpmpLineLock> = {}): PpmpLineLock {
  return { dept_status: 'pending', bac_status: 'pending', created_by: ME, ...overrides }
}

const head = (o: Partial<PpmpContext> = {}) => ctx({ role: 'dept_head', ...o })
const bac = (o: Partial<PpmpContext> = {}) => ctx({ role: 'bac_secretariat', departmentId: null, ...o })
const withPlan = (status: PpmpContext['plan']['status']) =>
  ({ plan: { status, departmentId: 'dep-cmo' } })

describe('canEditPpmpItem', () => {
  it('lets an encoder edit their own pending line in a draft', () => {
    expect(canEditPpmpItem(ctx(), row())).toBe(true)
  })

  it('freezes a head-approved line in a draft', () => {
    expect(canEditPpmpItem(ctx(), row({ dept_status: 'approved' }))).toBe(false)
  })

  it('opens only a BAC-returned line once the plan is returned', () => {
    const returned = ctx({ plan: { status: 'returned', departmentId: 'dep-cmo' } })
    expect(canEditPpmpItem(returned, row({ bac_status: 'returned' }))).toBe(true)
    expect(canEditPpmpItem(returned, row({ bac_status: 'approved' }))).toBe(false)
  })

  it('freezes everything in a submitted or issued plan', () => {
    for (const status of ['submitted', 'issued'] as const) {
      expect(canEditPpmpItem(ctx(withPlan(status)), row({ bac_status: 'returned' }))).toBe(false)
    }
  })

  it('blocks every edit while the AIP is not accepted', () => {
    expect(canEditPpmpItem(ctx({ aipStatus: 'draft' }), row())).toBe(false)
  })

  it('blocks every edit in a closed period, and no other period', () => {
    expect(canEditPpmpItem(ctx({ periodStatus: 'closed' }), row())).toBe(false)
    expect(canEditPpmpItem(ctx({ periodStatus: 'consolidating' }), row())).toBe(true)
  })

  it('gives an encoder only their own line, and a row with no author to anyone', () => {
    expect(canEditPpmpItem(ctx(), row({ created_by: OTHER }))).toBe(false)
    expect(canEditPpmpItem(ctx(), row({ created_by: null }))).toBe(true)
    expect(canEditPpmpItem(head(), row({ created_by: OTHER }))).toBe(true)
  })

  it('keeps a person to the office they are working as', () => {
    expect(canEditPpmpItem(ctx({ departmentId: 'dep-cho' }), row())).toBe(false)
    expect(canEditPpmpItem(ctx({ departmentId: null }), row())).toBe(false)
  })

  it('gives BAC, Budget and planning no edit', () => {
    for (const role of ['bac_secretariat', 'budget', 'planning_admin', 'planning_staff', 'accounting', 'viewer'] as const) {
      expect(canEditPpmpItem(ctx({ role }), row({ created_by: null }))).toBe(false)
    }
  })

  it('passes a super administrator who holds an office, and not one without', () => {
    const admin = { role: null, isSuperAdmin: true }
    expect(canEditPpmpItem(ctx(admin), row({ created_by: OTHER }))).toBe(true)
    expect(canEditPpmpItem(ctx({ ...admin, departmentId: null }), row())).toBe(false)
  })
})

describe('canAddPpmpItem', () => {
  it('is open to the office only while the plan is a draft', () => {
    expect(canAddPpmpItem(ctx())).toBe(true)
    expect(canAddPpmpItem(head())).toBe(true)
    expect(canAddPpmpItem(ctx(withPlan('returned')))).toBe(false)
    expect(canAddPpmpItem(ctx(withPlan('submitted')))).toBe(false)
  })

  it('needs an accepted AIP, an open period and the right office', () => {
    expect(canAddPpmpItem(ctx({ aipStatus: 'submitted' }))).toBe(false)
    expect(canAddPpmpItem(ctx({ periodStatus: 'closed' }))).toBe(false)
    expect(canAddPpmpItem(ctx({ departmentId: 'dep-cho' }))).toBe(false)
    expect(canAddPpmpItem(bac())).toBe(false)
  })
})

describe('canReviewPpmpItem', () => {
  it('lets the head read their own draft, and the encoder not', () => {
    expect(canReviewPpmpItem(head(), row())).toBe(true)
    expect(canReviewPpmpItem(ctx(), row())).toBe(false)
  })

  it('in a returned plan reviews only the lines the BAC returned', () => {
    const returned = head(withPlan('returned'))
    expect(canReviewPpmpItem(returned, row({ bac_status: 'returned' }))).toBe(true)
    expect(canReviewPpmpItem(returned, row({ bac_status: 'approved' }))).toBe(false)
  })

  it('gives a submitted plan to the BAC Secretariat alone', () => {
    expect(canReviewPpmpItem(bac(withPlan('submitted')), row())).toBe(true)
    expect(canReviewPpmpItem(head(withPlan('submitted')), row())).toBe(false)
    expect(canReviewPpmpItem(bac(withPlan('draft')), row())).toBe(false)
  })

  it('reads nothing in an issued plan or a closed period', () => {
    expect(canReviewPpmpItem(bac(withPlan('issued')), row())).toBe(false)
    expect(canReviewPpmpItem(head({ periodStatus: 'closed' }), row())).toBe(false)
  })

  it('refuses a super administrator who holds neither role', () => {
    expect(canReviewPpmpItem(ctx({ role: null, isSuperAdmin: true }), row())).toBe(false)
  })
})

describe('canWithdrawPpmpApproval', () => {
  const approved = row({ dept_status: 'approved' })

  it('is the head\'s alone, on an approved line of a draft', () => {
    expect(canWithdrawPpmpApproval(head(), approved)).toBe(true)
    expect(canWithdrawPpmpApproval(ctx(), approved)).toBe(false)
    expect(canWithdrawPpmpApproval(head(), row())).toBe(false)
  })

  it('in a returned plan reaches only a BAC-returned line', () => {
    const returned = head(withPlan('returned'))
    expect(canWithdrawPpmpApproval(returned, { ...approved, bac_status: 'returned' })).toBe(true)
    expect(canWithdrawPpmpApproval(returned, approved)).toBe(false)
  })

  it('is closed once the plan is submitted or issued, or the period closed', () => {
    expect(canWithdrawPpmpApproval(head(withPlan('submitted')), approved)).toBe(false)
    expect(canWithdrawPpmpApproval(head(withPlan('issued')), approved)).toBe(false)
    expect(canWithdrawPpmpApproval(head({ periodStatus: 'closed' }), approved)).toBe(false)
  })

  it('refuses a super administrator holding no head role', () => {
    expect(canWithdrawPpmpApproval(ctx({ role: null, isSuperAdmin: true }), approved)).toBe(false)
  })
})

describe('canSubmitPpmp', () => {
  it('is the head\'s, from a draft or a returned plan', () => {
    expect(canSubmitPpmp(head())).toBe(true)
    expect(canSubmitPpmp(head(withPlan('returned')))).toBe(true)
    expect(canSubmitPpmp(ctx())).toBe(false)
  })

  it('is refused once submitted or issued, before the AIP is accepted, or in a closed period', () => {
    expect(canSubmitPpmp(head(withPlan('submitted')))).toBe(false)
    expect(canSubmitPpmp(head(withPlan('issued')))).toBe(false)
    expect(canSubmitPpmp(head({ aipStatus: 'submitted' }))).toBe(false)
    expect(canSubmitPpmp(head({ periodStatus: 'closed' }))).toBe(false)
  })

  it('is refused to a head working as another office, and to a bare super administrator', () => {
    expect(canSubmitPpmp(head({ departmentId: 'dep-cho' }))).toBe(false)
    expect(canSubmitPpmp(ctx({ role: null, isSuperAdmin: true }))).toBe(false)
  })
})

describe('canRecallPpmp', () => {
  it('offers recall to the head alone, from submitted and returned', () => {
    expect(canRecallPpmp(head(withPlan('submitted')))).toBe(true)
    expect(canRecallPpmp(head(withPlan('returned')))).toBe(true)
    expect(canRecallPpmp(head(withPlan('draft')))).toBe(false)
    expect(canRecallPpmp(head(withPlan('issued')))).toBe(false)
    expect(canRecallPpmp(ctx(withPlan('submitted')))).toBe(false)
    expect(canRecallPpmp(bac(withPlan('submitted')))).toBe(false)
    expect(canRecallPpmp(head({ ...withPlan('submitted'), periodStatus: 'closed' }))).toBe(false)
  })
})

describe('canStartPpmpUpdate', () => {
  it('is the head\'s, on an issued plan only', () => {
    expect(canStartPpmpUpdate(head(withPlan('issued')))).toBe(true)
    expect(canStartPpmpUpdate(head(withPlan('draft')))).toBe(false)
    expect(canStartPpmpUpdate(ctx(withPlan('issued')))).toBe(false)
    expect(canStartPpmpUpdate(head({ ...withPlan('issued'), periodStatus: 'closed' }))).toBe(false)
  })
})

describe('canBacAct', () => {
  it('is the BAC Secretariat\'s, on a submitted plan', () => {
    expect(canBacAct(bac(withPlan('submitted')))).toBe(true)
    expect(canBacAct(bac(withPlan('draft')))).toBe(false)
    expect(canBacAct(bac({ ...withPlan('submitted'), periodStatus: 'closed' }))).toBe(false)
  })

  it('refuses everyone else, a super administrator included', () => {
    expect(canBacAct(head(withPlan('submitted')))).toBe(false)
    expect(canBacAct(ctx({ role: null, isSuperAdmin: true, ...withPlan('submitted') }))).toBe(false)
  })
})

describe('canOpenPpmp and canRecordEnactment', () => {
  it('opens encoding for the planning administrator and a super administrator', () => {
    expect(canOpenPpmp('planning_admin', false)).toBe(true)
    expect(canOpenPpmp(null, true)).toBe(true)
    expect(canOpenPpmp('planning_staff', false)).toBe(false)
    expect(canOpenPpmp('dept_head', false)).toBe(false)
  })

  it('offers enactment recording to budget and planning_admin only', () => {
    expect(canRecordEnactment('budget', false)).toBe(true)
    expect(canRecordEnactment('planning_admin', false)).toBe(true)
    expect(canRecordEnactment(null, true)).toBe(true)
    for (const role of ['planning_staff', 'accounting', 'bac_secretariat', 'dept_head', 'viewer'] as const) {
      expect(canRecordEnactment(role, false)).toBe(false)
    }
  })
})

describe('labels', () => {
  it('names every status and type for the form', () => {
    expect(PPMP_TYPE_LABELS).toEqual({
      goods: 'Goods',
      goods_gss: 'Goods (General Support Services)',
      infrastructure: 'Infrastructure',
      consulting: 'Consulting Services',
    })
    expect(Object.keys(PPMP_STATUS_LABELS).sort())
      .toEqual(['draft', 'issued', 'returned', 'submitted'])
  })
})
