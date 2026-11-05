'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { ActionResult } from '@/app/actions/types'

/** What a reason is being asked for. */
export interface ReasonRequest {
  /** Remounts the form, so one request's words never carry into the next. */
  key: string
  title: string
  description: string
  confirmLabel: string
  successMessage: string
  run: (reason: string) => Promise<ActionResult>
}

/**
 * One dialog for recalling a plan, starting an update and withdrawing an approval.
 * Each undoes something somebody signed for, so each is kept in the audit log with
 * the sentence that explains why.
 */
export function PpmpReasonDialog({ request, onClose }: {
  request: ReasonRequest | null
  onClose: () => void
}) {
  return (
    <Dialog open={request !== null} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        {request ? <ReasonForm key={request.key} request={request} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function ReasonForm({ request, onClose }: { request: ReasonRequest; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    if (reason.trim() === '') {
      setError('A reason is required.')
      return
    }

    startTransition(async () => {
      const result = await request.run(reason.trim())
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(request.successMessage)
      onClose()
    })
  }

  return (
    <form onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
        <DialogDescription>{request.description}</DialogDescription>
      </DialogHeader>

      <div className="my-5 grid gap-2">
        <Label htmlFor="ppmp-reason">
          Reason <span className="text-destructive">*</span>
        </Label>
        <Textarea
          id="ppmp-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          autoFocus
        />
        <p className="text-xs text-muted-foreground">Kept in the audit log against your name.</p>
      </div>

      {error ? (
        <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : request.confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
