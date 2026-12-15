'use client'

import { useState, useTransition } from 'react'
import { ChevronLeft, ChevronRight, ImageOff, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { removeProgressPhoto } from '@/app/actions/execution'
import { longDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ProgressPhoto, ProgressReport } from '@/lib/data/execution'

/**
 * What an office has reported, latest first. A list rather than a table: a long remark
 * would push the photos off the side of one.
 */
export function ProgressReports({ reports, canRemove }: {
  reports: ProgressReport[]
  canRemove: boolean
}) {
  const [viewing, setViewing] = useState<{ reportId: string; index: number } | null>(null)
  const report = reports.find((r) => r.id === viewing?.reportId)

  if (reports.length === 0) {
    return (
      <p className="rounded-md border border-border py-8 text-center text-sm text-muted-foreground">
        No physical accomplishment reported yet.
      </p>
    )
  }

  return (
    <>
      <ol aria-label="Progress reports" className="divide-y divide-border rounded-md border border-border">
        {reports.map((r) => (
          <li key={r.id} className="flex min-w-0 flex-col gap-3 px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="text-sm">As of {longDate(r.as_of_date)}</span>
              <span className="text-sm font-semibold tabular-nums">{r.percent_complete}% complete</span>
            </div>
            {r.remarks ? (
              <p className="break-words text-sm text-muted-foreground">{r.remarks}</p>
            ) : null}
            {r.photos.length > 0 ? (
              <ul className="flex flex-wrap gap-3">
                {r.photos.map((photo, index) => (
                  <li key={photo.id} className="w-24">
                    <button
                      type="button"
                      aria-label={`View photo ${index + 1} of ${r.photos.length}${photo.caption ? `: ${photo.caption}` : ''}`}
                      onClick={() => setViewing({ reportId: r.id, index })}
                      className="block w-full cursor-pointer rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <Picture photo={photo} alt=""
                               className="size-24 rounded-md border border-border object-cover transition-opacity hover:opacity-85" />
                      {photo.caption ? (
                        <span className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">
                          {photo.caption}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>

      {report && viewing && report.photos.length > 0 ? (
        <PhotoViewer
          report={report}
          // The last photo may be the one just removed.
          index={Math.min(viewing.index, report.photos.length - 1)}
          canRemove={canRemove}
          onMove={(index) => setViewing({ reportId: report.id, index })}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </>
  )
}

function Picture({ photo, alt, className, eager }: {
  photo: ProgressPhoto; alt: string; className?: string; eager?: boolean
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  if (!photo.url || failedUrl === photo.url) {
    return (
      <span className={cn('flex flex-col items-center justify-center gap-1 bg-muted p-2 text-center text-xs text-muted-foreground', className)}>
        <ImageOff className="size-5" aria-hidden /> Photo not available. Refresh the page.
      </span>
    )
  }
  return (
    // A signed link that changes with every visit, so there is nothing for next/image to cache.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo.url} alt={alt} loading={eager ? 'eager' : 'lazy'}
         onError={() => setFailedUrl(photo.url)} className={cn('bg-muted', className)} />
  )
}

function PhotoViewer({ report, index, canRemove, onMove, onClose }: {
  report: ProgressReport
  index: number
  canRemove: boolean
  onMove: (index: number) => void
  onClose: () => void
}) {
  const [asking, setAsking] = useState(false)
  const [pending, startTransition] = useTransition()
  const count = report.photos.length
  const photo = report.photos[index]
  if (!photo) return null

  function step(by: number) {
    setAsking(false)
    onMove((index + by + count) % count)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl"
        onKeyDown={(event) => {
          if (count < 2 || pending) return
          if (event.key === 'ArrowLeft') step(-1)
          if (event.key === 'ArrowRight') step(1)
        }}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>Progress as of {longDate(report.as_of_date)}</DialogTitle>
          <DialogDescription aria-live="polite">
            Photo {index + 1} of {count} · {report.percent_complete}% complete
          </DialogDescription>
        </DialogHeader>

        {/* A fixed height, so the buttons stay put from one photo to the next. */}
        <div className="relative flex h-[62dvh] min-w-0 items-center justify-center overflow-hidden rounded-md bg-muted">
          <Picture key={photo.id} photo={photo} eager className="max-h-full max-w-full object-contain"
                   alt={photo.caption ?? `Progress photo ${index + 1} of ${count}`} />
          {count > 1 ? (
            <>
              <Button type="button" variant="secondary" size="icon" aria-label="Previous photo"
                      disabled={pending} onClick={() => step(-1)}
                      className="absolute left-2 size-11 rounded-full shadow-md">
                <ChevronLeft className="size-5" />
              </Button>
              <Button type="button" variant="secondary" size="icon" aria-label="Next photo"
                      disabled={pending} onClick={() => step(1)}
                      className="absolute right-2 size-11 rounded-full shadow-md">
                <ChevronRight className="size-5" />
              </Button>
            </>
          ) : null}
        </div>

        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
          <p className={cn('min-w-0 flex-1 break-words text-sm', !photo.caption && 'text-muted-foreground')}>
            {photo.caption ?? 'No caption'}
          </p>
          {canRemove ? (asking ? (
            <div className="flex items-center gap-2">
              <span className="text-sm">Remove this photo for good?</span>
              <Button type="button" size="sm" variant="outline" disabled={pending} autoFocus
                      onClick={() => setAsking(false)}>
                Keep
              </Button>
              <Button type="button" size="sm" variant="destructive" disabled={pending}
                      onClick={() => startTransition(async () => {
                        const result = await removeProgressPhoto(photo.id)
                        if (!result.ok) {
                          toast.error(result.error)
                          return
                        }
                        setAsking(false)
                        toast.success('Photo removed.')
                      })}>
                {pending ? 'Removing…' : 'Remove'}
              </Button>
            </div>
          ) : (
            <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(true)}>
              <Trash2 className="size-4" /> Remove photo
            </Button>
          )) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
