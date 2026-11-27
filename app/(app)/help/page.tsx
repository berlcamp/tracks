import type { Metadata } from 'next'
import { requireSession } from '@/lib/auth/session'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import { ManualContent, OUTLINE, ROLE_START, sectionTitle } from '@/components/help/manual-content'
import { ManualToc } from '@/components/help/manual-toc'

export const metadata: Metadata = { title: 'User manual · TRACKS' }

/**
 * The user manual. One long page rather than a page per topic, so the
 * browser's own find searches all of it, and every topic has an anchor that
 * can be sent as a link.
 */
export default async function HelpPage() {
  const session = await requireSession()
  const start = session.role ? ROLE_START[session.role] : null
  const roleLabel = session.role ? ROLE_LABELS[session.role] : null

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-10">
      <article className="min-w-0 flex-1">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">User manual</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            How to use TRACKS for the City of Bayugan&apos;s Annual Investment Program, from
            encoding a PPA to printing the approved programme, planning procurement and
            recording execution. Use the contents to jump to a topic, or your browser&apos;s
            find (Ctrl+F / ⌘F) to search the whole manual.
          </p>
        </header>

        {start && roleLabel ? (
          <aside aria-labelledby="start-here"
                 className="mt-6 rounded-xl border border-primary/30 bg-primary/5 px-5 py-4">
            <h2 id="start-here" className="text-sm font-semibold">
              Start here — you are signed in as {roleLabel}
              {session.department ? `, ${session.department.display_name}` : ''}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{start.summary}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {start.sections.map((id) => (
                <li key={id}>
                  <a href={`#${id}`}
                     className="inline-flex min-h-9 items-center rounded-md border border-border bg-background px-3 text-sm
                                font-medium transition-colors hover:bg-muted focus-visible:outline-none
                                focus-visible:ring-2 focus-visible:ring-ring">
                    {sectionTitle(id)}
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        ) : null}

        {/* On a narrow screen the contents fold away above the text. */}
        <details className="mt-6 rounded-lg border border-border px-4 py-3 xl:hidden">
          <summary className="cursor-pointer text-sm font-medium">Contents</summary>
          <div className="mt-3"><ManualToc outline={OUTLINE} /></div>
        </details>

        <div className="mt-10">
          <ManualContent />
        </div>

        <p className="mt-16 border-t border-border pt-6 text-xs text-muted-foreground">
          Something here does not match what you see on screen? Tell the City Planning Office,
          so the manual can be corrected.
        </p>
      </article>

      <div className="hidden w-64 shrink-0 xl:block">
        <div className="sticky top-20 max-h-[calc(100svh-6rem)] overflow-y-auto pb-6 pr-1">
          <ManualToc outline={OUTLINE} />
        </div>
      </div>
    </div>
  )
}
