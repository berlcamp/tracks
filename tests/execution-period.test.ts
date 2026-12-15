import { describe, expect, it } from 'vitest'
import { executionPeriodOf } from '@/lib/aip/periods'
import type { AipPeriod, PeriodStatus } from '@/types/tracks'

function period(year: number, status: PeriodStatus): AipPeriod {
  return {
    id: `per-${year}`, year, title: `CY ${year}`, draft_label: null, nta_amount: null, status,
  }
}

// Latest first, as getPeriods() returns them.
const encoding2027 = period(2027, 'open')
const approved2026 = period(2026, 'approved')
const closed2025 = period(2025, 'closed')

describe('executionPeriodOf', () => {
  it('is the latest approved year, not a later one still being encoded', () => {
    expect(executionPeriodOf([encoding2027, approved2026, closed2025])).toBe(approved2026)
  })

  it('takes a closed year when no later one is approved', () => {
    expect(executionPeriodOf([encoding2027, closed2025])).toBe(closed2025)
  })

  it('falls back to the latest year when none is approved or closed', () => {
    expect(executionPeriodOf([encoding2027, period(2026, 'for_council')])).toBe(encoding2027)
  })

  it('is null when there is no year at all', () => {
    expect(executionPeriodOf([])).toBeNull()
  })

  it('honours a year asked for by id, whatever its status', () => {
    expect(executionPeriodOf([encoding2027, approved2026], 'per-2027')).toBe(encoding2027)
  })

  it('ignores an id that names no year', () => {
    expect(executionPeriodOf([encoding2027, approved2026], 'gone')).toBe(approved2026)
  })
})
