// One procurement line's audit trail, turned into a sentence.
//
// `tracks.ppmp_item_revisions` is mechanical on purpose, as `ppa_revisions` is: a
// column name and the raw jsonb on either side. Reading it back is where the
// column becomes "Quantity and size (3)" and 120 becomes "120.00".
//
// This file never decides who may see a revision. That is the table's policy.

import { PPMP_TYPE_LABELS } from '@/lib/auth/permissions'
import { moneyTotal } from '@/lib/format'
import { formatMonth } from '@/lib/ppmp/format'
import type { PpmpItemRevision, ProcurementType } from '@/types/tracks'

/**
 * The form's own column names, so the trail reads in the vocabulary of the printed
 * document. A column with no entry is shown under its own name: an unknown field
 * is still a change, and hiding it would make the trail quietly incomplete.
 *
 * Unit cost takes no number because the form has no such column. `amount` is here
 * for the day a snapshot carries it; the trigger leaves it out because it follows
 * from quantity and unit cost and would report every change to either twice.
 */
const FIELD_LABELS: Record<string, string> = {
  description: 'General description (1)',
  procurement_type: 'Type of project (2)',
  lot_label: 'Quantity and size (3)',
  quantity: 'Quantity and size (3)',
  unit: 'Quantity and size (3)',
  size_spec: 'Quantity and size (3)',
  by_administration: 'By administration (4)',
  mode_id: 'Mode of procurement (4)',
  pre_procurement_conference: 'Pre-procurement conference (5)',
  procurement_start: 'Start of procurement (6)',
  procurement_end: 'End of procurement (7)',
  delivery_start: 'Delivery or implementation (8)',
  delivery_end: 'Delivery or implementation (8)',
  source_of_funds: 'Source of funds (9)',
  unit_cost: 'Unit cost',
  amount: 'Estimated budget (10)',
  market_scoping_attached: 'Supporting documents (11)',
  supporting_documents: 'Supporting documents (11)',
  remarks: 'Remarks (12)',
  sort_order: 'Position in the document',
}

const MONEY_FIELDS = new Set(['unit_cost', 'amount'])
const MONTH_FIELDS = new Set([
  'procurement_start', 'procurement_end', 'delivery_start', 'delivery_end',
])

/** Columns whose value is an id nobody can read. Shown as set, not as a value. */
const OPAQUE_FIELDS = new Set(['mode_id', 'ppa_id', 'created_by'])

const BLANK = '—'

/**
 * Every mode by id, inactive ones included: the trail reads what a line once had,
 * and a mode deactivated since is still the mode it had. A mode is never deleted,
 * so an id with no name here means the map was not passed; it then reads as set.
 */
export type ModeNames = Record<string, string>

export function ppmpFieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field
}

function formatValue(field: string, value: unknown, modeNames: ModeNames): string {
  if (value === null || value === undefined || value === '') return BLANK
  if (field === 'mode_id') return modeNames[String(value)] ?? 'set'
  if (OPAQUE_FIELDS.has(field)) return 'set'
  if (MONEY_FIELDS.has(field)) return moneyTotal(value as number | string)
  if (MONTH_FIELDS.has(field)) return formatMonth(String(value))
  if (field === 'procurement_type') {
    return PPMP_TYPE_LABELS[value as ProcurementType] ?? String(value)
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : BLANK
  return String(value)
}

/**
 * The sentence an entry leads with.
 *
 * A revision whose only changed column is `sort_order` is a line that moved:
 * reporting those as changes would bury the one edit that mattered.
 */
export function describePpmpRevision(
  revision: PpmpItemRevision, modeNames: ModeNames = {},
): string {
  if (revision.action === 'create') return 'Line added'
  if (revision.action === 'delete') return 'Line deleted'

  const fields = revision.changed_fields
  if (fields.length === 1 && fields[0] === 'sort_order') return 'Moved in the document'

  return fields
    .map((field) => {
      const from = formatValue(field, revision.old_values?.[field], modeNames)
      const to = formatValue(field, revision.new_values?.[field], modeNames)
      return `${ppmpFieldLabel(field)}: ${from} → ${to}`
    })
    .join('; ')
}
