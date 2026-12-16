// What the grid shows between a save and the page that follows it.

import { describe, expect, it } from 'vitest'
import { withDecision, withSavedRows } from '@/lib/aip/saved-rows'
import type { PpaRowView, SavedPpa, Sector } from '@/types/tracks'

const BEFORE = '2026-12-16T01:00:00.5+00:00'
const SAVED_AT = '2026-12-16T01:00:00.512+00:00'

const sector = (id: string, sort: number): Sector => ({
  id, code: id.toUpperCase(), name: id, sheet_name: `${id} sheet`, heading: `${id} heading`,
  summary_label: id, sort_order: sort, active: true,
})
const SECTORS = [sector('public', 1), sector('social', 2)]

function row(id: string, sort: number, overrides: Partial<PpaRowView> = {}): PpaRowView {
  return {
    id, aip_id: 'aip', row_kind: 'ppa', sort_order: sort, item_no: sort,
    department_id: 'cmo', department_code: 'CMO', department_sort: 1, supplemental_no: null,
    sector_id: 'public', sector_code: 'PUBLIC', sector_heading: 'public heading',
    sector_sheet_name: 'public sheet', sector_sort: 1,
    description: id, amount_mooe: 100, amount_total: 100, category: 'mooe', profile_gaps: [],
    author_name: 'Ana', updated_at: BEFORE,
    ...overrides,
  } as PpaRowView
}

const edit = (id: string, overrides: Partial<SavedPpa> = {}) => new Map([[id, {
  id, description: `${id} edited`, amount_mooe: 250, amount_total: 250, sector_id: 'public',
  category: 'mooe', profile_gaps: [], updated_at: SAVED_AT, ...overrides,
} as SavedPpa]])

describe('withSavedRows', () => {
  it('shows the stored figures and keeps what the save did not return', () => {
    const [a, b] = withSavedRows([row('a', 1), row('b', 2)], edit('a'), SECTORS)
    expect(a).toMatchObject({
      description: 'a edited', amount_total: 250, author_name: 'Ana', item_no: 1,
    })
    expect(b!.description).toBe('b')
  })

  it('gives way to a page that is as new or newer, returning its rows untouched', () => {
    for (const updated_at of [SAVED_AT, '2026-12-16T01:00:01+00:00']) {
      const rows = [row('a', 1, { updated_at, description: 'from the page' })]
      expect(withSavedRows(rows, edit('a'), SECTORS)).toBe(rows)
    }
  })

  it('does not bring back a row the page no longer has', () => {
    const rows = [row('b', 2)]
    expect(withSavedRows(rows, edit('a'), SECTORS)).toBe(rows)
  })

  it('moves a row to its new sector, with its heading and the item numbers', () => {
    const heading = row('h', 0, { row_kind: 'header', item_no: null })
    const rows = withSavedRows(
      [heading, row('a', 1), row('b', 2)], edit('a', { sector_id: 'social' }), SECTORS)
    expect(rows.map((r) => [r.id, r.sector_id, r.item_no])).toEqual([
      ['h', 'public', null], ['b', 'public', 1], ['h', 'social', null], ['a', 'social', 2],
    ])
    expect(rows[3]!.sector_heading).toBe('social heading')
  })

  it('changes the text of a heading in every sector it stands in', () => {
    const rows = withSavedRows([
      row('h', 0, { row_kind: 'header', item_no: null }), row('a', 1),
      row('h', 0, { row_kind: 'header', item_no: null, sector_id: 'social' }),
      row('b', 2, { sector_id: 'social' }),
    ], edit('h', { sector_id: null }), SECTORS)
    expect(rows.filter((r) => r.id === 'h').map((r) => [r.description, r.sector_id]))
      .toEqual([['h edited', 'public'], ['h edited', 'social']])
  })
})

describe('withDecision', () => {
  it('records each stage in its own columns, and opens or closes City Planning’s return', () => {
    const decide = (stage: 'department' | 'planning', decision: 'approved' | 'returned') =>
      withDecision([row('a', 1, { is_returned: false }), row('b', 2)],
        { ids: new Set(['a']), stage, decision, remarks: 'Why' })
    const [head, other] = decide('department', 'returned')
    expect(head).toMatchObject({ review_status: 'returned', dept_status: 'returned', is_returned: false })
    expect(other!.review_status).toBeUndefined()
    expect(decide('planning', 'returned')[0])
      .toMatchObject({ planning_status: 'returned', is_returned: true, open_return_reason: 'Why' })
    expect(decide('planning', 'approved')[0])
      .toMatchObject({ planning_status: 'approved', is_returned: false, open_return_reason: null })
  })
})
