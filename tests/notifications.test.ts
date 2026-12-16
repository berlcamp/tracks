import { describe, expect, it } from 'vitest'
import { badgeText, toNotifications, type NotificationRow } from '@/lib/notifications/model'

const row = (rest: Partial<NotificationRow> = {}): NotificationRow => ({
  kind: 'AIP_SUBMITTED', at: '2026-12-16T01:00:00.123456+00:00', actor: 'Hector Head', aip_id: 'a1',
  period_id: 'p1', year: 2027, office: "City Mayor's Office (CMO)", aip_kind: 'annual',
  supplemental_no: null, fund_label: null, item_count: 0, item: null, detail: null, unread: true, ...rest,
})
const one = (rest: Partial<NotificationRow>, role: Parameters<typeof toNotifications>[1] = 'dept_head') =>
  toNotifications([row(rest)], role)[0]!

describe('toNotifications', () => {
  it('says what happened, to which document, and opens it', () => {
    expect(one({})).toMatchObject({
      title: 'AIP submitted to City Planning',
      subject: "City Mayor's Office (CMO) · CY 2027 AIP",
      href: '/aip/a1', at: '2026-12-16T01:00:00.123456+00:00',
    })
  })

  it('names one PPA, counts several, and carries the reason for a return', () => {
    expect(one({ kind: 'PPA_RETURNED_BY_PLANNING', item_count: 1, item: 'Road repair', detail: 'Schedule' }))
      .toMatchObject({
        title: 'City Planning returned 1 PPA for revision', reason: 'Schedule', tone: 'returned',
        subject: "City Mayor's Office (CMO) · CY 2027 AIP · Road repair",
      })
    expect(one({ kind: 'PPA_APPROVED_BY_HEAD', item_count: 12 }).title).toBe('Department head approved 12 PPAs')
  })

  it('names a supplemental and a statutory document for what they are', () => {
    expect(one({ aip_kind: 'supplemental', supplemental_no: 2 }).subject).toContain('CY 2027 Supplemental AIP No. 2')
    expect(one({ fund_label: '20% CDF' }).subject).toContain('CY 2027 20% CDF')
    expect(one({ fund_label: '20% CDF', aip_kind: 'supplemental', supplemental_no: 1 }).subject)
      .toContain('20% CDF Supplemental No. 1')
  })

  it('opens the year where the reader has it', () => {
    const period = { kind: 'PERIOD_STATUS', aip_id: null, office: null, aip_kind: null, detail: 'approved' }
    expect(one(period)).toMatchObject({
      title: 'Consolidated AIP: Approved', subject: 'CY 2027 AIP', reason: null, href: '/aip?period=p1',
    })
    expect(one(period, 'budget').href).toBe('/consolidated?period=p1')
  })

  it('leaves out a kind it has no words for', () => {
    expect(toNotifications([row({ kind: 'SOMETHING_NEW' })], 'budget')).toEqual([])
  })
})

it('keeps the badge short', () => {
  expect([badgeText(3), badgeText(9), badgeText(10)]).toEqual(['3', '9', '9+'])
})
