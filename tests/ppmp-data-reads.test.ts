import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countOpenedPlans, getPpmpVersion } from '@/lib/data/ppmp'

const db = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as { message: string; code?: string } | null },
  queries: 0,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    db.queries += 1
    const chain = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      maybeSingle: async () => db.result,
      then: (resolve: (value: unknown) => void) => resolve(db.result),
    }
    return { from: () => chain }
  },
}))

beforeEach(() => {
  db.result = { data: null, error: null }
  db.queries = 0
})

describe('getPpmpVersion', () => {
  it('returns the version it finds', async () => {
    db.result = { data: { version_no: 2 }, error: null }
    await expect(getPpmpVersion('plan', 2)).resolves.toEqual({ version_no: 2 })
  })

  it('returns null for a version that does not exist', async () => {
    await expect(getPpmpVersion('plan', 9)).resolves.toBeNull()
  })

  it('treats an id that is not a uuid as no version', async () => {
    db.result = { data: null, error: { message: 'invalid input syntax', code: '22P02' } }
    await expect(getPpmpVersion('not-a-uuid', 1)).resolves.toBeNull()
  })

  it('throws on a failed read, so it cannot pass for a version that is not there', async () => {
    db.result = { data: null, error: { message: 'statement timeout', code: '57014' } }
    await expect(getPpmpVersion('plan', 2)).rejects.toThrow('statement timeout')
  })
})

describe('countOpenedPlans', () => {
  const filter = { kind: 'annual' as const, fundId: null }

  it('counts only the documents asked about', async () => {
    db.result = { data: [{ aip_id: 'a' }, { aip_id: 'other' }], error: null }
    await expect(countOpenedPlans('period', filter, ['a', 'b'])).resolves.toBe(1)
  })

  it('answers null when the read fails, so one panel fails and not the page', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    db.result = { data: null, error: { message: 'statement timeout' } }
    await expect(countOpenedPlans('period', filter, ['a'])).resolves.toBeNull()
    expect(logged).toHaveBeenCalled()
    logged.mockRestore()
  })

  it('asks the database nothing when no document is eligible', async () => {
    await expect(countOpenedPlans('period', filter, [])).resolves.toBe(0)
    expect(db.queries).toBe(0)
  })
})
