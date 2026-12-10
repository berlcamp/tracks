'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'

/*
 * The bar across the top of the window while a page is on its way.
 *
 * Three things can be in flight, and the bar runs while any of them is: a link that
 * was clicked and has not landed, a transition a picker started, and a skeleton that
 * is on screen. Each holds a token; the bar finishes when the last is given back.
 */

let active = 0
const listeners = new Set<() => void>()

/** Takes a token. The function returned gives it back, once however often it is called. */
function begin(): () => void {
  active += 1
  listeners.forEach((l) => l())
  let held = true
  return () => {
    if (!held) return
    held = false
    active -= 1
    listeners.forEach((l) => l())
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Runs the bar while `pending` is true: for a `useTransition` around `router.push`. */
export function useLoadingWhile(pending: boolean) {
  useEffect(() => (pending ? begin() : undefined), [pending])
}

/** Runs the bar for as long as it is mounted. Every skeleton carries one. */
export function LoadingSignal() {
  useLoadingWhile(true)
  return null
}

/** Whether a click is going to take this window to another page of the application. */
function leavesThePage(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false
  }
  const link = (event.target as Element | null)?.closest?.('a')
  if (!link || !link.href || link.hasAttribute('download')) return false
  if (link.target && link.target !== '_self') return false
  const to = new URL(link.href, window.location.href)
  if (to.origin !== window.location.origin) return false
  // An export answers with a file, and the page stays where it is.
  if (to.pathname.startsWith('/api/')) return false
  return to.pathname !== window.location.pathname || to.search !== window.location.search
}

/** A click that never lands anywhere must not leave the bar running for good. */
const GIVE_UP_MS = 20_000

type Phase = 'idle' | 'running' | 'finishing'

export function LoadingBar() {
  const busy = useSyncExternalStore(subscribe, () => active > 0, () => false)
  const url = `${usePathname()}?${useSearchParams()}`
  const [phase, setPhase] = useState<Phase>('idle')

  // Listening again for every URL is what gives a click's token back on arrival.
  useEffect(() => {
    let end: (() => void) | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => { clearTimeout(timer); end?.(); end = undefined }
    function onClick(event: MouseEvent) {
      if (!leavesThePage(event)) return
      stop()
      end = begin()
      timer = setTimeout(stop, GIVE_UP_MS)
    }
    // Captured, because <Link> prevents the default before the event bubbles this far.
    document.addEventListener('click', onClick, true)
    return () => { document.removeEventListener('click', onClick, true); stop() }
  }, [url])

  // The short waits let an instant page show no bar at all, and carry the bar over the
  // moment between a click landing and its skeleton mounting.
  useEffect(() => {
    if (busy) {
      const start = setTimeout(() => setPhase('running'), 80)
      return () => clearTimeout(start)
    }
    const finish = setTimeout(
      () => setPhase((p) => (p === 'running' ? 'finishing' : p)), 120)
    const reset = setTimeout(() => setPhase('idle'), 520)
    return () => { clearTimeout(finish); clearTimeout(reset) }
  }, [busy])

  return (
    <div
      aria-hidden
      data-testid="loading-bar"
      data-phase={phase}
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-100 h-[3px] origin-left bg-primary print:hidden',
        phase === 'idle' && 'scale-x-0 opacity-0',
        phase === 'running'
          && 'scale-x-90 opacity-100 transition-transform duration-[8000ms] ease-[cubic-bezier(0.05,0.7,0.1,1)]',
        phase === 'finishing' && 'scale-x-100 opacity-0 transition-all duration-300',
      )}
    />
  )
}
