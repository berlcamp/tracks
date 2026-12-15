import { describe, expect, it } from 'vitest'
import { friendlyPpmpRefusal, ppaDeleteRefusal } from '@/lib/ppmp/refusals'

// These are the database's own words, taken from the constraint names on tracks.ppas.
const LINES_FK = 'update or delete on table "ppas" violates foreign key constraint '
  + '"ppmp_items_ppa_id_aip_id_fkey" on table "ppmp_items"'
const LIMIT_FK = 'update or delete on table "ppas" violates foreign key constraint '
  + '"ppa_budget_adjustments_ppa_id_ppa_row_kind_fkey" on table "ppa_budget_adjustments"'

describe('deleting a PPA that procurement stands on', () => {
  it('gives the real route out, not "remove them first"', () => {
    const message = ppaDeleteRefusal(LINES_FK)!
    expect(message).not.toContain('Remove them first')
    for (const step of ['accept the AIP again', 'recall', 'start an update', 'withdraw', 'return the AIP to the office']) {
      expect(message).toContain(step)
    }
  })

  it('says an enacted limit is on record and cannot be removed, with no raw SQL', () => {
    const message = ppaDeleteRefusal(LIMIT_FK)!
    expect(message).toContain('enacted limit is on record')
    expect(message).toContain('cannot be deleted')
    expect(message).not.toContain('foreign key')
  })

  it('leaves every other refusal to its caller', () => {
    expect(ppaDeleteRefusal('new row violates row-level security policy')).toBeNull()
  })
})

describe('a refusal on a procurement line', () => {
  it('turns the ceiling and an overflow of the column into one sentence', () => {
    const sentence = 'This line comes to more than ₱1,000,000,000,000. Check the quantity and the unit cost.'
    expect(friendlyPpmpRefusal('new row for relation "ppmp_items" violates check constraint "ppmp_items_amount_cap"'))
      .toBe(sentence)
    expect(friendlyPpmpRefusal('numeric field overflow')).toBe(sentence)
  })

  it('turns the ceiling on a limit into a sentence', () => {
    expect(friendlyPpmpRefusal('violates check constraint "ppa_budget_adjustments_limit_cap"'))
      .toBe('A limit cannot be more than ₱1,000,000,000,000.')
  })

  it('still says why a line is locked, and passes on what a function worded itself', () => {
    expect(friendlyPpmpRefusal('new row violates row-level security policy for table "ppmp_items"'))
      .toContain('This plan is locked.')
    expect(friendlyPpmpRefusal('2 line(s) are incomplete (line no. 2, 3).'))
      .toBe('2 line(s) are incomplete (line no. 2, 3).')
  })
})
