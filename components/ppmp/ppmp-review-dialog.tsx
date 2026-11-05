'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { reviewPpmpItem } from '@/app/actions/ppmp'
import { moneyTotal } from '@/lib/format'
import type { PpmpReviewDecision, PpmpRow } from '@/types/tracks'

/**
 * Approving a line, or sending it back: the same act, reading a line and saying so.
 * Which reading it is follows from the plan's status in review_ppmp_item, not from
 * anything here. A remark on an approval is kept as one on a PPA is.
 */
export function PpmpReviewDialog({ row, decision, open, onOpenChange }: {
  row: PpmpRow | null
  decision: PpmpReviewDecision
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && row ? (
          <ReviewForm key={`${row.id}-${decision}`} row={row} decision={decision}
                      onOpenChange={onOpenChange} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ReviewForm({ row, decision, onOpenChange }: {
  row: PpmpRow
  decision: PpmpReviewDecision
  onOpenChange: (open: boolean) => void
}) {
  const [remarks, setRemarks] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const returning = decision === 'returned'

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    if (returning && remarks.trim() === '') {
      setError('Say what needs correcting before sending this line back.')
      return
    }

    startTransition(async () => {
      const result = await reviewPpmpItem({
        ppmpId: row.ppmp_id, itemId: row.id, decision, remarks,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(returning ? 'Marked for revision.' : 'Line approved.')
      onOpenChange(false)
    })
  }

  return (
    <form onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>
          {returning ? `Return line ${row.line_no} for revision` : `Approve line ${row.line_no}`}
        </DialogTitle>
        <DialogDescription>
          {row.description} · {moneyTotal(row.amount)}
        </DialogDescription>
      </DialogHeader>

      <div className="my-5 grid gap-2">
        <Label htmlFor="ppmp-review-remarks">
          Remarks
          {returning ? (
            <span className="text-destructive"> *</span>
          ) : (
            <span className="ml-1 text-xs font-normal text-muted-foreground">optional</span>
          )}
        </Label>
        <Textarea
          id="ppmp-review-remarks"
          value={remarks}
          onChange={(event) => setRemarks(event.target.value)}
          rows={3}
          autoFocus
          placeholder={returning ? 'What the office needs to correct.' : 'Anything worth recording.'}
        />
      </div>

      {error ? (
        <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={pending} variant={returning ? 'destructive' : 'default'}>
          {pending ? 'Saving…' : returning ? 'Return for revision' : 'Approve'}
        </Button>
      </DialogFooter>
    </form>
  )
}
