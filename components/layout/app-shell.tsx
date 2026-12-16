import { cookies } from 'next/headers'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Separator } from '@/components/ui/separator'
import type { SessionContext } from '@/lib/auth/session'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import { visibleNav } from '@/lib/nav'
import { NotificationBell } from '@/components/notifications/notification-bell'
import { listActiveDepartments } from '@/lib/data/aip'
import { ActAsBanner, ActAsSwitcher } from './act-as-switcher'
import { AppSidebar } from './app-sidebar'
import { OfficeSwitcher } from './office-switcher'
import { ThemeToggle } from './theme-toggle'
import { UserMenu } from './user-menu'

export async function AppShell({
  session, children,
}: {
  session: SessionContext
  children: React.ReactNode
}) {
  const sections = visibleNav(session.role, session.isSuperAdmin, session.department !== null)

  const roleLabel = session.isSuperAdmin && !session.role
    ? 'Administrator'
    : session.role ? ROLE_LABELS[session.role] : 'No role assigned'

  // Read the collapse state on the server so a collapsed rail does not flash
  // open on first paint. The cookie name is the one SidebarProvider writes.
  const store = await cookies()
  const offices = session.canActAs ? await listActiveDepartments() : []
  const defaultOpen = store.get('sidebar_state')?.value !== 'false'

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar
        sections={sections}
        subtitle={session.department?.code ?? 'City Planning Office'}
        switcher={session.memberships.length > 1 ? (
          <OfficeSwitcher
            currentId={session.department?.id ?? null}
            offices={session.memberships.map((m) => ({
              departmentId: m.department.id,
              code: m.department.code,
              name: m.department.display_name,
              roleLabel: ROLE_LABELS[m.role],
            }))}
          />
        ) : undefined}
      />
      {/* SidebarInset ships `w-full`, which measures the wrapper's full width and
          then sits *after* the 256px rail — pushing the document 256px wider than
          the viewport. `w-auto flex-1 min-w-0` makes it take the remaining space
          instead, and lets a wide grid scroll inside its own container rather
          than scrolling the page. */}
      <SidebarInset className="w-auto min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 h-4" />
          <span className={session.canActAs
            ? 'hidden truncate text-sm text-muted-foreground lg:inline'
            : 'truncate text-sm text-muted-foreground'}>
            {session.department ? session.department.display_name : 'City-wide'}
          </span>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {session.canActAs ? (
              <ActAsSwitcher
                acting={session.isActing
                  ? { role: session.role, departmentId: session.department?.id ?? null }
                  : { role: null, departmentId: null }}
                departments={offices.map((d) => ({
                  id: d.id, code: d.code, name: d.display_name,
                }))}
              />
            ) : null}
            <ThemeToggle />
            <NotificationBell key={`${session.role}:${session.department?.id}`} />
            <UserMenu
              fullName={session.profile.full_name}
              email={session.profile.email}
              avatarUrl={session.profile.avatar_url}
              roleLabel={roleLabel}
              compact={session.canActAs}
            />
          </div>
        </header>
        {session.isActing ? (
          <ActAsBanner label={session.department
            ? `${roleLabel}, ${session.department.display_name}` : roleLabel} />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
