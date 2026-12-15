import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ACT_AS_COOKIE } from './act-as'
import { createClient } from '@/lib/supabase/server'
import type { Department, Profile, UserRole } from '@/types/tracks'

/** One office a person holds, and their role in it. */
export interface Membership {
  id: string
  role: UserRole
  department: Department
}

export interface SessionContext {
  profile: Profile
  /** False while a super administrator is testing as a role: see `canActAs`. */
  isSuperAdmin: boolean
  /** Holds super_admin, testing or not. Opens the role switcher and nothing else. */
  canActAs: boolean
  /** Testing as `role` in `department` rather than holding them. */
  isActing: boolean
  /** The role held in the office being worked as, or the city-wide role. */
  role: UserRole | null
  /** The office being worked as, or null for a city-wide role. */
  department: Department | null
  /**
   * Every office this person holds, the one being worked as included. Empty
   * for a city-wide role. More than one is what shows the office switcher.
   */
  memberships: Membership[]
}

/**
 * Resolve the signed-in user's context.
 *
 * Returns null when there is no session, or when the session has no `tracks`
 * profile — an uninvited Google account. Callers redirect; they never fall
 * through to rendering data. RLS returns zero rows regardless, but a page that
 * renders an empty grid to a stranger is still a page a stranger reached.
 *
 * `cache()` is per request, never across requests: the layout and the page both
 * ask, and one render should pay for the answer once.
 */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient()

  // The proxy has already asked the auth server about this session. getClaims()
  // verifies the token's signature here, and goes back to the auth server itself
  // when the project's signing key is a shared secret.
  const { data: auth } = await supabase.auth.getClaims()
  const userId = auth?.claims.sub
  if (!userId) return null

  // A person may hold several offices and works as one of them per request.
  // WHICH one is the database's answer, not a choice re-made here: asking
  // `current_membership_id()` means the office this page says you are working
  // as is the office every policy on the page is judging you as.
  //
  // The roles come embedded in the profile, so this is one wait and not two.
  // The foreign key is named because user_roles points at profiles twice.
  type RoleRow = { id: string; role: UserRole; department: Department | null }
  const testing = (await cookies()).has(ACT_AS_COOKIE)
  const [{ data }, { data: currentId }, { data: acting }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, roles:user_roles!user_roles_profile_id_fkey('
        + 'id, role, department:departments(*))')
      .eq('auth_user_id', userId)
      .eq('roles.status', 'active')
      .order('created_at', { referencedTable: 'roles' })
      .maybeSingle<Profile & { roles: RoleRow[] }>(),
    supabase.rpc('current_membership_id'),
    // The database's answer again: a cookie it does not honour is not a test.
    testing ? supabase.rpc('acting_as') : { data: null },
  ])
  if (!data) return null

  const { roles: rows, ...profile } = data
  const current = rows.find((row) => row.id === currentId) ?? null
  // An office that has been deactivated cannot be worked as, so it is not
  // offered — the database would fall back past it anyway.
  const memberships = rows
    .filter((row): row is Membership => row.department !== null && row.department.active)

  const canActAs = profile.global_role === 'super_admin'
  const actingAs = acting as { role: UserRole; department_id: string | null } | null
  if (actingAs) {
    const { data: department } = actingAs.department_id
      ? await supabase.from('departments').select('*')
        .eq('id', actingAs.department_id).maybeSingle<Department>()
      : { data: null }
    return {
      profile, isSuperAdmin: false, canActAs, isActing: true,
      // No memberships: the offices this person really holds are not the test's.
      role: actingAs.role, department, memberships: [],
    }
  }

  return {
    profile,
    isSuperAdmin: canActAs,
    canActAs,
    isActing: false,
    role: current?.role ?? null,
    department: current?.department ?? null,
    memberships,
  }
})

export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/no-access')
  return ctx
}

export async function requireRole(roles: UserRole[]): Promise<SessionContext> {
  const ctx = await requireSession()
  if (!ctx.isSuperAdmin && (!ctx.role || !roles.includes(ctx.role))) redirect('/dashboard')
  return ctx
}

/** A department user always operates inside their own office. */
export async function requireDepartment(): Promise<SessionContext & { department: Department }> {
  const ctx = await requireRole(['dept_encoder', 'dept_head'])
  if (!ctx.department) redirect('/dashboard')
  return ctx as SessionContext & { department: Department }
}
