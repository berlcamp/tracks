// The exported workbook must come out in the order the grid shows.
//
// It did not: sortForExport ordered by item_no, a heading has none, and
// Number(null) is 0 — so every caption sorted ahead of every row and a
// department printed as all of its headings stacked together, then all of its
// programme. The grid was right the whole time, which is the drift these
// assertions exist to catch.

import { describe, expect, it } from 'vitest'
import { __test } from '@/lib/aip/export-data'
import { inWorksheetOrder } from '@/lib/aip/document-order'
import { buildGrid } from '@/lib/aip/grid-model'
import type { PpaRowView } from '@/types/tracks'

const { sortForExport } = __test

/** The CHO submission from the screenshot: two captions mid-document. */
const DOCUMENT = [
  { id: 'h1', kind: 'header', sortOrder: 1, itemNo: null, text: 'General and Administrative Section' },
  { id: 'p1', kind: 'ppa', sortOrder: 2, itemNo: 1, text: '01asdfasdf' },
  { id: 'p2', kind: 'ppa', sortOrder: 3, itemNo: 2, text: 'kjasdkf' },
  { id: 'h2', kind: 'header', sortOrder: 4, itemNo: null, text: 'Support to Tech4Ed' },
  { id: 'h3', kind: 'header', sortOrder: 5, itemNo: null, text: 'General and Administrative Section' },
  { id: 'p3', kind: 'ppa', sortOrder: 6, itemNo: 3, text: 'adsfasdf' },
] as const

const EXPECTED = ['h1', 'p1', 'p2', 'h2', 'h3', 'p3']

function exportRow(entry: (typeof DOCUMENT)[number]) {
  return {
    id: entry.id,
    row_kind: entry.kind,
    sort_order: entry.sortOrder,
    item_no: entry.itemNo,
    description: entry.text,
    sector_sort: 1, department_sort: 1,
    sector_id: entry.kind === 'header' ? null : 'sec-social',
    aip_id: 'aip-1', department_id: 'dep-cho', department_code: 'CHO',
  }
}

function gridRow(entry: (typeof DOCUMENT)[number]): PpaRowView {
  return {
    id: entry.id, aip_id: 'aip-1', period_id: 'per-1', period_year: 2027,
    aip_kind: 'annual', supplemental_no: null, aip_status: 'draft',
    department_id: 'dep-cho', department_code: 'CHO',
    department_name: 'City Health Office (CHO)', department_sort: 1,
    sector_id: 'sec-social', sector_code: 'SOCIAL',
    sector_heading: 'SOCIAL DEVELOPMENT SECTOR',
    sector_sheet_name: 'SOCIAL SERVICES Sector', sector_sort: 1,
    period_status: 'open',
    row_kind: entry.kind, item_no: entry.itemNo, ref_code: null,
    description: entry.text, implementing_office: null,
    start_date: null, end_date: null, expected_output: null, funding_source: null,
    amount_ps: 0, amount_mooe: entry.kind === 'ppa' ? 1000 : 0, amount_fe: 0,
    amount_co: 0, amount_total: entry.kind === 'ppa' ? 1000 : 0,
    cca_amount: null, ccm_amount: null, cc_typology_code: null,
    continues_ppa_id: null, sort_order: entry.sortOrder,
    created_by: null, author_name: null, submitted_to_head_at: null,
    dept_status: 'pending', dept_remarks: null,
    planning_status: 'pending', planning_remarks: null,
    review_status: 'pending', review_remarks: null,
    open_return_id: null, open_return_reason: null, open_return_at: null,
    is_returned: false,
    fund_id: null, fund_code: null, fund_label: null,
    category: null, profile_gaps: [], updated_at: '2026-12-16T01:00:00+00:00',
  }
}

/** Shuffled, because a query returns rows in no order worth relying on. */
const SCRAMBLED = [DOCUMENT[3], DOCUMENT[0], DOCUMENT[5], DOCUMENT[2], DOCUMENT[4], DOCUMENT[1]]

describe('sortForExport', () => {
  it('interleaves headings with the rows they caption', () => {
    expect(sortForExport(SCRAMBLED.map(exportRow) as never).map((r) => r.id))
      .toEqual(EXPECTED)
  })

  it('does not stack every heading ahead of the programme', () => {
    const ids = sortForExport(SCRAMBLED.map(exportRow) as never).map((r) => r.id)
    expect(ids.slice(0, 3)).not.toEqual(['h1', 'h2', 'h3'])
  })

  it('agrees with the grid, row for row', () => {
    const printed = sortForExport(SCRAMBLED.map(exportRow) as never).map((r) => r.id)
    const onScreen = buildGrid(inWorksheetOrder(SCRAMBLED.map(gridRow)))
      .flatMap((entry) =>
        entry.kind === 'ppa' || entry.kind === 'group' ? [entry.row.id] : [])
    expect(printed).toEqual(onScreen)
  })
})

describe('a document whose PPAs are in two sectors', () => {
  const sector = (id: string | null, sort: number | null) => ({
    sector_id: id, sector_code: id, sector_heading: id, sector_sheet_name: id, sector_sort: sort,
  })
  const at = (id: string, sortOrder: number, of: ReturnType<typeof sector>, over: object = {}) => ({
    id, aip_id: 'aip-1', row_kind: of.sector_id ? 'ppa' as const : 'header' as const,
    sort_order: sortOrder, department_id: 'cmo', department_code: 'CMO', department_sort: 1,
    ...of, ...over,
  })
  const PUBLIC = sector('public', 1)
  const SOCIAL = sector('social', 3)
  const NONE = sector(null, null)
  const placed = (rows: ReturnType<typeof at>[]) =>
    inWorksheetOrder(rows).map((r) => `${r.sector_id}:${r.id}`)

  it('prints each sector apart, keeping the document\'s line within it', () => {
    expect(placed([at('c', 3, PUBLIC), at('b', 2, SOCIAL), at('a', 1, PUBLIC)]))
      .toEqual(['public:a', 'public:c', 'social:b'])
  })

  it('repeats a heading over each sector it captions, and only there', () => {
    expect(placed([
      at('h1', 1, NONE), at('a', 2, PUBLIC), at('b', 3, SOCIAL),
      at('h2', 4, NONE), at('h3', 5, NONE), at('c', 6, SOCIAL),
    ])).toEqual([
      'public:h1', 'public:a',
      'social:h1', 'social:b', 'social:h2', 'social:h3', 'social:c',
    ])
  })

  it('keeps a heading just added at the end, and one in an empty document', () => {
    expect(placed([at('a', 1, SOCIAL), at('h', 2, NONE)])).toEqual(['social:a', 'social:h'])
    expect(placed([at('h', 1, NONE)])).toEqual(['null:h'])
  })

  it('puts every office of a sector together, offices in order', () => {
    const cho = { aip_id: 'aip-2', department_id: 'cho', department_code: 'CHO', department_sort: 24 }
    expect(placed([at('x', 1, SOCIAL, cho), at('a', 1, PUBLIC), at('b', 2, SOCIAL)]))
      .toEqual(['public:a', 'social:b', 'social:x'])
  })
})
