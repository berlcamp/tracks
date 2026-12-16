'use client'

import { useOptimistic, useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { setDemoMode } from '@/app/actions/settings'

/**
 * The Demo mode switch. It is stored and nothing reads it yet, which the panel
 * says. `enabled` is null when the setting could not be read.
 */
export function DemoPanel({ enabled }: { enabled: boolean | null }) {
  const [pending, startTransition] = useTransition()
  const [on, setOn] = useOptimistic(enabled ?? false)

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border px-5 py-4">
      <div className="max-w-2xl">
        <div className="flex items-center gap-2">
          <Label htmlFor="demo-mode" className="text-base font-medium">Demo mode</Label>
          {enabled === null
            ? null
            : <Badge variant={on ? 'default' : 'secondary'}>{on ? 'On' : 'Off'}</Badge>}
        </div>
        <p id="demo-mode-note" className="mt-1.5 text-sm text-muted-foreground">
          {enabled === null
            ? 'This setting could not be read, so it cannot be changed right now.'
            : 'The choice is saved for everyone, but it does not change anything in TRACKS yet.'}
        </p>
      </div>

      <Switch
        id="demo-mode"
        aria-describedby="demo-mode-note"
        className="mt-1"
        checked={on}
        disabled={pending || enabled === null}
        onCheckedChange={(next) =>
          startTransition(async () => {
            setOn(next)
            const result = await setDemoMode(next)
            if (result.ok) toast.success(next ? 'Demo mode is on.' : 'Demo mode is off.')
            else toast.error(result.error)
          })}
      />
    </div>
  )
}
