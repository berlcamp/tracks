// Builds the printed PPMP: the GPPB NGPA form, one worksheet per plan.
//
// Geometry is read off page 1 of the form (tests/fixtures/ppmp-geometry.json).
// The same two rules as the AIP exporter apply: no cell holds a formula, and
// nothing here adds pesos. TOTAL BUDGET is the figure the database computed, and a
// line's budget is the row's own value, never quantity times a cost.
//
// Two departures from the form, both stated to the BAC Secretariat: a caption row
// per PPA above its lines, which takes no column number, and one row per line item
// where the guide speaks of one per lot.

import ExcelJS from 'exceljs'
import {
  formatConference, formatDelivery, formatMode, formatMonth,
  formatQuantityAndSize, formatSupportingDocuments,
} from './format'
import { MONEY_FORMAT } from '@/lib/aip/style'
import type { PpmpRow, PpmpStage, ProcurementType } from '@/types/tracks'

/** What one printed line needs: the row's fields, with the mode already named. */
export type PpmpPrintRow = Pick<PpmpRow,
  | 'description' | 'procurement_type' | 'by_administration' | 'lot_label' | 'quantity'
  | 'unit' | 'size_spec' | 'mode_name' | 'pre_procurement_conference'
  | 'procurement_start' | 'procurement_end' | 'delivery_start' | 'delivery_end'
  | 'source_of_funds' | 'amount' | 'supporting_documents' | 'market_scoping_attached'
  | 'remarks'>

export interface PpmpExportData {
  /** "City of Bayugan": the agency line standing in for the form's letterhead. */
  lguLine: string
  fiscalYear: number
  department: string
  /** Null for a plan never submitted, which prints the form's blank. */
  versionNo: number | null
  stage: PpmpStage | null
  isDraft: boolean
  /** As the database stated it, in pesos. */
  total: string | number
  bands: { caption: string; rows: PpmpPrintRow[] }[]
}

const COLUMN_COUNT = 12
const FIRST_LINE_ROW = 11
const FONT = 'Arial'

const WIDTHS = [38, 22, 28, 24, 15, 14, 14, 20, 20, 22, 26, 30]

const TYPE_LABELS: Record<ProcurementType, string> = {
  goods: 'Goods',
  goods_gss: 'Goods (General Support Services)',
  infrastructure: 'Infrastructure',
  consulting: 'Consulting Services',
}

const THIN = { style: 'thin' as const }
const BOX: Partial<ExcelJS.Borders> = { top: THIN, left: THIN, bottom: THIN, right: THIN }

function font(opts: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> {
  return { name: FONT, size: 10, ...opts }
}

/**
 * Text goes in as a string, always. ExcelJS reads a plain string as a string and
 * only `{ formula }` as a formula; this is the one place user text is written, so
 * a description beginning with "=" cannot become a formula on somebody's desk.
 */
function put(ws: ExcelJS.Worksheet, address: string, value: string): ExcelJS.Cell {
  const cell = ws.getCell(address)
  cell.value = value
  return cell
}

/**
 * Lines in plan order, banded by the PPA they stand under: a new band whenever the
 * PPA changes. The caption is its reference code and description.
 */
export function bandPpmpRows(
  rows: (PpmpPrintRow & { ppa_id: string; ppa_ref_code: string | null; ppa_description: string })[],
): PpmpExportData['bands'] {
  const bands: PpmpExportData['bands'] = []
  let current: string | null = null
  for (const { ppa_id, ppa_ref_code, ppa_description, ...line } of rows) {
    if (ppa_id !== current) {
      current = ppa_id
      bands.push({
        caption: ppa_ref_code ? `${ppa_ref_code} — ${ppa_description}` : ppa_description,
        rows: [],
      })
    }
    bands[bands.length - 1]!.rows.push(line)
  }
  return bands
}

/**
 * Excel does not autofit a merged cell, so a long caption would clip. The height is
 * estimated from the text and the merged width: bold 10pt runs a little under one
 * character to a width unit, and a line takes 13 points.
 */
export function captionHeight(caption: string): number {
  const merged = WIDTHS.reduce((sum, w) => sum + w, 0)
  const perLine = Math.floor(merged * 0.85)
  const lines = caption.split('\n')
    .reduce((n, text) => n + Math.max(1, Math.ceil(text.length / perLine)), 0)
  return Math.max(15, lines * 13 + 2)
}

export function buildPpmpWorkbook(data: PpmpExportData): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'TRACKS'
  wb.created = new Date(Date.UTC(data.fiscalYear - 1, 0, 1))
  wb.modified = wb.created

  const ws = wb.addWorksheet('PPMP', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
      printTitlesRow: '8:10',
    },
  })
  WIDTHS.forEach((width, i) => { ws.getColumn(i + 1).width = width })

  writeHeading(ws, data)
  writeColumnHeader(ws)

  let row = FIRST_LINE_ROW
  for (const band of data.bands) {
    ws.mergeCells(row, 1, row, COLUMN_COUNT)
    const caption = put(ws, `A${row}`, band.caption)
    caption.font = font({ bold: true })
    caption.alignment = { vertical: 'middle', wrapText: true }
    ws.getRow(row).height = captionHeight(band.caption)
    caption.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } }
    for (let c = 1; c <= COLUMN_COUNT; c++) ws.getCell(row, c).border = BOX
    row++
    for (const line of band.rows) writeLine(ws, row++, line)
  }

  writeTotal(ws, row, data.total)
  writeSignatures(ws, row + 2, data.department)
  ws.views = [{ state: 'frozen', ySplit: 10 }]
  return wb
}

function writeHeading(ws: ExcelJS.Worksheet, data: PpmpExportData) {
  const number = data.versionNo === null ? '___' : String(data.versionNo)
  const boxes = data.stage === 'indicative' ? '☑ INDICATIVE   ☐ FINAL'
    : data.stage === 'final' ? '☐ INDICATIVE   ☑ FINAL'
    : '☐ INDICATIVE   ☐ FINAL'

  const centred: [number, string, number, boolean][] = [
    [1, data.lguLine, 12, true],
    [2, `PROJECT PROCUREMENT MANAGEMENT PLAN (PPMP) NO. ${number}`, 12, true],
    [3, boxes, 11, true],
  ]
  for (const [r, text, size, bold] of centred) {
    ws.mergeCells(r, 1, r, COLUMN_COUNT)
    const cell = put(ws, `A${r}`, text)
    cell.font = font({ size, bold })
    cell.alignment = { horizontal: 'center', vertical: 'middle' }
  }

  // Outside the form's table, and not merged: a note, not part of the form.
  if (data.isDraft) {
    const note = put(ws, 'A4', 'DRAFT — this plan has not been issued by the BAC Secretariat.')
    note.font = font({ bold: true, color: { argb: 'FFC00000' } })
  }

  for (const [r, text] of [
    [5, `Fiscal Year : ${data.fiscalYear}`],
    [6, `End-User or Implementing Unit: ${data.department}`],
  ] as const) {
    ws.mergeCells(r, 1, r, COLUMN_COUNT)
    const cell = put(ws, `A${r}`, text)
    cell.font = font({ bold: true })
    cell.alignment = { vertical: 'middle' }
  }
}

function writeColumnHeader(ws: ExcelJS.Worksheet) {
  const groups: [string, string, string][] = [
    ['A8:E8', 'A8', 'PROCUREMENT PROJECT DETAILS'],
    ['F8:H8', 'F8', 'PROJECTED TIMELINE (MM/YYYY)'],
    ['I8:J8', 'I8', 'FUNDING DETAILS'],
    ['K8:K9', 'K8', 'ATTACHED SUPPORTING DOCUMENTS'],
    ['L8:L9', 'L8', 'REMARKS'],
  ]
  for (const [range, address, caption] of groups) {
    ws.mergeCells(range)
    put(ws, address, caption)
  }

  const captions = [
    'General Description and Objective of the Project to be Procured',
    'Type of the Project to be Procured (whether Goods, Infrastructure and Consulting Services)',
    'Quantity and Size of the Project to be Procured',
    'Recommended Mode of Procurement',
    'Pre-Procurement Conference, if applicable (Yes/No)',
    'Start of Procurement Activity',
    'End of Procurement Activity',
    'Expected Delivery/ Implementation Period',
    'Source of Funds',
    'Estimated Budget / Authorized Budgetary Allocation (PhP)',
  ]
  captions.forEach((caption, i) => put(ws, `${'ABCDEFGHIJ'[i]}9`, caption))

  for (let c = 1; c <= COLUMN_COUNT; c++) {
    put(ws, `${'ABCDEFGHIJKL'[c - 1]}10`, `Column ${c}`)
    for (const r of [8, 9, 10]) {
      const cell = ws.getCell(r, c)
      cell.font = font({ bold: true, size: r === 10 ? 9 : 10 })
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
      cell.border = BOX
      if (r === 10) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } }
    }
  }
  ws.getRow(8).height = 20
  ws.getRow(9).height = 78
}

function writeLine(ws: ExcelJS.Worksheet, r: number, line: PpmpPrintRow) {
  const byAdmin = line.by_administration
  const values = [
    line.description,
    TYPE_LABELS[line.procurement_type],
    formatQuantityAndSize(line),
    formatMode({ by_administration: byAdmin, mode_name: line.mode_name }),
    formatConference({
      by_administration: byAdmin,
      pre_procurement_conference: line.pre_procurement_conference,
    }),
    byAdmin ? 'N/A' : formatMonth(line.procurement_start),
    byAdmin ? 'N/A' : formatMonth(line.procurement_end),
    formatDelivery(line),
    line.source_of_funds ?? '',
  ]
  values.forEach((value, i) => put(ws, `${'ABCDEFGHI'[i]}${r}`, value))

  // The row's own value, parsed once so the cell is a number the accounting
  // format can print. A numeric(16,2) is exact in a double.
  const budget = ws.getCell(`J${r}`)
  budget.value = Number(line.amount)
  budget.numFmt = MONEY_FORMAT

  put(ws, `K${r}`, formatSupportingDocuments(line))
  put(ws, `L${r}`, line.remarks ?? '')

  for (let c = 1; c <= COLUMN_COUNT; c++) {
    const cell = ws.getCell(r, c)
    cell.font = font()
    cell.border = BOX
    cell.alignment = {
      vertical: 'top', wrapText: true,
      horizontal: c >= 5 && c <= 8 ? 'center' : undefined,
    }
  }
}

function writeTotal(ws: ExcelJS.Worksheet, r: number, total: string | number) {
  const label = put(ws, `I${r}`, 'TOTAL BUDGET:')
  label.font = font({ bold: true })
  label.alignment = { horizontal: 'right' }
  const cell = ws.getCell(`J${r}`)
  cell.value = Number(total)
  cell.numFmt = MONEY_FORMAT
  cell.font = font({ bold: true })
  cell.border = BOX
}

function writeSignatures(ws: ExcelJS.Worksheet, r: number, department: string) {
  const blocks: [string, string, string][] = [
    ['B', 'Prepared by:', department],
    ['E', 'Submitted by:', department],
  ]
  for (const [col, heading, unit] of blocks) {
    put(ws, `${col}${r}`, heading).font = font()
    // The signing space, with the rule above the name drawn as a border.
    const sign = put(ws, `${col}${r + 3}`, 'Signature over Printed Name')
    sign.font = font()
    sign.border = { top: THIN }
    sign.alignment = { horizontal: 'center' }
    // Positions are not held in TRACKS and the form is wet-signed: the line is
    // printed and left for the signatory to fill in.
    put(ws, `${col}${r + 4}`, 'Position/Designation').font = font()
    ws.getCell(`${col}${r + 4}`).alignment = { horizontal: 'center' }
    const unitCell = put(ws, `${col}${r + 5}`, unit)
    unitCell.font = font({ italic: true })
    unitCell.alignment = { horizontal: 'center', wrapText: true }
    put(ws, `${col}${r + 7}`, 'Date :').font = font()
  }
  ws.getRow(r + 3).height = 28
}
