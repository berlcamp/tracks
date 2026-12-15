'use client'

import { useState, useTransition } from 'react'
import { Send, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { submitPpasToHead, takeBackPpas } from '@/app/actions/aip'
import { canEditPpa, canModifyStructure, lockOf, type EditContext } from '@/lib/auth/permissions'
import type { NotSubmitted } from '@/lib/data/aip'
import type { PpaRowView } from '@/types/tracks'

const rowsOf = (n: number) => `${n} row${n === 1 ? '' : 's'}`

/**
 * The step between an encoder and their department head, on a draft AIP. To the
 * encoder: what they hold, and Submit. To the head: whose rows are still to come,
 * by name and number, never what they say. Nobody else sees it.
 */
export function HeadHandover({ aipId, rows: listed, ctx, notSubmitted, canTakeBack }: {
  aipId: string
  rows: PpaRowView[]
  ctx: EditContext
  notSubmitted: NotSubmitted[]
  canTakeBack: (row: PpaRowView) => boolean
}) {
  // A heading over two sectors is in the list once for each.
  const rows = [...new Map(listed.map((row) => [row.id, row])).values()]
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()

  const run = (act: () => ReturnType<typeof submitPpasToHead>, done: (n: number) => string) =>
    startTransition(async () => {
      const result = await act()
      if (result.ok) toast.success(done(result.data))
      else toast.error(result.error)
      setConfirming(false)
    })

  if (ctx.role === 'dept_head' && notSubmitted.length > 0) {
    const leftBehind = notSubmitted.filter((held) => held.can_bring_in)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
        <div>
          <p className="font-medium">Some rows have not been submitted to you yet.</p>
          <p className="mt-1 text-muted-foreground">
            {notSubmitted.map((held) =>
              `${held.author_name ?? 'No encoder on record'}: ${rowsOf(held.row_count)}`
              + (held.can_bring_in ? ' (no longer an encoder here)' : '')).join('; ')}.
            {' '}You cannot submit this AIP until they are in.
          </p>
        </div>
        {leftBehind.length > 0 ? (
          <Button size="sm" variant="outline" disabled={pending}
                  onClick={() => run(() => submitPpasToHead(aipId),
                    (n) => `${rowsOf(n)} brought in for your review.`)}>
            Bring in rows left behind
          </Button>
        ) : null}
      </div>
    )
  }

  if (ctx.role !== 'dept_encoder' || !canModifyStructure(ctx)) return null

  const drafts = rows.filter((row) => row.submitted_to_head_at === null
    && row.review_status !== 'returned').length
  const returned = rows.filter((row) => row.review_status === 'returned'
    && canEditPpa(ctx, lockOf(row))).length
  const held = drafts + returned
  // Only their own: an old row with no author is taken back from its own menu.
  const recallable = rows.filter((row) => row.created_by !== null && canTakeBack(row)).length
  if (held === 0 && recallable === 0) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm">
      <div>
        <p className="font-medium">
          {held === 0
            ? 'Your rows are with your department head.'
            : [drafts > 0 ? `${rowsOf(drafts)} in draft` : null,
               returned > 0 ? `${rowsOf(returned)} returned for revision` : null]
                .filter(Boolean).join(', ')}
        </p>
        <p className="mt-1 text-muted-foreground">
          {held === 0
            ? 'You can take back the ones not yet decided on.'
            : 'Your department head cannot see a draft until you submit it.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {recallable > 0 ? (
          <Button variant="outline" disabled={pending}
                  onClick={() => run(() => takeBackPpas(aipId),
                    (n) => `${rowsOf(n)} taken back. You can edit again.`)}>
            <Undo2 className="size-4" /> Take back
          </Button>
        ) : null}
        {held > 0 ? (
          <Button disabled={pending} onClick={() => setConfirming(true)}>
            <Send className="size-4" /> Submit to Department Head
          </Button>
        ) : null}
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit {rowsOf(held)} to your department head?</AlertDialogTitle>
            <AlertDialogDescription>
              {returned > 0
                ? `This includes ${rowsOf(returned)} returned to you, so check that each is corrected. `
                : ''}
              You cannot edit them after this unless you take them back or the head returns them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Not yet</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault()
                run(() => submitPpasToHead(aipId),
                  (n) => `${rowsOf(n)} submitted to your department head.`)
              }}
            >
              Submit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
