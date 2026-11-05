import { describe, expect, it } from 'vitest'
import { readAllPages } from '@/lib/data/pages'

/** A server holding `total` rows that never returns more than `maxRows` at once. */
function server(total: number, maxRows: number) {
  const ranges: [number, number][] = []
  const fetchPage = async (from: number, to: number) => {
    ranges.push([from, to])
    const end = Math.min(to + 1, from + maxRows, total)
    return {
      data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i),
      error: null,
    }
  }
  return { fetchPage, ranges }
}

describe('readAllPages', () => {
  it('reads past the first page', async () => {
    const { fetchPage } = server(2500, 2000)
    const rows = await readAllPages(fetchPage)
    expect(rows).toHaveLength(2500)
    expect(rows[2499]).toBe(2499)
  })

  it('reads the whole list when the server allows fewer rows than a page', async () => {
    // A Max Rows under the page size makes every page look short, so a short page
    // cannot be what ends the read.
    const { fetchPage } = server(1268, 500)
    const rows = await readAllPages(fetchPage)
    expect(rows).toHaveLength(1268)
    expect(new Set(rows).size).toBe(1268)
  })

  it('handles an exact multiple of the page size, and nothing at all', async () => {
    expect(await readAllPages(server(2000, 2000).fetchPage)).toHaveLength(2000)
    expect(await readAllPages(server(0, 1000).fetchPage)).toEqual([])
  })

  it('throws on a failed page rather than returning part of the list as the whole', async () => {
    let calls = 0
    const fetchPage = async (from: number) => {
      calls += 1
      return calls === 1
        ? { data: [from], error: null }
        : { data: null, error: { message: 'boom' } }
    }
    await expect(readAllPages(fetchPage)).rejects.toThrow('boom')
  })
})
