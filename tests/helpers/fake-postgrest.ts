// A stand-in for the RLS-bound client that behaves as PostgREST does about the one
// thing these tests are about: it never returns more than `maxRows`, and says nothing
// when it cuts a response short. A ranged read with no order is refused, because
// without a total order a row can move between pages.

type Row = Record<string, unknown>

export interface FakeOptions {
  tables: Record<string, Row[] | Row>
  maxRows?: number
  /** Fail this table's read once this many rows have been served. */
  failAfter?: { table: string; rows: number }
}

export function fakeClient({ tables, maxRows = 1000, failAfter }: FakeOptions) {
  const from = (table: string) => {
    const held = tables[table]
    let rows = Array.isArray(held) ? held : held ? [held] : []
    let range: [number, number] | null = null
    let ordered = false

    const run = () => {
      const start = range ? range[0] : 0
      if (range && !ordered) return { data: null, error: { message: `${table}: range with no order` } }
      if (failAfter?.table === table && start >= failAfter.rows) {
        return { data: null, error: { message: 'statement timeout' } }
      }
      const wanted = range ? range[1] + 1 : rows.length
      return { data: rows.slice(start, Math.min(wanted, start + maxRows)), error: null }
    }

    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        rows = rows.filter((r) => !(column in r) || r[column] === value)
        return builder
      },
      is: (column: string, value: unknown) => {
        rows = rows.filter((r) => !(column in r) || (r[column] ?? null) === value)
        return builder
      },
      order: () => { ordered = true; return builder },
      range: (start: number, end: number) => { range = [start, end]; return builder },
      limit: () => builder,
      returns: () => builder,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    }
    return builder
  }
  return { from }
}
