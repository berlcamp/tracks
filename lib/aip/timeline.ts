// What happened to one AIP, in order: pure, so it is tested without a database.
//
// Nothing is written for this. The workflow RPCs already log each move of a document
// in `audit_logs` and each decision on a row in `ppa_reviews`.

import { PERIOD_STATUS_LABELS } from '@/lib/auth/permissions'
import type { PeriodStatus, ReviewDecision } from '@/types/tracks'

export interface TimelineLog {
  action: string
  at: string
  by: string | null
  values: { ppa_count?: number; row_count?: number; reason?: string; status?: string } | null
}

export interface TimelineReview {
  ppa_id: string
  stage: 'department' | 'planning'
  decision: ReviewDecision
  remarks: string | null
  at: string
  by: string | null
}

export interface TimelineSource {
  aip: {
    kind: 'annual' | 'supplemental'
    fund_id: string | null
    created_at: string
    created_by: string | null
    submitted_at: string | null
    submitted_by: string | null
    accepted_at: string | null
    accepted_by: string | null
  }
  /** audit_logs of the document itself. */
  logs: TimelineLog[]
  /** audit_logs of its programme year. */
  periodLogs: TimelineLog[]
  reviews: TimelineReview[]
}

export interface TimelineEvent {
  at: string
  title: string
  by: string | null
  /** A reason given, or what the entry alone does not say. */
  detail: string | null
  tone: 'neutral' | 'good' | 'returned'
}

export interface AipTimeline {
  /** Newest first. */
  events: TimelineEvent[]
  /** True when the reader is not given the draft's rows, so decisions on them are missing. */
  rowsWithheld: boolean
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' })
const sameDay = (a: string, b: string) => DAY.format(new Date(a)) === DAY.format(new Date(b))

/** PostgREST's timestamps are all UTC in one format, so text order is time order,
 *  to the microsecond that Date would drop. */
const byTime = (a: { at: string }, b: { at: string }) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)

export function timelineOf(source: TimelineSource): TimelineEvent[] {
  const { aip } = source
  const logs = withUnlogged(source)
  const events: TimelineEvent[] = [...documentEvents(logs), ...decisionEvents(source.reviews, logs)]

  // Rows loaded by a script can be dated before the document was; a start in the
  // middle of the story is worse than none.
  if (!events.some((event) => event.at < aip.created_at)) {
    events.unshift({
      at: aip.created_at, title: 'AIP started', by: aip.created_by, detail: null, tone: 'neutral',
    })
  }

  // The programme's way to the LDC, the Mayor and the Council is the annual AIP's. A
  // supplemental and a statutory filing are documents of their own.
  if (aip.kind === 'annual' && aip.fund_id === null) {
    const first = events.reduce((min, event) => (event.at < min ? event.at : min), events[0]!.at)
    events.push(...periodEvents(source.periodLogs).filter((event) => event.at >= first))
  }

  // Sorting is stable, so entries of one moment keep the order they were built in.
  return events.sort(byTime).reverse()
}

/**
 * The document's log, with the two moves that can be missing from it: an acceptance by
 * finalize_aip_period(), which logs the year and not each AIP, and whatever a script
 * wrote straight into `aips`, where only the row's own stamps say so.
 */
function withUnlogged({ aip, logs: recorded, periodLogs }: TimelineSource): TimelineLog[] {
  const logs = [...recorded].sort(byTime)
  const reopened = logs.filter((log) => log.action === 'AIP_REOPENED').at(-1)?.at ?? ''
  const logged = (action: string) =>
    logs.some((log) => log.action === action && log.at > reopened)

  if (aip.submitted_at && !logged('AIP_SUBMITTED')) {
    logs.push({ action: 'AIP_SUBMITTED', at: aip.submitted_at, by: aip.submitted_by, values: null })
    logs.sort(byTime)
  }

  if (aip.fund_id === null) {
    for (const period of periodLogs.filter((log) => log.action === 'PERIOD_FINALIZED')) {
      const last = logs.filter((log) => log.at <= period.at
        && ['AIP_SUBMITTED', 'AIP_ACCEPTED', 'AIP_REOPENED'].includes(log.action)).at(-1)
      if (last?.action !== 'AIP_SUBMITTED') continue
      logs.push({ ...period, action: 'AIP_ACCEPTED', values: null })
      logs.sort(byTime)
    }
  }

  if (aip.accepted_at && !logged('AIP_ACCEPTED')) {
    logs.push({ action: 'AIP_ACCEPTED', at: aip.accepted_at, by: aip.accepted_by, values: null })
    logs.sort(byTime)
  }
  return logs
}

function documentEvents(logs: TimelineLog[]): TimelineEvent[] {
  let submissions = 0
  return logs.flatMap((log): TimelineEvent[] => {
    const entry = (title: string, rest: Partial<TimelineEvent> = {}): TimelineEvent[] =>
      [{ at: log.at, by: log.by, title, detail: null, tone: 'neutral', ...rest }]
    const rows = log.values?.row_count
    switch (log.action) {
      case 'PPAS_SUBMITTED_TO_HEAD':
        return entry(`${rows ? count(rows, 'row') : 'Rows'} submitted to the department head`)
      case 'PPAS_TAKEN_BACK':
        return entry(`${rows ? count(rows, 'row') : 'Rows'} taken back by the encoder`)
      case 'AIP_SUBMITTED':
        submissions += 1
        return entry(`Submitted${submissions > 1 ? ' again' : ''} to City Planning`, {
          detail: log.values?.ppa_count ? count(log.values.ppa_count, 'PPA') : null,
        })
      case 'AIP_REOPENED':
        return entry('City Planning returned the AIP to the office', {
          detail: log.values?.reason ?? null, tone: 'returned',
        })
      case 'AIP_ACCEPTED':
        return entry('Accepted by City Planning', { tone: 'good' })
      default:
        return []
    }
  })
}

/**
 * Two hundred approvals in one sitting are one thing that happened. Decisions are
 * joined while the person, the decision, its reason and the day are the same and the
 * document itself has not moved in between.
 */
function decisionEvents(reviews: TimelineReview[], logs: TimelineLog[]): TimelineEvent[] {
  const groups: { last: TimelineReview; ppas: Set<string> }[] = []
  for (const review of [...reviews].sort(byTime)) {
    const group = groups.at(-1)
    const last = group?.last
    if (group && last
      && last.by === review.by && last.stage === review.stage && last.decision === review.decision
      && (review.decision === 'approved' || last.remarks === review.remarks)
      && sameDay(last.at, review.at)
      && !logs.some((log) => log.at > last.at && log.at <= review.at)) {
      group.last = review
      group.ppas.add(review.ppa_id)
    } else {
      groups.push({ last: review, ppas: new Set([review.ppa_id]) })
    }
  }

  return groups.map(({ last, ppas }) => ({
    at: last.at,
    by: last.by,
    title: `${last.stage === 'department' ? 'Department head' : 'City Planning'} `
      + `${last.decision === 'approved' ? 'approved' : 'returned'} ${count(ppas.size, 'PPA')}`
      + (last.decision === 'returned' ? ' for revision' : ''),
    detail: last.decision === 'returned' ? last.remarks : null,
    tone: last.decision === 'returned' ? 'returned' : 'neutral',
  }))
}

function periodEvents(logs: TimelineLog[]): TimelineEvent[] {
  return logs.flatMap((log): TimelineEvent[] => {
    const status = log.action === 'PERIOD_FINALIZED' ? 'for_ldc'
      : log.action === 'PERIOD_STATUS_CHANGED' ? log.values?.status : undefined
    if (!status) return []
    return [{
      at: log.at,
      by: log.by,
      title: `Consolidated AIP: ${PERIOD_STATUS_LABELS[status as PeriodStatus] ?? status}`,
      detail: log.action === 'PERIOD_FINALIZED' ? 'The administrator finalised the year’s programme.' : null,
      tone: status === 'approved' ? 'good' : 'neutral',
    }]
  })
}
