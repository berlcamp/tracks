'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireSession } from '@/lib/auth/session'
import { staleOfficeMessage } from '@/lib/auth/stale-office'
import { routes } from '@/lib/routes'
import { getPpmpItemHistory } from '@/lib/data/ppmp'
import { fail, type ActionResult } from './types'
import {
  addPpmpItemSchema, adjustmentSchema, enactmentSchema, ppmpReviewSchema,
  ppmpSchema, procurementModeSchema, reasonSchema, type PpmpInput,
} from '@/lib/validations/ppmp'
import type { PpmpItemRevision } from '@/types/tracks'
import { z } from 'zod'

/**
 * The procurement plan.
 *
 * Lines are written through the RLS-bound client so that the lock lives where
 * psql meets it too (can_edit_ppmp_item, can_modify_ppmp_structure). Every
 * transition goes through a SECURITY DEFINER function: ppmps.status is never
 * set from here. The functions word their own refusals, so those messages are
 * passed on as they come; only a write refused by RLS is put in plain words.
 */

type Client = Awaited<ReturnType<typeof createClient>>

/** A person working as the wrong one of their offices is told so first. */
async function refusal(
  supabase: Client, ppmpId: string, message: string,
): Promise<string> {
  const { data } = await supabase
    .from('ppmps').select('aip_id').eq('id', ppmpId).maybeSingle<{ aip_id: string }>()
  const stale = data ? await staleOfficeMessage({ aipId: data.aip_id }) : null
  return stale ?? friendly(message)
}

function friendly(message: string): string {
  if (message.includes('row-level security')) {
    return 'This plan is locked. A line can be changed only while the plan is a draft, '
      + 'or while it is returned and the BAC returned that line.'
  }
  if (message.includes('ppmp_items_administration_has_no_tender')) {
    return 'A line done by administration has no mode, conference or procurement dates.'
  }
  if (message.includes('ppmp_items_procurement_order')) {
    return 'Procurement cannot end before it starts.'
  }
  if (message.includes('ppmp_items_delivery_order')) {
    return 'Delivery cannot end before it starts.'
  }
  if (message.includes('procurement_modes_name_key')) {
    return 'A mode of procurement with that name already exists.'
  }
  return message
}

function itemValues(v: PpmpInput) {
  return {
    description: v.description,
    procurement_type: v.procurementType,
    by_administration: v.byAdministration,
    lot_label: v.lotLabel,
    quantity: v.quantity,
    unit: v.unit,
    size_spec: v.sizeSpec,
    mode_id: v.modeId,
    pre_procurement_conference: v.preProcurementConference,
    procurement_start: v.procurementStart,
    procurement_end: v.procurementEnd,
    delivery_start: v.deliveryStart,
    delivery_end: v.deliveryEnd,
    source_of_funds: v.sourceOfFunds,
    unit_cost: v.unitCost,
    supporting_documents: v.supportingDocuments,
    market_scoping_attached: v.marketScopingAttached,
    remarks: v.remarks,
  }
}

function touch(ppmpId: string) {
  revalidatePath(routes.ppmp(ppmpId))
  revalidatePath(routes.ppmps)
}

export async function addPpmpItem(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireSession()
    const parsed = addPpmpItemSchema.parse(input)
    const supabase = await createClient()

    const { data, error } = await supabase.rpc('insert_ppmp_item', {
      p_ppmp_id: parsed.ppmpId,
      p_ppa_id: parsed.ppaId,
      p_after_id: parsed.afterId,
      p_before_id: parsed.beforeId,
      p_values: itemValues(parsed),
    }).single<{ id: string }>()
    if (error) throw new Error(await refusal(supabase, parsed.ppmpId, error.message))

    touch(parsed.ppmpId)
    return { ok: true, data: { id: data.id } }
  } catch (error) {
    return fail(error)
  }
}

export async function updatePpmpItem(itemId: string, input: unknown): Promise<ActionResult> {
  try {
    await requireSession()
    const { ppmpId } = z.object({ ppmpId: z.uuid() }).parse(input)
    const parsed = ppmpSchema.parse(input)
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('ppmp_items').update(itemValues(parsed)).eq('id', itemId).select('id')
    if (error) throw new Error(await refusal(supabase, ppmpId, error.message))
    // RLS filters rather than raises: zero rows means the lock said no.
    if (!data || data.length === 0) {
      throw new Error(await refusal(supabase, ppmpId, 'row-level security'))
    }

    touch(ppmpId)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function deletePpmpItem(itemId: string, ppmpId: string): Promise<ActionResult> {
  try {
    await requireSession()
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('ppmp_items').delete().eq('id', itemId).select('id')
    if (error) throw new Error(await refusal(supabase, ppmpId, error.message))
    if (!data || data.length === 0) {
      throw new Error(await refusal(supabase, ppmpId, 'row-level security'))
    }

    touch(ppmpId)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function reviewPpmpItem(input: unknown): Promise<ActionResult> {
  try {
    await requireSession()
    const parsed = ppmpReviewSchema.parse(input)
    const supabase = await createClient()

    const { error } = await supabase.rpc('review_ppmp_item', {
      p_item_id: parsed.itemId,
      p_decision: parsed.decision,
      p_remarks: parsed.remarks,
    })
    if (error) throw new Error(await refusal(supabase, parsed.ppmpId, error.message))

    touch(parsed.ppmpId)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function withdrawPpmpApproval(
  ppmpId: string, itemId: string, reason: string,
): Promise<ActionResult> {
  try {
    await requireSession()
    const supabase = await createClient()
    const { error } = await supabase.rpc('withdraw_ppmp_item_approval', {
      p_item_id: itemId,
      p_reason: reasonSchema.parse(reason),
    })
    if (error) throw new Error(await refusal(supabase, ppmpId, error.message))

    touch(ppmpId)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/** Readable by anyone provisioned: the office whose figure changed reads who changed it. */
export async function ppmpItemHistory(itemId: string): Promise<ActionResult<PpmpItemRevision[]>> {
  try {
    await requireSession()
    return { ok: true, data: await getPpmpItemHistory(z.uuid().parse(itemId)) }
  } catch (error) {
    return fail(error)
  }
}

/** The transitions that take a plan and, sometimes, a reason. */
async function transition(
  fn: 'submit_ppmp' | 'return_ppmp' | 'issue_ppmp' | 'recall_ppmp' | 'start_ppmp_update',
  ppmpId: string,
  reason?: string,
): Promise<ActionResult> {
  try {
    await requireSession()
    const supabase = await createClient()
    const args: Record<string, string> = { p_ppmp_id: ppmpId }
    if (reason !== undefined) args.p_reason = reasonSchema.parse(reason)

    const { error } = await supabase.rpc(fn, args)
    if (error) throw new Error(await refusal(supabase, ppmpId, error.message))

    touch(ppmpId)
    revalidatePath(routes.ppmpConsolidated)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

// Declared as functions, not `export const x = () => ...`: a "use server" file
// may export only async function declarations, and Next refuses to compile one
// that exports anything else.
export async function submitPpmp(ppmpId: string): Promise<ActionResult> {
  return transition('submit_ppmp', ppmpId)
}
export async function returnPpmp(ppmpId: string): Promise<ActionResult> {
  return transition('return_ppmp', ppmpId)
}
export async function issuePpmp(ppmpId: string): Promise<ActionResult> {
  return transition('issue_ppmp', ppmpId)
}
export async function recallPpmp(ppmpId: string, reason: string): Promise<ActionResult> {
  return transition('recall_ppmp', ppmpId, reason)
}
export async function startPpmpUpdate(ppmpId: string, reason: string): Promise<ActionResult> {
  return transition('start_ppmp_update', ppmpId, reason)
}

export async function openPpmp(aipId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireSession()
    const supabase = await createClient()
    const { data, error } = await supabase
      .rpc('open_ppmp', { p_aip_id: z.uuid().parse(aipId) }).single<{ id: string }>()
    if (error) throw new Error(error.message)

    revalidatePath(routes.ppmps)
    revalidatePath(routes.ppmpConsolidated)
    return { ok: true, data: { id: data.id } }
  } catch (error) {
    return fail(error)
  }
}

/** Opens every accepted plan of a document; the number opened comes back. */
export async function openPpmpsForPeriod(input: {
  periodId: string
  kind?: 'annual' | 'supplemental'
  fundId?: string | null
}): Promise<ActionResult<{ opened: number }>> {
  try {
    await requireSession()
    const parsed = z.object({
      periodId: z.uuid(),
      kind: z.enum(['annual', 'supplemental']).default('annual'),
      fundId: z.uuid().nullish().transform((v) => v ?? null),
    }).parse(input)
    const supabase = await createClient()

    const { data, error } = await supabase.rpc('open_ppmps_for_period', {
      p_period_id: parsed.periodId,
      p_kind: parsed.kind,
      p_fund_id: parsed.fundId,
    })
    if (error) throw new Error(error.message)

    revalidatePath(routes.ppmps)
    revalidatePath(routes.ppmpConsolidated)
    return { ok: true, data: { opened: Number(data ?? 0) } }
  } catch (error) {
    return fail(error)
  }
}

export async function recordEnactment(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireSession()
    const parsed = enactmentSchema.parse(input)
    const supabase = await createClient()

    const { data, error } = await supabase.rpc('record_budget_enactment', {
      p_period_id: parsed.periodId,
      p_ordinance_no: parsed.ordinanceNo,
      p_enacted_on: parsed.enactedOn,
      p_remarks: parsed.remarks,
    }).single<{ id: string }>()
    if (error) throw new Error(error.message)

    revalidatePath(routes.ppmpEnactments)
    return { ok: true, data: { id: data.id } }
  } catch (error) {
    return fail(error)
  }
}

export async function recordAdjustment(input: unknown): Promise<ActionResult> {
  try {
    await requireSession()
    const parsed = adjustmentSchema.parse(input)
    const supabase = await createClient()

    const { error } = await supabase.rpc('record_ppa_budget_adjustment', {
      p_enactment_id: parsed.enactmentId,
      p_ppa_id: parsed.ppaId,
      p_enacted_limit: parsed.enactedLimit,
      p_reason: parsed.reason,
    })
    if (error) throw new Error(error.message)

    revalidatePath(routes.ppmpEnactments)
    revalidatePath(routes.ppmps)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}

/** Links plans to an ordinance; the number linked comes back. */
export async function linkEnactment(input: {
  enactmentId: string
  ppmpIds: string[]
}): Promise<ActionResult<{ linked: number }>> {
  try {
    await requireSession()
    const parsed = z.object({
      enactmentId: z.uuid(),
      ppmpIds: z.array(z.uuid()).min(1, 'Name at least one plan to link'),
    }).parse(input)
    const supabase = await createClient()

    const { data, error } = await supabase.rpc('link_ppmp_enactment', {
      p_enactment_id: parsed.enactmentId,
      p_ppmp_ids: parsed.ppmpIds,
    })
    if (error) throw new Error(error.message)

    revalidatePath(routes.ppmpEnactments)
    revalidatePath(routes.ppmps)
    return { ok: true, data: { linked: Number(data ?? 0) } }
  } catch (error) {
    return fail(error)
  }
}

/** Reference data, written directly under the planning administrator's policy. */
export async function saveProcurementMode(input: unknown): Promise<ActionResult> {
  try {
    await requireSession()
    const parsed = procurementModeSchema.parse(input)
    const supabase = await createClient()
    const values = { name: parsed.name, active: parsed.active, sort_order: parsed.sortOrder }

    if (parsed.id) {
      const { data, error } = await supabase
        .from('procurement_modes').update(values).eq('id', parsed.id).select('id')
      if (error) throw new Error(friendly(error.message))
      if (!data || data.length === 0) throw new Error('Only the planning administrator edits modes.')
    } else {
      const { error } = await supabase.from('procurement_modes').insert(values)
      if (error) throw new Error(friendly(error.message))
    }

    revalidatePath(routes.settings)
    revalidatePath(routes.ppmps)
    return { ok: true, data: undefined }
  } catch (error) {
    return fail(error)
  }
}
