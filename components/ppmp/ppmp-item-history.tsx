'use client'

import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { ppmpItemHistory } from '@/app/actions/ppmp'
import { actorOf } from '@/lib/aip/history'
import { describePpmpRevision, type ModeNames } from '@/lib/ppmp/history'
import type { PpmpItemRevision, PpmpRow } from '@/types/tracks'

/**
 * Everything that has happened to one procurement line. The trail is written by
 * trigger and is append-only for everyone, so a change made by any route is in it.
 * On screen only: it is never printed on the form.
 */
export function PpmpItemHistoryDialog({ row, modeNames, open, onOpenChange }: {
  row: PpmpRow | null
  modeNames: ModeNames
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="size-4" /> History of line {row?.line_no ?? ''}
          </DialogTitle>
          <DialogDescription>{row?.description ?? ''}</DialogDescription>
        </DialogHeader>
        {open && row ? <Trail key={row.id} itemId={row.id} modeNames={modeNames} /> : null}
      </DialogContent>
    </Dialog>
  )
}

/** Keyed by the line, so a second line's trail mounts fresh instead of clearing this one. */
function Trail({ itemId, modeNames }: { itemId: string; modeNames: ModeNames }) {
  const [revisions, setRevisions] = useState<PpmpItemRevision[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    ppmpItemHistory(itemId).then((result) => {
      if (!live) return
      if (result.ok) setRevisions(result.data)
      else setError(result.error)
    }).catch(() => {
      // The action itself never arrived, so no result will ever come to clear the wait.
      if (live) setError('The trail could not be read. Check the connection and try again.')
    })
    return () => { live = false }
  }, [itemId])

  if (error) return <p className="py-6 text-sm text-destructive">{error}</p>
  if (revisions === null) {
    return <p className="py-6 text-sm text-muted-foreground">Reading the trail…</p>
  }
  if (revisions.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">Nothing recorded against this line.</p>
  }

  return (
    <ol className="flex flex-col gap-3">
      {revisions.map((revision) => {
        const actor = actorOf(revision)
        return (
          <li key={revision.id} className="rounded-lg border border-border px-4 py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">{describePpmpRevision(revision, modeNames)}</span>
              <span className="text-xs text-muted-foreground">{stamp(revision.changed_at)}</span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{actor.name}</span>
              {actor.capacity ? (
                <Badge variant="secondary" className="font-normal">{actor.capacity}</Badge>
              ) : null}
            </p>
          </li>
        )
      })}
    </ol>
  )
}

function stamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-PH', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}
