// Asserts the generated workbook against the geometry of the GPPB NGPA PPMP form.
//
// tests/fixtures/ppmp-geometry.json was read off page 1 of the form's PDF. If
// someone drops a merge or rewords a caption this fails, rather than shipping a
// printout the BAC Secretariat cannot file.

import { beforeAll, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import geometry from './fixtures/ppmp-geometry.json'
import { buildPpmpWorkbook, captionHeight, type PpmpExportData } from '@/lib/ppmp/workbook'
import { line, samplePpmp } from './helpers/sample-ppmp'

async function render(data: PpmpExportData): Promise<ExcelJS.Worksheet> {
  const buffer = await buildPpmpWorkbook(data).xlsx.writeBuffer()
  const reloaded = new ExcelJS.Workbook()
  await reloaded.xlsx.load(buffer as ArrayBuffer)
  return reloaded.worksheets[0]!
}

/** The text of a cell, whatever shape ExcelJS holds it in. */
function text(sheet: ExcelJS.Worksheet, address: string): string {
  const value = sheet.getCell(address).value
  return value === null || value === undefined ? '' : String(value)
}

/** The first row at or below row 11 whose column A or I carries this text. */
function rowWith(sheet: ExcelJS.Worksheet, column: string, needle: string): number {
  for (let r = 11; r <= sheet.rowCount; r++) {
    if (text(sheet, `${column}${r}`) === needle) return r
  }
  throw new Error(`no row with ${needle} in column ${column}`)
}

let sheet: ExcelJS.Worksheet

beforeAll(async () => {
  sheet = await render(samplePpmp())
})

describe('the printed PPMP matches the GPPB form', () => {
  it('reproduces every merge and caption', () => {
    const merges = new Set(sheet.model.merges ?? [])
    for (const range of geometry.merges) expect(merges).toContain(range)
    for (const [address, caption] of Object.entries(geometry.groups)) {
      expect(text(sheet, address), address).toBe(caption)
    }
    for (const [address, caption] of Object.entries(geometry.captions)) {
      expect(text(sheet, address), address).toBe(caption)
    }
  })

  it('prints Column 1 to Column 12 in row 10', () => {
    const letters = 'ABCDEFGHIJKL'.split('')
    letters.forEach((letter, i) => {
      expect(text(sheet, `${letter}${geometry.columnNumbersRow}`)).toBe(`Column ${i + 1}`)
    })
  })

  it('ticks the stage', async () => {
    expect(text(sheet, 'A3')).toBe('☑ INDICATIVE   ☐ FINAL')
    const final = await render(samplePpmp({ stage: 'final' }))
    expect(text(final, 'A3')).toBe('☐ INDICATIVE   ☑ FINAL')
    const never = await render(samplePpmp({ stage: null, versionNo: null }))
    expect(text(never, 'A3')).toBe('☐ INDICATIVE   ☐ FINAL')
  })

  it('prints the PPMP number, and blanks when never submitted', async () => {
    expect(text(sheet, 'A2')).toBe('PROJECT PROCUREMENT MANAGEMENT PLAN (PPMP) NO. 2')
    const never = await render(samplePpmp({ stage: null, versionNo: null }))
    expect(text(never, 'A2')).toBe('PROJECT PROCUREMENT MANAGEMENT PLAN (PPMP) NO. ___')
  })

  it('prints the letterhead, fiscal year and unit', () => {
    expect(text(sheet, 'A1')).toBe('City of Bayugan')
    expect(text(sheet, 'A5')).toBe('Fiscal Year : 2027')
    expect(text(sheet, 'A6')).toBe('End-User or Implementing Unit: City Health Office')
  })

  it('states a draft outside the table, and only a draft', async () => {
    expect(text(sheet, 'A4')).toBe('')
    const draft = await render(samplePpmp({ isDraft: true }))
    expect(text(draft, 'A4')).toMatch(/^DRAFT/)
  })

  it('contains no formula anywhere', () => {
    sheet.eachRow((r) => r.eachCell((c) => expect(c.formula).toBeUndefined()))
  })

  it('writes user text beginning with = as a string, in every text column', async () => {
    const evil = (what: string) => `=SUM(A1:A9) ${what}`
    const data = samplePpmp({
      department: evil('unit'),
      bands: [{
        caption: evil('caption'),
        rows: [line({
          description: evil('description'),
          lot_label: evil('lot'),
          size_spec: evil('size'),
          mode_name: evil('mode'),
          source_of_funds: evil('funds'),
          supporting_documents: [evil('document')],
          remarks: evil('remarks'),
          unit: evil('unit of measure'),
        })],
      }],
    })
    const s = await render(data)
    const checked: string[] = []
    s.eachRow((r) => r.eachCell((c) => {
      // The other cells of a merge echo their master's value; the master is the one written.
      if (c.type !== ExcelJS.ValueType.Merge && typeof c.value === 'string' && c.value.includes('=SUM(')) {
        checked.push(c.address)
        expect(c.type, c.address).toBe(ExcelJS.ValueType.String)
        expect(c.formula, c.address).toBeUndefined()
      }
    }))
    // A6 unit line, caption, description, column 3, mode, funds, documents, remarks.
    expect(checked).toEqual(expect.arrayContaining(['A6', 'A11', 'A12', 'C12', 'D12', 'I12', 'K12', 'L12']))
  })

  it('wraps a multi-line column 3', () => {
    const r = rowWith(sheet, 'A', 'Medical supplies')
    const cell = sheet.getCell(`C${r}`)
    expect(cell.value).toBe('Lot 1\nQuantity: 14,000 pcs\nSize: 500 ml bottle')
    expect(cell.alignment?.wrapText).toBe(true)
  })

  it('prints the type, the mode and the delivery period', () => {
    const r = rowWith(sheet, 'A', 'Repair of the rural health unit')
    expect(text(sheet, `B${r}`)).toBe('Infrastructure')
    expect(text(sheet, `D${r}`)).toBe('Competitive Bidding')
    expect(text(sheet, `E${r}`)).toBe('No')
    expect(text(sheet, `F${r}`)).toBe('02/2027')
    expect(text(sheet, `H${r}`)).toBe('06/2027 to 06/2028')
    expect(text(sheet, `K${r}`)).toBe('Market Scoping Checklist')
    const other = rowWith(sheet, 'A', 'Medical supplies')
    expect(text(sheet, `B${other}`)).toBe('Goods')
    expect(text(sheet, `K${other}`)).toBe('Market Scoping Checklist\nTechnical Specifications')
  })

  it('names the two other types as the form words them', async () => {
    const s = await render(samplePpmp({
      bands: [{ caption: 'x', rows: [
        line({ description: 'a', procurement_type: 'goods_gss' }),
        line({ description: 'b', procurement_type: 'consulting' }),
      ] }],
    }))
    expect(text(s, 'B12')).toBe('Goods (General Support Services)')
    expect(text(s, 'B13')).toBe('Consulting Services')
  })

  it('prints N/A across columns 4 to 7 for a by-administration line', () => {
    const r = rowWith(sheet, 'A', 'Janitorial services')
    expect(text(sheet, `B${r}`)).toBe('Goods (General Support Services)')
    expect(text(sheet, `D${r}`)).toBe('N/A (To be undertaken by Administration)')
    expect(text(sheet, `E${r}`)).toBe('N/A')
    expect(text(sheet, `F${r}`)).toBe('N/A')
    expect(text(sheet, `G${r}`)).toBe('N/A')
  })

  it('takes TOTAL BUDGET from the input and never derives it', async () => {
    const s = await render(samplePpmp({ total: '999.99' }))
    const r = rowWith(s, 'I', 'TOTAL BUDGET:')
    expect(s.getCell(`J${r}`).value).toBe(999.99)
  })

  it('keeps the caption row out of the column numbering', () => {
    const r = rowWith(sheet, 'A', '1000-001 — Health services')
    expect(sheet.model.merges).toContain(`A${r}:L${r}`)
    for (const letter of 'BCDEFGHIJKL') {
      expect(sheet.getCell(`${letter}${r}`).type, `${letter}${r}`).toBe(ExcelJS.ValueType.Merge)
    }
    expect(r).toBe(11)
  })

  it('prints 111.09 for 3.333 at 33.33 from the row value', () => {
    const r = rowWith(sheet, 'A', 'Janitorial services')
    expect(sheet.getCell(`J${r}`).value).toBe(111.09)
    expect(text(sheet, `C${r}`)).toBe('Quantity: 3.333 months')
    expect(sheet.getCell(`J${r}`).numFmt).toContain('#,##0.00')
  })

  it('prints the snapshot mode name on an issued version', async () => {
    const s = await render(samplePpmp({
      bands: [{ caption: 'x', rows: [line({ description: 'a', mode_name: 'Negotiated Procurement' })] }],
    }))
    expect(text(s, 'D12')).toBe('Negotiated Procurement')
  })

  it('leaves unit cost, review status and author off the sheet', () => {
    const headers: string[] = []
    sheet.eachRow((r) => r.eachCell((c) => headers.push(String(c.value))))
    const all = headers.join('|').toLowerCase()
    expect(all).not.toContain('unit cost')
    expect(all).not.toContain('approved')
    expect(all).not.toContain('encoded by')
    expect(sheet.columnCount).toBe(12)
  })

  it('signs off below the total, as the form does', () => {
    const total = rowWith(sheet, 'I', 'TOTAL BUDGET:')
    expect(text(sheet, `B${total + 2}`)).toBe('Prepared by:')
    expect(text(sheet, `E${total + 2}`)).toBe('Submitted by:')
    const below: string[] = []
    for (let r = total + 3; r <= sheet.rowCount; r++) {
      below.push(text(sheet, `B${r}`), text(sheet, `E${r}`))
    }
    expect(below).toEqual(expect.arrayContaining([
      'Signature over Printed Name', 'Position/Designation', 'Date :',
    ]))
  })

  it('prints landscape, one page wide, with the header repeating', () => {
    expect(sheet.pageSetup.orientation).toBe('landscape')
    expect(sheet.pageSetup.fitToWidth).toBe(1)
    expect(sheet.pageSetup.printTitlesRow).toBe('8:10')
  })

  it('prints the office as the unit line of both signature blocks, and no position', () => {
    const total = rowWith(sheet, 'I', 'TOTAL BUDGET:')
    expect(text(sheet, `B${total + 7}`)).toBe('City Health Office')
    expect(text(sheet, `E${total + 7}`)).toBe('City Health Office')
    const all: string[] = []
    sheet.eachRow((r) => r.eachCell((c) => all.push(String(c.value))))
    expect(all.join('|')).not.toContain('Head of')
  })

  it('gives a band caption a height that grows with its length', async () => {
    expect(captionHeight('short')).toBe(15)
    const long = 'x'.repeat(700)
    expect(captionHeight(long)).toBeGreaterThan(captionHeight('short'))
    const s = await render(samplePpmp({ bands: [{ caption: long, rows: [line()] }] }))
    expect(s.getRow(11).height).toBe(captionHeight(long))
    expect(s.getRow(11).height).toBeGreaterThanOrEqual(3 * 13)
  })
})
