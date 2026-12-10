import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { LoadingSignal } from './loading-bar'

/*
 * What a page looks like before its figures arrive. Each is the outline of the screen
 * it stands in for, so nothing jumps when the real one takes its place.
 */

function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-5', className)}>
      <LoadingSignal />
      <span role="status" className="sr-only">Loading the page…</span>
      <div aria-hidden className="contents">{children}</div>
    </div>
  )
}

function Heading({ actions = 0 }: { actions?: number }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex gap-3">
        {Array.from({ length: actions }, (_, i) => <Skeleton key={i} className="h-9 w-32" />)}
      </div>
    </div>
  )
}

function Tiles() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-3 w-40 max-w-full" />
        </div>
      ))}
    </div>
  )
}

function Rows({ rows = 8 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="border-b border-border bg-muted/40 p-3"><Skeleton className="h-4 w-full" /></div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border p-3 last:border-0">
          <Skeleton className="h-4 w-8" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 sm:block" />
          <Skeleton className="h-4 w-28" />
        </div>
      ))}
    </div>
  )
}

function Panel({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-4 rounded-lg border border-border bg-card p-5', className)}>
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-52 w-full" />
    </div>
  )
}

/** A heading over a table: submissions, plans. */
export function TableSkeleton() {
  return <Frame><Heading actions={1} /><Rows /></Frame>
}

/** Headline figures over a long table: Budget, Monitoring. */
export function FiguresSkeleton() {
  return <Frame><Heading /><Tiles /><Rows /></Frame>
}

/** One document's grid, with its toolbar: an AIP, a PPMP, the consolidated programme. */
export function GridSkeleton() {
  return (
    <Frame>
      <Heading actions={3} />
      <div className="flex gap-3">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-9 w-32" />
      </div>
      <Rows rows={14} />
    </Frame>
  )
}

/** One PPA's ledger. */
export function LedgerSkeleton() {
  return (
    <Frame>
      <Skeleton className="h-8 w-44" />
      <Heading />
      <Tiles />
      <Rows rows={4} />
    </Frame>
  )
}

export function DashboardSkeleton() {
  return (
    <Frame className="gap-6">
      <Heading />
      <Tiles />
      <div className="grid gap-4 lg:grid-cols-3"><Panel className="lg:col-span-2" /><Panel /></div>
      <div className="grid gap-4 lg:grid-cols-3"><Panel /><Panel /><Panel /></div>
    </Frame>
  )
}

/** The presentation: its pickers, its contents and a 16:9 slide. */
export function DeckSkeleton() {
  return (
    <Frame>
      <Heading actions={2} />
      <div className="flex flex-wrap gap-3">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9 w-48" />)}
      </div>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="hidden flex-col gap-3 lg:flex">
          {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-6 w-full" />)}
        </div>
        <Skeleton className="aspect-video w-full" />
      </div>
    </Frame>
  )
}

/** Tabs over a table: Settings. */
export function SettingsSkeleton() {
  return <Frame><Heading /><Skeleton className="h-9 w-full max-w-2xl" /><Rows /></Frame>
}

/** Prose: the manual. */
export function DocumentSkeleton() {
  return (
    <Frame>
      <Heading />
      {Array.from({ length: 10 }, (_, i) => (
        <Skeleton key={i} className={cn('h-4', i % 3 === 2 ? 'w-1/2' : 'w-full max-w-3xl')} />
      ))}
    </Frame>
  )
}
