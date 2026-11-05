// A procurement line's trail, read back. The table stores column names and raw
// jsonb; everything that turns that into a sentence is asserted here rather than
// eyeballed in a dialog.

import { describe, expect, it } from 'vitest'
import { describePpmpRevision, ppmpFieldLabel } from '@/lib/ppmp/history'
import type { PpmpItemRevision } from '@/types/tracks'

function rev(overrides: Partial<PpmpItemRevision> = {}): PpmpItemRevision {
  return {
    id: 1,
    item_id: 'item-1',
    ppmp_id: 'plan-1',
    action: 'update',
    changed_fields: [],
    old_values: null,
    new_values: null,
    changed_by: 'profile-1',
    changed_by_name: 'Elena Encoder',
    changed_role: 'dept_encoder',
    changed_at: '2026-09-03T06:41:00Z',
    ...overrides,
  }
}

describe('describePpmpRevision', () => {
  it('reads a change of sort_order alone as a move', () => {
    expect(describePpmpRevision(rev({ changed_fields: ['sort_order'] })))
      .toBe('Moved in the document')
  })

  it('does not read a move as a move when something else changed with it', () => {
    const text = describePpmpRevision(rev({
      changed_fields: ['sort_order', 'remarks'],
      old_values: { sort_order: 1, remarks: null },
      new_values: { sort_order: 2, remarks: 'Per the ordinance' },
    }))
    expect(text).not.toBe('Moved in the document')
    expect(text).toContain('Remarks (12)')
  })

  it('names the unit cost and prints it as money', () => {
    const text = describePpmpRevision(rev({
      changed_fields: ['unit_cost'],
      old_values: { unit_cost: '100.00' },
      new_values: { unit_cost: '120.00' },
    }))
    expect(text).toContain('Unit cost')
    expect(text).toContain('100.00')
    expect(text).toContain('120.00')
  })

  it('names the columns as the form numbers them', () => {
    expect(describePpmpRevision(rev({
      changed_fields: ['quantity'],
      old_values: { quantity: 14 },
      new_values: { quantity: 20 },
    }))).toContain('Quantity and size (3)')
    expect(ppmpFieldLabel('amount')).toBe('Estimated budget (10)')
  })

  it('prints a month the way the form does, and a type by its name', () => {
    const text = describePpmpRevision(rev({
      changed_fields: ['delivery_start', 'procurement_type'],
      old_values: { delivery_start: '2027-01-01', procurement_type: 'goods' },
      new_values: { delivery_start: '2027-06-01', procurement_type: 'goods_gss' },
    }))
    expect(text).toContain('06/2027')
    expect(text).toContain('Goods (General Support Services)')
  })

  it('never prints an id nobody can read', () => {
    const text = describePpmpRevision(rev({
      changed_fields: ['mode_id'],
      old_values: { mode_id: null },
      new_values: { mode_id: '7f0c2a3e-0000-4000-8000-000000000000' },
    }))
    expect(text).toContain('Mode of procurement (4)')
    expect(text).not.toContain('7f0c2a3e')
  })

  it('shows a field it does not know under its own name, rather than hiding it', () => {
    expect(describePpmpRevision(rev({
      changed_fields: ['new_column'],
      old_values: { new_column: 'a' },
      new_values: { new_column: 'b' },
    }))).toContain('new_column')
  })

  it('reads an added and a deleted line as such', () => {
    expect(describePpmpRevision(rev({ action: 'create' }))).toBe('Line added')
    expect(describePpmpRevision(rev({ action: 'delete' }))).toBe('Line deleted')
  })
})
