'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { reviewPpas } from '@/app/actions/review'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { ReviewedTogether } from '@/lib/aip/saved-rows'
import type { PpaRowView, ReviewDecision } from '@/types/tracks'

export interface BulkReview {
  rows: PpaRowView[]
  decision: ReviewDecision
}

/** One decision on several rows, by the head or by City Planning. Returning takes one reason for them all. */
export function BulkReviewDialog({ aipId, review, stage, open, onOpenChange, onReviewed }: {
  aipId: string
  review: BulkReview | null
  stage: ReviewedTogether['stage']
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the rows that went through, before the dialog closes. */
  onReviewed: (done: ReviewedTogether) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && review ? (
          <BulkReviewForm aipId={aipId} review={review} stage={stage}
                          onOpenChange={onOpenChange} onReviewed={onReviewed} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function BulkReviewForm({ aipId, review: { rows, decision }, stage, onOpenChange, onReviewed }: {
  aipId: string
  review: BulkReview
  stage: ReviewedTogether['stage']
  onOpenChange: (open: boolean) => void
  onReviewed: (done: ReviewedTogether) => void
}) {
  const [remarks, setRemarks] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const returning = decision === 'returned'
  const approved = rows.filter((row) => row.review_status === 'approved').length
  const count = `${rows.length} PPA${rows.length === 1 ? '' : 's'}`

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (returning && remarks.trim() === '') {
      setError('Say what needs correcting before sending these rows back.')
      return
    }
    startTransition(async () => {
      const result = await reviewPpas({
        aipId, ppaIds: rows.map((row) => row.id), decision, remarks,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      const { reviewed, refused, reason } = result.data
      onReviewed({ ids: new Set(reviewed), stage, decision, remarks: remarks.trim() || null })
      const done = `${reviewed.length} PPA${reviewed.length === 1 ? '' : 's'} `
        + (returning ? 'returned for revision.' : 'approved.')
      if (refused === 0) toast.success(done)
      else toast.error(`${done} ${refused} could not be: ${reason}`)
      onOpenChange(false)
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{returning ? `Return ${count} for revision?` : `Approve ${count}?`}</DialogTitle>
        <DialogDescription>
          Item no. {rows.map((row) => row.item_no).join(', ')}.{' '}
          {returning
            ? (stage === 'department'
                ? 'Each goes back to its encoder, who corrects it and submits it to you again.'
                : 'The AIP goes back to the office, which can edit only the rows you return.')
            : (stage === 'department'
                ? 'An approved row cannot be edited until you return it.'
                : 'The office cannot edit an approved row until you return it.')}
          {returning && approved > 0
            ? ` ${approved} of them ${approved === 1 ? 'is' : 'are'} approved now and will need `
              + 'your approval again.'
            : null}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-2">
        <Label htmlFor="bulk-remarks">
          {returning ? 'Reason' : 'Remarks'}
          {returning ? <span className="text-destructive">*</span>
            : <span className="text-xs font-normal text-muted-foreground">optional</span>}
        </Label>
        <Textarea id="bulk-remarks" value={remarks} rows={3} maxLength={2000}
                  onChange={(event) => setRemarks(event.target.value)} />
        <p className="text-xs text-muted-foreground">Recorded on every selected row.</p>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending}
                onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={pending} variant={returning ? 'destructive' : 'default'}>
          {pending ? 'Saving…' : returning ? 'Return for revision' : 'Approve'}
        </Button>
      </DialogFooter>
    </form>
  )
}
