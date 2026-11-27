import { Info, Lightbulb, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The typesetting of the user manual. Plain server components: the manual is
 * text, and nothing in it needs the client except the contents rail.
 */

export function ManualSection({
  id, title, audience, children,
}: {
  id: string
  title: string
  /** Who does this, in the role names the sidebar shows. */
  audience?: string[]
  children: React.ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
        <a href={`#${id}`} className="hover:underline underline-offset-4">{title}</a>
      </h2>
      {audience && audience.length > 0 ? (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>For:</span>
          {audience.map((who) => (
            <span key={who}
                  className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 font-medium text-foreground">
              {who}
            </span>
          ))}
        </p>
      ) : null}
      <div className="manual-prose mt-4 flex flex-col gap-4 text-sm leading-relaxed text-foreground/90">
        {children}
      </div>
    </section>
  )
}

export function ManualPart({
  id, number, title, intro,
}: { id: string; number: number; title: string; intro: string }) {
  return (
    <header id={id} className="scroll-mt-20 border-t border-border pt-10 first:border-t-0 first:pt-0">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Part {number}
      </p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">{intro}</p>
    </header>
  )
}

export function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-2 text-base font-semibold">{children}</h3>
}

export function P({ children }: { children: React.ReactNode }) {
  return <p className="max-w-prose">{children}</p>
}

/** A numbered procedure. Each child is one step. */
export function Steps({ children }: { children: React.ReactNode }) {
  return (
    <ol className="manual-steps flex max-w-prose flex-col gap-2.5 [counter-reset:step]">
      {children}
    </ol>
  )
}

export function Step({ children }: { children: React.ReactNode }) {
  return (
    <li className="relative pl-9 [counter-increment:step] before:absolute before:left-0 before:top-0
                   before:flex before:size-6 before:items-center before:justify-center before:rounded-full
                   before:bg-primary before:text-[0.7rem] before:font-semibold before:text-primary-foreground
                   before:content-[counter(step)]">
      {children}
    </li>
  )
}

export function Bullets({ children }: { children: React.ReactNode }) {
  return <ul className="flex max-w-prose list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">{children}</ul>
}

const CALLOUT = {
  note: { icon: Info, label: 'Note', className: 'border-sky-500/30 bg-sky-500/5', iconClass: 'text-sky-600 dark:text-sky-400' },
  tip: { icon: Lightbulb, label: 'Tip', className: 'border-emerald-500/30 bg-emerald-500/5', iconClass: 'text-emerald-600 dark:text-emerald-400' },
  warning: { icon: TriangleAlert, label: 'Important', className: 'border-amber-500/40 bg-amber-500/5', iconClass: 'text-amber-600 dark:text-amber-400' },
} as const

export function Callout({
  kind = 'note', title, children,
}: { kind?: keyof typeof CALLOUT; title?: string; children: React.ReactNode }) {
  const c = CALLOUT[kind]
  const Icon = c.icon
  return (
    <div role="note" className={cn('flex max-w-prose gap-3 rounded-lg border px-4 py-3', c.className)}>
      <Icon className={cn('mt-0.5 size-4 shrink-0', c.iconClass)} aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{title ?? c.label}</p>
        <div className="flex flex-col gap-1.5 text-foreground/85">{children}</div>
      </div>
    </div>
  )
}

/** The name of something on screen, set the way the screen sets it. */
export function Ui({ children }: { children: React.ReactNode }) {
  return (
    <span className="whitespace-nowrap rounded border border-border bg-muted/50 px-1 py-px text-[0.8125rem] font-medium text-foreground">
      {children}
    </span>
  )
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border border-border bg-muted px-1.5 py-px font-mono text-xs font-medium shadow-[inset_0_-1px_0_var(--border)]">
      {children}
    </kbd>
  )
}

/** A two-or-more column reference table. The first row is the header. */
export function RefTable({
  head, rows, caption,
}: { head: string[]; rows: React.ReactNode[][]; caption?: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className="bg-muted/50">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="border-b border-border px-3 py-2 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="align-top even:bg-muted/20 last:[&>td]:border-b-0">
              {row.map((cell, j) => (
                <td key={j} className={cn('border-b border-border px-3 py-2',
                  j === 0 && 'font-medium')}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A horizontal flow of stages, wrapping on a narrow screen. */
export function Flow({ stages }: { stages: Array<{ title: string; who: string }> }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {stages.map((stage, i) => (
        <li key={stage.title} className="flex gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
            {i + 1}
          </span>
          <span className="flex flex-col">
            <span className="font-medium">{stage.title}</span>
            <span className="text-xs text-muted-foreground">{stage.who}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

export function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="group max-w-prose rounded-lg border border-border px-4 py-3 open:bg-muted/20">
      <summary className="cursor-pointer list-none font-medium marker:hidden
                          [&::-webkit-details-marker]:hidden flex items-start justify-between gap-3">
        <span>{q}</span>
        <span aria-hidden="true" className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
      </summary>
      <div className="mt-2 flex flex-col gap-2 text-foreground/85">{children}</div>
    </details>
  )
}
