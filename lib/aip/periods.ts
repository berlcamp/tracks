import type { AipPeriod } from '@/types/tracks'

/**
 * The year being carried out, which is what the execution and procurement
 * screens open on: the latest year that is approved or closed.
 *
 * Not the latest year. In 2026 the office executes the CY 2026 programme while
 * it encodes CY 2027, and allotments, OBRs, progress and procurement plans only
 * ever exist against an approved year. A screen that opened on the year still
 * being encoded would show none of them. The AIP screens (Submissions, the
 * Consolidated AIP) keep opening on the latest year, where encoding happens.
 *
 * With no approved or closed year yet it is the latest year. A year asked for
 * by id wins whatever its status; an id that names no year is ignored.
 *
 * `periods` is latest first, as getPeriods() returns it.
 */
export function executionPeriodOf(periods: AipPeriod[], requestedId?: string): AipPeriod | null {
  return periods.find((p) => p.id === requestedId)
    ?? periods.find((p) => p.status === 'approved' || p.status === 'closed')
    ?? periods[0]
    ?? null
}
