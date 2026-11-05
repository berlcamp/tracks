import { describe, expect, it } from 'vitest'
import {
  awaitsBac, bandByPpa, ppmpUnreadCount,
} from '@/lib/ppmp/model'
import {
  formatConference, formatDelivery, formatMode, formatMonth,
  formatQuantityAndSize, formatSupportingDocuments,
} from '@/lib/ppmp/format'
import { adjustmentSchema, ppmpSchema, addPpmpItemSchema } from '@/lib/validations/ppmp'
import { routes } from '@/lib/routes'
import type { PpmpPpaStanding, PpmpRow, PpmpTotals } from '@/types/tracks'

const standing = (id: string, sort: number): PpmpPpaStanding =>
  ({ ppa_id: id, ppa_sort_order: sort } as PpmpPpaStanding)
const line = (id: string, ppa: string, no: number): PpmpRow =>
  ({ id, ppa_id: ppa, line_no: no } as PpmpRow)

describe('bandByPpa', () => {
  it('keeps a PPA with no lines as an empty band', () => {
    const bands = bandByPpa([standing('a', 1), standing('b', 2)], [line('l1', 'a', 1)])
    expect(bands.map((b) => b.rows.length)).toEqual([1, 0])
    expect(bands[1]!.standing.ppa_id).toBe('b')
  })

  it('orders bands by the PPA sort order, not by first line', () => {
    const bands = bandByPpa(
      [standing('b', 20), standing('a', 10)],
      [line('l1', 'b', 1), line('l2', 'a', 2)])
    expect(bands.map((b) => b.standing.ppa_id)).toEqual(['a', 'b'])
  })

  it('keeps lines in the order given within a band and drops lines of no listed PPA', () => {
    const bands = bandByPpa(
      [standing('a', 1)],
      [line('l1', 'a', 1), line('x', 'zzz', 2), line('l2', 'a', 3)])
    expect(bands[0]!.rows.map((r) => r.id)).toEqual(['l1', 'l2'])
  })
})

describe('ppmpUnreadCount', () => {
  it('adds the pending and the returned counts, which the view keeps apart', () => {
    expect(ppmpUnreadCount({ bac_pending: 4, bac_returned: 2 } as PpmpTotals)).toBe(6)
    expect(ppmpUnreadCount({ bac_pending: 0, bac_returned: 0 } as PpmpTotals)).toBe(0)
  })
})

describe('awaitsBac', () => {
  const plan = (status: string, pending: number, returned: number) =>
    ({ status, bac_pending: pending, bac_returned: returned } as PpmpTotals)

  it('holds a submitted plan with a line the BAC has yet to decide', () => {
    expect(awaitsBac(plan('submitted', 2, 0))).toBe(true)
  })

  it('holds a resubmitted plan whose corrected line still reads returned', () => {
    // bac_pending is 0 here: the view keeps a corrected line as 'returned' until
    // the BAC decides again.
    expect(awaitsBac(plan('submitted', 0, 1))).toBe(true)
  })

  it('holds a submitted plan with nothing left unread, which still needs the BAC to issue it', () => {
    // An update resubmitted unchanged, an only returned line deleted, or every
    // line approved and Issue not pressed: all read 0 unread.
    expect(awaitsBac(plan('submitted', 0, 0))).toBe(true)
  })

  it('does not hold a plan that is not with the BAC, whatever its lines read', () => {
    for (const status of ['draft', 'returned', 'issued']) {
      expect(awaitsBac(plan(status, 3, 1))).toBe(false)
    }
  })
})

describe('format', () => {
  it('prints a month as MM/YYYY and a missing one as nothing', () => {
    expect(formatMonth('2026-04-01')).toBe('04/2026')
    expect(formatMonth(null)).toBe('')
  })

  it('prints the delivery period', () => {
    expect(formatDelivery({ delivery_start: '2026-06-01', delivery_end: '2028-06-01' }))
      .toBe('06/2026 to 06/2028')
    expect(formatDelivery({ delivery_start: '2026-06-01', delivery_end: null })).toBe('06/2026')
    expect(formatDelivery({ delivery_start: null, delivery_end: null })).toBe('')
  })

  it('stacks lot, quantity and size, omitting what is absent', () => {
    expect(formatQuantityAndSize({ lot_label: 'Lot 1', quantity: '14000', unit: 'pcs',
      size_spec: 'standard adult size' }))
      .toBe('Lot 1\nQuantity: 14,000 pcs\nSize: standard adult size')
    expect(formatQuantityAndSize({ lot_label: null, quantity: '2', unit: 'units', size_spec: null }))
      .toBe('Quantity: 2 units')
  })

  it('groups a quantity from its digits, never through a float', () => {
    expect(formatQuantityAndSize({ lot_label: null, quantity: '12345678901234', unit: 'm', size_spec: null }))
      .toBe('Quantity: 12,345,678,901,234 m')
    expect(formatQuantityAndSize({ lot_label: null, quantity: '1234.500', unit: 'kg', size_spec: null }))
      .toBe('Quantity: 1,234.5 kg')
    expect(formatQuantityAndSize({ lot_label: null, quantity: '9007199254740993', unit: 'x', size_spec: null }))
      .toBe('Quantity: 9,007,199,254,740,993 x')
  })

  it('states a line done by administration, and the mode otherwise', () => {
    expect(formatMode({ by_administration: true })).toBe('N/A (To be undertaken by Administration)')
    expect(formatMode({ by_administration: false, mode_name: 'Small Value Procurement' }))
      .toBe('Small Value Procurement')
    expect(formatMode({ by_administration: false, mode_name: null })).toBe('')
  })

  it('answers the pre-procurement conference as Yes, No or N/A', () => {
    expect(formatConference({ by_administration: true })).toBe('N/A')
    expect(formatConference({ pre_procurement_conference: true })).toBe('Yes')
    expect(formatConference({ pre_procurement_conference: false })).toBe('No')
    expect(formatConference({ pre_procurement_conference: null })).toBe('')
  })

  it('lists the market scoping checklist first, then the documents', () => {
    expect(formatSupportingDocuments({ market_scoping_attached: true,
      supporting_documents: ['Technical Specifications'] }))
      .toBe('Market Scoping Checklist\nTechnical Specifications')
    expect(formatSupportingDocuments({ market_scoping_attached: false, supporting_documents: [] }))
      .toBe('')
  })
})

describe('validation', () => {
  const base = {
    description: 'Office supplies', procurementType: 'goods', quantity: '10', unit: 'pcs',
    unitCost: '1,250.50',
  }

  it('reads money and quantity as strings and drops the commas', () => {
    const parsed = ppmpSchema.parse(base)
    expect(parsed.unitCost).toBe('1250.50')
    expect(parsed.quantity).toBe('10')
  })

  it('refuses a zero quantity and a non-number', () => {
    expect(ppmpSchema.safeParse({ ...base, quantity: '0' }).success).toBe(false)
    expect(ppmpSchema.safeParse({ ...base, unitCost: 'abc' }).success).toBe(false)
  })

  it('snaps a month to its first day and refuses an end before a start', () => {
    expect(ppmpSchema.parse({ ...base, deliveryStart: '2026-06' }).deliveryStart).toBe('2026-06-01')
    expect(ppmpSchema.safeParse({ ...base, procurementStart: '2026-08', procurementEnd: '2026-07' }).success)
      .toBe(false)
  })

  it('clears the tender fields of a line done by administration', () => {
    const parsed = ppmpSchema.parse({ ...base, byAdministration: true,
      modeId: '8f7b1d3a-0000-4000-8000-000000000001', preProcurementConference: true,
      procurementStart: '2026-05' })
    expect(parsed.modeId).toBeNull()
    expect(parsed.preProcurementConference).toBeNull()
    expect(parsed.procurementStart).toBeNull()
  })

  it('carries both neighbours when adding, either of them nullable', () => {
    const ids = {
      ppmpId: '8f7b1d3a-0000-4000-8000-000000000001',
      ppaId: '8f7b1d3a-0000-4000-8000-000000000002',
    }
    const parsed = addPpmpItemSchema.parse({ ...ids, ...base, afterId: null, beforeId: undefined })
    expect(parsed.afterId).toBeNull()
    expect(parsed.beforeId).toBeNull()
  })
})

describe('routes', () => {
  it('builds the PPMP paths', () => {
    expect(routes.ppmps).toBe('/ppmp')
    expect(routes.ppmpsFor('p1')).toBe('/ppmp?period=p1')
    expect(routes.ppmp('x')).toBe('/ppmp/x')
    expect(routes.ppmpExport('x')).toBe('/api/ppmp/x/export')
    expect(routes.ppmpExport('x', 2)).toBe('/api/ppmp/x/export?version=2')
    expect(routes.ppmpConsolidated).toBe('/ppmp/consolidated')
    expect(routes.ppmpConsolidatedFor('p1', 'supplemental', 'f1'))
      .toBe('/ppmp/consolidated?period=p1&kind=supplemental&fund=f1')
    expect(routes.ppmpEnactments).toBe('/ppmp/enactments')
    expect(routes.ppmpEnactmentsFor('p1')).toBe('/ppmp/enactments?period=p1')
  })
})

describe('figures past the ceiling get a sentence', () => {
  const line = {
    description: 'Paper', procurementType: 'goods', quantity: '1', unit: 'ream', unitCost: '1',
  }
  const adjustment = {
    periodId: '00000000-0000-4000-8000-000000000001',
    enactmentId: '00000000-0000-4000-8000-000000000002',
    ppaId: '00000000-0000-4000-8000-000000000003',
    enactedLimit: '1', reason: 'Cut',
  }
  const messageOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
    result.error?.issues[0]?.message

  it('takes a unit cost and a limit of exactly a trillion', () => {
    expect(ppmpSchema.safeParse({ ...line, unitCost: '1,000,000,000,000.00' }).success).toBe(true)
    expect(adjustmentSchema.safeParse({ ...adjustment, enactedLimit: '1000000000000' }).success).toBe(true)
  })

  it('refuses a unit cost over it, in words', () => {
    expect(messageOf(ppmpSchema.safeParse({ ...line, unitCost: '1000000000000.01' })))
      .toBe('A unit cost cannot be more than ₱1,000,000,000,000.')
  })

  it('refuses a limit over it, in words', () => {
    expect(messageOf(adjustmentSchema.safeParse({ ...adjustment, enactedLimit: '60000000000000' })))
      .toBe('A limit cannot be more than ₱1,000,000,000,000.')
  })

  it('refuses a quantity the column cannot hold, in words', () => {
    expect(messageOf(ppmpSchema.safeParse({ ...line, quantity: '100000000000' })))
      .toBe('That quantity is too large.')
  })
})
