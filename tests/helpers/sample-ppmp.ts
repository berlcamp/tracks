// A miniature plan with one band of each kind: a goods line with a lot and a
// size, an infrastructure line spanning two years, and a by-administration line.

import type { PpmpExportData, PpmpPrintRow } from '@/lib/ppmp/workbook'

export function line(overrides: Partial<PpmpPrintRow> = {}): PpmpPrintRow {
  return {
    description: 'Office supplies for the year',
    procurement_type: 'goods',
    by_administration: false,
    lot_label: null,
    quantity: '1',
    unit: 'lot',
    size_spec: null,
    mode_name: 'Small Value Procurement',
    pre_procurement_conference: false,
    procurement_start: '2027-02-01',
    procurement_end: '2027-03-01',
    delivery_start: '2027-04-01',
    delivery_end: null,
    source_of_funds: 'General Fund',
    amount: '1000.00',
    supporting_documents: [],
    market_scoping_attached: true,
    remarks: null,
    ...overrides,
  }
}

export function samplePpmp(overrides: Partial<PpmpExportData> = {}): PpmpExportData {
  return {
    lguLine: 'City of Bayugan',
    fiscalYear: 2027,
    department: 'City Health Office',
    versionNo: 2,
    stage: 'indicative',
    isDraft: false,
    total: '60111.09',
    bands: [
      {
        caption: '1000-001 — Health services',
        rows: [
          line({
            description: 'Medical supplies',
            lot_label: 'Lot 1',
            quantity: '14000',
            unit: 'pcs',
            size_spec: '500 ml bottle',
            amount: '50000.00',
            supporting_documents: ['Technical Specifications'],
            remarks: 'Basis of change: new ordinance',
          }),
        ],
      },
      {
        caption: '1000-002 — Health facilities',
        rows: [
          line({
            description: 'Repair of the rural health unit',
            procurement_type: 'infrastructure',
            mode_name: 'Competitive Bidding',
            delivery_start: '2027-06-01',
            delivery_end: '2028-06-01',
            amount: '10000.00',
          }),
          line({
            description: 'Janitorial services',
            procurement_type: 'goods_gss',
            by_administration: true,
            mode_name: null,
            pre_procurement_conference: null,
            procurement_start: null,
            procurement_end: null,
            amount: '111.09',
            quantity: '3.333',
            unit: 'months',
          }),
        ],
      },
    ],
    ...overrides,
  }
}
