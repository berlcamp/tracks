// An edit shown before the page has caught up with it.
//
// A save answers at once with the row as it was stored. The page that follows re-reads
// the whole document and can take seconds, and until it lands the rows on screen are the
// old ones, which would also be what reopening the row offers to save again.

import { inWorksheetOrder } from './document-order'
import type { PpaRowView, ReviewDecision, SavedPpa, Sector } from '@/types/tracks'

/**
 * The rows with each saved edit in place, for as long as the page's own copy is older.
 * The same array comes back when there is nothing to add.
 *
 * Both stamps come from the database in one format and offset, so they compare as text,
 * which keeps the microseconds a Date would drop.
 */
export function withSavedRows(
  rows: PpaRowView[],
  saved: ReadonlyMap<string, SavedPpa>,
  sectors: Sector[],
): PpaRowView[] {
  const moved = new Set<string>()
  let changed = false

  const next = rows.map((row) => {
    const edit = saved.get(row.id)
    if (!edit || row.updated_at >= edit.updated_at) return row
    changed = true
    // A heading shows the sector of the rows it captions, not one of its own.
    if (row.row_kind === 'header') return { ...row, ...edit, sector_id: row.sector_id }
    if (row.sector_id === edit.sector_id) return { ...row, ...edit }

    moved.add(row.aip_id)
    const sector = sectors.find((s) => s.id === edit.sector_id)
    return {
      ...row,
      ...edit,
      sector_code: sector?.code ?? null,
      sector_heading: sector?.heading ?? null,
      sector_sheet_name: sector?.sheet_name ?? null,
      sector_sort: sector?.sort_order ?? null,
    }
  })

  if (!changed) return rows
  return moved.size === 0 ? next : renumber(next, moved)
}

/**
 * A row in another sector prints on another sheet, so the order, the headings and that
 * document's item numbers all follow it. A heading is listed once per sector it captions
 * and is placed afresh from one copy.
 */
function renumber(rows: PpaRowView[], documents: ReadonlySet<string>): PpaRowView[] {
  const once = [...new Map(rows.map((row) => [row.id, row])).values()]
  const counts = new Map<string, number>()
  return inWorksheetOrder(once).map((row) => {
    if (row.row_kind !== 'ppa' || !documents.has(row.aip_id)) return row
    const item = (counts.get(row.aip_id) ?? 0) + 1
    counts.set(row.aip_id, item)
    return { ...row, item_no: item }
  })
}

/** A decision made on several rows at once, and who made it. */
export interface ReviewedTogether {
  ids: ReadonlySet<string>
  stage: 'department' | 'planning'
  decision: ReviewDecision
  remarks: string | null
}

/** The rows with that decision on them, as review_ppa records it at each stage. */
export function withDecision(rows: PpaRowView[], done: ReviewedTogether): PpaRowView[] {
  const { decision, remarks } = done
  return rows.map((row) => {
    if (!done.ids.has(row.id)) return row
    const read = { ...row, review_status: decision, review_remarks: remarks }
    if (done.stage === 'department') return { ...read, dept_status: decision, dept_remarks: remarks }
    // City Planning's return opens the row to its office; their approval closes one.
    const returned = decision === 'returned'
    return {
      ...read, planning_status: decision, planning_remarks: remarks,
      is_returned: returned, open_return_reason: returned ? remarks : null,
    }
  })
}
