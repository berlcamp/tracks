// Turns a flat list of PPA rows into the sequence of rows the grid renders:
// sector band, department band, column-C group rows, data rows, subtotals.
//
// Kept as a pure function, away from React, because this is the layout logic
// that has to agree with the exported workbook — and the only way to be sure of
// that is to test it.

import { matchesCategory, profileStanding, type CategoryFilter } from './profile'
import type { PpaRowView, ReviewStatus } from '@/types/tracks'

export interface AmountTotals {
  ps: number
  mooe: number
  fe: number
  co: number
  total: number
}

export type GridRow =
  | { kind: 'sector'; key: string; sectorId: string; heading: string }
  | { kind: 'department'; key: string; departmentId: string; displayName: string }
  | { kind: 'group'; key: string; name: string; row: PpaRowView }
  | { kind: 'ppa'; key: string; row: PpaRowView }
  | { kind: 'departmentTotal'; key: string; label: string; totals: AmountTotals; filtered: boolean }
  | { kind: 'sectorTotal'; key: string; label: string; totals: AmountTotals; filtered: boolean }

export interface BuildGridOptions {
  /** Show the sector band rows. */
  showSectorBands?: boolean
  /** Show department band rows. Off for a single-department grid. */
  showDepartmentBands?: boolean
  /** True when a filter is active, so subtotal rows can say so. */
  filtered?: boolean
}

/** The sector filter's "no filter". */
export const ALL_SECTORS = 'all'
/** The encoder filter's neutral value, and its name for rows with none on record. */
export const ALL_AUTHORS = 'all'
export const NO_AUTHOR = 'none'

/** Where a PPA stands, as the review column says it. A draft is still with its encoder. */
export type RowStanding = ReviewStatus | 'draft'
export type StandingFilter = RowStanding | 'all'

export function rowStanding(
  row: Pick<PpaRowView, 'review_status' | 'submitted_to_head_at'>,
): RowStanding {
  const status = row.review_status ?? 'pending'
  return status === 'pending' && row.submitted_to_head_at === null ? 'draft' : status
}

/**
 * Waiting for whoever is reading the document. City Planning's own `returned` stands on a
 * row until they decide again, so one the office corrected and sent back in waits too.
 */
function awaitsReading(row: PpaRowView): boolean {
  const standing = rowStanding(row)
  return standing === 'pending'
    || (standing === 'returned' && row.aip_status === 'submitted' && !row.is_returned)
}

/**
 * May this row be ticked: one waiting to be read, or approved and so able to be sent
 * back. A row returned and not yet corrected is already with its office.
 */
export function canReviewTogether(row: PpaRowView): boolean {
  return row.row_kind === 'ppa' && (awaitsReading(row) || rowStanding(row) === 'approved')
}

/** May a ticked row be approved with the others: one waiting, whose profile allows it. */
export function canApproveTogether(row: PpaRowView): boolean {
  return row.row_kind === 'ppa' && awaitsReading(row) && profileStanding(row) !== 'incomplete'
}

const EMPTY: AmountTotals = { ps: 0, mooe: 0, fe: 0, co: 0, total: 0 }

function add(a: AmountTotals, row: PpaRowView): AmountTotals {
  return {
    ps: a.ps + Number(row.amount_ps),
    mooe: a.mooe + Number(row.amount_mooe),
    fe: a.fe + Number(row.amount_fe),
    co: a.co + Number(row.amount_co),
    total: a.total + Number(row.amount_total),
  }
}

/**
 * Rows must already be in worksheet order (see inWorksheetOrder), which also
 * gives every heading its sector. An office whose PPAs span two sectors has a
 * band and a subtotal under each.
 *
 * Subtotals here are computed over the rows actually shown, so a filtered grid
 * adds up to what is on screen rather than silently displaying a total that
 * includes rows the user cannot see. `filtered` marks those rows so the UI can
 * say so out loud.
 */
export function buildGrid(rows: PpaRowView[], options: BuildGridOptions = {}): GridRow[] {
  const {
    showSectorBands = true,
    showDepartmentBands = true,
    filtered = false,
  } = options

  const out: GridRow[] = []
  let sectorId: string | null = null
  let departmentId: string | null = null
  let sectorTotals = EMPTY
  let departmentTotals = EMPTY
  let sectorLabel = ''
  let departmentLabel = ''

  const flushDepartment = () => {
    if (departmentId === null) return
    out.push({
      kind: 'departmentTotal',
      key: `dt-${departmentId}-${out.length}`,
      label: `${departmentLabel} TOTAL`,
      totals: departmentTotals,
      filtered,
    })
    departmentTotals = EMPTY
  }

  const flushSector = () => {
    if (sectorId === null) return
    out.push({
      kind: 'sectorTotal',
      key: `st-${sectorId}-${out.length}`,
      label: `${sectorLabel} - TOTAL`,
      totals: sectorTotals,
      filtered,
    })
    sectorTotals = EMPTY
  }

  for (const row of rows) {
    if (row.sector_id !== sectorId) {
      flushDepartment()
      flushSector()
      departmentId = null
      sectorId = row.sector_id
      sectorLabel = row.sector_heading ?? ''
      // No sector: a heading in a document that has no PPA yet. No band either.
      if (showSectorBands && row.sector_id !== null) {
        out.push({
          kind: 'sector', key: `s-${row.sector_id}`,
          sectorId: row.sector_id, heading: sectorLabel,
        })
      }
    }

    if (row.department_id !== departmentId) {
      flushDepartment()
      departmentId = row.department_id
      departmentLabel = row.department_name
      if (showDepartmentBands) {
        out.push({
          kind: 'department', key: `d-${row.sector_id}-${row.department_id}`,
          departmentId: row.department_id, displayName: row.department_name,
        })
      }
    }

    // A heading is a row of the document, so it needs no reconstruction from
    // an ancestry — it simply is where it is. It carries no money, so it is
    // pushed and skipped rather than added to a subtotal.
    if (row.row_kind === 'header') {
      out.push({ kind: 'group', key: `g-${row.sector_id}-${row.id}`, name: row.description, row })
      continue
    }

    out.push({ kind: 'ppa', key: `p-${row.id}`, row })
    departmentTotals = add(departmentTotals, row)
    sectorTotals = add(sectorTotals, row)
  }

  flushDepartment()
  flushSector()
  return out
}

/**
 * Free-text filter across the columns an officer actually searches, and
 * optionally by category, by the PPA's sector, by who encoded it and by where its review stands.
 *
 * A heading is kept only if a row still stands under it, or if it matches the
 * search itself (and nothing is being asked for that a heading has none of).
 * Left in unconditionally, filtering would strand captions over nothing —
 * "Support to Tech4ed" followed immediately by the next caption. The exporter
 * applies the same rule, or screen and workbook disagree.
 */
export function filterRows(
  rows: PpaRowView[],
  query: string,
  category: CategoryFilter = 'all',
  sectorId: string = ALL_SECTORS,
  author: string = ALL_AUTHORS,
  standing: StandingFilter = 'all',
): PpaRowView[] {
  const needle = query.trim().toLowerCase()
  if (sectorId !== ALL_SECTORS) rows = rows.filter((row) => row.sector_id === sectorId)
  const textOnly = category === 'all' && author === ALL_AUTHORS && standing === 'all'
  if (!needle && textOnly) return rows

  const textMatches = (row: PpaRowView) =>
    !needle || [
      row.ref_code, row.description, row.implementing_office,
      row.expected_output, row.funding_source,
    ]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(needle))

  const keepsRow = (row: PpaRowView) => textMatches(row) && matchesCategory(row, category)
    && (author === ALL_AUTHORS || (row.created_by ?? NO_AUTHOR) === author)
    && (standing === 'all' || rowStanding(row) === standing)
  const headingMatches = (row: PpaRowView) =>
    needle !== '' && textOnly && textMatches(row)

  return rows.filter((row, index) => {
    if (row.row_kind !== 'header') return keepsRow(row)
    if (headingMatches(row)) return true
    // A heading stands over the rows that follow it, up to the next heading
    // that comes after one of them. Consecutive headings are how the source's
    // nesting reads ("SUPPORT TO NATIONAL AGENCIES", then "Department of
    // Interior…"), so an outer caption looks past the inner ones beneath it.
    let seenRow = false
    for (let i = index + 1; i < rows.length; i++) {
      const next = rows[i]
      if (!next || next.department_id !== row.department_id
          || next.sector_id !== row.sector_id) return false
      if (next.row_kind === 'header') {
        if (seenRow) return false
        continue
      }
      seenRow = true
      if (keepsRow(next)) return true
    }
    return false
  })
}
