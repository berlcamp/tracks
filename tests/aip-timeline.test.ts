import { describe, expect, it } from 'vitest'
import {
  timelineOf, type TimelineLog, type TimelineReview, type TimelineSource,
} from '@/lib/aip/timeline'
import { canViewTimeline } from '@/lib/auth/permissions'

const at = (day: number, time = '01:00:00') => `2026-09-${String(day).padStart(2, '0')}T${time}+00:00`

const log = (action: string, when: string, values: TimelineLog['values'] = null): TimelineLog =>
  ({ action, at: when, by: 'Ana', values })

const review = (ppa: string, when: string, rest: Partial<TimelineReview> = {}): TimelineReview =>
  ({ ppa_id: ppa, stage: 'planning', decision: 'approved', remarks: null, at: when, by: 'Sonia', ...rest })

function source(rest: Partial<Omit<TimelineSource, 'aip'>> & { aip?: Partial<TimelineSource['aip']> } = {}): TimelineSource {
  return {
    logs: [], periodLogs: [], reviews: [], ...rest,
    aip: {
      kind: 'annual', fund_id: null, created_at: at(1), created_by: 'Ana',
      submitted_at: null, submitted_by: null, accepted_at: null, accepted_by: null, ...rest.aip,
    },
  }
}
const titles = (s: TimelineSource) => timelineOf(s).map((event) => event.title)

describe('timelineOf', () => {
  it('tells the whole round, newest first, with the reason for a return', () => {
    const events = timelineOf(source({
      logs: [
        log('PPAS_SUBMITTED_TO_HEAD', at(2), { row_count: 1 }),
        log('AIP_SUBMITTED', at(3), { ppa_count: 12 }),
        log('AIP_REOPENED', at(4), { reason: 'Two PPAs are missing.' }),
        log('AIP_SUBMITTED', at(5), { ppa_count: 14 }),
        log('AIP_ACCEPTED', at(6)),
      ],
    }))
    expect(events.map((event) => event.title)).toEqual([
      'Accepted by City Planning',
      'Submitted again to City Planning',
      'City Planning returned the AIP to the office',
      'Submitted to City Planning',
      '1 row submitted to the department head',
      'AIP started',
    ])
    expect(events[2]!.detail).toBe('Two PPAs are missing.')
    expect(events[3]!.detail).toBe('12 PPAs')
  })

  it('joins decisions made together, and counts a PPA once', () => {
    expect(titles(source({
      reviews: [
        review('a', at(3, '01:00:00')), review('b', at(3, '01:00:01')), review('a', at(3, '01:00:02')),
        review('c', at(3, '01:00:03'), { decision: 'returned', remarks: 'Schedule' }),
        review('d', at(3, '01:00:04'), { decision: 'returned', remarks: 'Amount' }),
      ],
    }))).toEqual([
      'City Planning returned 1 PPA for revision',
      'City Planning returned 1 PPA for revision',
      'City Planning approved 2 PPAs',
      'AIP started',
    ])
  })

  it('does not join decisions across a move of the document, or across days in Manila', () => {
    expect(titles(source({
      logs: [log('AIP_SUBMITTED', at(3, '02:00:00'))],
      reviews: [review('a', at(3, '01:00:00')), review('b', at(3, '03:00:00'))],
    })).filter((title) => title.includes('approved'))).toHaveLength(2)
    // 15:59 and 16:01 UTC are either side of midnight in Manila.
    expect(titles(source({
      reviews: [review('a', at(3, '15:59:00')), review('b', at(3, '16:01:00'))],
    })).filter((title) => title.includes('approved'))).toHaveLength(2)
  })

  it('shows the acceptance that finalising the year made without logging it', () => {
    const finalised = {
      aip: { submitted_at: at(3), accepted_at: at(5) },
      logs: [log('AIP_SUBMITTED', at(3))],
      periodLogs: [log('PERIOD_FINALIZED', at(5))],
    }
    expect(titles(source(finalised))).toEqual([
      'Consolidated AIP: With the LDC', 'Accepted by City Planning',
      'Submitted to City Planning', 'AIP started',
    ])
    // Still there once the AIP has been handed back and its stamps cleared.
    expect(titles(source({
      ...finalised, aip: {}, logs: [...finalised.logs, log('AIP_REOPENED', at(6))],
    }))).toContain('Accepted by City Planning')
    // A statutory document is not accepted by it.
    expect(titles(source({ ...finalised, aip: { fund_id: 'cdf', submitted_at: at(3) } })))
      .toEqual(['Submitted to City Planning', 'AIP started'])
  })

  it('does not accept twice what City Planning had accepted before finalising', () => {
    expect(titles(source({
      aip: { submitted_at: at(3), accepted_at: at(4) },
      logs: [log('AIP_SUBMITTED', at(3)), log('AIP_ACCEPTED', at(4))],
      periodLogs: [log('PERIOD_FINALIZED', at(5))],
    })).filter((title) => title.startsWith('Accepted'))).toHaveLength(1)
  })

  it('falls back on the stamps of a document a script loaded', () => {
    expect(titles(source({ aip: { submitted_at: at(3), accepted_at: at(4) } }))).toEqual([
      'Accepted by City Planning', 'Submitted to City Planning', 'AIP started',
    ])
    // Submitted before the row was created: no start in the middle of the story.
    expect(titles(source({ aip: { created_at: at(9), submitted_at: at(3) } })))
      .toEqual(['Submitted to City Planning'])
  })

  it('gives the year\'s progress to the annual AIP only, from when it was started', () => {
    const periodLogs = [
      log('PERIOD_STATUS_CHANGED', '2026-08-01T01:00:00+00:00', { status: 'open' }),
      log('PERIOD_STATUS_CHANGED', at(8), { status: 'approved' }),
    ]
    expect(titles(source({ periodLogs }))).toEqual(['Consolidated AIP: Approved', 'AIP started'])
    expect(titles(source({ periodLogs, aip: { kind: 'supplemental' } }))).toEqual(['AIP started'])
  })
})

describe('canViewTimeline', () => {
  const may = (role: Parameters<typeof canViewTimeline>[0]['role'], departmentId: string | null = null) =>
    canViewTimeline({ role, isSuperAdmin: false, departmentId, aipDepartmentId: 'cmo' })

  it('is for the office\'s own head and City Planning', () => {
    expect(may('dept_head', 'cmo')).toBe(true)
    expect(may('planning_staff')).toBe(true)
    expect(may('planning_admin')).toBe(true)
    expect(may('dept_head', 'cho')).toBe(false)
    expect(may('dept_encoder', 'cmo')).toBe(false)
    for (const role of ['budget', 'accounting', 'bac_secretariat', 'viewer'] as const) {
      expect(may(role)).toBe(false)
    }
  })
})
