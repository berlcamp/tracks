'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dateTime } from '@/lib/format'
import { badgeText, type AppNotification } from '@/lib/notifications/model'
import { cn } from '@/lib/utils'

const EVERY = 60_000

/**
 * What has happened to the AIPs and PPAs this person answers for. Opening the list is
 * reading it: the badge clears, and what was new stays marked until it is closed.
 *
 * The shell keys this by the role and office worked as, so switching starts afresh.
 */
export function NotificationBell() {
  const pathname = usePathname()
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const opened = useRef(false)
  const asked = useRef(0)

  const read = useCallback(async (): Promise<AppNotification[] | null> => {
    const turn = ++asked.current
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' })
      if (!response.ok) throw new Error(String(response.status))
      const { items: next } = await response.json() as { items: AppNotification[] }
      // A slow answer must not put back what a later one replaced.
      if (turn !== asked.current) return null
      setItems(next)
      setFailed(false)
      return next
    } catch {
      if (turn === asked.current) setFailed(true)
      return null
    }
  }, [])

  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible' && !opened.current) void read()
    }
    look()
    const timer = setInterval(look, EVERY)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [read, pathname])

  const change = async (next: boolean) => {
    opened.current = next
    setOpen(next)
    if (!next) {
      setItems((now) => now?.map((item) => ({ ...item, unread: false })) ?? null)
      return
    }
    const latest = await read()
    if (!latest?.some((item) => item.unread)) return
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ until: latest[0]!.at }),
    }).catch(() => {}) // Still unread next time, which is the safe way to fail.
  }

  const unread = items?.filter((item) => item.unread).length ?? 0

  return (
    <Popover open={open} onOpenChange={(next) => void change(next)}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost" size="icon" className="relative shrink-0"
          aria-label={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'}
        >
          <Bell className="size-4" />
          {unread > 0 && !open ? (
            <span aria-hidden className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white tabular-nums">
              {badgeText(unread)}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end" aria-label="Notifications"
        className="w-[min(24rem,calc(100vw-1rem))] gap-0 p-0"
      >
        <p className="border-b border-border px-4 py-3 font-medium">Notifications</p>
        <div className="max-h-[min(28rem,70svh)] overflow-y-auto">
          {items === null ? (
            <p className="px-4 py-6 text-muted-foreground">
              {failed ? 'Notifications could not be read. Close this and try again.' : 'Reading…'}
            </p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-muted-foreground">Nothing in the last 30 days.</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.key}>
                  <Entry item={item} onFollow={() => void change(false)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const DOT: Record<AppNotification['tone'], string> = {
  neutral: 'bg-primary', good: 'bg-primary', returned: 'bg-amber-500',
}

function Entry({ item, onFollow }: { item: AppNotification; onFollow: () => void }) {
  return (
    <Link
      href={item.href as never} prefetch={false} onClick={onFollow}
      className={cn(
        'flex gap-3 px-4 py-3 outline-none hover:bg-muted focus-visible:bg-muted',
        item.unread && 'bg-muted/50',
      )}
    >
      <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', item.unread && DOT[item.tone])} />
      <span className="grid min-w-0 gap-0.5">
        <span className={cn(item.unread && 'font-medium')}>
          {item.unread ? <span className="sr-only">New: </span> : null}
          {item.title}
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{item.subject}</span>
        {item.reason ? <span className="line-clamp-2 text-xs">“{item.reason}”</span> : null}
        <span className="text-xs text-muted-foreground">
          {item.actor ? `${item.actor} · ` : ''}{dateTime(item.at)}
        </span>
      </span>
    </Link>
  )
}
