import { requireRole } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SectorsPanel } from '@/components/settings/sectors-panel'
import { DepartmentsPanel } from '@/components/settings/departments-panel'
import { PeriodsPanel } from '@/components/settings/periods-panel'
import { UsersPanel } from '@/components/settings/users-panel'
import { StatutoryFundsPanel } from '@/components/settings/statutory-funds-panel'
import { DemoPanel } from '@/components/settings/demo-panel'
import { ProcurementModesPanel } from '@/components/settings/procurement-modes-panel'
import { listFundsWithDepartments } from '@/lib/data/statutory'
import { listProcurementModes } from '@/lib/data/ppmp'
import type { AipPeriod, Department, Sector, UserRole } from '@/types/tracks'

export const dynamic = 'force-dynamic'

interface UserRow {
  id: string
  role: UserRole
  status: 'active' | 'inactive'
  department_id: string | null
  profile: { id: string; email: string; full_name: string; global_role: 'super_admin' | 'user' } | null
}

interface InviteRow {
  id: string
  email: string
  full_name: string
  role: UserRole
  department_id: string | null
  status: string
  expires_at: string
}

export default async function SettingsPage() {
  const session = await requireRole(['planning_admin'])
  const supabase = await createClient()

  const [sectors, departments, periods, users, invites, funds, modes, demo] = await Promise.all([
    supabase.from('sectors').select('*').order('sort_order'),
    supabase.from('departments').select('*').order('sort_order'),
    supabase.from('aip_periods').select('*').order('year', { ascending: false }),
    // Named, because user_roles points at profiles twice (profile_id and
    // created_by) and PostgREST refuses to guess which one "profiles" means.
    supabase.from('user_roles')
      .select('id, role, status, department_id, '
        + 'profile:profiles!user_roles_profile_id_fkey(id, email, full_name, global_role)'),
    supabase.from('invites').select('*').order('created_at', { ascending: false }),
    listFundsWithDepartments(),
    listProcurementModes({ includeInactive: true }),
    supabase.from('lgu_settings').select('demo_mode').maybeSingle<{ demo_mode: boolean }>(),
  ])

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sectors, departments, statutory funds, AIP periods and access — the City
          Planning Office&apos;s reference data.
        </p>
      </div>

      <Tabs defaultValue="sectors">
        <TabsList>
          <TabsTrigger value="sectors">Sectors</TabsTrigger>
          <TabsTrigger value="departments">Departments</TabsTrigger>
          <TabsTrigger value="funds">Statutory funds</TabsTrigger>
          <TabsTrigger value="modes">Procurement modes</TabsTrigger>
          <TabsTrigger value="periods">AIP periods</TabsTrigger>
          <TabsTrigger value="users">Access</TabsTrigger>
          <TabsTrigger value="demo">Demo</TabsTrigger>
        </TabsList>

        <TabsContent value="sectors" className="mt-5">
          <SectorsPanel sectors={(sectors.data ?? []) as Sector[]} />
        </TabsContent>
        <TabsContent value="departments" className="mt-5">
          <DepartmentsPanel
            departments={(departments.data ?? []) as Department[]}
          />
        </TabsContent>
        <TabsContent value="funds" className="mt-5">
          <StatutoryFundsPanel
            funds={funds}
            departments={(departments.data ?? []) as Department[]}
          />
        </TabsContent>
        <TabsContent value="modes" className="mt-5">
          <ProcurementModesPanel modes={modes} />
        </TabsContent>
        <TabsContent value="periods" className="mt-5">
          <PeriodsPanel periods={(periods.data ?? []) as AipPeriod[]} />
        </TabsContent>
        <TabsContent value="users" className="mt-5">
          <UsersPanel
            users={(users.data ?? []) as unknown as UserRow[]}
            invites={(invites.data ?? []) as InviteRow[]}
            departments={(departments.data ?? []) as Department[]}
            selfProfileId={session.profile.id}
          />
        </TabsContent>
        <TabsContent value="demo" className="mt-5">
          <DemoPanel enabled={demo.error ? null : demo.data?.demo_mode ?? false} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
