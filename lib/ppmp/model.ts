// Shapes the PPMP grid from the view rows. Pure, like grid-model.ts, and like it
// never adds a peso: a band carries the standing the view stated for its PPA.

import type { PpmpPpaStanding, PpmpRow, PpmpTotals } from '@/types/tracks'

export interface PpmpBand {
  standing: PpmpPpaStanding
  rows: PpmpRow[]
}

/**
 * One band per PPA in the AIP's order, lines beneath in the order given. A PPA
 * with no lines keeps its band: an empty one is the office's outstanding work.
 * A line whose PPA has no standing is dropped rather than invented a band, since
 * the view lists every PPA that carries a line.
 */
export function bandByPpa(standing: PpmpPpaStanding[], rows: PpmpRow[]): PpmpBand[] {
  const bands = [...standing]
    .sort((a, b) => a.ppa_sort_order - b.ppa_sort_order)
    .map((s) => ({ standing: s, rows: [] as PpmpRow[] }))
  const byPpa = new Map(bands.map((b) => [b.standing.ppa_id, b]))
  for (const row of rows) byPpa.get(row.ppa_id)?.rows.push(row)
  return bands
}

/**
 * Lines the BAC has yet to decide. `bac_pending` leaves out a line reading
 * 'returned' — a corrected line still reads so until the BAC decides again —
 * so the two are added here. Counts only, never pesos.
 */
export function ppmpUnreadCount(totals: Pick<PpmpTotals, 'bac_pending' | 'bac_returned'>): number {
  return totals.bac_pending + totals.bac_returned
}

/**
 * A plan waits on the BAC when it is with the BAC and a line of it is unread.
 * A draft's lines read 'pending' too, but nobody is waiting on a plan the office
 * has not sent; and a resubmitted plan whose corrected line still reads
 * 'returned' has no pending line at all, so `bac_pending` alone would drop it
 * from the queue it was just sent back to.
 */
export function awaitsBac(
  totals: Pick<PpmpTotals, 'status' | 'bac_pending' | 'bac_returned'>,
): boolean {
  return totals.status === 'submitted' && ppmpUnreadCount(totals) > 0
}
