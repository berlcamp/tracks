import { describe, expect, it } from 'vitest'
import {
  approvalBlocker, matchesCategory, profileStanding, profileYears,
} from '@/lib/aip/profile'
import { profileSchema, ppaSchema } from '@/lib/validations/ppa'
import type { PpaRowView } from '@/types/tracks'

const AIP = '70000000-0000-4000-8000-000000000001'
const PPA = '90000000-0000-4000-8000-000000000001'

function standing(over: Partial<Pick<PpaRowView, 'row_kind' | 'category' | 'profile_gaps'>>) {
  return { row_kind: 'ppa' as const, category: null, profile_gaps: [], ...over }
}

describe('profile standing', () => {
  it('only a Development PPA needs a profile', () => {
    expect(profileStanding(standing({ category: 'mooe' }))).toBe('not-needed')
    expect(profileStanding(standing({ category: null }))).toBe('not-needed')
    expect(profileStanding(standing({ row_kind: 'header' }))).toBe('not-needed')
  })

  it('reads completeness from the gaps the database computed', () => {
    expect(profileStanding(standing({ category: 'development' }))).toBe('complete')
    expect(profileStanding(standing({
      category: 'development', profile_gaps: ['Outcomes'],
    }))).toBe('incomplete')
  })

  it('names what is missing before anyone presses Approve', () => {
    expect(approvalBlocker(standing({
      category: 'development', profile_gaps: ['Outcomes', 'Justifications'],
    }))).toContain('Missing: Outcomes; Justifications.')
    expect(approvalBlocker(standing({ category: 'ps' }))).toBeNull()
  })
})

describe('profile years', () => {
  it('starts at the AIP year and runs three years', () => {
    expect(profileYears(2027)).toEqual([2027, 2028, 2029])
  })
})

describe('category filter', () => {
  it('separates rows with no category from everything', () => {
    const legacy = { category: null } as PpaRowView
    expect(matchesCategory(legacy, 'none')).toBe(true)
    expect(matchesCategory(legacy, 'all')).toBe(true)
    expect(matchesCategory(legacy, 'mooe')).toBe(false)
  })
})

describe('ppaSchema category', () => {
  const base = {
    aipId: AIP, rowKind: 'ppa', description: 'Road', amountPs: '', amountMooe: '',
    amountFe: '', amountCo: '1000', sectorId: AIP,
  }

  it('requires a sector on a PPA row', () => {
    const result = ppaSchema.safeParse({ ...base, category: 'mooe', sectorId: '' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['sectorId'])
  })

  it('requires a category on a PPA row', () => {
    const result = ppaSchema.safeParse({ ...base, category: '' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['category'])
  })

  it('accepts one of the three', () => {
    expect(ppaSchema.parse({ ...base, category: 'development' }).category).toBe('development')
  })

  it('asks nothing of a heading', () => {
    const parsed = ppaSchema.parse({
      aipId: AIP, rowKind: 'header', description: 'ROADS',
      amountPs: '', amountMooe: '', amountFe: '', amountCo: '',
    })
    expect(parsed.category).toBeNull()
    expect(parsed.sectorId).toBeNull()
  })
})

describe('profileSchema', () => {
  const base = { ppaId: PPA, aipId: AIP, components: [] }

  it('saves a half-done profile: completeness gates approval, not saving', () => {
    expect(profileSchema.parse({ ...base, outcomes: 'Faster travel' }).alignment).toBe('')
  })

  it('keeps amounts as strings, blank as zero, commas dropped', () => {
    const parsed = profileSchema.parse({
      ...base,
      components: [{ component: 'Road', year1: '4,000,000.50', year2: '', year3: '0' }],
    })
    expect(parsed.components[0]).toMatchObject({ year1: '4000000.50', year2: '0', year3: '0' })
  })

  it('refuses a negative, a third decimal, and an unnamed component', () => {
    for (const bad of [
      { component: 'Road', year1: '-1', year2: '', year3: '' },
      { component: 'Road', year1: '1.005', year2: '', year3: '' },
      { component: '  ', year1: '1', year2: '', year3: '' },
    ]) {
      expect(profileSchema.safeParse({ ...base, components: [bad] }).success).toBe(false)
    }
  })
})
