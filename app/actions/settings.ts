'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireRole, requireSession } from '@/lib/auth/session'
import {
  departmentSchema, inviteSchema, membershipSchema, periodSchema, roleAssignmentSchema,
  sectorSchema,
} from '@/lib/validations/settings'
import { routes } from '@/lib/routes'
import { fail, type ActionResult } from './types'

/**
 * Reference data and users. All of it belongs to the City Planning Office —
 * `requireRole` keeps the page out of other hands and the RLS policies
 * (tracks.is_planning_admin) refuse the write regardless.
 */

export async function upsertSector(input: unknown): Promise<ActionResult> {
  try {
    await requireRole(['planning_admin'])
    const parsed = sectorSchema.parse(input)
    const supabase = await createClient()

    const payload = {
      code: parsed.code,
      name: parsed.name,
      sheet_name: parsed.sheetName,
      heading: parsed.heading,
      summary_label: parsed.summaryLabel,
      sort_order: parsed.sortOrder,
      active: parsed.active,
    }

    const { error } = parsed.id
      ? await supabase.from('sectors').update(payload).eq('id', parsed.id)
      : await supabase.from('sectors').insert(payload)

    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsSectors)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function upsertDepartment(input: unknown): Promise<ActionResult> {
  try {
    await requireRole(['planning_admin'])
    const parsed = departmentSchema.parse(input)
    const supabase = await createClient()

    const payload = {
      code: parsed.code,
      name: parsed.name,
      // The band row prints "City Mayor's Office (CMO)" — derived, so the two
      // can never drift apart the way they do in a spreadsheet.
      display_name: `${parsed.name} (${parsed.code})`,
      code_number: parsed.codeNumber,
      sort_order: parsed.sortOrder,
      active: parsed.active,
    }

    const { error } = parsed.id
      ? await supabase.from('departments').update(payload).eq('id', parsed.id)
      : await supabase.from('departments').insert(payload)

    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsDepartments)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function upsertPeriod(input: unknown): Promise<ActionResult> {
  try {
    const session = await requireRole(['planning_admin'])
    const parsed = periodSchema.parse(input)
    const supabase = await createClient()

    const payload = {
      year: parsed.year,
      title: parsed.title,
      draft_label: parsed.draftLabel,
      nta_amount: parsed.ntaAmount,
    }

    const { error } = parsed.id
      ? await supabase.from('aip_periods').update(payload).eq('id', parsed.id)
      : await supabase.from('aip_periods')
          .insert({ ...payload, created_by: session.profile.id })

    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsPeriods)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function setPeriodStatus(periodId: string, status: string): Promise<ActionResult> {
  try {
    await requireSession()
    const supabase = await createClient()
    const { error } = await supabase.rpc('set_period_status', {
      p_period_id: periodId,
      p_status: status,
    })
    if (error) throw new Error(error.message)
    revalidatePath(routes.settingsPeriods)
    revalidatePath(routes.consolidated)
    revalidatePath(routes.dashboard)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/**
 * Invite someone — or, when the address already belongs to somebody with
 * access, give them the office directly. An invitation is only ever claimed on
 * a FIRST sign-in (`claim_invite` returns early for a bound profile), so one
 * addressed to an existing person would sit pending and never take effect.
 */
export async function inviteUser(
  input: unknown,
): Promise<ActionResult<{ added: boolean }>> {
  try {
    const session = await requireRole(['planning_admin'])
    const parsed = inviteSchema.parse(input)
    const supabase = await createClient()

    const { data: existing } = await supabase
      .from('profiles').select('id, auth_user_id').eq('email', parsed.email)
      .maybeSingle<{ id: string; auth_user_id: string | null }>()

    if (existing?.auth_user_id) {
      if (!parsed.departmentId) {
        throw new Error(
          'That address already has access. A city-wide role is changed from the '
          + 'Access table, not by inviting them again.')
      }
      await insertMembership(supabase, {
        profileId: existing.id,
        role: parsed.role as 'dept_encoder' | 'dept_head',
        departmentId: parsed.departmentId,
      }, session.profile.id)
      revalidatePath(routes.settingsUsers)
      return { ok: true, data: { added: true } }
    }

    const { error } = await supabase.from('invites').insert({
      email: parsed.email,
      full_name: parsed.fullName,
      role: parsed.role,
      department_id: parsed.departmentId,
      invited_by: session.profile.id,
    })

    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsUsers)
    return { ok: true, data: { added: false } }
  } catch (error) {
    return fail(error)
  }
}

/** Give somebody who already has access another office to work as. */
export async function addMembership(input: unknown): Promise<ActionResult> {
  try {
    const session = await requireRole(['planning_admin'])
    const parsed = membershipSchema.parse(input)
    const supabase = await createClient()
    await insertMembership(supabase, parsed, session.profile.id)
    revalidatePath(routes.settingsUsers)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

async function insertMembership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  membership: { profileId: string; role: 'dept_encoder' | 'dept_head'; departmentId: string },
  createdBy: string,
) {
  const { error } = await supabase.from('user_roles').insert({
    profile_id: membership.profileId,
    role: membership.role,
    department_id: membership.departmentId,
    created_by: createdBy,
  })
  if (error) throw new Error(friendly(error.message))
}

export async function revokeInvite(inviteId: string): Promise<ActionResult> {
  try {
    await requireRole(['planning_admin'])
    const supabase = await createClient()
    const { error } = await supabase
      .from('invites').update({ status: 'revoked' }).eq('id', inviteId)
    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsUsers)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/**
 * Deleting an invitation removes it outright, where revoking keeps it on
 * record as revoked. Either way the address can no longer claim it.
 */
export async function deleteInvite(inviteId: string): Promise<ActionResult> {
  try {
    await requireRole(['planning_admin'])
    const supabase = await createClient()
    const { error } = await supabase.from('invites').delete().eq('id', inviteId)
    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsUsers)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/**
 * Change the role, or the office, one row of the Access table grants. It is
 * the membership that changes, not the person, so somebody with two offices
 * keeps the other one exactly as it was.
 *
 * An administrator cannot edit their own row here: demoting yourself out of
 * planning_admin mid-request would lock you out of the page you are on.
 */
export async function updateRoleAssignment(input: unknown): Promise<ActionResult> {
  try {
    const session = await requireRole(['planning_admin'])
    const parsed = roleAssignmentSchema.parse(input)
    const supabase = await createClient()

    const { data: row } = await supabase
      .from('user_roles').select('profile_id').eq('id', parsed.roleId)
      .maybeSingle<{ profile_id: string }>()
    if (!row) throw new Error('That access row no longer exists.')
    if (row.profile_id === session.profile.id) {
      throw new Error('You cannot change your own role. Ask another administrator.')
    }

    const { data, error } = await supabase
      .from('user_roles')
      .update({ role: parsed.role, department_id: parsed.departmentId })
      .eq('id', parsed.roleId)
      .select('id')
    if (error) throw new Error(friendly(error.message))
    if (!data?.length) throw new Error('Only the City Planning administrator can change this.')

    revalidatePath(routes.settingsUsers)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/**
 * Empty the programme: every department document in every period, and
 * everything recorded against them. Sectors, departments, statutory funds,
 * periods and access are kept. Super administrator only, and the database
 * checks both that and the typed word again — this is a convenience check.
 */
export async function deleteProgrammeData(
  confirm: string,
): Promise<ActionResult<{ aips: number; ppas: number }>> {
  try {
    const session = await requireSession()
    if (!session.isSuperAdmin) {
      throw new Error('Only the super administrator can delete the programme data.')
    }
    if (confirm !== 'DELETE') throw new Error('Type DELETE to confirm.')
    const supabase = await createClient()

    const { data, error } = await supabase.rpc('delete_programme_data', {
      p_confirm: confirm,
    })
    if (error) throw new Error(error.message)

    revalidatePath('/', 'layout')
    const counts = (data ?? {}) as { aips?: number; ppas?: number }
    return { ok: true, data: { aips: counts.aips ?? 0, ppas: counts.ppas ?? 0 } }
  } catch (error) {
    return fail(error)
  }
}

export async function setUserStatus(
  roleId: string,
  status: 'active' | 'inactive',
): Promise<ActionResult> {
  try {
    await requireRole(['planning_admin'])
    const supabase = await createClient()
    if (status === 'inactive') {
      const { data: row } = await supabase
        .from('user_roles').select('profile:profiles!user_roles_profile_id_fkey(global_role)')
        .eq('id', roleId).maybeSingle<{ profile: { global_role: string } | null }>()
      if (row?.profile?.global_role === 'super_admin') {
        throw new Error('A super administrator cannot be deactivated.')
      }
    }
    const { error } = await supabase.from('user_roles').update({ status }).eq('id', roleId)
    if (error) throw new Error(friendly(error.message))
    revalidatePath(routes.settingsUsers)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

function friendly(message: string): string {
  if (message.includes('sectors_code_key')) return 'That sector code is already in use.'
  if (message.includes('sectors_sheet_name_key')) {
    return 'Another sector already prints to that worksheet name.'
  }
  if (message.includes('departments_code_key')) return 'That department code is already in use.'
  if (message.includes('aip_periods_year_key')) return 'That year already has an AIP period.'
  if (message.includes('invites_pending_idx')) {
    return 'That address already has a pending invitation.'
  }
  if (message.includes('user_roles_department_matches_role')) {
    return 'A department role needs a department; a city-wide role must not have one.'
  }
  if (message.includes('user_roles_one_per_department_idx')) {
    return 'They already hold a role in that office. Reactivate it from the Access table.'
  }
  if (message.includes('user_roles_one_citywide_idx')) {
    return 'They already hold a city-wide role.'
  }
  if (message.includes('user_roles_mixed_capacity')) {
    return 'A person holds department roles or one city-wide role, not both. '
      + 'Deactivate the other first.'
  }
  if (message.includes('row-level security')) {
    return 'Only the City Planning administrator can change this.'
  }
  return message
}
