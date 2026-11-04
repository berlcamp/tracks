// The text of the PPMP form's cells. The screen and the workbook both call these
// so the two cannot word a cell differently.

import type { PpmpRow } from '@/types/tracks'

/** A date stored as the first of a month, printed MM/YYYY. */
export function formatMonth(date: string | null): string {
  if (!date) return ''
  const [year, month] = date.split('-')
  return year && month ? `${month}/${year}` : ''
}

export function formatDelivery(
  row: Pick<PpmpRow, 'delivery_start' | 'delivery_end'>,
): string {
  const start = formatMonth(row.delivery_start)
  const end = formatMonth(row.delivery_end)
  if (start && end) return `${start} to ${end}`
  return start || end
}

/**
 * Thousands separators put in from the digits as written. Parsing through a
 * float would round a quantity past 2^53, and this is a figure on a form.
 */
function groupDigits(value: string | number): string {
  const text = String(value).trim()
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(text)
  if (!match) return text
  const sign = match[1]
  const fraction = match[3]
  const grouped = match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const decimals = (fraction ?? '').replace(/0+$/, '')
  return `${sign}${grouped}${decimals ? `.${decimals}` : ''}`
}

export function formatQuantityAndSize(
  row: Pick<PpmpRow, 'lot_label' | 'quantity' | 'unit' | 'size_spec'>,
): string {
  const lines: string[] = []
  if (row.lot_label) lines.push(row.lot_label)
  lines.push(`Quantity: ${groupDigits(row.quantity)} ${row.unit}`)
  if (row.size_spec) lines.push(`Size: ${row.size_spec}`)
  return lines.join('\n')
}

export function formatMode(
  row: Pick<PpmpRow, 'by_administration'> & { mode_name?: string | null },
): string {
  if (row.by_administration) return 'N/A (To be undertaken by Administration)'
  return row.mode_name ?? ''
}

export function formatConference(
  row: { by_administration?: boolean; pre_procurement_conference?: boolean | null },
): string {
  if (row.by_administration) return 'N/A'
  if (row.pre_procurement_conference === true) return 'Yes'
  if (row.pre_procurement_conference === false) return 'No'
  return ''
}

export function formatSupportingDocuments(
  row: Pick<PpmpRow, 'market_scoping_attached' | 'supporting_documents'>,
): string {
  const lines = row.market_scoping_attached ? ['Market Scoping Checklist'] : []
  return [...lines, ...row.supporting_documents].join('\n')
}
