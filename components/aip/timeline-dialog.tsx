'use client'

import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { aipTimeline } from '@/app/actions/aip'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { AipTimeline, TimelineEvent } from '@/lib/aip/timeline'

/** What has happened to one AIP since it was started, for the head and City Planning. */
export function TimelineDialog({ aipId, open, onOpenChange }: {
  aipId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="size-4" /> AIP timeline
          </DialogTitle>
          <DialogDescription>What has happened to this AIP, newest first.</DialogDescription>
        </DialogHeader>
        {/* Mounted on open, so each opening reads it afresh. */}
        {open ? <Timeline aipId={aipId} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function Timeline({ aipId }: { aipId: string }) {
  const [timeline, setTimeline] = useState<AipTimeline | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    aipTimeline(aipId).then((result) => {
      if (!live) return
      if (result.ok) setTimeline(result.data)
      else setError(result.error)
    }, () => {
      if (live) setError('The timeline could not be read. Close this and try again.')
    })
    return () => { live = false }
  }, [aipId])

  if (error) return <p role="alert" className="py-6 text-sm text-destructive">{error}</p>
  if (timeline === null) {
    return <p className="py-6 text-sm text-muted-foreground">Reading the timeline…</p>
  }

  return (
    <>
      {timeline.rowsWithheld ? (
        <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          This AIP is a draft, so decisions on its rows are not shown until the office submits it.
        </p>
      ) : null}
      <ol className="ml-1.5 border-l border-border">
        {timeline.events.map((event, index) => <Entry key={index} event={event} />)}
      </ol>
    </>
  )
}

const DOT: Record<TimelineEvent['tone'], string> = {
  neutral: 'bg-muted-foreground',
  good: 'bg-primary',
  returned: 'bg-amber-500',
}

function Entry({ event }: { event: TimelineEvent }) {
  return (
    <li className="relative pb-5 pl-5 text-sm last:pb-0">
      <span
        aria-hidden
        className={cn('absolute top-1.5 -left-[5px] size-2.5 rounded-full ring-4 ring-background', DOT[event.tone])}
      />
      <p className="font-medium">{event.title}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {event.by ? `${event.by} · ` : ''}
        <time dateTime={event.at}>{dateTime(event.at)}</time>
      </p>
      {event.detail ? (
        <p className="mt-1 whitespace-pre-line break-words text-muted-foreground">{event.detail}</p>
      ) : null}
    </li>
  )
}
