// Client-safe mirrors of the database's authorization rules.
//
// These decide what the UI OFFERS. They are not the enforcement — every rule
// here is enforced again by RLS and by the workflow RPCs, and the database is
// what actually says no. Keeping them in one file means the button and the
// policy can be read side by side.

import type { AipStatus, PeriodStatus, ProcurementType, ReviewStatus, UserRole } from '@/types/tracks'

export const PLANNING_ROLES: UserRole[] = ['planning_staff', 'planning_admin']
export const DEPARTMENT_ROLES: UserRole[] = ['dept_encoder', 'dept_head']

export const ROLE_LABELS: Record<UserRole, string> = {
  dept_encoder: 'Department Encoder',
  dept_head: 'Department Head',
  planning_staff: 'City Planning Sector Officer',
  planning_admin: 'City Planning Administrator',
  budget: 'Budget Office',
  accounting: 'Accounting Office',
  bac_secretariat: 'BAC Secretariat',
  viewer: 'Viewer',
}

export function isPlanning(role: UserRole | null, isSuperAdmin = false): boolean {
  return isSuperAdmin || (role !== null && PLANNING_ROLES.includes(role))
}

export function isDepartmentUser(role: UserRole | null): boolean {
  return role !== null && DEPARTMENT_ROLES.includes(role)
}

export interface EditContext {
  role: UserRole | null
  isSuperAdmin: boolean
  /** The viewer's own profile, for deciding what they authored. */
  profileId: string | null
  /** The viewer's own department, if any. */
  departmentId: string | null
  aipStatus: AipStatus
  aipDepartmentId: string
  periodStatus: PeriodStatus
}

/**
 * Who is looking, independent of any one document.
 *
 * The consolidated view spans every office's submission at once, so the lock
 * cannot be asked once per screen there: each row carries its own AIP status
 * and its own office. `contextForRow` pairs the viewer with the row's document
 * so `canEditPpa` answers the same question it answers on a submission screen.
 */
export interface Viewer {
  role: UserRole | null
  isSuperAdmin: boolean
  profileId: string | null
  departmentId: string | null
}

/** The document facts the lock turns on, as a row of v_ppa_rows carries them. */
export interface RowDocument {
  aip_status: AipStatus
  /** The AIP's office. On `ppas` it is the same column, denormalised. */
  department_id: string
  period_status: PeriodStatus
}

export function contextForRow(viewer: Viewer, row: RowDocument): EditContext {
  return {
    role: viewer.role,
    isSuperAdmin: viewer.isSuperAdmin,
    profileId: viewer.profileId,
    departmentId: viewer.departmentId,
    aipStatus: row.aip_status,
    aipDepartmentId: row.department_id,
    periodStatus: row.period_status,
  }
}

/** Editing is open only while the programme is still in the building. */
const EDITABLE_PERIODS: PeriodStatus[] = ['open', 'consolidating']

/** Which of the two readings applies at this AIP's status. */
export function reviewStage(aipStatus: AipStatus): 'department' | 'planning' {
  return aipStatus === 'draft' ? 'department' : 'planning'
}

/** What the lock needs to know about one row. */
export interface RowLock {
  isReturned: boolean
  reviewStatus: ReviewStatus | null
  /** Author, or null on a row that predates authorship being recorded. */
  createdBy: string | null
  /** False while the encoder has not submitted it to the department head. */
  submittedToHead: boolean
}

/** The four things the lock turns on, read off a row of v_ppa_rows. */
export function lockOf(row: {
  is_returned: boolean
  review_status: ReviewStatus | null
  created_by: string | null
  submitted_to_head_at: string | null
}): RowLock {
  return {
    isReturned: row.is_returned,
    reviewStatus: row.review_status,
    createdBy: row.created_by,
    submittedToHead: row.submitted_to_head_at !== null,
  }
}

/**
 * Mirrors tracks.owns_row(). An encoder answers for their own lines; the head
 * answers for the office's whole submission, so nothing in it is closed to
 * them. A row with no author on record belongs to no one and stays open, which
 * is what keeps everything written before this rule reachable.
 */
export function ownsRow(ctx: EditContext, createdBy: string | null): boolean {
  if (ctx.role === 'dept_head') return true
  if (createdBy === null) return true
  return createdBy === ctx.profileId
}

/**
 * Mirrors tracks.holds_row(). In a draft a row is in one pair of hands: the
 * encoder's until they submit it and again once it is returned, the head's once
 * it is submitted. Past the draft the question no longer arises.
 */
export function holdsRow(ctx: EditContext, row: RowLock): boolean {
  if (ctx.aipStatus !== 'draft') return true
  if (ctx.role === 'dept_encoder') return !row.submittedToHead || row.reviewStatus === 'returned'
  return row.submittedToHead
}

/** Mirrors tracks.take_back_ppas(), for one row: submitted, and not decided on. */
export function canTakeBack(
  ctx: EditContext, row: RowLock & { isHeading: boolean },
): boolean {
  return ctx.role === 'dept_encoder' && canModifyStructure(ctx)
    && ownsRow(ctx, row.createdBy) && row.submittedToHead
    && (row.isHeading || (row.reviewStatus ?? 'pending') === 'pending')
}

/**
 * Mirrors tracks.can_edit_ppa(). The submission lock in one function:
 * a returned item reopens; the two hundred rows beside it do not.
 */
export function canEditPpa(ctx: EditContext, row: RowLock): boolean {
  if (!EDITABLE_PERIODS.includes(ctx.periodStatus)) return false
  if (isPlanning(ctx.role, ctx.isSuperAdmin)) return true
  if (!isDepartmentUser(ctx.role)) return false
  if (ctx.departmentId !== ctx.aipDepartmentId) return false
  if (!ownsRow(ctx, row.createdBy) || !holdsRow(ctx, row)) return false
  // A row the head has passed is frozen: an approval that can be altered
  // underneath is a signature on a blank page.
  if (row.reviewStatus === 'approved') return false
  if (ctx.aipStatus === 'draft') return true
  return ctx.aipStatus === 'returned' && row.isReturned
}

/** Mirrors the ppas_delete policy, which also turns on who wrote the row. */
export function canDeleteRow(ctx: EditContext, row: RowLock): boolean {
  if (!canModifyStructure(ctx)) return false
  if (isPlanning(ctx.role, ctx.isSuperAdmin)) return true
  if (!ownsRow(ctx, row.createdBy) || !holdsRow(ctx, row)) return false
  return row.reviewStatus !== 'approved'
}

/** Mirrors tracks.can_modify_aip_structure(): adding or removing a row. */
/**
 * Mirrors ppas_read (0040): how much of a document's rows this viewer reads.
 * Not the enforcement, which is RLS: it decides what the screen says about the
 * rows it was not given.
 *
 *   'all'     the document is not a draft, so everyone provisioned reads it
 *   'office'  the head of the office, in its draft: every row submitted to them
 *   'own'     anyone else working as the office, in its draft: the rows they
 *             wrote, and the rows with no author on record
 *   'none'    anyone else, in a draft: no row at all
 */
export type DraftReading = 'all' | 'office' | 'own' | 'none'

export function draftReading(ctx: EditContext): DraftReading {
  if (ctx.aipStatus !== 'draft') return 'all'
  if (!isDepartmentUser(ctx.role) || ctx.departmentId !== ctx.aipDepartmentId) return 'none'
  return ctx.role === 'dept_head' ? 'office' : 'own'
}

export function canModifyStructure(ctx: EditContext): boolean {
  if (!EDITABLE_PERIODS.includes(ctx.periodStatus)) return false
  if (isPlanning(ctx.role, ctx.isSuperAdmin)) return true
  return (
    isDepartmentUser(ctx.role) &&
    ctx.departmentId === ctx.aipDepartmentId &&
    ctx.aipStatus === 'draft'
  )
}

/**
 * Only the department head submits, and only once they have read every line.
 * The head signs for the rows, not for the folder.
 */
export function canSubmit(
  ctx: EditContext, openReturns: number, unapprovedRows = 0, withEncoders = 0,
): boolean {
  return (
    ctx.role === 'dept_head' &&
    withEncoders === 0 &&
    ctx.departmentId === ctx.aipDepartmentId &&
    ['draft', 'returned'].includes(ctx.aipStatus) &&
    openReturns === 0 &&
    unapprovedRows === 0 &&
    EDITABLE_PERIODS.includes(ctx.periodStatus)
  )
}

/**
 * Mirrors tracks.review_ppa(). Who reads a row follows from where the AIP has
 * got to, not from who is asking: the head reads their own office's draft, the
 * City Planning Sector Officer reads it once it has been sent in.
 */
export function canReviewPpa(ctx: EditContext): boolean {
  if (!EDITABLE_PERIODS.includes(ctx.periodStatus)) return false
  if (reviewStage(ctx.aipStatus) === 'department') {
    return ctx.role === 'dept_head' && ctx.departmentId === ctx.aipDepartmentId
  }
  return isPlanning(ctx.role, ctx.isSuperAdmin) && ctx.aipStatus !== 'accepted'
}

/**
 * Deciding is one thing; being told is another. Whoever the decision lands on
 * has to be able to read it — an encoder whose row the head sent back learns
 * that from this column and nowhere else, and the remarks come with it. So the
 * column is shown to everyone in the AIP's own office whatever their role, and
 * to whoever is doing the reading. It is on screen only and never printed.
 */
export function canSeeReviewColumn(ctx: EditContext): boolean {
  return canReviewPpa(ctx) || ctx.departmentId === ctx.aipDepartmentId
}

/**
 * Mirrors tracks.accept_aip(). Accepting is City Planning's signature on the
 * lines, the way submitting is the head's — so it is refused while a row is
 * unread, and refused for the same reason at both ends: after acceptance the
 * rows are frozen and no further decision can be recorded on them.
 */
export function canAccept(
  ctx: EditContext, openReturns: number, unapprovedRows = 0,
): boolean {
  return isPlanning(ctx.role, ctx.isSuperAdmin) &&
    ctx.aipStatus === 'submitted' && openReturns === 0 && unapprovedRows === 0
}

/**
 * Mirrors tracks.reopen_aip(). City Planning's escape hatch — "they sent in the
 * wrong file", or a submission accepted before anyone read it. It puts the AIP
 * back to `draft`, so the office owns it again and has to submit it a second
 * time; the reviews already recorded stay recorded, and the reason is written
 * to the audit log.
 *
 * Narrower than the RPC in one way, on purpose: the RPC has no period check, but
 * once the programme has gone to the LDC `can_edit_ppa` refuses every edit, so
 * reopening there would hand the office a draft it cannot touch.
 */
export function canReopen(ctx: EditContext): boolean {
  return isPlanning(ctx.role, ctx.isSuperAdmin) &&
    ctx.aipStatus !== 'draft' &&
    EDITABLE_PERIODS.includes(ctx.periodStatus)
}

/**
 * The document's timeline is for the head who signs it and for City Planning, who
 * receive it. Placement rather than secrecy: the logs behind it are read by everyone
 * provisioned, so `aipTimeline` asks this and no policy does.
 */
export function canViewTimeline(
  ctx: Pick<EditContext, 'role' | 'isSuperAdmin' | 'departmentId' | 'aipDepartmentId'>,
): boolean {
  return isPlanning(ctx.role, ctx.isSuperAdmin)
    || (ctx.role === 'dept_head' && ctx.departmentId === ctx.aipDepartmentId)
}

/**
 * Mirrors tracks.finalize_aip_period(). The administrator's one signature over
 * the whole consolidated programme — and it is refused while anything in it is
 * still being argued about.
 */
export function canFinalizePeriod(
  role: UserRole | null,
  isSuperAdmin: boolean,
  periodStatus: PeriodStatus,
): boolean {
  return (isSuperAdmin || role === 'planning_admin')
    && EDITABLE_PERIODS.includes(periodStatus)
}

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: 'Not yet checked',
  approved: 'Approved',
  returned: 'For revision',
}

export const AIP_STATUS_LABELS: Record<AipStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  returned: 'Returned for correction',
  accepted: 'Accepted',
}

/**
 * Mirrors tracks.set_period_status(). Moving the programme along the paper
 * trail — to the LDC, the Mayor, the Council — is the administrator's, at any
 * status: it records where the printed folder actually is, and paper comes back
 * as well as goes out.
 */
export function canSetPeriodStatus(
  role: UserRole | null, isSuperAdmin: boolean,
): boolean {
  return isSuperAdmin || role === 'planning_admin'
}

/** The paper trail in order, for the control that moves the period along it. */
export const PERIOD_STATUS_ORDER: PeriodStatus[] = [
  'open', 'consolidating', 'for_ldc', 'for_mayor', 'for_council', 'approved', 'closed',
]

export const PERIOD_STATUS_LABELS: Record<PeriodStatus, string> = {
  open: 'Open for submissions',
  consolidating: 'Consolidating',
  for_ldc: 'With the LDC',
  for_mayor: "With the Mayor's Office",
  for_council: 'With the City Council',
  approved: 'Approved',
  closed: 'Closed',
}

// ---------------------------------------------------------------------------
// Project Procurement Management Plan
// ---------------------------------------------------------------------------
//
// The workflow functions compare current_role_name() directly, so a super
// administrator who holds no such role is refused on every head and BAC action
// and these return false for them. Enactment and opening use require_role(),
// which passes a super administrator, and so do canOpenPpmp and
// canRecordEnactment. Line editing goes through has_role() and the office being
// worked as: a super administrator with an office passes, one without does not.

export type PpmpPlanStatus = 'draft' | 'submitted' | 'returned' | 'issued'

export const PPMP_STATUS_LABELS: Record<PpmpPlanStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted to BAC',
  returned: 'Returned for correction',
  issued: 'Issued',
}

export const PPMP_TYPE_LABELS: Record<ProcurementType, string> = {
  goods: 'Goods',
  goods_gss: 'Goods (General Support Services)',
  infrastructure: 'Infrastructure',
  consulting: 'Consulting Services',
}

export interface PpmpContext {
  role: UserRole | null
  isSuperAdmin: boolean
  profileId: string | null
  /** The office being worked as. */
  departmentId: string | null
  plan: { status: PpmpPlanStatus; departmentId: string }
  aipStatus: AipStatus
  periodStatus: PeriodStatus
}

/** What the line guard needs from one line of v_ppmp_rows. */
export interface PpmpLineLock {
  dept_status: ReviewStatus
  bac_status: ReviewStatus
  created_by: string | null
}

const periodOpen = (ctx: PpmpContext) => ctx.periodStatus !== 'closed'
const inOffice = (ctx: PpmpContext) =>
  ctx.departmentId !== null && ctx.departmentId === ctx.plan.departmentId
/** Compared directly, as the workflow functions do: no super administrator pass. */
const isHead = (ctx: PpmpContext) => ctx.role === 'dept_head' && inOffice(ctx)

/** Mirrors tracks.can_edit_ppmp_item(). */
export function canEditPpmpItem(ctx: PpmpContext, row: PpmpLineLock): boolean {
  if (!periodOpen(ctx) || ctx.aipStatus !== 'accepted') return false
  if (!(ctx.isSuperAdmin || (ctx.role !== null && DEPARTMENT_ROLES.includes(ctx.role)))) return false
  if (!inOffice(ctx)) return false
  const owns = ctx.isSuperAdmin || ctx.role === 'dept_head'
    || row.created_by === null || row.created_by === ctx.profileId
  if (!owns || row.dept_status === 'approved') return false
  return ctx.plan.status === 'draft'
    || (ctx.plan.status === 'returned' && row.bac_status === 'returned')
}

/** Mirrors tracks.can_modify_ppmp_structure(): adding a line. Removing one is judged by can_edit_ppmp_item(). */
export function canAddPpmpItem(ctx: PpmpContext): boolean {
  return periodOpen(ctx) && ctx.aipStatus === 'accepted' && inOffice(ctx) &&
    (ctx.isSuperAdmin || (ctx.role !== null && DEPARTMENT_ROLES.includes(ctx.role))) &&
    ctx.plan.status === 'draft'
}

/** Mirrors tracks.review_ppmp_item(): the stage follows from the plan's status. */
export function canReviewPpmpItem(ctx: PpmpContext, row: PpmpLineLock): boolean {
  if (!periodOpen(ctx)) return false
  switch (ctx.plan.status) {
    case 'draft': return isHead(ctx)
    case 'returned': return isHead(ctx) && row.bac_status === 'returned'
    case 'submitted': return ctx.role === 'bac_secretariat'
    default: return false
  }
}

/** Mirrors tracks.withdraw_ppmp_item_approval(). */
export function canWithdrawPpmpApproval(ctx: PpmpContext, row: PpmpLineLock): boolean {
  if (!isHead(ctx) || !periodOpen(ctx) || row.dept_status !== 'approved') return false
  return ctx.plan.status === 'draft'
    || (ctx.plan.status === 'returned' && row.bac_status === 'returned')
}

/** Mirrors tracks.submit_ppmp(). Whether every line is read is the database's to say. */
export function canSubmitPpmp(ctx: PpmpContext): boolean {
  return isHead(ctx) && periodOpen(ctx) && ctx.aipStatus === 'accepted' &&
    (ctx.plan.status === 'draft' || ctx.plan.status === 'returned')
}

/** Mirrors tracks.recall_ppmp(). */
export function canRecallPpmp(ctx: PpmpContext): boolean {
  return isHead(ctx) && periodOpen(ctx) &&
    (ctx.plan.status === 'submitted' || ctx.plan.status === 'returned')
}

/** Mirrors tracks.start_ppmp_update(). */
export function canStartPpmpUpdate(ctx: PpmpContext): boolean {
  return isHead(ctx) && periodOpen(ctx) && ctx.plan.status === 'issued'
}

/** Mirrors tracks.return_ppmp() and issue_ppmp(): the BAC acts on a submitted plan. */
export function canBacAct(ctx: PpmpContext): boolean {
  return ctx.role === 'bac_secretariat' && periodOpen(ctx) && ctx.plan.status === 'submitted'
}

/** Mirrors open_ppmp() and open_ppmps_for_period(): require_role passes a super administrator. */
export function canOpenPpmp(role: UserRole | null, isSuperAdmin: boolean): boolean {
  return isSuperAdmin || role === 'planning_admin'
}

/** Mirrors the enactment functions: require_role(['budget', 'planning_admin']). */
export function canRecordEnactment(role: UserRole | null, isSuperAdmin: boolean): boolean {
  return isSuperAdmin || role === 'budget' || role === 'planning_admin'
}

/**
 * Why nothing can be allotted to a PPA yet, or null when it can. Mirrors
 * tracks.allotments_require_approval: the year approved (or closed since) AND the
 * PPA's own document accepted.
 */
export function allotmentBlockedReason(
  periodStatus: PeriodStatus, aipStatus: AipStatus,
): string | null {
  if (periodStatus !== 'approved' && periodStatus !== 'closed') {
    return 'This year\u2019s AIP is not approved yet. Allotments open once it is.'
  }
  if (aipStatus !== 'accepted') {
    return 'City Planning has not accepted this PPA\u2019s document yet, so nothing can be allotted to it.'
  }
  return null
}
