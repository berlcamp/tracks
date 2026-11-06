// Server-side reads for the PPMP screens.
//
// Every query goes through the RLS-bound client. Totals, limits and remaining
// amounts are columns of v_ppmp_totals and v_ppmp_ppa_standing and are never
// added up here; quantities and pesos are passed on as the database sent them.

import { createClient } from '@/lib/supabase/server'
import { readAllPages } from './pages'
import type {
  BudgetEnactment, EnactablePpa, PpaBudgetAdjustment, Ppmp, PpmpItemRevision, PpmpPpaStanding, PpmpRow, PpmpStatus,
  PpmpPeriodTotals, PpmpTotals, PpmpVersion, ProcurementMode,
} from '@/types/tracks'

export interface PpmpTotalsFilter {
  departmentId?: string
  kind?: 'annual' | 'supplemental'
  fundId?: string | null
  status?: PpmpStatus
}

/**
 * One row per plan of a period. `fundId: null` is the annual programme and
 * `undefined` is no filter on the fund at all, so the two are told apart.
 */
export async function listPpmpTotals(
  periodId: string, opts: PpmpTotalsFilter = {},
): Promise<PpmpTotals[]> {
  const supabase = await createClient()
  let query = supabase.from('v_ppmp_totals').select('*').eq('period_id', periodId)
  if (opts.departmentId) query = query.eq('department_id', opts.departmentId)
  if (opts.kind) query = query.eq('kind', opts.kind)
  if (opts.fundId === null) query = query.is('fund_id', null)
  else if (opts.fundId) query = query.eq('fund_id', opts.fundId)
  if (opts.status) query = query.eq('status', opts.status)
  const { data, error } = await query
  // Dropped, a failed read reaches every screen as "this year has no plans".
  if (error) throw new Error(error.message)
  return (data ?? []) as PpmpTotals[]
}

/**
 * How many of these documents already have a plan, or null when that could not be
 * read. The Consolidated AIP asks this for one button, and a failed PPMP read must not
 * take the office's main AIP screen down with it.
 */
export async function countOpenedPlans(
  periodId: string, filter: PpmpTotalsFilter, aipIds: string[],
): Promise<number | null> {
  if (aipIds.length === 0) return 0
  try {
    const opened = new Set((await listPpmpTotals(periodId, filter)).map((p) => p.aip_id))
    return aipIds.filter((id) => opened.has(id)).length
  } catch (error) {
    console.error('Could not read which plans are open', error)
    return null
  }
}

/**
 * Office subtotals and the city figure of one document, as the view states
 * them. `fundId: null` is the annual programme: the document is the triple
 * (period, kind, fund), and none of the three is ever left open.
 */
export async function listPeriodPpmpTotals(
  periodId: string, kind: 'annual' | 'supplemental', fundId: string | null,
): Promise<PpmpPeriodTotals[]> {
  const supabase = await createClient()
  let query = supabase.from('v_ppmp_period_totals').select('*')
    .eq('period_id', periodId).eq('kind', kind)
  query = fundId ? query.eq('fund_id', fundId) : query.is('fund_id', null)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (data ?? []) as PpmpPeriodTotals[]
}

export interface PpmpDetail {
  plan: Ppmp
  totals: PpmpTotals | null
  standing: PpmpPpaStanding[]
  rows: PpmpRow[]
  versions: Pick<PpmpVersion, 'id' | 'version_no' | 'stage' | 'issued_at'>[]
}

/** A plan with its lines, per-PPA standing and issued versions; null when RLS shows none. */
export async function getPpmpDetail(id: string): Promise<PpmpDetail | null> {
  const supabase = await createClient()
  const { data: plan, error } = await supabase
    .from('ppmps').select('*').eq('id', id).maybeSingle<Ppmp>()
  // An id that is not a uuid names no plan. Anything else is a read that failed.
  if (error && error.code !== '22P02') throw new Error(error.message)
  if (!plan) return null

  const [totals, standing, rows, versions] = await Promise.all([
    supabase.from('v_ppmp_totals').select('*').eq('ppmp_id', id).maybeSingle<PpmpTotals>(),
    // sort_order can repeat, so ppa_id settles the order a page boundary depends on.
    readAllPages<PpmpPpaStanding>((from, to) => supabase
      .from('v_ppmp_ppa_standing').select('*').eq('ppmp_id', id)
      .order('ppa_sort_order').order('ppa_id').range(from, to)
      .returns<PpmpPpaStanding[]>()),
    readAllPages<PpmpRow>((from, to) => supabase
      .from('v_ppmp_rows').select('*').eq('ppmp_id', id)
      .order('line_no').range(from, to)
      .returns<PpmpRow[]>()),
    supabase.from('ppmp_versions').select('id, version_no, stage, issued_at')
      .eq('ppmp_id', id).order('version_no', { ascending: false }),
  ])

  // A plan read without its lines is a screen with nothing to act on, and an export
  // of nothing: neither may pass for a plan that has none.
  const failed = [totals.error, versions.error].find(Boolean)
  if (failed) throw new Error(failed.message)

  return {
    plan,
    totals: totals.data,
    standing,
    rows,
    versions: (versions.data ?? []) as PpmpDetail['versions'],
  }
}

/** One issued version, as it was printed. */
export async function getPpmpVersion(
  id: string, versionNo: number,
): Promise<PpmpVersion | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ppmp_versions').select('*').eq('ppmp_id', id).eq('version_no', versionNo)
    .maybeSingle<PpmpVersion>()
  // Every issued plan prints through here, so a failed read dropped would tell the
  // office an issued plan has nothing to export.
  if (error && error.code !== '22P02') throw new Error(error.message)
  return data
}

/** One line's trail, newest first. Read on open, not with the grid: most are never asked for. */
export async function getPpmpItemHistory(itemId: string): Promise<PpmpItemRevision[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ppmp_item_revisions').select('*, changer:profiles(full_name)')
    .eq('item_id', itemId)
    .order('changed_at', { ascending: false })
    .order('id', { ascending: false })
  // A failed read must not reach the panel as an empty trail, which reads as "nothing
  // has ever happened to this line".
  if (error) throw new Error(error.message)
  type Row = PpmpItemRevision & { changer: { full_name: string | null } | null }
  return ((data ?? []) as unknown as Row[]).map(({ changer, ...revision }) => ({
    ...revision,
    changed_by_name: changer?.full_name ?? null,
  }))
}

/** Active modes by default; the settings screen asks for every one. */
export async function listProcurementModes(
  opts: { includeInactive?: boolean } = {},
): Promise<ProcurementMode[]> {
  const supabase = await createClient()
  let query = supabase.from('procurement_modes').select('*').order('sort_order')
  if (!opts.includeInactive) query = query.eq('active', true)
  const { data } = await query
  return (data ?? []) as ProcurementMode[]
}

export async function listEnactments(periodId: string): Promise<BudgetEnactment[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('budget_enactments').select('*').eq('period_id', periodId)
    .order('enacted_on', { ascending: false })
  return (data ?? []) as BudgetEnactment[]
}

export interface EnactmentPlan extends PpmpTotals {
  /** The ordinance this plan is linked to, if any. */
  enactment_id: string | null
}

/** Every plan of the period with the ordinance it is linked to, for the linking screen. */
export async function listEnactmentPlans(periodId: string): Promise<EnactmentPlan[]> {
  const totals = await listPpmpTotals(periodId)
  if (totals.length === 0) return []
  const supabase = await createClient()
  const { data } = await supabase
    .from('ppmps').select('id, enactment_id').in('id', totals.map((t) => t.ppmp_id))
  const linked = new Map(
    ((data ?? []) as { id: string; enactment_id: string | null }[])
      .map((p) => [p.id, p.enactment_id]))
  return totals.map((t) => ({ ...t, enactment_id: linked.get(t.ppmp_id) ?? null }))
}

/** The period's approved PPAs with their AIP limit and the limit an ordinance last gave them. */
export async function listEnactablePpas(periodId: string): Promise<EnactablePpa[]> {
  const supabase = await createClient()
  return readAllPages<EnactablePpa>((from, to) => supabase
    .from('v_enactable_ppas').select('*').eq('period_id', periodId)
    // sort_order repeats across an office's documents, so ppa_id settles the order
    // a page boundary depends on.
    .order('department_sort').order('sort_order').order('ppa_id')
    .range(from, to)
    .returns<EnactablePpa[]>())
}

/** What one ordinance set, newest first. */
export async function listAdjustments(enactmentId: string): Promise<PpaBudgetAdjustment[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('ppa_budget_adjustments').select('*').eq('enactment_id', enactmentId)
    .order('recorded_at', { ascending: false })
  return (data ?? []) as PpaBudgetAdjustment[]
}
