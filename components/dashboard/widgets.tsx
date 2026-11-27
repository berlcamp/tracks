import Link from 'next/link'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { barWidth, compactPeso, percent } from '@/lib/reports/deck'
import { moneyTotal } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * The dashboard's building blocks that are not charts.
 *
 * Nothing here adds up a peso or states a share it was not handed. Where a bar
 * has a length, the length is geometry over two figures the database returned
 * (`barWidth`); the figure printed beside it is the database's own.
 */

export function Panel({
  title, description, action, children, className,
}: {
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const id = `panel-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <Card className={cn('flex min-w-0 flex-col gap-4 p-5', className)} aria-labelledby={id} role="region">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}

export function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href as never}
          className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary
                     hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {children} <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  )
}

// ---------------------------------------------------------------------------
// Headline figures
// ---------------------------------------------------------------------------

/**
 * One headline. A peso figure is shown compact for the eye and exact beneath
 * it, because "₱2.19 B" is a reading and "₱2,186,431,902.17" is the record.
 */
export function KpiTile({
  icon: Icon, label, value, exact, hint, meter,
}: {
  icon: LucideIcon
  label: string
  value: string
  exact?: string
  hint: React.ReactNode
  /** A share already computed in SQL, drawn as a track. Null draws a dash. */
  meter?: { value: number | null; label: string }
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="flex size-8 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <div className="min-w-0">
        <p className="truncate text-2xl font-semibold tabular-nums tracking-tight" title={exact ?? value}>
          {value}
        </p>
        {exact ? (
          <p className="truncate font-mono text-xs text-muted-foreground tabular-nums" title={exact}>{exact}</p>
        ) : null}
      </div>
      {meter ? (
        <div className="flex flex-col gap-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            {meter.value === null ? null : (
              <div className="h-full rounded-full bg-primary" style={{ width: barWidth(meter.value, 100) }} />
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono font-medium text-foreground tabular-nums">{percent(meter.value)}</span>{' '}
            {meter.label}
          </p>
        </div>
      ) : null}
      <p className="mt-auto text-xs text-muted-foreground">{hint}</p>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// The money cascade
// ---------------------------------------------------------------------------

export interface CascadeStep {
  label: string
  amount: number
  /** The rate the database stated, and what it is a rate of. */
  rate?: { value: number | null; of: string }
}

/**
 * Programmed → allotted → obligated → disbursed, each as a bar against the
 * programme. A bullet list rather than a chart library: four tracks against
 * one reference say it plainly, and every figure is in text, not on hover.
 */
export function Cascade({ steps, base }: { steps: CascadeStep[]; base: number }) {
  return (
    <ol className="flex flex-col gap-4">
      {steps.map((step, i) => (
        <li key={step.label} className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-sm font-medium">{step.label}</span>
            <span className="font-mono text-sm font-semibold tabular-nums" title={moneyTotal(step.amount)}>
              {compactPeso(step.amount)}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full"
                 style={{
                   width: barWidth(step.amount, base),
                   background: i === 0 ? 'var(--muted-foreground)' : 'var(--viz-series-1)',
                   opacity: i === 0 ? 0.45 : 1,
                 }} />
          </div>
          {step.rate ? (
            <p className="text-xs text-muted-foreground">
              <span className="font-mono font-medium text-foreground tabular-nums">{percent(step.rate.value)}</span>{' '}
              of {step.rate.of}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

// ---------------------------------------------------------------------------
// A partition of one figure
// ---------------------------------------------------------------------------

export interface PartSlice {
  key: string
  label: string
  amount: number
}

/** The dashboard's categorical slots, in their fixed order (globals.css). */
const SLOTS = ['var(--viz-cat-1)', 'var(--viz-cat-2)', 'var(--viz-cat-3)', 'var(--viz-cat-4)']

/**
 * One stacked bar and its legend: how a single total splits. Four slots at
 * most — the expense classes — so the colours never cycle. Segments are parted
 * by a 2px gap, and every slice carries its name and amount in text, so
 * nothing depends on telling two colours apart.
 */
export function PartitionBar({ slices, total }: { slices: PartSlice[]; total: number }) {
  if (total <= 0) {
    return <p className="text-sm text-muted-foreground">Nothing programmed yet.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-md" aria-hidden>
        {slices.filter((s) => s.amount > 0).map((s) => (
          <div key={s.key} className="h-full first:rounded-l-md last:rounded-r-md"
               title={`${s.label}: ${moneyTotal(s.amount)}`}
               style={{ width: barWidth(s.amount, total), background: SLOTS[slices.indexOf(s)] }} />
        ))}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {slices.map((s, i) => (
          <li key={s.key} className="flex min-w-0 items-start gap-2">
            <span aria-hidden className="mt-1 size-2.5 shrink-0 rounded-[3px]" style={{ background: SLOTS[i] }} />
            <span className="min-w-0">
              <span className="block text-sm">{s.label}</span>
              <span className="block font-mono text-sm font-semibold tabular-nums" title={moneyTotal(s.amount)}>
                {compactPeso(s.amount)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------
// What needs somebody
// ---------------------------------------------------------------------------

export interface AttentionItem {
  key: string
  icon: LucideIcon
  count: number
  title: string
  detail?: string
  href?: string
  tone: 'warning' | 'neutral'
}

/**
 * Counted facts, not advice. An item with nothing in it is left out, and an
 * empty list says so in as many words — "nothing waiting" is worth saying.
 */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  const live = items.filter((i) => i.count > 0)
  if (live.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        Nothing is waiting on anybody right now.
      </p>
    )
  }
  return (
    <ul className="flex flex-col divide-y divide-border">
      {live.map((item) => {
        const Icon = item.icon
        const body = (
          <>
            <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-md',
              item.tone === 'warning'
                ? 'bg-warning/15 text-warning-foreground dark:text-warning'
                : 'bg-muted text-muted-foreground')}>
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">
                <span className="font-mono tabular-nums">{item.count.toLocaleString('en-PH')}</span> {item.title}
              </span>
              {item.detail ? <span className="block text-xs text-muted-foreground">{item.detail}</span> : null}
            </span>
            {item.href ? <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
          </>
        )
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href as never}
                    className="-mx-2 flex min-h-12 items-center gap-3 rounded-md px-2 py-2.5 transition-colors
                               hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {body}
              </Link>
            ) : (
              <div className="flex min-h-12 items-center gap-3 py-2.5">{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
