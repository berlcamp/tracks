'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { FormField } from './sectors-panel'
import { SettingsTable, TableCell, TableRow } from './settings-table'
import { saveProcurementMode } from '@/app/actions/ppmp'
import type { ProcurementMode } from '@/types/tracks'

/**
 * The modes of procurement a line can name. There is no Delete: a line points
 * at its mode, so a mode that has been used is retired by deactivating it,
 * which takes it out of the choices without disturbing the plans that name it.
 */
export function ProcurementModesPanel({ modes }: { modes: ProcurementMode[] }) {
  const [editing, setEditing] = useState<ProcurementMode | null>(null)
  const [open, setOpen] = useState(false)
  const nextOrder = modes.reduce((max, m) => Math.max(max, m.sort_order), 0) + 1

  return (
    <>
      <SettingsTable
        description="The modes a PPMP line can be procured by. A mode cannot be deleted once plans may name it; deactivate it to take it out of the choices."
        addLabel="Add mode"
        onAdd={() => { setEditing(null); setOpen(true) }}
        head={['Mode', 'Order', 'Status', '']}
      >
        {modes.length === 0 ? (
          <TableRow>
            <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
              No modes yet.
            </TableCell>
          </TableRow>
        ) : null}
        {modes.map((mode) => (
          <TableRow key={mode.id}>
            <TableCell className="font-medium">{mode.name}</TableCell>
            <TableCell className="tabular-nums">{mode.sort_order}</TableCell>
            <TableCell>
              <Badge variant={mode.active ? 'secondary' : 'outline'}>
                {mode.active ? 'Active' : 'Inactive'}
              </Badge>
            </TableCell>
            <TableCell>
              <Button size="sm" variant="ghost"
                      onClick={() => { setEditing(mode); setOpen(true) }}>
                Edit
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </SettingsTable>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          {open ? (
            <ModeForm key={editing?.id ?? 'new'} mode={editing}
                      defaultOrder={nextOrder} onOpenChange={setOpen} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

function ModeForm({ mode, defaultOrder, onOpenChange }: {
  mode: ProcurementMode | null
  defaultOrder: number
  onOpenChange: (open: boolean) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState(mode?.active ?? true)
  const [pending, startTransition] = useTransition()

  return (
    <>
      <DialogHeader>
        <DialogTitle>{mode ? 'Edit mode' : 'Add mode'}</DialogTitle>
        <DialogDescription>
          Lines are offered the active modes in this order.
        </DialogDescription>
      </DialogHeader>

      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          setError(null)
          const form = new FormData(event.currentTarget)
          startTransition(async () => {
            const result = await saveProcurementMode({
              id: mode?.id,
              name: String(form.get('name') ?? ''),
              sortOrder: Number(form.get('sortOrder') ?? 0),
              active,
            })
            if (!result.ok) { setError(result.error); return }
            toast.success(mode ? 'Mode updated.' : 'Mode added.')
            onOpenChange(false)
          })
        }}
      >
        <FormField label="Name" name="name" defaultValue={mode?.name} required
                   placeholder="Small Value Procurement" />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Sort order" name="sortOrder"
                     defaultValue={String(mode?.sort_order ?? defaultOrder)} required />
          <div className="flex items-end gap-3 pb-2">
            <Switch id="mode-active" checked={active} onCheckedChange={setActive} />
            <Label htmlFor="mode-active">Active</Label>
          </div>
        </div>

        {error ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </form>
    </>
  )
}
