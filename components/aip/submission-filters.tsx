'use client'

import { useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useLoadingWhile } from '@/components/layout/loading-bar'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'

const ANY = 'any'

/**
 * Submissions by sector and by office. In the URL, like the programme year, so a
 * sector officer can bookmark their own sector's list or send it to somebody.
 */
export function SubmissionFilters({ sectors, departments, sectorId, departmentId }: {
  sectors: { id: string; name: string }[]
  /** Empty for an office's own list, which is one office already. */
  departments: { id: string; name: string }[]
  sectorId: string | null
  departmentId: string | null
}) {
  const [pending, startTransition] = useTransition()
  useLoadingWhile(pending)
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  function go(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    const query = next.toString()
    startTransition(() => router.push((query ? `${pathname}?${query}` : pathname) as never))
  }

  return (
    <div className="flex flex-wrap items-end gap-4">
      <Picker id="submission-sector" label="Sector" all="All sectors" className="w-56"
              value={sectorId} options={sectors} onChange={(id) => go({ sector: id })} />
      {departments.length > 0 ? (
        <Picker id="submission-department" label="Department" all="All departments"
                className="w-80 max-w-full"
                value={departmentId} options={departments}
                onChange={(id) => go({ department: id })} />
      ) : null}
      {sectorId || departmentId ? (
        <Button variant="ghost" onClick={() => go({ sector: null, department: null })}>
          Clear filters
        </Button>
      ) : null}
    </div>
  )
}

function Picker({ id, label, all, className, value, options, onChange }: {
  id: string
  label: string
  all: string
  className: string
  value: string | null
  options: { id: string; name: string }[]
  onChange: (id: string | null) => void
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value ?? ANY} onValueChange={(next) => onChange(next === ANY ? null : next)}>
        <SelectTrigger id={id} className={className}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{all}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
