// A long list read through PostgREST, whose Max Rows setting cuts a response short
// without saying so.

interface Page<T> {
  data: T[] | null
  error: { message: string } | null
}

/**
 * Every row, a page at a time. It stops on an EMPTY page, not a short one: Max Rows
 * can be lower than the page asked for, and then every page looks short and the
 * first would pass for the whole list. The next range starts from what actually
 * arrived, so the list holds no gap at any setting. The query needs a total order,
 * or a row can move between pages.
 */
export async function readAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + pageSize - 1)
    // Part of a list reads as the whole of it, so a failed page has to be loud.
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) return rows
    rows.push(...data)
  }
}
