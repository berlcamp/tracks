// Domain types for the `tracks` schema.
//
// Hand-written rather than generated: the generated file is regenerated from a
// running database and churns on every migration, and these are the shapes the
// UI actually consumes. Run `npm run types:gen` to refresh the generated
// companion when you need exhaustive column coverage.

export type UserRole =
  | 'dept_encoder'
  | 'dept_head'
  | 'planning_staff'
  | 'planning_admin'
  | 'budget'
  | 'accounting'
  | 'bac_secretariat'
  | 'viewer'

export type AipStatus = 'draft' | 'submitted' | 'returned' | 'accepted'

export type PeriodStatus =
  | 'open' | 'consolidating' | 'for_ldc' | 'for_mayor' | 'for_council'
  | 'approved' | 'closed'

export interface Profile {
  id: string
  auth_user_id: string | null
  email: string
  full_name: string
  avatar_url: string | null
  global_role: 'super_admin' | 'user'
  active: boolean
}

export interface Sector {
  id: string
  code: string
  name: string
  sheet_name: string
  heading: string
  summary_label: string
  sort_order: number
  active: boolean
}

/** An office has no sector: each PPA states its own (0037). */
export interface Department {
  id: string
  code: string
  name: string
  display_name: string
  code_number: number | null
  sort_order: number
  active: boolean
}

export interface AipPeriod {
  id: string
  year: number
  title: string
  draft_label: string | null
  nta_amount: number | null
  status: PeriodStatus
}

/** The single row of tracks.lgu_settings. */
export interface LguSettings {
  id: boolean
  lgu_name: string
  lgu_type: string
  province: string | null
  region: string | null
  logo_url: string | null
  /** Settings → Demo. Nothing reads it to decide anything. */
  demo_mode: boolean
}

export interface Aip {
  id: string
  period_id: string
  department_id: string
  kind: 'annual' | 'supplemental'
  supplemental_no: number | null
  status: AipStatus
  submitted_at: string | null
  accepted_at: string | null
  /** Null on the annual investment programme; set on a statutory filing. */
  fund_id: string | null
}

/** Column C is a caption row, not a container: 'header' rows carry a
 *  description and nothing else. */
export type PpaRowKind = 'ppa' | 'header'

/**
 * What kind of PPA a row is — not its expense classes. A Development PPA can
 * carry MOOE and CO alike; it is the one that needs a Project Profile.
 */
export type PpaCategory = 'ps' | 'mooe' | 'development'

/** Where a row has got to with whoever is reading it now. */
export type ReviewStatus = 'pending' | 'approved' | 'returned'
export type ReviewDecision = 'approved' | 'returned'
export type ReviewStage = 'department' | 'planning'

/** A row of tracks.v_ppa_rows. */
export interface PpaRowView {
  id: string
  aip_id: string
  period_id: string
  period_year: number
  aip_kind: 'annual' | 'supplemental'
  supplemental_no: number | null
  aip_status: AipStatus
  period_status: PeriodStatus
  department_id: string
  department_code: string
  department_name: string
  department_sort: number
  /** The PPA's own sector. Null on a heading as the view returns it; the reads in
   *  lib/data/aip.ts give a heading the sector of the rows it captions. */
  sector_id: string | null
  sector_code: string | null
  sector_heading: string | null
  sector_sheet_name: string | null
  sector_sort: number | null
  row_kind: PpaRowKind
  /** null on a header — a caption takes no number and consumes none. */
  item_no: number | null
  ref_code: string | null
  description: string
  implementing_office: string | null
  start_date: string | null
  end_date: string | null
  expected_output: string | null
  funding_source: string | null
  amount_ps: number
  amount_mooe: number
  amount_fe: number
  amount_co: number
  amount_total: number
  cca_amount: number | null
  ccm_amount: number | null
  cc_typology_code: string | null
  continues_ppa_id: string | null
  sort_order: number
  /** The department head's reading, kept beside City Planning's. */
  dept_status: ReviewStatus | null
  dept_remarks: string | null
  planning_status: ReviewStatus | null
  planning_remarks: string | null
  /** Whichever of the two applies at the AIP's current status. */
  review_status: ReviewStatus | null
  review_remarks: string | null
  /** Who wrote this row. Null on anything that predates authorship. */
  created_by: string | null
  author_name: string | null
  /** When it went to the department head; null while its encoder still holds it. */
  submitted_to_head_at: string | null
  open_return_id: string | null
  open_return_reason: string | null
  open_return_at: string | null
  is_returned: boolean
  /** Null on the annual investment programme itself. */
  fund_id: string | null
  fund_code: string | null
  fund_label: string | null
  /** Null on a heading, and on rows encoded before the category existed. */
  category: PpaCategory | null
  /**
   * The parts of a Development PPA's Project Profile still empty, in the form's
   * own words. Empty for every other row — tracks.ppa_profile_gaps.
   */
  profile_gaps: string[]
  /** Stamped by trigger on every write, which is how two readings of a row are ordered. */
  updated_at: string
}

/** What saving an edit hands back: the row's own columns, as the database stored them. */
export type SavedPpa = Pick<PpaRowView,
  | 'id' | 'ref_code' | 'description' | 'implementing_office' | 'start_date' | 'end_date'
  | 'expected_output' | 'funding_source' | 'amount_ps' | 'amount_mooe' | 'amount_fe'
  | 'amount_co' | 'amount_total' | 'category' | 'sector_id' | 'profile_gaps' | 'updated_at'>

/** A Development PPA's Project Profile, as the dialog and the print page read it. */
export interface PpaProfile {
  ppa_id: string
  aip_id: string
  period_year: number
  department_name: string
  ref_code: string | null
  /** The Project Title: column (2), the row's own description. */
  description: string
  implementing_office: string | null
  amount_total: number
  category: PpaCategory | null
  alignment: string | null
  outcomes: string | null
  beneficiaries: string | null
  objectives: string | null
  purok: string | null
  barangay: string | null
  justification: string | null
  readiness: string | null
  components: PpaProfileComponent[]
  /** The components' Total row, from tracks.v_ppa_profile_totals. Null with none. */
  totals: { amount_year1: number; amount_year2: number; amount_year3: number; amount_total: number } | null
  gaps: string[]
}

/** One line of "Project Components and Investment Requirement". */
export interface PpaProfileComponent {
  id: string
  component: string
  amount_year1: number
  amount_year2: number
  amount_year3: number
  amount_total: number
}

/**
 * A row of tracks.v_ppa_revisions — one change to one PPA row.
 *
 * Written by trigger on every insert, update and delete of `tracks.ppas`, so
 * nothing that touches a row of the programme can miss it. `changed_role` is
 * the capacity the change was made in, stamped at the moment of the write:
 * null on anything recorded before 0018, and on anything the service role did.
 */
export interface PpaRevision {
  id: number
  ppa_id: string
  aip_id: string
  action: 'create' | 'update' | 'delete'
  changed_fields: string[]
  old_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  changed_by: string | null
  changed_by_name: string | null
  changed_role: UserRole | null
  changed_at: string
  row_kind: PpaRowKind | null
  department_id: string | null
  department_name: string | null
}

/** A row of tracks.v_aip_totals. */
export interface AipTotals {
  aip_id: string
  period_id: string
  department_id: string
  kind: 'annual' | 'supplemental'
  supplemental_no: number | null
  status: AipStatus
  department_code: string
  department_name: string
  code_number: number | null
  department_sort: number
  ppa_count: number
  total_ps: number
  total_mooe: number
  total_fe: number
  total_co: number
  total_amount: number
  /** Null on the annual investment programme itself. */
  fund_id: string | null
  fund_code: string | null
  fund_label: string | null
}

/** A row of tracks.v_aip_sector_totals: one document's PPAs in one sector. */
export interface AipSectorTotals {
  aip_id: string
  sector_id: string
  sector_code: string
  sector_name: string
  sector_sort: number
  ppa_count: number
  total_ps: number
  total_mooe: number
  total_fe: number
  total_co: number
  total_amount: number
}

export interface SectorTotals {
  period_id: string
  sector_id: string
  sector_code: string
  sector_summary_label: string
  sector_sort: number
  kind: 'annual' | 'supplemental'
  fund_id: string | null
  total_ps: number
  total_mooe: number
  total_fe: number
  total_co: number
  total_amount: number
}

export interface PeriodTotals {
  period_id: string
  kind: 'annual' | 'supplemental'
  fund_id: string | null
  total_ps: number
  total_mooe: number
  total_fe: number
  total_co: number
  total_amount: number
}

// ---------------------------------------------------------------------------
// Statutory funds — the 20% CDF, 5% CDRRMF, 5% GAD and 1% LCPC.
//
// Reference data, so a fifth mandated fund is an admin screen rather than a
// migration. A department's filing against one is an ordinary AIP document
// carrying `fund_id`; `kind` still says only whether it is an addition.
// ---------------------------------------------------------------------------

export interface StatutoryFund {
  id: string
  code: string
  name: string
  /** What the buttons and chips say: "20% CDF". */
  short_label: string
  /** The worksheet tab the export writes. */
  sheet_name: string
  /** 20.00, not 0.20 — the way the statute writes it. */
  percentage: number
  sort_order: number
  active: boolean
}

/** A fund with the departments allowed to file it. */
export interface StatutoryFundWithDepartments extends StatutoryFund {
  department_ids: string[]
}

/**
 * A row of tracks.v_statutory_fund_totals — programmed against the ceiling.
 *
 * `base_amount` null means the planning administrator has not stated the year's
 * base yet, so `ceiling_amount` is null too. That is a different answer from a
 * ceiling of zero and the screen shows a dash for it.
 */
export interface StatutoryFundTotals {
  fund_id: string
  fund_code: string
  fund_name: string
  fund_label: string
  sheet_name: string
  percentage: number
  sort_order: number
  active: boolean
  period_id: string
  period_year: number
  base_amount: number | null
  ceiling_amount: number | null
  programmed_amount: number
  remaining_amount: number | null
  document_count: number
}

// ---------------------------------------------------------------------------
// Project Procurement Management Plan
// ---------------------------------------------------------------------------
//
// Quantities and pesos arrive from PostgREST as numbers or strings depending on
// the column and are only ever formatted, never summed: every total is a column
// of a view.

export type PpmpStatus = 'draft' | 'submitted' | 'returned' | 'issued'
export type PpmpStage = 'indicative' | 'final'
export type ProcurementType = 'goods' | 'goods_gss' | 'infrastructure' | 'consulting'
export type PpmpReviewDecision = 'approved' | 'returned'
export type PpmpReviewStage = 'department' | 'bac'

/** A row of tracks.ppmps. */
export interface Ppmp {
  id: string
  aip_id: string
  status: PpmpStatus
  stage: PpmpStage | null
  version_no: number
  enactment_id: string | null
  opened_at: string
  opened_by: string | null
  submitted_at: string | null
  submitted_by: string | null
  issued_at: string | null
  issued_by: string | null
  created_at: string
  updated_at: string
}

/** A row of tracks.v_ppmp_rows: one procurement line, ready to render. */
export interface PpmpRow {
  id: string
  ppmp_id: string
  aip_id: string
  ppa_id: string
  department_id: string
  description: string
  procurement_type: ProcurementType
  by_administration: boolean
  lot_label: string | null
  quantity: string | number
  unit: string
  size_spec: string | null
  mode_id: string | null
  pre_procurement_conference: boolean | null
  procurement_start: string | null
  procurement_end: string | null
  delivery_start: string | null
  delivery_end: string | null
  source_of_funds: string | null
  unit_cost: string | number
  amount: string | number
  supporting_documents: string[]
  market_scoping_attached: boolean
  remarks: string | null
  changed_in_version: number | null
  sort_order: number
  created_by: string | null
  created_at: string
  updated_at: string
  line_no: number
  ppa_ref_code: string | null
  ppa_description: string
  ppa_sort_order: number
  mode_name: string | null
  author_name: string | null
  dept_status: ReviewStatus
  bac_status: ReviewStatus
  dept_remarks: string | null
  bac_remarks: string | null
  plan_status: PpmpStatus
  plan_stage: PpmpStage | null
  aip_status: AipStatus
  period_status: PeriodStatus
}

/** A row of tracks.v_ppmp_ppa_standing: a PPA's limit against its lines. */
export interface PpmpPpaStanding {
  ppmp_id: string
  aip_id: string
  ppa_id: string
  ref_code: string | null
  description: string
  ppa_sort_order: number
  limit_amount: string | number
  limit_source: 'aip' | 'enacted'
  programmed: string | number
  remaining: string | number
  over_limit: boolean
  line_count: number
}

/** A row of tracks.v_ppmp_totals: one per plan. */
export interface PpmpTotals {
  ppmp_id: string
  aip_id: string
  period_id: string
  department_id: string
  kind: 'annual' | 'supplemental'
  fund_id: string | null
  status: PpmpStatus
  stage: PpmpStage | null
  version_no: number
  total: string | number
  line_count: number
  dept_pending: number
  dept_approved: number
  bac_pending: number
  bac_approved: number
  bac_returned: number
  over_limit_count: number
}

/** One row of v_ppmp_period_totals: an office's figure, or the city's when is_city. */
export interface PpmpPeriodTotals {
  period_id: string
  kind: 'annual' | 'supplemental'
  fund_id: string | null
  department_id: string | null
  is_city: boolean
  total: string | number
  line_count: number
  plan_count: number
}

export interface ProcurementMode {
  id: string
  name: string
  active: boolean
  sort_order: number
}

/** A row of tracks.v_enactable_ppas: a PPA City Planning passed, with the limit each source gives it. */
export interface EnactablePpa {
  ppa_id: string
  period_id: string
  aip_id: string
  department_id: string
  department_name: string
  department_sort: number
  ref_code: string | null
  description: string
  sort_order: number
  aip_limit: string | number
  /** Null when no ordinance has set a limit on it. */
  current_limit: string | number | null
  current_ordinance_no: string | null
}

export interface PpaBudgetAdjustment {
  id: string
  enactment_id: string
  ppa_id: string
  enacted_limit: string | number
  reason: string
  recorded_by: string | null
  recorded_at: string
}

export interface BudgetEnactment {
  id: string
  period_id: string
  ordinance_no: string
  enacted_on: string
  remarks: string | null
  recorded_by: string | null
  recorded_at: string
}

/**
 * A row of tracks.ppmp_item_revisions with the changer's name read beside it. The
 * name is null if the account has since been removed; the entry stands without it.
 */
export interface PpmpItemRevision {
  id: number
  item_id: string
  ppmp_id: string
  action: 'create' | 'update' | 'delete'
  changed_fields: string[]
  old_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  changed_by: string | null
  changed_by_name: string | null
  changed_role: UserRole | null
  changed_at: string
}

/** An issued plan, frozen as values. `snapshot.rows` are the lines as printed. */
export interface PpmpVersion {
  id: string
  ppmp_id: string
  version_no: number
  stage: PpmpStage
  issued_at: string
  issued_by: string | null
  snapshot: {
    fiscal_year: number
    department: string
    stage: PpmpStage
    version_no: number
    total: string
    rows: Record<string, unknown>[]
  }
}
