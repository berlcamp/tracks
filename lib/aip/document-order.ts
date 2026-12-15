// The order the programme is printed in: sector, office, then each document's
// own line of rows.
//
// The sector is the PPA's (0037), so one office's document can print on several
// sector sheets. A heading has no sector: it captions whatever stands under it,
// and it is printed on every sheet those rows print on. That is decided here and
// nowhere else, because the grid and the workbook must place it identically.

export interface DocumentRow {
  id: string
  aip_id: string
  row_kind: 'ppa' | 'header'
  sort_order: number | string
  supplemental_no?: number | null
  department_id: string
  department_code: string
  department_sort: number
  sector_id: string | null
  sector_code: string | null
  sector_heading: string | null
  sector_sheet_name: string | null
  sector_sort: number | null
}

/** A heading takes its rows' sector, and nothing else of theirs. */
function underSector<T extends DocumentRow>(heading: T, row: T): T {
  return {
    ...heading,
    sector_id: row.sector_id,
    sector_code: row.sector_code,
    sector_heading: row.sector_heading,
    sector_sheet_name: row.sector_sheet_name,
    sector_sort: row.sector_sort,
  }
}

/**
 * One document's rows with every heading given a sector, repeated once per
 * sector it has rows in. Consecutive headings caption the same rows, which is
 * how the source's nesting reads ("SUPPORT TO NATIONAL AGENCIES", then
 * "Department of Interior…").
 */
function placeHeadings<T extends DocumentRow>(rows: T[]): T[] {
  const out: T[] = []
  let headings: T[] = []
  let under: T[] = []
  let last: T | null = null

  const flush = () => {
    const sectors = new Map<string | null, T[]>()
    for (const row of under) {
      const list = sectors.get(row.sector_id)
      if (list) list.push(row)
      else sectors.set(row.sector_id, [row])
    }
    for (const list of sectors.values()) {
      for (const heading of headings) out.push(underSector(heading, list[0]!))
      out.push(...list)
    }
    headings = []
    under = []
  }

  for (const row of rows) {
    if (row.row_kind === 'header') {
      if (under.length > 0) flush()
      headings.push(row)
    } else {
      under.push(row)
      last = row
    }
  }
  if (under.length > 0) flush()

  // A heading with nothing under it yet, just added at the end: it stays with the
  // row before it rather than vanishing. With no PPA in the document at all it
  // keeps no sector.
  for (const heading of headings) out.push(last ? underSector(heading, last) : heading)
  return out
}

/** Worksheet order, with every heading placed. Takes rows in any order. */
export function inWorksheetOrder<T extends DocumentRow>(rows: T[]): T[] {
  const documents = new Map<string, T[]>()
  for (const row of rows) {
    const list = documents.get(row.aip_id)
    if (list) list.push(row)
    else documents.set(row.aip_id, [row])
  }

  const placed = [...documents.values()].flatMap((document) =>
    placeHeadings([...document].sort((a, b) => Number(a.sort_order) - Number(b.sort_order))))

  // The sort is stable, so within one document and sector the line stands.
  const sectorSort = (row: T) =>
    row.sector_id === null ? Number.MAX_SAFE_INTEGER : Number(row.sector_sort)
  return placed.sort((a, b) =>
    sectorSort(a) - sectorSort(b) ||
    (a.sector_code ?? '').localeCompare(b.sector_code ?? '') ||
    Number(a.department_sort) - Number(b.department_sort) ||
    a.department_code.localeCompare(b.department_code) ||
    (a.supplemental_no ?? 0) - (b.supplemental_no ?? 0))
}
