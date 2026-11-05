'use client'

import { useTransition } from 'react'
import { PackagePlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { openPpmpsForPeriod } from '@/app/actions/ppmp'

/**
 * Opens a procurement plan for every accepted document of the one on screen.
 *
 * The page decides whether to show it: there has to be an accepted document
 * with no plan yet, and a period that has got far enough for encoding to open.
 * The database judges the same two things again when the button is pressed, so
 * this is a convenience rather than the rule. The document is the (period,
 * kind, fund) triple the consolidated view is reading, which is why it is
 * passed whole — opening the annual programme's plans must not open a fund's.
 */
export function OpenPpmpControl({ periodId, kind, fundId, eligibleCount, openCount }: {
  periodId: string
  kind: 'annual' | 'supplemental'
  fundId: string | null
  /** Accepted documents of this programme. */
  eligibleCount: number
  /** Of those, how many already have a plan; null when that could not be read. */
  openCount: number | null
}) {
  const [pending, startTransition] = useTransition()
  if (openCount === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Could not read which plans are open. Reload to try again.
      </p>
    )
  }
  const waiting = eligibleCount - openCount
  if (waiting <= 0) return null

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await openPpmpsForPeriod({ periodId, kind, fundId })
          if (!result.ok) { toast.error(result.error); return }
          const opened = result.data.opened
          toast.success(opened === 1 ? 'Opened 1 plan.' : `Opened ${opened} plans.`)
        })}
    >
      <PackagePlus className="size-4" />
      {pending ? 'Opening…' : `Open PPMP (${waiting})`}
    </Button>
  )
}
