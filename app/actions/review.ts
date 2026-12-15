'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireSession } from '@/lib/auth/session'
import { staleOfficeMessage } from '@/lib/auth/stale-office'
import { routes } from '@/lib/routes'
import { fail, type ActionResult } from './types'
import { reviewManySchema, reviewSchema } from '@/lib/validations/review'

/**
 * Reading a row, and signing off the programme.
 *
 * Both go through SECURITY DEFINER RPCs, like every other workflow transition:
 * who may decide what follows from where the AIP has got to, and that is a rule
 * the database owns. Nothing here decides it — this only carries the answer.
 */
export async function reviewPpa(input: unknown): Promise<ActionResult> {
  try {
    await requireSession()
    const parsed = reviewSchema.parse(input)
    const supabase = await createClient()

    const { error } = await supabase.rpc('review_ppa', {
      p_ppa_id: parsed.ppaId,
      p_decision: parsed.decision,
      p_remarks: parsed.remarks,
    })
    if (error) {
      throw new Error((await staleOfficeMessage({ aipId: parsed.aipId })) ?? error.message)
    }

    revalidatePath(routes.aip(parsed.aipId))
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/** Reviews asked for at a time, so a long selection does not flood the database. */
const REVIEWS_AT_ONCE = 8

/**
 * One decision on several rows. Each is its own call to review_ppa, so each is judged and logged
 * exactly as one decided from its row menu, and one refusal does not undo the rest.
 * What comes back says which rows went through and why the first of the others did not.
 */
export async function reviewPpas(
  input: unknown,
): Promise<ActionResult<{ reviewed: string[]; refused: number; reason: string | null }>> {
  try {
    await requireSession()
    const { aipId, ppaIds: asked, decision, remarks } = reviewManySchema.parse(input)
    const ppaIds = [...new Set(asked)]
    const supabase = await createClient()

    const reviewed: string[] = []
    let reason: string | null = null
    for (let i = 0; i < ppaIds.length; i += REVIEWS_AT_ONCE) {
      await Promise.all(ppaIds.slice(i, i + REVIEWS_AT_ONCE).map(async (id) => {
        const { error } = await supabase.rpc('review_ppa', {
          p_ppa_id: id, p_decision: decision, p_remarks: remarks,
        })
        if (error) reason ??= error.message
        else reviewed.push(id)
      }))
    }
    if (reviewed.length === 0) {
      throw new Error((await staleOfficeMessage({ aipId })) ?? reason ?? 'No row was reviewed.')
    }

    revalidatePath(routes.aip(aipId))
    return { ok: true, data: { reviewed, refused: ppaIds.length - reviewed.length, reason } }
  } catch (error) {
    return fail(error)
  }
}

/**
 * The administrator's one signature over the whole consolidated AIP: accepts
 * every submitted department and closes the programme for editing, so what goes
 * to the LDC, the Mayor and the Sangguniang Panlungsod cannot move afterwards.
 */
export async function finalizePeriod(periodId: string): Promise<ActionResult> {
  try {
    await requireSession()
    const supabase = await createClient()

    const { error } = await supabase.rpc('finalize_aip_period', {
      p_period_id: periodId,
    })
    if (error) throw new Error(error.message)

    revalidatePath(routes.consolidated)
    revalidatePath(routes.aips)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}
