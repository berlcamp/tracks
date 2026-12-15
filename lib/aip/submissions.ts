// Grouping a period's submissions for the list screen.
//
// A department files one annual AIP and any number of supplementals. They are
// separate documents — a supplemental only ADDS PPAs, it never amends the annual
// one — so the list nests them under their department rather than merging them,
// and shows the combined figure only where it is genuinely the sum of several
// documents.

import type { AipSectorTotals, AipTotals } from '@/types/tracks'

export interface DepartmentSubmissions<T extends AipTotals = AipTotals> {
  departmentId: string
  departmentName: string
  /** Annual first, then supplementals in filing order. */
  submissions: T[]
  /** Sum across every submission. Equals the annual's own total when there are none. */
  combinedTotal: number
  hasSupplementals: boolean
}

export function groupSubmissions<T extends AipTotals>(rows: T[]): DepartmentSubmissions<T>[] {
  const byDepartment = new Map<string, DepartmentSubmissions<T>>()
  const order: string[] = []

  for (const row of rows) {
    let entry = byDepartment.get(row.department_id)
    if (!entry) {
      entry = {
        departmentId: row.department_id,
        departmentName: row.department_name,
        submissions: [],
        combinedTotal: 0,
        hasSupplementals: false,
      }
      byDepartment.set(row.department_id, entry)
      order.push(row.department_id)
    }
    entry.submissions.push(row)
    entry.combinedTotal += Number(row.total_amount)
    if (row.kind === 'supplemental') entry.hasSupplementals = true
  }

  for (const entry of byDepartment.values()) {
    entry.submissions.sort((a, b) =>
      (a.kind === b.kind ? 0 : a.kind === 'annual' ? -1 : 1) ||
      (a.supplemental_no ?? 0) - (b.supplemental_no ?? 0))
  }

  return order.map((id) => byDepartment.get(id)!)
}

export interface SubmissionFilter {
  sectorId?: string | null
  departmentId?: string | null
}

/**
 * Submissions narrowed to one office, one sector, or both.
 *
 * A document is not IN a sector: its PPAs are. So filtering by sector keeps the
 * documents holding at least one PPA of that sector, and states each one's count
 * and money for that sector alone, as v_aip_sector_totals computed them. The
 * screen says so, because the same column otherwise means the whole document.
 */
export function filterSubmissions<T extends AipTotals & { sectors: AipSectorTotals[] }>(
  rows: T[], { sectorId, departmentId }: SubmissionFilter,
): T[] {
  return rows
    .filter((row) => !departmentId || row.department_id === departmentId)
    .flatMap((row) => {
      if (!sectorId) return [row]
      const within = row.sectors.find((s) => s.sector_id === sectorId)
      return within
        ? [{
            ...row,
            ppa_count: within.ppa_count,
            total_ps: within.total_ps,
            total_mooe: within.total_mooe,
            total_fe: within.total_fe,
            total_co: within.total_co,
            total_amount: within.total_amount,
          }]
        : []
    })
}

/**
 * What this document is called in the list.
 *
 * A statutory document says which fund it is, because that is what identifies
 * it — "Annual" is true of the 20% CDF and tells the reader nothing.
 */
export function submissionLabel(
  submission: Pick<AipTotals, 'kind' | 'supplemental_no' | 'fund_label'>,
): string {
  if (submission.kind !== 'supplemental') return submission.fund_label ?? 'Annual'
  // The annual programme's supplemental needs no prefix — it is the only
  // programme on that table. A fund's does, because "Supplemental No. 1" would
  // be true of four different documents.
  return submission.fund_label
    ? `${submission.fund_label} — Supplemental No. ${submission.supplemental_no}`
    : `Supplemental No. ${submission.supplemental_no}`
}
