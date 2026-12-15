// What the Budget Office does next with a PPA, and how both execution screens
// band their rows by office.
//
// The worklist is not a second opinion about the money — every figure still
// comes from tracks.v_ppa_financials. It only reads those figures back as the
// one action outstanding on the row, so a clerk can work a list rather than
// open two hundred ledgers to find the eleven that need an OBR.

export type BudgetStage = 'unallotted' | 'unpaid' | 'unobligated' | 'settled'

export interface StageInput {
  allotted: number | string
  obligated: number | string
  disbursed: number | string
  unobligated_balance: number | string
  unpaid_obligations: number | string
}

/**
 * The next thing owed on this row, most pressing first.
 *
 * An obligation that has not been paid outranks an allotment that has not been
 * obligated: the city owes that money to somebody, where an unobligated balance
 * is only unspent room. A row with neither is settled — which does NOT mean the
 * whole programmed amount was spent, only that nothing is outstanding against
 * what has been released.
 */
export function budgetStage(row: StageInput): BudgetStage {
  if (Number(row.allotted) <= 0) return 'unallotted'
  if (Number(row.unpaid_obligations) > 0) return 'unpaid'
  if (Number(row.unobligated_balance) > 0) return 'unobligated'
  return 'settled'
}

export const STAGE_LABELS: Record<BudgetStage, string> = {
  unallotted: 'No allotment',
  unpaid: 'Awaiting payment',
  unobligated: 'Unobligated balance',
  settled: 'Settled',
}

/** The filter chips: what a clerk is looking for when they open the page. */
export const STAGE_FILTERS: Array<{ value: BudgetStage; label: string }> = [
  { value: 'unallotted', label: 'Needs allotment' },
  { value: 'unobligated', label: 'Needs obligation' },
  { value: 'unpaid', label: 'Needs disbursement' },
  { value: 'settled', label: 'Settled' },
]

export function countByStage<T extends StageInput>(rows: T[]): Record<BudgetStage, number> {
  const counts: Record<BudgetStage, number> = {
    unallotted: 0, unpaid: 0, unobligated: 0, settled: 0,
  }
  for (const row of rows) counts[budgetStage(row)] += 1
  return counts
}

/** The band fields the execution screens group on. */
export interface DepartmentFields {
  department_id: string
  department_code: string
  department_name: string
}

/** The money a subtotal adds up — the three columns on screen, and the programme. */
export interface MoneyFields extends StageInput {
  approved_amount: number | string
}

export interface DepartmentTotals {
  approved: number
  allotted: number
  obligated: number
  disbursed: number
  unobligated: number
  unpaid: number
}

export interface DepartmentGroup<T> {
  department_id: string
  department_code: string
  department_name: string
  rows: T[]
  /** Rows in this group with something still owed on them, over the rows given. */
  outstanding: number
  /** The office's figures, over the rows given. */
  totals: DepartmentTotals
}

/**
 * The execution rows, banded by office, with what that office has moved.
 *
 * Both screens read office by office: a clerk works one department's OBRs at a
 * time and rings that office about them, and the monitoring report is read by
 * the office whose utilisation it states. The rows arrive sorted by office, so the groups come out in
 * the order the offices are printed in; keying by department id
 * rather than trusting that contiguity means an office split across the input
 * is still ONE band, not two saying the same name.
 *
 * It groups whatever it is handed — the visible rows, after the search and the
 * stage chips — so `outstanding` and `totals` are what is on the screen, and
 * both screens mark such a subtotal "(filtered rows only)" exactly as the AIP
 * grid does.
 *
 * Adding these up here does not cross "no total is re-added in TypeScript":
 * that rule guards the AIP form's own columns, where the workbook and the grid
 * have to agree to the peso. These are the execution columns, no view holds an
 * allotment total per OFFICE (v_aip_totals is per document, and the worklist
 * spans the annual AIP, its supplementals and every fund at once), and none of
 * it is ever printed. Each row's figures still come from v_ppa_financials
 * unchanged.
 */
export function groupByDepartment<T extends DepartmentFields & MoneyFields>(
  rows: T[],
): Array<DepartmentGroup<T>> {
  const groups = new Map<string, DepartmentGroup<T>>()
  for (const row of rows) {
    let group = groups.get(row.department_id)
    if (!group) {
      group = {
        department_id: row.department_id,
        department_code: row.department_code,
        department_name: row.department_name,
        rows: [],
        outstanding: 0,
        totals: {
          approved: 0, allotted: 0, obligated: 0, disbursed: 0,
          unobligated: 0, unpaid: 0,
        },
      }
      groups.set(row.department_id, group)
    }
    group.rows.push(row)
    if (budgetStage(row) !== 'settled') group.outstanding += 1
    group.totals.approved += Number(row.approved_amount)
    group.totals.allotted += Number(row.allotted)
    group.totals.obligated += Number(row.obligated)
    group.totals.disbursed += Number(row.disbursed)
    group.totals.unobligated += Number(row.unobligated_balance)
    group.totals.unpaid += Number(row.unpaid_obligations)
  }
  return [...groups.values()]
}

/** The sector a row belongs to: the PPA's own, so one office may stand in several. */
export interface SectorFields {
  sector_id: string
  sector_code: string
  sector_heading: string
  sector_sort: number
}

export interface SectorGroup<T> {
  sector_id: string
  sector_heading: string
  departments: Array<DepartmentGroup<T>>
}

/**
 * The rows banded by sector and then by office, as the AIP form prints them. An
 * office with PPAs in two sectors has a band, and a subtotal, under each.
 */
export function groupBySector<T extends SectorFields & DepartmentFields & MoneyFields>(
  rows: T[],
): Array<SectorGroup<T>> {
  const sectors = new Map<string, T[]>()
  for (const row of rows) {
    const list = sectors.get(row.sector_id)
    if (list) list.push(row)
    else sectors.set(row.sector_id, [row])
  }
  return [...sectors.values()]
    .sort(([a], [b]) =>
      a!.sector_sort - b!.sector_sort || a!.sector_code.localeCompare(b!.sector_code))
    .map((list) => ({
      sector_id: list[0]!.sector_id,
      sector_heading: list[0]!.sector_heading,
      departments: groupByDepartment(list),
    }))
}

/**
 * An office's obligation rate, on the same terms as one row's own: obligated
 * over allotted, rounded to two places, and NULL where nothing has been
 * released rather than 0%.
 *
 * v_ppa_financials states it that way per row (0004_views.sql) and monitoring
 * shows a dash for it, so a subtotal stating it any other way would not be the
 * same measure sitting under a column of them.
 */
export function obligationRate(totals: { allotted: number; obligated: number }): string | null {
  if (totals.allotted <= 0) return null
  return `${((totals.obligated / totals.allotted) * 100).toFixed(2)}%`
}
