// A PPA's category, and the Project Profile a Development PPA carries.
//
// "Complete" is decided in SQL (tracks.ppa_profile_gaps) and arrives on every
// row as `profile_gaps`; nothing here re-decides it. This file only names
// things and reads that array, so the screen and the refusal cannot disagree.

import type { PpaCategory, PpaRowView } from '@/types/tracks'

export const CATEGORY_LABELS: Record<PpaCategory, string> = {
  ps: 'Personal Services',
  mooe: 'MOOE',
  development: 'Development PPA',
}

/** Short form for the grid column. */
export const CATEGORY_SHORT: Record<PpaCategory, string> = {
  ps: 'PS',
  mooe: 'MOOE',
  development: 'Development',
}

export const CATEGORIES: PpaCategory[] = ['ps', 'mooe', 'development']

/** The grid's category filter: a category, the rows with none, or everything. */
export type CategoryFilter = PpaCategory | 'none' | 'all'

export function matchesCategory(row: PpaRowView, filter: CategoryFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'none') return row.category === null
  return row.category === filter
}

/**
 * The three years of the investment requirement. Year 1 is the AIP's own year,
 * so the CY 2027 profile reads 2027 / 2028 / 2029 — the years are the period's,
 * never stored on the component.
 */
export function profileYears(periodYear: number): [number, number, number] {
  return [periodYear, periodYear + 1, periodYear + 2]
}

export type ProfileStanding = 'not-needed' | 'complete' | 'incomplete'

export function profileStanding(
  row: Pick<PpaRowView, 'row_kind' | 'category' | 'profile_gaps'>,
): ProfileStanding {
  if (row.row_kind !== 'ppa' || row.category !== 'development') return 'not-needed'
  return (row.profile_gaps ?? []).length === 0 ? 'complete' : 'incomplete'
}

/**
 * Why an approval would be refused, in a sentence, or null when it would not.
 * The database refuses it regardless (ppa_reviews_require_profile); this is so
 * the dialog can say so before anyone presses the button.
 */
export function approvalBlocker(
  row: Pick<PpaRowView, 'row_kind' | 'category' | 'profile_gaps'>,
): string | null {
  if (profileStanding(row) !== 'incomplete') return null
  return 'This Development PPA cannot be approved until its Project Profile is complete. '
    + `Missing: ${row.profile_gaps.join('; ')}.`
}
