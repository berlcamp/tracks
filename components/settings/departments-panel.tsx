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
import { SettingsTable, TableCell, TableRow } from './settings-table'
import { FormField } from './sectors-panel'
import { upsertDepartment } from '@/app/actions/settings'
import type { Department } from '@/types/tracks'

/**
 * An office has no sector. Each PPA states its own, and an office's rows print on
 * every sector sheet its PPAs belong to.
 */
export function DepartmentsPanel({ departments }: { departments: Department[] }) {
  const [editing, setEditing] = useState<Department | null>(null)
  const [open, setOpen] = useState(false)

  return (
    <>
      <SettingsTable
        description="The sector is chosen on each PPA, not here. Order is the office's place within every sector's sheet. The band row shows the name with its code appended, so the two cannot drift apart."
        addLabel="Add department"
        onAdd={() => { setEditing(null); setOpen(true) }}
        head={['Code', 'Name', 'SUMMARY no.', 'Order', 'Status', '']}
      >
        {departments.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
              No departments yet.
            </TableCell>
          </TableRow>
        ) : null}
        {departments.map((department) => (
          <TableRow key={department.id}>
            <TableCell className="font-medium">{department.code}</TableCell>
            <TableCell>{department.name}</TableCell>
            <TableCell className="tabular-nums">{department.code_number ?? '—'}</TableCell>
            <TableCell className="tabular-nums">{department.sort_order}</TableCell>
            <TableCell>
              <Badge variant={department.active ? 'secondary' : 'outline'}>
                {department.active ? 'Active' : 'Inactive'}
              </Badge>
            </TableCell>
            <TableCell>
              <Button size="sm" variant="ghost"
                      onClick={() => { setEditing(department); setOpen(true) }}>
                Edit
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </SettingsTable>

      <DepartmentDialog department={editing} open={open} onOpenChange={setOpen} />
    </>
  )
}

/**
 * A thin shell; the form is remounted by `key` whenever the department being
 * edited changes.
 *
 * The reset used to live in the Dialog's own `onOpenChange`, which never ran:
 * the panel opens this by setting state directly, and Radix calls
 * `onOpenChange` only for interactions it owns. Radix does unmount the content,
 * so the `defaultValue` text inputs were fine — but Active is `useState` on this
 * component, which stayed mounted, so it showed the previously edited
 * department's value.
 */
function DepartmentDialog({ department, open, onOpenChange }: {
  department: Department | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open ? (
          <DepartmentForm
            key={department?.id ?? 'new'}
            department={department}
            onOpenChange={onOpenChange}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function DepartmentForm({ department, onOpenChange }: {
  department: Department | null
  onOpenChange: (open: boolean) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState(department?.active ?? true)
  const [pending, startTransition] = useTransition()

  return (
    <>
        <DialogHeader>
          <DialogTitle>{department ? 'Edit department' : 'Add department'}</DialogTitle>
          <DialogDescription>
            The office&apos;s name and code as the AIP form prints them.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            setError(null)
            const form = new FormData(event.currentTarget)
            startTransition(async () => {
              const result = await upsertDepartment({
                id: department?.id,
                code: String(form.get('code') ?? ''),
                name: String(form.get('name') ?? ''),
                codeNumber: String(form.get('codeNumber') ?? ''),
                sortOrder: String(form.get('sortOrder') ?? '0'),
                active,
              })
              if (!result.ok) { setError(result.error); return }
              toast.success(department ? 'Department updated.' : 'Department added.')
              onOpenChange(false)
            })
          }}
        >
          <FormField label="Code" name="code" defaultValue={department?.code} required
                     placeholder="CMO" />

          <FormField label="Name" name="name" defaultValue={department?.name} required
                     placeholder="City Mayor's Office"
                     hint="The band row prints this with the code appended." />

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="SUMMARY code no." name="codeNumber"
                       defaultValue={department?.code_number?.toString() ?? ''} />
            <FormField label="Sort order" name="sortOrder"
                       defaultValue={String(department?.sort_order ?? 0)} required />
            <div className="flex items-end gap-3 pb-2">
              <Switch id="dept-active" checked={active} onCheckedChange={setActive} />
              <Label htmlFor="dept-active">Active</Label>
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
