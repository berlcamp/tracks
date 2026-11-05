import { describe, expect, it } from 'vitest'
import { filenameFor, isDraft, mapLivePlan, mapSnapshot, printedNumber } from '@/lib/ppmp/export-map'
import type { PpmpRow, PpmpVersion } from '@/types/tracks'

const snapshotRow = {
  ppa_id: 'p1', ppa_ref_code: '1000-001', ppa_description: 'Health services',
  description: 'Medical supplies', procurement_type: 'goods', by_administration: false,
  lot_label: null, quantity: '10', unit: 'pcs', size_spec: null,
  mode_name: 'Small Value Procurement', pre_procurement_conference: false,
  procurement_start: '2027-02-01', procurement_end: '2027-03-01',
  delivery_start: '2027-04-01', delivery_end: null, source_of_funds: 'GF',
  amount: '500.00', supporting_documents: [], market_scoping_attached: true, remarks: null,
}

const snapshot: PpmpVersion['snapshot'] = {
  fiscal_year: 2027, department: 'City Health Office (CHO)', stage: 'indicative',
  version_no: 1, total: '500.00', rows: [snapshotRow],
}

describe('a reprint holds what was issued', () => {
  it('prints the snapshot, not the live values passed beside it', () => {
    const live = {
      plan: { status: 'draft' as const, stage: 'final' as const, version_no: 3 },
      totals: { total: '9999.00' },
      rows: [{ ...snapshotRow, mode_name: 'Renamed Mode' }] as unknown as PpmpRow[],
      lguLine: 'City of Bayugan', fiscalYear: 2030, department: 'Renamed Office',
    }
    // The live inputs exist and differ; the version mapping has no way to see them.
    expect(mapLivePlan(live).total).toBe('9999.00')
    const data = mapSnapshot(snapshot, 'City of Bayugan')
    expect(data.bands[0]!.rows[0]!.mode_name).toBe('Small Value Procurement')
    expect(data.department).toBe('City Health Office (CHO)')
    expect(data.total).toBe('500.00')
    expect(data.stage).toBe('indicative')
    expect(data.versionNo).toBe(1)
    expect(data.fiscalYear).toBe(2027)
    expect(data.isDraft).toBe(false)
    expect(data.bands[0]!.caption).toBe('1000-001 — Health services')
  })
})

describe('filenameFor', () => {
  it('names the number, stage, year and office', () => {
    expect(filenameFor(2, 'final', 2027, 'CHO')).toBe('PPMP No 2 Final FY2027 CHO.xlsx')
  })
  it('strips characters a filename cannot carry', () => {
    expect(filenameFor(1, 'indicative', 2027, 'C/H:O"<>|*?\\')).toBe('PPMP No 1 Indicative FY2027 CHO.xlsx')
  })
  it('handles a null office code and a plan never submitted', () => {
    expect(filenameFor(null, null, 2027, null)).toBe('PPMP No Draft Draft FY2027 Office.xlsx')
  })
})

describe('isDraft', () => {
  it.each([
    ['draft', true], ['submitted', true], ['returned', true], ['issued', false],
  ] as const)('%s -> %s', (status, expected) => {
    expect(isDraft(status as never)).toBe(expected)
  })
})

describe('printedNumber', () => {
  it('is blank for a plan never submitted', () => {
    expect(printedNumber({ stage: null, version_no: 1 })).toBeNull()
  })
  it('is the allocated number for an update draft, whose stage is cleared', () => {
    expect(printedNumber({ stage: null, version_no: 2 })).toBe(2)
  })
  it('is the number once stamped', () => {
    expect(printedNumber({ stage: 'indicative', version_no: 1 })).toBe(1)
  })
  it('leaves an update draft unticked and numbered', () => {
    const data = mapLivePlan({
      plan: { status: 'draft', stage: null, version_no: 2 }, totals: null, rows: [],
      lguLine: 'x', fiscalYear: 2027, department: 'y',
    })
    expect(data.versionNo).toBe(2)
    expect(data.stage).toBeNull()
    expect(data.isDraft).toBe(true)
  })
})
