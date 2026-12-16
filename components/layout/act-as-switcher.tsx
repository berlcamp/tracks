'use client'

import { useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { actAs } from '@/app/actions/act-as'
import { useLoadingWhile } from '@/components/layout/loading-bar'
import { Button } from '@/components/ui/button'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { isOfficeRole } from '@/lib/auth/act-as'
import { officeSwitchDestination } from '@/lib/auth/office'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import type { UserRole } from '@/types/tracks'

const SELF = 'self'
const ROLES = Object.keys(ROLE_LABELS) as UserRole[]

interface Acting {
  role: UserRole | null
  departmentId: string | null
}

function useActAs() {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  useLoadingWhile(pending)

  const go = (next: { role: UserRole; departmentId: string | null } | null) =>
    startTransition(async () => {
      const result = await actAs(next)
      if (!result.ok) { toast.error(result.error); return }
      // A document open now may be one the next role cannot read.
      router.push(officeSwitchDestination(pathname) as never)
      router.refresh()
    })
  return { pending, go }
}

/**
 * A super administrator's way to test as any role in any office. Department stands
 * idle for a city-wide role, which belongs to no office.
 */
export function ActAsSwitcher({ acting, departments }: {
  acting: Acting
  departments: { id: string; code: string; name: string }[]
}) {
  const { pending, go } = useActAs()
  const inOffice = acting.role !== null && isOfficeRole(acting.role)

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Select
        value={acting.role ?? SELF}
        disabled={pending}
        onValueChange={(value) => {
          if (value === SELF) { go(null); return }
          const role = value as UserRole
          go({
            role,
            departmentId: isOfficeRole(role)
              ? acting.departmentId ?? departments[0]?.id ?? null : null,
          })
        }}
      >
        <SelectTrigger size="sm" className="w-32 min-w-0 sm:w-56" aria-label="Test as role">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SELF}>Super Administrator</SelectItem>
          {ROLES.map((role) => (
            <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={inOffice ? acting.departmentId ?? '' : ''}
        disabled={pending || !inOffice}
        onValueChange={(departmentId) => {
          if (acting.role) go({ role: acting.role, departmentId })
        }}
      >
        <SelectTrigger size="sm" className="w-28 min-w-0 sm:w-64" aria-label="Test as department">
          <SelectValue placeholder="City-wide" />
        </SelectTrigger>
        <SelectContent>
          {departments.map((department) => (
            <SelectItem key={department.id} value={department.id}>{department.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** On every page while testing: what is saved is real, and the way back. */
export function ActAsBanner({ label }: { label: string }) {
  const { pending, go } = useActAs()
  return (
    <div role="status"
         className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-amber-500/40 bg-amber-500/10 px-4 py-1.5 text-sm">
      <span>
        Testing as <strong>{label}</strong>. Anything you save is real and recorded under your name.
      </span>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => go(null)}>
        Back to Super Administrator
      </Button>
    </div>
  )
}
