'use client'

import { useMemo, useState, useTransition } from 'react'
import { Download, FileText, Send, CheckCircle2, RotateCcw, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AipGrid, type RowPlacement } from './aip-grid'
import { ReopenDialog } from './reopen-dialog'
import { ReviewDialog } from './review-dialog'
import { HeadHandover } from './head-handover'
import { SubmissionSwitcher } from './submission-switcher'
import { PpaDialog } from './ppa-dialog'
import { ProfileDialog } from './profile-dialog'
import { RowHistoryDialog } from './row-history'
import { useSavedRows } from './use-saved-rows'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { acceptAip, resolveReturn, submitAip, takeBackPpas } from '@/app/actions/aip'
import { deletePpa } from '@/app/actions/ppa'
import { approvePpas } from '@/app/actions/review'
import { useLoadingWhile } from '@/components/layout/loading-bar'
import { moneyTotal } from '@/lib/format'
import {
  AIP_STATUS_LABELS, canAccept, canDeleteRow, canEditPpa, canModifyStructure,
  canReopen, canReviewPpa, canSeeReviewColumn, canSubmit, canTakeBack, draftReading, lockOf, reviewStage,
  type EditContext,
} from '@/lib/auth/permissions'
import { routes } from '@/lib/routes'
import type { NotSubmitted } from '@/lib/data/aip'
import type {
  Aip, AipPeriod, AipTotals, Department, PpaRowView, ReviewDecision, Sector,
} from '@/types/tracks'

/**
 * The single-AIP screen: grid plus the workflow buttons that apply to it.
 *
 * Every button here is mirrored by a database rule. The UI hides what a user
 * cannot do; the database is what actually refuses.
 */
export function AipWorkspace({
  aip, period, department, rows: pageRows, siblings, sectors, initialSectorId, ctx, fundLabel,
  notSubmitted,
}: {
  aip: Aip
  period: AipPeriod
  department: Department
  rows: PpaRowView[]
  siblings: AipTotals[]
  sectors: Sector[]
  /** The sector Submissions was filtered by, so the grid opens on it. */
  initialSectorId?: string
  ctx: EditContext
  /** What the encoders still hold, for the head. Empty to everyone else. */
  notSubmitted: NotSubmitted[]
  /** "20% CDF" when this document is a statutory filing, else null. */
  fundLabel?: string | null
}) {
  const [savedRows, showSaved] = useSavedRows(pageRows, sectors)
  // Rows just approved together read so at once. This holds for the page they were
  // approved on; the one that follows carries the decisions itself.
  const [justApproved, setJustApproved] =
    useState<{ page: PpaRowView[]; ids: ReadonlySet<string> } | null>(null)
  const approvedHere = justApproved?.page === pageRows ? justApproved.ids : null
  useLoadingWhile(approvedHere !== null)
  const rows = useMemo(() => (approvedHere === null ? savedRows : savedRows.map((row) =>
    (approvedHere.has(row.id)
      ? {
          ...row, dept_status: 'approved' as const, dept_remarks: null,
          review_status: 'approved' as const, review_remarks: null,
        }
      : row))), [savedRows, approvedHere])
  const [approving, setApproving] = useState<PpaRowView[]>([])
  const [approveOpen, setApproveOpen] = useState(false)
  const [editing, setEditing] = useState<PpaRowView | null>(null)
  const [anchor, setAnchor] = useState<PpaRowView | null>(null)
  const [placement, setPlacement] = useState<RowPlacement>('end')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState<PpaRowView | null>(null)
  const [reviewing, setReviewing] = useState<PpaRowView | null>(null)
  const [decision, setDecision] = useState<ReviewDecision>('approved')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [acceptOpen, setAcceptOpen] = useState(false)
  const [history, setHistory] = useState<PpaRowView | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [profile, setProfile] = useState<{ id: string; canEdit: boolean } | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const openReturns = rows.filter((row) => row.is_returned).length
  const programmeRows = rows.filter((row) => row.row_kind === 'ppa')
    .sort((a, b) => Number(a.item_no) - Number(b.item_no))
  const unread = programmeRows.filter((row) => row.review_status !== 'approved').length
  const ppaCount = `${programmeRows.length} PPA${programmeRows.length === 1 ? '' : 's'}`
  const stage = reviewStage(aip.status)
  const reading = draftReading(ctx)
  // City Planning may still insert into a draft as far as the database goes, but
  // a row added to a document it cannot read would vanish from its own screen.
  const mayAdd = canModifyStructure(ctx) && reading !== 'none'
  const mayReview = canReviewPpa(ctx)
  const withEncoders = notSubmitted.reduce((n, held) => n + held.row_count, 0)
  const maySubmit = canSubmit(ctx, openReturns, unread, withEncoders)
  const mayTakeBack = (row: PpaRowView) =>
    canTakeBack(ctx, { ...lockOf(row), isHeading: row.row_kind === 'header' })
  const mayAccept = canAccept(ctx, openReturns, unread)
  const mayReopen = canReopen(ctx)
  const developmentRows = programmeRows.filter((row) => row.category === 'development')
  const incompleteProfiles = developmentRows.filter((row) => row.profile_gaps.length > 0)

  const openProfile = (row: PpaRowView) => {
    setProfile({ id: row.id, canEdit: canEditPpa(ctx, lockOf(row)) })
    setProfileOpen(true)
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="page-bar flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {department.display_name}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>CY {period.year}</span>
            <span aria-hidden>·</span>
            <span>
              {fundLabel
                ? (aip.kind === 'supplemental'
                    ? `${fundLabel} — Supplemental No. ${aip.supplemental_no}`
                    : fundLabel)
                : aip.kind === 'supplemental'
                  ? `Supplemental AIP No. ${aip.supplemental_no}`
                  : 'Annual Investment Program'}
            </span>
            <Badge variant={badgeVariant(aip.status)}>{AIP_STATUS_LABELS[aip.status]}</Badge>
            {openReturns > 0 ? (
              <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">
                {openReturns} item{openReturns === 1 ? '' : 's'} returned
              </Badge>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {developmentRows.length > 0 ? (
            <Button variant="outline" asChild>
              <a href={routes.aipProfiles(aip.id)} target="_blank" rel="noreferrer">
                <FileText className="size-4" /> Print project profiles
              </a>
            </Button>
          ) : null}

          <Button variant="outline" asChild>
            <a href={routes.aipExport(aip.id)}>
              <Download className="size-4" /> Export to Excel
            </a>
          </Button>

          {maySubmit ? (
            <Button
              disabled={pending || rows.length === 0}
              onClick={() => setSubmitOpen(true)}
            >
              <Send className="size-4" /> Submit to Planning Office
            </Button>
          ) : null}

          {mayReopen ? (
            <Button variant="outline" disabled={pending} onClick={() => setReopenOpen(true)}>
              <RotateCcw className="size-4" /> Reopen
            </Button>
          ) : null}

          {mayAccept ? (
            <Button
              disabled={pending}
              onClick={() => setAcceptOpen(true)}
            >
              <CheckCircle2 className="size-4" /> Accept
            </Button>
          ) : null}
        </div>
      </div>

      {programmeRows.length > 0 && (mayReview || ctx.role === 'dept_head') ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm">
          <span className="font-medium">
            {programmeRows.length - unread} of {programmeRows.length} row
            {programmeRows.length === 1 ? '' : 's'} approved
          </span>
          <span className="text-muted-foreground">
            {stage === 'department'
              ? '— the head reads every line before this AIP is sent in'
              : '— the City Planning Sector Officer is reading these'}
          </span>
          {(unread > 0 || withEncoders > 0) && ctx.role === 'dept_head' && stage === 'department' ? (
            <span className="ml-auto text-muted-foreground">
              {unread > 0 ? 'Submitting opens once nothing is left waiting.'
                : 'Submitting opens once your encoders have sent in all their rows.'}
            </span>
          ) : null}
          {unread > 0 && mayReview && stage === 'planning' ? (
            <span className="ml-auto text-muted-foreground">
              Accepting opens once every row has been read.
            </span>
          ) : null}
        </div>
      ) : null}

      {incompleteProfiles.length > 0 && (mayAdd || mayReview || ctx.role === 'dept_head') ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="font-medium">
            {incompleteProfiles.length} Development PPA
            {incompleteProfiles.length === 1 ? ' has an' : 's have'} incomplete Project
            Profile{incompleteProfiles.length === 1 ? '' : 's'}:{' '}
            item no. {incompleteProfiles.map((row) => row.item_no).join(', ')}.
          </p>
          <p className="mt-1 text-muted-foreground">
            A Development PPA cannot be approved, and this AIP cannot be submitted, until
            its profile is complete. Open it from the row&apos;s menu.
          </p>
        </div>
      ) : null}

      {reading === 'own' || reading === 'office' || reading === 'none' ? (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
          <p className="font-medium">
            {reading === 'none'
              ? `${department.code} has not submitted this document yet.`
              : reading === 'own'
                ? 'You see only the rows you encoded.'
                : 'This draft is private to your office.'}
          </p>
          <p className="mt-1 text-muted-foreground">
            {reading === 'none'
              ? 'A draft is private to the office that is writing it. Its rows appear here once the department head submits it.'
              : reading === 'own'
                ? 'Item numbers and totals count only those, plus any with no author on record. Your department head sees a row once you submit it to them, and City Planning once the head submits the AIP.'
                : 'You see a row once its encoder submits it to you. City Planning sees the AIP once you submit it.'}
          </p>
        </div>
      ) : null}

      <HeadHandover
        aipId={aip.id} rows={rows} ctx={ctx} notSubmitted={notSubmitted}
        canTakeBack={mayTakeBack}
      />

      <SubmissionSwitcher submissions={siblings} currentAipId={aip.id} />

      {aip.status === 'returned' && openReturns > 0 ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="font-medium">
            City Planning returned {openReturns} item{openReturns === 1 ? '' : 's'}.
          </p>
          <p className="mt-1 text-muted-foreground">
            Only those rows can be edited. Correct each one, mark it resolved, then submit
            again.
          </p>
        </div>
      ) : null}

      {rows.filter((row) => row.is_returned).map((row) => (
        <div key={row.id}
             className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm">
          <div>
            <p className="font-medium">Item {row.item_no} — {row.description}</p>
            <p className="mt-0.5 text-muted-foreground">{row.open_return_reason}</p>
          </div>
          {canEditPpa(ctx, lockOf(row)) ? (
            <Button
              size="sm" variant="outline" disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await resolveReturn(row.id)
                  if (result.ok) toast.success('Marked as corrected.')
                  else toast.error(result.error)
                })}
            >
              <Undo2 className="size-4" /> Mark corrected
            </Button>
          ) : null}
        </div>
      ))}

      <AipGrid
        rows={rows}
        initialSectorId={initialSectorId}
        showDepartmentBands={false}
        canAddRow={mayAdd}
        canReview={mayReview}
        showReviewColumn={canSeeReviewColumn(ctx) || openReturns > 0}
        showAuthorColumn={mayAdd || mayReview}
        canEdit={(row) => canEditPpa(ctx, lockOf(row))}
        canDelete={(row) => canDeleteRow(ctx, lockOf(row))}
        onAdd={(row, where) => {
          setEditing(null); setAnchor(row); setPlacement(where); setDialogOpen(true)
        }}
        onEdit={(row) => { setEditing(row); setAnchor(null); setDialogOpen(true) }}
        onDelete={(row) => setDeleting(row)}
        onReview={(row, next) => {
          setReviewing(row); setDecision(next); setReviewOpen(true)
        }}
        onApproveSelected={mayReview && stage === 'department'
          ? (selected) => { setApproving(selected); setApproveOpen(true) } : undefined}
        canTakeBack={mayTakeBack}
        onTakeBack={(row) => startTransition(async () => {
          const result = await takeBackPpas(aip.id, row.id)
          if (result.ok) toast.success('Taken back. You can edit it again.')
          else toast.error(result.error)
        })}
        onHistory={(row) => { setHistory(row); setHistoryOpen(true) }}
        onProfile={openProfile}
      />

      <ProfileDialog
        ppaId={profile?.id ?? null}
        canEdit={profile?.canEdit ?? false}
        open={profileOpen}
        onOpenChange={setProfileOpen}
      />

      <PpaDialog
        aipId={aip.id}
        sectors={sectors}
        row={editing}
        anchor={anchor}
        placement={placement}
        fundLabel={fundLabel ?? null}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSaved={showSaved}
        onDevelopmentSaved={(id) => {
          // Whoever just saved the row may edit it; if the lock says otherwise
          // the save of the profile is refused with the reason.
          setProfile({ id, canEdit: true }); setProfileOpen(true)
        }}
      />
      <RowHistoryDialog row={history} open={historyOpen} onOpenChange={setHistoryOpen} />

      <ReviewDialog
        row={reviewing}
        decision={decision}
        stage={stage}
        open={reviewOpen}
        onOpenChange={setReviewOpen}
      />

      <ReopenDialog
        aip={aip}
        departmentName={department.display_name}
        open={reopenOpen}
        onOpenChange={setReopenOpen}
      />

      <ConfirmDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        pending={pending}
        title={approving.length === 1
          ? 'Approve the selected PPA?' : `Approve the ${approving.length} selected PPAs?`}
        description={`Item no. ${approving.map((row) => row.item_no).join(', ')}. An approved `
          + 'row cannot be edited until you return it.'}
        action="Approve"
        onConfirm={() => startTransition(async () => {
          const ppaIds = approving.map((row) => row.id)
          const result = await approvePpas({ aipId: aip.id, ppaIds })
          if (result.ok) {
            const { approved, refused, reason } = result.data
            setJustApproved({ page: pageRows, ids: new Set(approved) })
            const done = `${approved.length} PPA${approved.length === 1 ? '' : 's'} approved.`
            if (refused === 0) toast.success(done)
            else toast.error(`${done} ${refused} could not be: ${reason}`)
          } else toast.error(result.error)
          setApproveOpen(false)
        })}
      />

      <ConfirmDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        pending={pending}
        title="Submit this AIP to the City Planning Office?"
        description={`${ppaCount} will be sent. Your office cannot edit or add rows after this `
          + 'unless City Planning returns a row or reopens the AIP.'}
        action="Submit"
        onConfirm={() => startTransition(async () => {
          const result = await submitAip(aip.id)
          if (result.ok) toast.success('Submitted to the City Planning Office.')
          else toast.error(result.error)
          setSubmitOpen(false)
        })}
      />

      <ConfirmDialog
        open={acceptOpen}
        onOpenChange={setAcceptOpen}
        pending={pending}
        title={`Accept the AIP of ${department.display_name}?`}
        description={`${ppaCount} will be accepted into the consolidated AIP, and the office can no `
          + 'longer edit them. To undo this, reopen the AIP.'}
        action="Accept"
        onConfirm={() => startTransition(async () => {
          const result = await acceptAip(aip.id)
          if (result.ok) toast.success('Accepted into the consolidated AIP.')
          else toast.error(result.error)
          setAcceptOpen(false)
        })}
      />

      <AlertDialog open={deleting !== null}
                   onOpenChange={(next) => { if (!next) setDeleting(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleting?.row_kind === 'header'
                ? `Delete the heading “${deleting.description}”?`
                : `Delete item ${deleting?.item_no}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.row_kind === 'header'
                ? 'The rows under it stay exactly where they are — a heading is a '
                  + 'caption, not a container.'
                : `${deleting?.description} · ${moneyTotal(deleting?.amount_total ?? 0)}. `
                  + 'The rows below renumber themselves.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault()
                const target = deleting
                if (!target) return
                startTransition(async () => {
                  const result = await deletePpa(target.id, aip.id)
                  if (result.ok) toast.success('Row deleted.')
                  else toast.error(result.error)
                  setDeleting(null)
                })
              }}
            >
              Delete row
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function ConfirmDialog({
  open, onOpenChange, pending, title, description, action, onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  pending: boolean
  title: string
  description: string
  action: string
  onConfirm: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Not yet</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(event) => {
              event.preventDefault()
              onConfirm()
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function badgeVariant(status: Aip['status']) {
  switch (status) {
    case 'accepted': return 'default' as const
    case 'submitted': return 'secondary' as const
    case 'returned': return 'outline' as const
    default: return 'outline' as const
  }
}
