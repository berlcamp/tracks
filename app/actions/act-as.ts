'use server'

import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/auth/session'
import { ACT_AS_COOKIE, actAsValue } from '@/lib/auth/act-as'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import type { UserRole } from '@/types/tracks'
import { fail, type ActionResult } from './types'

const schema = z.object({
  role: z.enum(Object.keys(ROLE_LABELS) as [UserRole, ...UserRole[]]),
  departmentId: z.uuid().nullable(),
})

/**
 * Work as another role, or as yourself again with null. The check is for the
 * message: the database ignores the cookie from anyone but a super administrator.
 */
export async function actAs(input: unknown): Promise<ActionResult> {
  try {
    const session = await requireSession()
    if (!session.canActAs) throw new Error('Only a super administrator can switch roles.')

    const store = await cookies()
    if (input === null) {
      store.delete(ACT_AS_COOKIE)
    } else {
      const { role, departmentId } = schema.parse(input)
      const value = actAsValue(role, departmentId)
      if (!value) throw new Error('Choose a department for that role.')
      store.set(ACT_AS_COOKIE, value, {
        path: '/', sameSite: 'lax', httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
      })
    }

    revalidatePath('/', 'layout')
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}
