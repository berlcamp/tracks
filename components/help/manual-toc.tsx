'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export interface OutlinePart {
  id: string
  title: string
  sections: Array<{ id: string; title: string }>
}

/**
 * The manual's contents rail. It marks the section being read and narrows to
 * a search over the section titles; the text itself is left to the browser's
 * own find, which already searches the whole page.
 */
export function ManualToc({ outline }: { outline: OutlinePart[] }) {
  const [active, setActive] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // The rail is rendered twice (folded on a narrow screen, beside the text on a
  // wide one), so the search box's id has to be unique per instance.
  const searchId = useId()

  const ids = useMemo(() => outline.flatMap((p) => p.sections.map((s) => s.id)), [outline])

  useEffect(() => {
    const seen = new Map<string, boolean>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target.id, entry.isIntersecting)
        const first = ids.find((id) => seen.get(id))
        if (first) setActive(first)
      },
      // A section counts as being read while its top is in the upper part of
      // the screen, below the sticky header.
      { rootMargin: '-72px 0px -60% 0px' },
    )
    for (const id of ids) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [ids])

  const q = query.trim().toLowerCase()
  const filtered = q
    ? outline
        .map((part) => ({
          ...part,
          sections: part.sections.filter(
            (s) => s.title.toLowerCase().includes(q) || part.title.toLowerCase().includes(q),
          ),
        }))
        .filter((part) => part.sections.length > 0)
    : outline

  return (
    <nav aria-label="User manual contents" className="flex flex-col gap-3 text-sm">
      <label htmlFor={searchId} className="sr-only">Find a topic</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true" />
        <Input
          id={searchId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a topic"
          className="pl-8"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="px-1 text-muted-foreground">
          No topic is called that. Try your browser&apos;s find (Ctrl+F) to search the text.
        </p>
      ) : (
        <ol className="flex flex-col gap-4">
          {filtered.map((part) => (
            <li key={part.id}>
              <a href={`#${part.id}`}
                 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
                {part.title}
              </a>
              <ol className="mt-1.5 flex flex-col border-l border-border">
                {part.sections.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      aria-current={active === s.id ? 'location' : undefined}
                      className={cn(
                        '-ml-px block border-l-2 border-transparent py-1 pl-3 pr-1 text-muted-foreground',
                        'transition-colors hover:border-border hover:text-foreground',
                        active === s.id && 'border-primary font-medium text-foreground',
                      )}
                    >
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      )}
    </nav>
  )
}
