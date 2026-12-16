// One entry of tracks.my_notifications() as a sentence and a place to go. Pure, so the
// words are tested. Who is told what is the database's to say (0043).

import { PERIOD_STATUS_LABELS } from '@/lib/auth/permissions'
import { routes } from '@/lib/routes'
import type { PeriodStatus, UserRole } from '@/types/tracks'

export interface NotificationRow {
  kind: string
  at: string
  actor: string | null
  aip_id: string | null
  period_id: string
  year: number
  office: string | null
  aip_kind: 'annual' | 'supplemental' | null
  supplemental_no: number | null
  fund_label: string | null
  item_count: number
  /** The PPA's description, when the entry is about one. */
  item: string | null
  detail: string | null
  unread: boolean
}

export interface AppNotification {
  key: string
  title: string
  /** The document it is about, and the PPA when there is one. */
  subject: string
  reason: string | null
  actor: string | null
  at: string
  href: string
  unread: boolean
  tone: 'neutral' | 'good' | 'returned'
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

function headline(row: NotificationRow): Pick<AppNotification, 'title' | 'tone'> | null {
  const ppas = count(row.item_count, 'PPA')
  switch (row.kind) {
    case 'PPAS_SUBMITTED_TO_HEAD':
      return { title: `${count(row.item_count, 'row')} submitted for your review`, tone: 'neutral' }
    case 'PPAS_TAKEN_BACK':
      return { title: `${count(row.item_count, 'row')} taken back by the encoder`, tone: 'neutral' }
    case 'AIP_SUBMITTED':
      return { title: 'AIP submitted to City Planning', tone: 'neutral' }
    case 'AIP_REOPENED':
      return { title: 'City Planning returned the AIP to the office', tone: 'returned' }
    case 'AIP_ACCEPTED':
      return { title: 'AIP accepted by City Planning', tone: 'good' }
    case 'PPA_RETURN_RESOLVED':
      return { title: `${ppas} marked corrected`, tone: 'neutral' }
    case 'PPA_APPROVED_BY_HEAD':
      return { title: `Department head approved ${ppas}`, tone: 'good' }
    case 'PPA_RETURNED_BY_HEAD':
      return { title: `Department head returned ${ppas} for revision`, tone: 'returned' }
    case 'PPA_APPROVED_BY_PLANNING':
      return { title: `City Planning approved ${ppas}`, tone: 'good' }
    case 'PPA_RETURNED_BY_PLANNING':
      return { title: `City Planning returned ${ppas} for revision`, tone: 'returned' }
    case 'PPA_EDITED':
      return { title: `${ppas} edited`, tone: 'neutral' }
    case 'PPA_DELETED':
      return { title: `${ppas} deleted`, tone: 'returned' }
    case 'PERIOD_STATUS':
      return {
        title: `Consolidated AIP: ${PERIOD_STATUS_LABELS[row.detail as PeriodStatus] ?? row.detail}`,
        tone: row.detail === 'approved' ? 'good' : 'neutral',
      }
    default:
      return null
  }
}

function documentName(row: NotificationRow): string {
  const programme = row.fund_label ?? 'AIP'
  const name = row.aip_kind === 'supplemental'
    ? `${row.fund_label ? `${programme} Supplemental` : 'Supplemental AIP'} No. ${row.supplemental_no}`
    : programme
  return [row.office, `CY ${row.year} ${name}`].filter(Boolean).join(' · ')
}

/** A kind this build has no words for is left out rather than shown as a code. */
export function toNotifications(rows: NotificationRow[], role: UserRole | null): AppNotification[] {
  const inOffice = role === 'dept_encoder' || role === 'dept_head'
  return rows.flatMap((row): AppNotification[] => {
    const words = headline(row)
    if (!words) return []
    return [{
      ...words,
      key: [row.kind, row.at, row.aip_id ?? row.period_id, row.actor, row.detail].join('|'),
      subject: documentName(row) + (row.item ? ` · ${row.item}` : ''),
      reason: row.kind === 'PERIOD_STATUS' ? null : row.detail,
      actor: row.actor,
      at: row.at,
      unread: row.unread,
      href: row.aip_id ? routes.aip(row.aip_id)
        // A department account has no Consolidated AIP.
        : inOffice ? routes.aipsFor(row.period_id)
          : `${routes.consolidated}?period=${row.period_id}`,
    }]
  })
}

/** "9+" past nine: the exact number is not worth the width. */
export const badgeText = (unread: number) => (unread > 9 ? '9+' : String(unread))
