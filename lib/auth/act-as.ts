import type { UserRole } from '@/types/tracks'

/**
 * The role a super administrator is testing as, 'dept_head:<department id>' or
 * 'budget'. Forwarded to Postgres as a header on every request, like the office in
 * ./office.ts, and honoured only for a super administrator (0038): while it is set
 * the database treats them as that role and nothing more.
 *
 * A session cookie, so closing the browser ends the test.
 */
export const ACT_AS_COOKIE = 'tracks-act-as' as const
export const ACT_AS_HEADER = 'x-tracks-act-as' as const

export function isOfficeRole(role: UserRole): boolean {
  return role === 'dept_encoder' || role === 'dept_head'
}

/** What the cookie holds, or null when an office role has no office to act in. */
export function actAsValue(role: UserRole, departmentId: string | null): string | null {
  if (!isOfficeRole(role)) return role
  return departmentId ? `${role}:${departmentId}` : null
}
