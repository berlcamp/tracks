'use client'

import {
  AlertTriangle, ArrowDownToLine, ArrowUpToLine, Check, CheckCircle2, ChevronDown,
  CircleDashed, History, Pencil, Plus, Trash2, Undo2, Unlock,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  PPMP_TYPE_LABELS, REVIEW_STATUS_LABELS, canAddPpmpItem, canEditPpmpItem,
  canReviewPpmpItem, canWithdrawPpmpApproval, type PpmpContext,
} from '@/lib/auth/permissions'
import { moneyTotal } from '@/lib/format'
import {
  formatConference, formatDelivery, formatMode, formatMonth, formatQuantityAndSize,
  formatSupportingDocuments,
} from '@/lib/ppmp/format'
import type { PpmpBand } from '@/lib/ppmp/model'
import { cn } from '@/lib/utils'
import type {
  PpmpPpaStanding, PpmpReviewDecision, PpmpRow, ReviewStatus,
} from '@/types/tracks'

/**
 * The plan, band by band.
 *
 * A plain table for the reason the AIP grid is one: the office reads the form, so
 * the form's twelve columns are laid out in the form's order and a cell is never
 * editable in place. The band above each PPA's lines states what the view says of
 * it; a figure on this screen is never added up here.
 *
 * Unit cost, the two readings and "Encoded by" stand outside the form's numbering
 * and are marked so. They are on screen only.
 */

export type LinePlacement = 'above' | 'below' | 'end'

const CELL = 'border border-border/70 px-2 py-1.5 align-top'
const NOT_PRINTED = 'not printed'

export function PpmpGrid({
  bands, ctx, budgetCaption, onAdd, onEdit, onDelete, onReview, onWithdraw, onHistory,
}: {
  bands: PpmpBand[]
  ctx: PpmpContext
  /** Column (10) is the Estimated Budget on an Indicative, the allocation on a Final. */
  budgetCaption: string
  onAdd: (band: PpmpBand, anchor: PpmpRow | null, placement: LinePlacement) => void
  onEdit: (band: PpmpBand, row: PpmpRow) => void
  onDelete: (row: PpmpRow) => void
  onReview: (row: PpmpRow, decision: PpmpReviewDecision) => void
  onWithdraw: (row: PpmpRow) => void
  onHistory: (row: PpmpRow) => void
}) {
  const head = [
    { label: 'General description', hint: '(1)', className: 'min-w-64' },
    { label: 'Type', hint: '(2)', className: 'min-w-32' },
    { label: 'Quantity and size', hint: '(3)', className: 'min-w-44' },
    { label: 'Mode of procurement', hint: '(4)', className: 'min-w-40' },
    { label: 'Pre-proc. conf.', hint: '(5)', className: 'w-20 text-center' },
    { label: 'Start', hint: '(6)', className: 'w-20' },
    { label: 'End', hint: '(7)', className: 'w-20' },
    { label: 'Delivery', hint: '(8)', className: 'min-w-24' },
    { label: 'Source of funds', hint: '(9)', className: 'min-w-24' },
    { label: 'Unit cost', hint: NOT_PRINTED, className: 'w-28 text-right' },
    { label: budgetCaption, hint: '(10)', className: 'w-36 text-right' },
    { label: 'Supporting documents', hint: '(11)', className: 'min-w-44' },
    { label: 'Remarks', hint: '(12)', className: 'min-w-40' },
  ]
  const columnCount = head.length + 3
  const mayAdd = canAddPpmpItem(ctx)

  return (
    // The table scrolls inside its own container; the page never scrolls sideways.
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            <th className={cn(CELL, 'w-10')}><span className="sr-only">Line actions</span></th>
            <HeadCell label="Reading" hint={NOT_PRINTED} className="min-w-44" />
            <HeadCell label="Encoded by" hint={NOT_PRINTED} className="min-w-36" />
            {head.map((column) => <HeadCell key={column.hint + column.label} {...column} />)}
          </tr>
        </thead>
        <tbody>
          {bands.length === 0 ? (
            <tr>
              <td colSpan={columnCount} className="px-4 py-16 text-center text-muted-foreground">
                No PPA of this document has been approved by City Planning yet.
              </td>
            </tr>
          ) : null}
          {bands.flatMap((band) => [
            <tr key={band.standing.ppa_id} className="bg-muted/50">
              <td colSpan={columnCount} className={CELL}>
                <BandHeading
                  standing={band.standing}
                  onAdd={mayAdd ? () => onAdd(band, band.rows.at(-1) ?? null, 'end') : undefined}
                />
              </td>
            </tr>,
            ...band.rows.map((row) => (
              <tr key={row.id}
                  className={cn('hover:bg-muted/40',
                    (row.bac_status === 'returned' || row.dept_status === 'returned')
                      && 'bg-amber-500/10')}>
                <td className={cn(CELL, 'w-10 px-1')}>
                  <LineMenu
                    row={row}
                    ctx={ctx}
                    mayAdd={mayAdd}
                    onAdd={(placement) => onAdd(band, row, placement)}
                    onEdit={() => onEdit(band, row)}
                    onDelete={() => onDelete(row)}
                    onReview={(decision) => onReview(row, decision)}
                    onWithdraw={() => onWithdraw(row)}
                    onHistory={() => onHistory(row)}
                  />
                </td>
                <td className={CELL}>
                  <div className="flex flex-col gap-1">
                    <Reading who="Head" status={row.dept_status} remarks={row.dept_remarks} />
                    <Reading who="BAC" status={row.bac_status} remarks={row.bac_remarks} />
                  </div>
                </td>
                <td className={cn(CELL, 'text-xs text-muted-foreground')}>
                  {row.author_name ?? <span className="italic">not recorded</span>}
                </td>
                <td className={CELL}>{row.description}</td>
                <td className={CELL}>{PPMP_TYPE_LABELS[row.procurement_type]}</td>
                <td className={cn(CELL, 'whitespace-pre-line')}>{formatQuantityAndSize(row)}</td>
                <td className={CELL}>{formatMode(row)}</td>
                <td className={cn(CELL, 'text-center')}>{formatConference(row)}</td>
                <td className={cn(CELL, 'whitespace-nowrap')}>
                  {row.by_administration ? 'N/A' : formatMonth(row.procurement_start)}
                </td>
                <td className={cn(CELL, 'whitespace-nowrap')}>
                  {row.by_administration ? 'N/A' : formatMonth(row.procurement_end)}
                </td>
                <td className={CELL}>{formatDelivery(row)}</td>
                <td className={CELL}>{row.source_of_funds ?? ''}</td>
                <td className={cn(CELL, 'text-right font-mono tabular-nums text-muted-foreground')}>
                  {moneyTotal(row.unit_cost)}
                </td>
                <td className={cn(CELL, 'text-right font-mono font-medium tabular-nums')}>
                  {moneyTotal(row.amount)}
                </td>
                <td className={cn(CELL, 'whitespace-pre-line')}>{formatSupportingDocuments(row)}</td>
                <td className={cn(CELL, 'text-muted-foreground')}>{row.remarks ?? ''}</td>
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>
  )
}

function HeadCell({ label, hint, className }: { label: string; hint: string; className?: string }) {
  return (
    <th className={cn(CELL, 'text-left font-semibold', className)}>
      <span className="block">{label}</span>
      <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
    </th>
  )
}

/**
 * A PPA and where it stands. It holds to the left edge while the table scrolls,
 * because the figures are what an encoder checks and the lines run far wider than
 * the screen. An overage is reported, in the destructive colour, and allowed: it is
 * submission that refuses it.
 */
function BandHeading({ standing, onAdd }: { standing: PpmpPpaStanding; onAdd?: () => void }) {
  const over = standing.over_limit
  // The view states remaining as negative when over. Only the sign is dropped.
  const overBy = String(standing.remaining).replace(/^-/, '')

  return (
    <div className="sticky left-2 flex w-fit max-w-[90vw] flex-col gap-1">
      <p className="font-semibold">
        {standing.ref_code ? (
          <span className="mr-2 font-mono text-xs font-normal">{standing.ref_code}</span>
        ) : null}
        {standing.description}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span>
          Limit <span className="font-mono font-medium tabular-nums">{moneyTotal(standing.limit_amount)}</span>
          <Badge variant="outline" className="ml-1.5 align-middle">
            {standing.limit_source === 'enacted' ? 'Enacted' : 'AIP'}
          </Badge>
        </span>
        <span>
          Programmed <span className="font-mono font-medium tabular-nums">{moneyTotal(standing.programmed)}</span>
        </span>
        {over ? (
          <span className="inline-flex items-center gap-1 font-medium text-destructive">
            <AlertTriangle className="size-3" />
            Over limit by <span className="font-mono tabular-nums">{moneyTotal(overBy)}</span>
          </span>
        ) : (
          <span>
            Remaining <span className="font-mono font-medium tabular-nums">{moneyTotal(standing.remaining)}</span>
          </span>
        )}
        {onAdd ? (
          <Button size="sm" variant="outline" className="h-7" onClick={onAdd}>
            <Plus className="size-3.5" /> Add line
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/**
 * One reader's standing on a line. A remark is printed in the cell rather than
 * tucked in a tooltip: on a returned line it is the thing the head came to read.
 * A withdrawn entry reads as pending, and its reason is not a decision on the line.
 */
function Reading({ who, status, remarks }: {
  who: string
  status: ReviewStatus
  remarks: string | null
}) {
  return (
    <div className="text-xs">
      {status === 'approved' ? (
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-3" /> {who}: {REVIEW_STATUS_LABELS.approved}
        </span>
      ) : status === 'returned' ? (
        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="size-3" /> {who}: {REVIEW_STATUS_LABELS.returned}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <CircleDashed className="size-3" /> {who}: {REVIEW_STATUS_LABELS.pending}
        </span>
      )}
      {status !== 'pending' && remarks ? (
        <p className="mt-0.5 text-muted-foreground">{remarks}</p>
      ) : null}
    </div>
  )
}

/**
 * What this viewer may do to one line, each item asked of its own function. Delete
 * goes by canEditPpmpItem and not by the right to add: a line the BAC returned may
 * be deleted while the plan is returned, when nothing may be added.
 */
function LineMenu({
  row, ctx, mayAdd, onAdd, onEdit, onDelete, onReview, onWithdraw, onHistory,
}: {
  row: PpmpRow
  ctx: PpmpContext
  mayAdd: boolean
  onAdd: (placement: LinePlacement) => void
  onEdit: () => void
  onDelete: () => void
  onReview: (decision: PpmpReviewDecision) => void
  onWithdraw: () => void
  onHistory: () => void
}) {
  const mayEdit = canEditPpmpItem(ctx, row)
  const mayReview = canReviewPpmpItem(ctx, row)
  const mayWithdraw = canWithdrawPpmpApproval(ctx, row)
  const ownReading = ctx.plan.status === 'submitted' ? row.bac_status : row.dept_status

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="size-7"
                aria-label={`Actions for line ${row.line_no}`}>
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {mayReview ? (
          <>
            <DropdownMenuItem onSelect={() => onReview('approved')}>
              <Check className="size-4" />
              {ownReading === 'approved' ? 'Approve again' : 'Approve'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onReview('returned')}>
              <Undo2 className="size-4" /> Return for revision
            </DropdownMenuItem>
          </>
        ) : null}
        {mayWithdraw ? (
          <DropdownMenuItem onSelect={onWithdraw}>
            <Unlock className="size-4" /> Withdraw approval
          </DropdownMenuItem>
        ) : null}
        {mayReview || mayWithdraw ? <DropdownMenuSeparator /> : null}

        {mayAdd ? (
          <>
            <DropdownMenuItem onSelect={() => onAdd('above')}>
              <ArrowUpToLine className="size-4" /> Add line above
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd('below')}>
              <ArrowDownToLine className="size-4" /> Add line below
            </DropdownMenuItem>
          </>
        ) : null}
        {mayEdit ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="size-4" /> Edit line
          </DropdownMenuItem>
        ) : null}
        {mayAdd || mayEdit ? <DropdownMenuSeparator /> : null}

        <DropdownMenuItem onSelect={onHistory}>
          <History className="size-4" /> History
        </DropdownMenuItem>

        {mayEdit ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 className="size-4" /> Delete line
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
