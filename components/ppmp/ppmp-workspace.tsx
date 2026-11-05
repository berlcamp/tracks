'use client'

import { useMemo, useState, useTransition } from 'react'
import { AlertTriangle, CheckCircle2, CornerUpLeft, Download, FilePlus2, Lock, Send, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  deletePpmpItem, issuePpmp, recallPpmp, returnPpmp, startPpmpUpdate, submitPpmp,
  withdrawPpmpApproval,
} from '@/app/actions/ppmp'
import type { ActionResult } from '@/app/actions/types'
import { STAGE_LABELS } from '@/components/ppmp/ppmp-table'
import {
  AIP_STATUS_LABELS, PPMP_STATUS_LABELS, canBacAct, canRecallPpmp, canStartPpmpUpdate,
  canSubmitPpmp, type PpmpContext,
} from '@/lib/auth/permissions'
import { moneyTotal } from '@/lib/format'
import { routes } from '@/lib/routes'
import { bandByPpa, ppmpUnreadCount, type PpmpBand } from '@/lib/ppmp/model'
import type {
  Ppmp, PpmpPpaStanding, PpmpReviewDecision, PpmpRow, PpmpTotals, PpmpVersion,
  ProcurementMode,
} from '@/types/tracks'
import { PpmpGrid, type LinePlacement } from './ppmp-grid'
import { PpmpItemDialog, type LinePosition } from './ppmp-item-dialog'
import { PpmpItemHistoryDialog } from './ppmp-item-history'
import { PpmpReasonDialog, type ReasonRequest } from './ppmp-reason-dialog'
import { PpmpReviewDialog } from './ppmp-review-dialog'
import { PpmpVersions } from './ppmp-versions'

/** A step that takes no reason, and states what is being signed before it runs. */
interface ConfirmRequest {
  title: string
  description: string
  confirmLabel: string
  successMessage: string
  run: () => Promise<ActionResult>
}

/**
 * The plan's screen: the header says what it is and where it has got to, the grid
 * reads it line by line. Every action is offered by a function in permissions.ts
 * and refused, if it comes to that, by the database, whose sentence is shown.
 */
export function PpmpWorkspace({
  plan, totals, standing, rows, versions, modes, ppaFunding, ctx,
  departmentName, fiscalYear, isDemo, documentLabel,
}: {
  plan: Ppmp
  totals: PpmpTotals | null
  standing: PpmpPpaStanding[]
  rows: PpmpRow[]
  versions: Pick<PpmpVersion, 'id' | 'version_no' | 'stage' | 'issued_at'>[]
  /** Inactive ones included: a line that has one keeps it offered. */
  modes: ProcurementMode[]
  /** Column (7) of each PPA, which the first line under it starts from. */
  ppaFunding: Record<string, string | null>
  ctx: PpmpContext
  departmentName: string
  fiscalYear: number
  isDemo: boolean
  documentLabel: string
}) {
  const [editing, setEditing] = useState<PpmpRow | null>(null)
  const [editingPpa, setEditingPpa] = useState<string | undefined>(undefined)
  const [position, setPosition] = useState<LinePosition | null>(null)
  const [itemOpen, setItemOpen] = useState(false)
  const [reviewing, setReviewing] = useState<PpmpRow | null>(null)
  const [decision, setDecision] = useState<PpmpReviewDecision>('approved')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [history, setHistory] = useState<PpmpRow | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [reason, setReason] = useState<ReasonRequest | null>(null)
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<PpmpRow | null>(null)
  const [pending, startTransition] = useTransition()

  const bands = useMemo(() => bandByPpa(standing, rows), [standing, rows])
  const modeNames = useMemo(
    () => Object.fromEntries(modes.map((mode) => [mode.id, mode.name])), [modes])

  const lineCount = totals?.line_count ?? rows.length
  const total = moneyTotal(totals?.total ?? 0)
  const summary = `${lineCount} line${lineCount === 1 ? '' : 's'} totalling ${total}`
  const deptWaiting = lineCount - (totals?.dept_approved ?? 0)
  const bacUnread = totals ? ppmpUnreadCount(totals) : 0
  const overLimit = standing.filter((s) => s.over_limit)

  // A draft or returned plan is on the enacted basis once an ordinance is linked,
  // since its next submission will be a Final; after that the stamped stage rules.
  const onEnactedBasis = plan.status === 'draft' || plan.status === 'returned'
    ? plan.enactment_id !== null
    : plan.stage === 'final'
  const budgetCaption = onEnactedBasis ? 'Authorized budgetary allocation' : 'Estimated budget'

  const maySubmit = canSubmitPpmp(ctx)
  const mayRecall = canRecallPpmp(ctx)
  const mayUpdate = canStartPpmpUpdate(ctx)
  const bacActs = canBacAct(ctx)

  function openAdd(band: PpmpBand, anchor: PpmpRow | null, placement: LinePlacement) {
    const at = anchor ? band.rows.findIndex((r) => r.id === anchor.id) : -1
    const previous = placement === 'above' ? (band.rows[at - 1] ?? null) : anchor
    const next = placement === 'above' ? anchor
      : placement === 'below' ? (band.rows[at + 1] ?? null)
      : null
    setEditing(null)
    setPosition({
      ppaId: band.standing.ppa_id,
      ppaDescription: band.standing.description,
      ppaFunding: ppaFunding[band.standing.ppa_id] ?? null,
      previous,
      afterId: previous?.id ?? null,
      beforeId: next?.id ?? null,
    })
    setItemOpen(true)
  }

  function askStartUpdate() {
    setReason({
      key: 'update',
      title: `Start update No. ${plan.version_no + 1}?`,
      description: 'The issued version stands as printed. The plan returns to draft under the '
        + 'next number, and its lines keep their approvals.',
      confirmLabel: 'Start update',
      successMessage: 'Update started.',
      run: (text) => startPpmpUpdate(plan.id, text),
    })
  }

  function askSubmit() {
    setConfirmError(null)
    setConfirm({
      title: 'Submit this plan to the BAC?',
      description: `${summary}. The office cannot change it while the BAC Secretariat reads it.`,
      confirmLabel: 'Submit to BAC',
      successMessage: 'Submitted to the BAC Secretariat.',
      run: () => submitPpmp(plan.id),
    })
  }

  function askSendBack() {
    setConfirmError(null)
    setConfirm({
      title: 'Send this plan back to the office?',
      description: `${totals?.bac_returned ?? 0} of ${lineCount} lines stand returned. Only those `
        + 'reopen for the office.',
      confirmLabel: 'Send back',
      successMessage: 'Sent back to the office.',
      run: () => returnPpmp(plan.id),
    })
  }

  function askIssue() {
    setConfirmError(null)
    setConfirm({
      title: `Issue PPMP No. ${plan.version_no}?`,
      description: `${summary}. An issued version never changes.`,
      confirmLabel: 'Issue',
      successMessage: 'Issued.',
      run: () => issuePpmp(plan.id),
    })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{departmentName}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>PPMP · FY {fiscalYear}</span>
            <span aria-hidden>·</span>
            <span>{documentLabel}</span>
            {isDemo ? <Badge variant="outline">DEMO</Badge> : null}
          </p>
          <p aria-label="Where this plan stands" className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">No. {plan.version_no}</span>
            <span>
              {plan.stage ? STAGE_LABELS[plan.stage] : 'Stage set on submission'}
            </span>
            <Badge variant={plan.status === 'issued' ? 'secondary' : 'outline'}>
              {PPMP_STATUS_LABELS[plan.status]}
            </Badge>
            <span className="font-mono font-medium tabular-nums">{total}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lineCount > 0 ? (
            <Button variant="outline" asChild>
              <a href={routes.ppmpExport(plan.id)}>
                <Download className="size-4" /> Export to Excel
              </a>
            </Button>
          ) : null}
          {mayRecall ? (
            <Button variant="outline" disabled={pending} onClick={() => setReason({
              key: 'recall',
              title: 'Recall this plan to draft?',
              description: 'It comes back to the office as a draft. Every decision already '
                + 'recorded stays on its line.',
              confirmLabel: 'Recall plan',
              successMessage: 'Recalled to draft.',
              run: (text) => recallPpmp(plan.id, text),
            })}>
              <CornerUpLeft className="size-4" /> Recall
            </Button>
          ) : null}
          {mayUpdate ? (
            <Button variant="outline" disabled={pending} onClick={askStartUpdate}>
              <FilePlus2 className="size-4" /> Start update
            </Button>
          ) : null}
          {maySubmit ? (
            <Button disabled={pending || lineCount === 0 || deptWaiting > 0} onClick={askSubmit}>
              <Send className="size-4" /> Submit to BAC
            </Button>
          ) : null}
          {bacActs ? (
            <>
              <Button variant="outline" disabled={pending || (totals?.bac_returned ?? 0) === 0}
                      onClick={askSendBack}>
                <Undo2 className="size-4" /> Send back
              </Button>
              <Button disabled={pending || bacUnread > 0} onClick={askIssue}>
                <CheckCircle2 className="size-4" /> Issue
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {ctx.aipStatus !== 'accepted' ? (
        <Notice icon={<Lock className="size-4 shrink-0" />} title="This plan is frozen.">
          The AIP beneath it is {AIP_STATUS_LABELS[ctx.aipStatus].toLowerCase()}, not accepted, so
          no line can be changed and the plan cannot be submitted or issued until City Planning
          accepts it again. Issued versions stand.
        </Notice>
      ) : null}

      {plan.status === 'issued' && plan.stage === 'indicative' && plan.enactment_id ? (
        <Notice title="An appropriation ordinance is linked to this plan."
                action={mayUpdate ? (
                  <Button size="sm" variant="outline" disabled={pending} onClick={askStartUpdate}>
                    Start the update
                  </Button>
                ) : undefined}>
          This version was issued as Indicative. The head starts an update to produce the Final.
        </Notice>
      ) : null}

      {plan.status === 'issued' && overLimit.length > 0 ? (
        <Notice tone="destructive" title="This issued plan now stands over its limit."
                icon={<AlertTriangle className="size-4 shrink-0" />}>
          {overLimit.map((s) => s.description).join('; ')}. The issued version stands as printed;
          the next submission has to resolve it.
        </Notice>
      ) : null}

      {plan.status === 'returned' ? (
        <Notice title={`The BAC returned ${totals?.bac_returned ?? 0} of ${lineCount} lines.`}>
          Only those can be changed. Correct each one, approve it again, then resubmit.
        </Notice>
      ) : null}

      {lineCount > 0 && plan.status !== 'issued' ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border px-4 py-3 text-sm">
          <span className="font-medium">
            {totals?.dept_approved ?? 0} of {lineCount} approved by the head
          </span>
          {plan.status === 'submitted' ? (
            <span className="font-medium">{bacUnread} still for the BAC to read</span>
          ) : null}
          {maySubmit && deptWaiting > 0 ? (
            <span className="ml-auto text-muted-foreground">
              Submitting opens once every line is approved.
            </span>
          ) : null}
          {bacActs && bacUnread > 0 ? (
            <span className="ml-auto text-muted-foreground">
              Issuing opens once every line is approved.
            </span>
          ) : null}
        </div>
      ) : null}

      <PpmpVersions planId={plan.id} versions={versions} />

      <PpmpGrid
        bands={bands}
        ctx={ctx}
        budgetCaption={budgetCaption}
        onAdd={openAdd}
        onEdit={(band, row) => {
          setEditing(row); setEditingPpa(band.standing.description)
          setPosition(null); setItemOpen(true)
        }}
        onDelete={setDeleting}
        onReview={(row, next) => { setReviewing(row); setDecision(next); setReviewOpen(true) }}
        onWithdraw={(row) => setReason({
          key: `withdraw-${row.id}`,
          title: `Withdraw the approval on line ${row.line_no}?`,
          description: `${row.description}. The line can be edited again, and has to be approved `
            + 'again before the plan is submitted.',
          confirmLabel: 'Withdraw approval',
          successMessage: 'Approval withdrawn.',
          run: (text) => withdrawPpmpApproval(plan.id, row.id, text),
        })}
        onHistory={(row) => { setHistory(row); setHistoryOpen(true) }}
      />

      <PpmpItemDialog
        ppmpId={plan.id}
        modes={modes}
        budgetCaption={budgetCaption}
        row={editing}
        position={position}
        ppaDescription={editingPpa}
        open={itemOpen}
        onOpenChange={setItemOpen}
      />
      <PpmpReviewDialog row={reviewing} decision={decision} open={reviewOpen}
                        onOpenChange={setReviewOpen} />
      <PpmpItemHistoryDialog row={history} modeNames={modeNames} open={historyOpen}
                             onOpenChange={setHistoryOpen} />
      <PpmpReasonDialog request={reason} onClose={() => setReason(null)} />

      <AlertDialog open={confirm !== null}
                   onOpenChange={(next) => { if (!next) setConfirm(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          {confirmError ? (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {confirmError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                // Held open: a refusal is read here, in the database's own words.
                event.preventDefault()
                const request = confirm
                if (!request) return
                startTransition(async () => {
                  const result = await request.run()
                  if (result.ok) {
                    toast.success(request.successMessage)
                    setConfirm(null)
                  } else {
                    setConfirmError(result.error)
                  }
                })
              }}
            >
              {confirm?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleting !== null}
                   onOpenChange={(next) => { if (!next) setDeleting(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete line {deleting?.line_no}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.description} · {moneyTotal(deleting?.amount ?? 0)}. The lines below
              renumber themselves.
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
                  const result = await deletePpmpItem(target.id, plan.id)
                  if (result.ok) toast.success('Line deleted.')
                  else toast.error(result.error)
                  setDeleting(null)
                })
              }}
            >
              Delete line
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Notice({ title, children, icon, action, tone = 'warning' }: {
  title: string
  children: React.ReactNode
  icon?: React.ReactNode
  action?: React.ReactNode
  tone?: 'warning' | 'destructive'
}) {
  return (
    <div className={tone === 'destructive'
      ? 'flex flex-wrap items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm'
      : 'flex flex-wrap items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm'}>
      {icon}
      <div className="min-w-0 flex-1">
        <p className={tone === 'destructive' ? 'font-medium text-destructive' : 'font-medium'}>{title}</p>
        <p className="mt-1 text-muted-foreground">{children}</p>
      </div>
      {action}
    </div>
  )
}
