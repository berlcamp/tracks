// Server-side reads for the AIP screens.
//
// Every query goes through the RLS-bound client, so what comes back is already
// what the caller is allowed to see. Totals are read from the views and never
// re-summed here.

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { readAllPages } from './pages'
import { executionPeriodOf } from '@/lib/aip/periods'
import { inWorksheetOrder } from '@/lib/aip/document-order'
import { nameSectors } from '@/lib/aip/history'
import type { TimelineLog, TimelineReview, TimelineSource } from '@/lib/aip/timeline'
import type {
  Aip, AipPeriod, AipSectorTotals, AipTotals, Department, PeriodTotals, PpaProfile, PpaProfileComponent,
  PpaRowView, PpaRevision, Sector, SectorTotals, StatutoryFund, StatutoryFundTotals,
} from '@/types/tracks'

/**
 * Every programme year the reader may see, latest first.
 *
 * Cached for one request: the shell, the picker and the page all ask which years
 * there are, and the questions below are answered from this one read.
 */
export const getPeriods = cache(async (): Promise<AipPeriod[]> => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('aip_periods').select('*').order('year', { ascending: false })
  return (data ?? []) as AipPeriod[]
})

/** Every active office, in the order the form prints them. */
export async function listActiveDepartments(): Promise<Department[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('departments').select('*').eq('active', true).order('sort_order').order('code')
  return (data ?? []) as Department[]
}

/** The sectors a PPA may belong to, in the order the form prints them. */
export const getSectors = cache(async (): Promise<Sector[]> => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('sectors').select('*').order('sort_order').order('code')
  return (data ?? []) as Sector[]
})

export async function getCurrentPeriod(): Promise<AipPeriod | null> {
  return (await getPeriods())[0] ?? null
}

/**
 * The year being carried out, for the execution and procurement screens: the
 * one asked for, or the latest approved or closed year. See executionPeriodOf.
 */
export async function resolveExecutionPeriod(periodId?: string): Promise<AipPeriod | null> {
  return executionPeriodOf(await getPeriods(), periodId)
}

/**
 * The period a screen is showing: the one asked for, or the latest.
 *
 * A year in the URL that does not exist falls back to the current programme
 * rather than an error page — a stale bookmark from a period somebody deleted
 * should land on this year's work, not on a dead end.
 */
export async function resolvePeriod(periodId?: string): Promise<AipPeriod | null> {
  const periods = await getPeriods()
  return periods.find((p) => p.id === periodId) ?? periods[0] ?? null
}

export interface AipListRow extends AipTotals {
  period_year: number
  open_returns: number
  /** The document's figures split by the sector of its PPAs, in sector order. */
  sectors: AipSectorTotals[]
}

/** The submissions table: one row per department AIP, with its rollup. */
export async function listAips(periodId: string): Promise<AipListRow[]> {
  const supabase = await createClient()

  const [{ data: totals }, { data: period }, returns, sectorTotals] = await Promise.all([
    supabase.from('v_aip_totals').select('*').eq('period_id', periodId),
    supabase.from('aip_periods').select('year').eq('id', periodId).maybeSingle<{ year: number }>(),
    readAllPages<{ aip_id: string }>((from, to) => supabase
      .from('v_ppa_rows').select('aip_id').eq('period_id', periodId).eq('is_returned', true)
      .order('id').range(from, to)
      .returns<{ aip_id: string }[]>()),
    readAllPages<AipSectorTotals>((from, to) => supabase
      .from('v_aip_sector_totals').select('*').eq('period_id', periodId)
      .order('sector_sort').order('sector_code').order('aip_id').range(from, to)
      .returns<AipSectorTotals[]>()),
  ])

  const sectorsOf = new Map<string, AipSectorTotals[]>()
  for (const row of sectorTotals) {
    const list = sectorsOf.get(row.aip_id)
    if (list) list.push(row)
    else sectorsOf.set(row.aip_id, [row])
  }

  const openReturns = new Map<string, number>()
  for (const row of returns) {
    openReturns.set(row.aip_id, (openReturns.get(row.aip_id) ?? 0) + 1)
  }

  return ((totals ?? []) as AipTotals[])
    .map((t) => ({
      ...t,
      period_year: period?.year ?? 0,
      open_returns: openReturns.get(t.aip_id) ?? 0,
      sectors: sectorsOf.get(t.aip_id) ?? [],
    }))
    .sort((a, b) =>
      a.department_sort - b.department_sort ||
      (a.supplemental_no ?? 0) - (b.supplemental_no ?? 0))
}

export interface AipDetail {
  aip: Aip
  /** "20% CDF" when this document is a statutory filing, else null. */
  fundLabel: string | null
  period: AipPeriod
  department: Department
  rows: PpaRowView[]
  totals: AipTotals | null
  /**
   * The department's other submissions OF THIS DOCUMENT for the period: the
   * annual one and any supplementals. A supplemental only ever ADDS PPAs — it
   * never amends the annual AIP's rows — so the two are read side by side
   * rather than merged.
   *
   * Scoped to the same fund. The switcher states a combined figure, and a
   * combined figure spanning the annual programme and the 20% CDF would be a
   * total no office ever approved — the two are separate documents precisely
   * so that they are never added together.
   */
  siblings: AipTotals[]
}

export async function getAipDetail(aipId: string): Promise<AipDetail | null> {
  const supabase = await createClient()

  // The rows need nothing but the id, and they are the slow read, so they set off
  // first. A failure in them is for the Promise.all below: an id that names no AIP
  // is "not found", whatever the rows made of it.
  const rowsRead = readAllPages<PpaRowView>((from, to) => supabase
    .from('v_ppa_rows').select('*').eq('aip_id', aipId)
    .order('id').range(from, to)
    .returns<PpaRowView[]>())
  rowsRead.catch(() => {})

  const { data: aip } = await supabase
    .from('aips').select('*').eq('id', aipId).maybeSingle<Aip>()
  if (!aip) return null

  const [
    { data: period }, { data: department }, rows,
    { data: totals }, { data: siblings },
  ] = await Promise.all([
    supabase.from('aip_periods').select('*').eq('id', aip.period_id).maybeSingle<AipPeriod>(),
    supabase.from('departments').select('*').eq('id', aip.department_id).maybeSingle<Department>(),
    rowsRead,
    supabase.from('v_aip_totals').select('*').eq('aip_id', aipId).maybeSingle<AipTotals>(),
    supabase.from('v_aip_totals').select('*')
      .eq('period_id', aip.period_id).eq('department_id', aip.department_id),
  ])

  if (!period || !department) return null

  return {
    aip,
    // Read from the aips row rather than the first PPA, so a statutory document
    // with nothing in it yet still knows which fund it is — which is exactly
    // when the first row needs its column (7) filled in.
    fundLabel: (totals as AipTotals | null)?.fund_label ?? null,
    period,
    department,
    rows: inWorksheetOrder(rows),
    totals: totals ?? null,
    siblings: sortSubmissions(
      ((siblings ?? []) as AipTotals[])
        .filter((s) => (s.fund_id ?? null) === (aip.fund_id ?? null))),
  }
}

/** Rows a department head is still waiting for: whose, and how many. */
export interface NotSubmitted {
  author_name: string | null
  row_count: number
  /** Nobody is left to submit these, so the head may bring them in. */
  can_bring_in: boolean
}

/** Empty to anybody but the head of the AIP's office. Throws, so that a failure
 *  is never read as "every encoder has submitted". */
export async function listNotSubmitted(aipId: string): Promise<NotSubmitted[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ppas_not_submitted', { p_aip_id: aipId })
  if (error) throw new Error(error.message)
  return (data ?? []) as NotSubmitted[]
}

/** City Planning's last return of a whole AIP to its office: who, when and why. */
export interface AipReturn {
  returned_by: string | null
  returned_at: string
  reason: string
}

/**
 * Asked for a draft only, where it is why the office has the document again. The audit
 * log is where reopen_aip() keeps the reason, and everyone provisioned may read it.
 */
export async function getLastReturnToOffice(aipId: string): Promise<AipReturn | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('audit_logs')
    .select('created_at, new_values, author:profiles(full_name)')
    .eq('entity_type', 'aip').eq('entity_id', aipId).eq('action', 'AIP_REOPENED')
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1)
    .maybeSingle<{
      created_at: string
      new_values: { reason?: string } | null
      author: { full_name: string } | null
    }>()
  if (error) throw new Error(error.message)
  return data && {
    returned_by: data.author?.full_name ?? null,
    returned_at: data.created_at,
    reason: data.new_values?.reason ?? '',
  }
}

export interface AipTimelineRecord extends TimelineSource {
  department_id: string
  status: Aip['status']
}

interface Named { full_name: string }

/**
 * Everything on record about one document's movement. Decisions are found through their
 * rows, so they follow `ppas_read`: a draft's are only for whoever reads the draft.
 */
export async function getAipTimeline(aipId: string): Promise<AipTimelineRecord | null> {
  const supabase = await createClient()
  const { data: aip, error } = await supabase
    .from('aips')
    .select('department_id, period_id, status, kind, fund_id, created_at, submitted_at, accepted_at, '
      + 'creator:profiles!aips_created_by_fkey(full_name), '
      + 'submitter:profiles!aips_submitted_by_fkey(full_name), '
      + 'accepter:profiles!aips_accepted_by_fkey(full_name)')
    .eq('id', aipId)
    .maybeSingle<Pick<Aip, 'department_id' | 'period_id' | 'status' | 'kind' | 'fund_id'
      | 'submitted_at' | 'accepted_at'> & {
      created_at: string
      creator: Named | null
      submitter: Named | null
      accepter: Named | null
    }>()
  if (error) throw new Error(error.message)
  if (!aip) return null

  const logsOf = async (entity: 'aip' | 'aip_period', id: string): Promise<TimelineLog[]> => {
    const logs = await readAllPages((from, to) => supabase
      .from('audit_logs').select('action, created_at, new_values, author:profiles(full_name)')
      .eq('entity_type', entity).eq('entity_id', id)
      .order('id').range(from, to)
      .returns<{
        action: string
        created_at: string
        new_values: TimelineLog['values']
        author: Named | null
      }[]>())
    return logs.map((log) => ({
      action: log.action, at: log.created_at, by: log.author?.full_name ?? null, values: log.new_values,
    }))
  }

  const [logs, periodLogs, reviews] = await Promise.all([
    logsOf('aip', aipId),
    logsOf('aip_period', aip.period_id),
    readAllPages((from, to) => supabase
      .from('ppa_reviews')
      .select('ppa_id, stage, decision, remarks, reviewed_at, author:profiles(full_name), ppa:ppas!inner(aip_id)')
      .eq('ppa.aip_id', aipId)
      .order('id').range(from, to)
      .returns<(Omit<TimelineReview, 'at' | 'by'> & { reviewed_at: string; author: Named | null })[]>()),
  ])

  return {
    department_id: aip.department_id,
    status: aip.status,
    aip: {
      kind: aip.kind,
      fund_id: aip.fund_id,
      created_at: aip.created_at,
      created_by: aip.creator?.full_name ?? null,
      submitted_at: aip.submitted_at,
      submitted_by: aip.submitter?.full_name ?? null,
      accepted_at: aip.accepted_at,
      accepted_by: aip.accepter?.full_name ?? null,
    },
    logs,
    periodLogs,
    reviews: reviews.map(({ ppa_id, stage, decision, remarks, reviewed_at, author }) => ({
      ppa_id, stage, decision, remarks, at: reviewed_at, by: author?.full_name ?? null,
    })),
  }
}

/** Annual first, then supplementals in the order they were filed. */
export function sortSubmissions(rows: AipTotals[]): AipTotals[] {
  return [...rows].sort((a, b) =>
    (a.kind === b.kind ? 0 : a.kind === 'annual' ? -1 : 1) ||
    (a.supplemental_no ?? 0) - (b.supplemental_no ?? 0))
}

export interface ConsolidatedView {
  period: AipPeriod
  rows: PpaRowView[]
  departmentTotals: AipTotals[]
  sectorTotals: SectorTotals[]
  periodTotals: PeriodTotals | null
}

/**
 * Which document is being consolidated.
 *
 * `fundId: null` is the annual investment programme itself — the thing the AIP
 * form prints. A fund id selects that statutory programme instead, and the two
 * are never mixed: a statutory document is `kind = 'annual'` as well, so
 * filtering on kind alone would fold the 20% CDF into the GRAND TOTAL.
 */
export interface ConsolidatedTarget {
  kind: 'annual' | 'supplemental'
  fundId: string | null
}

export async function getConsolidated(
  periodId: string,
  target: ConsolidatedTarget = { kind: 'annual', fundId: null },
): Promise<ConsolidatedView | null> {
  const supabase = await createClient()

  const { kind, fundId } = target

  const deptQuery = supabase.from('v_aip_totals').select('*')
    .eq('period_id', periodId).eq('kind', kind)
  const sectorQuery = supabase.from('v_sector_totals').select('*')
    .eq('period_id', periodId).eq('kind', kind)
  const periodQuery = supabase.from('v_period_totals').select('*')
    .eq('period_id', periodId).eq('kind', kind)

  const [
    { data: period }, rows, { data: departmentTotals }, { data: sectorTotals },
    { data: periodTotals },
  ] =
    await Promise.all([
      supabase.from('aip_periods').select('*').eq('id', periodId).maybeSingle<AipPeriod>(),
      // A builder keeps what it is given, so each page starts a new one.
      readAllPages<PpaRowView>((from, to) => {
        const query = supabase.from('v_ppa_rows').select('*')
          .eq('period_id', periodId).eq('aip_kind', kind)
        return (fundId ? query.eq('fund_id', fundId) : query.is('fund_id', null))
          .order('id').range(from, to)
          .returns<PpaRowView[]>()
      }),
      fundId ? deptQuery.eq('fund_id', fundId) : deptQuery.is('fund_id', null),
      fundId ? sectorQuery.eq('fund_id', fundId) : sectorQuery.is('fund_id', null),
      (fundId ? periodQuery.eq('fund_id', fundId) : periodQuery.is('fund_id', null))
        .maybeSingle<PeriodTotals>(),
    ])
  if (!period) return null

  return {
    period,
    rows: inWorksheetOrder(rows),
    departmentTotals: (departmentTotals ?? []) as AipTotals[],
    sectorTotals: (sectorTotals ?? []) as SectorTotals[],
    periodTotals: periodTotals ?? null,
  }
}

/**
 * Every PPA of a period with its City Planning status, across every document, which
 * is what the finalise panel counts. A list cut short here would read as fewer rows
 * outstanding than there are.
 */
export async function listPlanningReviewRows(
  periodId: string,
): Promise<{ planning_status: string; fund_id: string | null }[]> {
  const supabase = await createClient()
  type Row = { planning_status: string; fund_id: string | null }
  return readAllPages<Row>((from, to) => supabase
    .from('v_ppa_rows').select('planning_status, fund_id')
    .eq('period_id', periodId).eq('row_kind', 'ppa')
    .order('id').range(from, to)
    .returns<Row[]>())
}

/**
 * Every change ever made to one row of the programme, newest first.
 *
 * Read through the RLS-bound client like everything else here: `v_ppa_revisions`
 * is security_invoker, so `ppa_revisions_read` still judges it and this
 * function grants nobody anything. The trail is append-only in the database —
 * there is no UPDATE policy and no DELETE policy on `ppa_revisions`, for
 * anyone — so what comes back is what happened.
 */
export async function getRowHistory(ppaId: string): Promise<PpaRevision[]> {
  const supabase = await createClient()
  const [{ data }, sectors] = await Promise.all([
    supabase
      .from('v_ppa_revisions').select('*')
      .eq('ppa_id', ppaId)
      .order('changed_at', { ascending: false })
      .order('id', { ascending: false }),
    getSectors(),
  ])
  return nameSectors((data ?? []) as PpaRevision[], sectors)
}

const PROFILE_ROW_COLUMNS = 'id, aip_id, period_year, department_name, ref_code, description, '
  + 'implementing_office, amount_total, category, profile_gaps, item_no, sort_order'
const PROFILE_TEXT_COLUMNS = 'id, profile_alignment, profile_outcomes, profile_beneficiaries, '
  + 'profile_objectives, profile_purok, profile_barangay, profile_justification, profile_readiness'

type ProfileRowView = Pick<PpaRowView,
  'id' | 'aip_id' | 'period_year' | 'department_name' | 'ref_code' | 'description'
  | 'implementing_office' | 'amount_total' | 'category' | 'profile_gaps' | 'item_no'
  | 'sort_order'>
interface ProfileText {
  id: string
  profile_alignment: string | null
  profile_outcomes: string | null
  profile_beneficiaries: string | null
  profile_objectives: string | null
  profile_purok: string | null
  profile_barangay: string | null
  profile_justification: string | null
  profile_readiness: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Join a row's view figures, its profile text and its components into one
 * profile. The gaps come from the view — "complete" is decided in SQL once.
 */
async function assembleProfiles(rows: ProfileRowView[]): Promise<PpaProfile[]> {
  if (rows.length === 0) return []
  const supabase = await createClient()
  const ids = rows.map((row) => row.id)

  type Totals = NonNullable<PpaProfile['totals']> & { ppa_id: string }
  const [texts, components, totals] = await Promise.all([
    readAllPages<ProfileText>((from, to) => supabase
      .from('ppas').select(PROFILE_TEXT_COLUMNS).in('id', ids)
      .order('id').range(from, to)
      .returns<ProfileText[]>()),
    readAllPages<PpaProfileComponent & { ppa_id: string; sort_order: number }>((from, to) =>
      supabase
        .from('ppa_profile_components')
        .select('id, ppa_id, sort_order, component, amount_year1, amount_year2, amount_year3, amount_total')
        .in('ppa_id', ids)
        .order('ppa_id').order('sort_order').order('id').range(from, to)
        .returns<(PpaProfileComponent & { ppa_id: string; sort_order: number })[]>()),
    readAllPages<Totals>((from, to) => supabase
      .from('v_ppa_profile_totals').select('*').in('ppa_id', ids)
      .order('ppa_id').range(from, to)
      .returns<Totals[]>()),
  ])
  const totalsOf = new Map(totals.map(({ ppa_id, ...t }) => [ppa_id, t]))

  const textOf = new Map(texts.map((t) => [t.id, t]))
  const componentsOf = new Map<string, PpaProfileComponent[]>()
  for (const c of components) {
    const list = componentsOf.get(c.ppa_id) ?? []
    list.push({
      id: c.id, component: c.component, amount_year1: c.amount_year1,
      amount_year2: c.amount_year2, amount_year3: c.amount_year3, amount_total: c.amount_total,
    })
    componentsOf.set(c.ppa_id, list)
  }

  return rows.map((row) => {
    const text = textOf.get(row.id)
    return {
      ppa_id: row.id,
      aip_id: row.aip_id,
      period_year: row.period_year,
      department_name: row.department_name,
      ref_code: row.ref_code,
      description: row.description,
      implementing_office: row.implementing_office,
      amount_total: row.amount_total,
      category: row.category,
      alignment: text?.profile_alignment ?? null,
      outcomes: text?.profile_outcomes ?? null,
      beneficiaries: text?.profile_beneficiaries ?? null,
      objectives: text?.profile_objectives ?? null,
      purok: text?.profile_purok ?? null,
      barangay: text?.profile_barangay ?? null,
      justification: text?.profile_justification ?? null,
      readiness: text?.profile_readiness ?? null,
      components: componentsOf.get(row.id) ?? [],
      totals: totalsOf.get(row.id) ?? null,
      gaps: row.profile_gaps ?? [],
    }
  })
}

/** One row's Project Profile, or null when the row is not on record. */
export async function getPpaProfile(ppaId: string): Promise<PpaProfile | null> {
  if (!UUID.test(ppaId)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('v_ppa_rows').select(PROFILE_ROW_COLUMNS)
    .eq('id', ppaId).eq('row_kind', 'ppa')
    .maybeSingle<ProfileRowView>()
  if (error) throw new Error(error.message)
  if (!data) return null
  const [profile] = await assembleProfiles([data])
  return profile ?? null
}

/**
 * Every Development PPA's profile in one document, in document order — what
 * the print page prints, one to a page. A failed read throws, so a missing
 * profile is never printed as no profile.
 */
export async function getAipProfiles(aipId: string): Promise<PpaProfile[]> {
  if (!UUID.test(aipId)) return []
  const supabase = await createClient()
  const rows = await readAllPages<ProfileRowView>((from, to) => supabase
    .from('v_ppa_rows').select(PROFILE_ROW_COLUMNS)
    .eq('aip_id', aipId).eq('row_kind', 'ppa').eq('category', 'development')
    .order('item_no').order('id').range(from, to)
    .returns<ProfileRowView[]>())
  return assembleProfiles(rows)
}
