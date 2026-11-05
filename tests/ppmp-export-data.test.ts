import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPpmpExportData } from '@/lib/ppmp/export-data'
import { getPpmpDetail, getPpmpVersion } from '@/lib/data/ppmp'

const db = vi.hoisted(() => ({ aipsError: null as { message: string } | null }))

vi.mock('@/lib/data/ppmp', () => ({ getPpmpDetail: vi.fn(), getPpmpVersion: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const row = table === 'aips'
        ? { period: { year: 2027 }, department: { display_name: 'Live Office Name', code: 'CHO' } }
        : { lgu_name: 'Bayugan', lgu_type: 'City' }
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => (table === 'aips' && db.aipsError
          ? { data: null, error: db.aipsError }
          : { data: row, error: null }),
      }
      return chain
    },
  }),
}))

const liveRow = {
  id: 'l1', ppa_id: 'p1', ppa_ref_code: '1000', ppa_description: 'Health', ppa_sort_order: 1,
  line_no: 1, description: 'Supplies', procurement_type: 'goods', by_administration: false,
  lot_label: null, quantity: '10', unit: 'pcs', size_spec: null,
  mode_name: 'Renamed After Issue', pre_procurement_conference: false,
  procurement_start: '2027-02-01', procurement_end: '2027-03-01',
  delivery_start: '2027-04-01', delivery_end: null, source_of_funds: 'GF',
  amount: '999.00', supporting_documents: [], market_scoping_attached: true, remarks: null,
}

const snapshot = {
  fiscal_year: 2027, department: 'Office As Issued', stage: 'final', version_no: 2, total: '500.00',
  rows: [{ ...liveRow, mode_name: 'Mode As Issued', amount: '500.00' }],
}

function detailWith(status: string, stage: string | null, versionNo: number) {
  vi.mocked(getPpmpDetail).mockResolvedValue({
    plan: { id: 'plan', aip_id: 'aip', status, stage, version_no: versionNo },
    totals: { total: '999.00' },
    standing: [],
    rows: [liveRow],
    versions: [],
  } as never)
}

describe('the main Export button', () => {
  beforeEach(() => {
    db.aipsError = null
    vi.mocked(getPpmpVersion).mockReset()
    vi.mocked(getPpmpVersion).mockResolvedValue({ snapshot } as never)
  })

  it('reports a failed read of the document, not "nothing to export"', async () => {
    detailWith('issued', 'final', 2)
    db.aipsError = { message: 'statement timeout' }
    await expect(buildPpmpExportData('plan')).rejects.toThrow('statement timeout')
  })

  it('reports a failed read of the snapshot, not "nothing to export"', async () => {
    detailWith('issued', 'final', 2)
    vi.mocked(getPpmpVersion).mockRejectedValue(new Error('statement timeout'))
    await expect(buildPpmpExportData('plan')).rejects.toThrow('statement timeout')
  })

  it('prints an issued plan from its snapshot: same file, same content as the reprint', async () => {
    detailWith('issued', 'final', 2)
    const plain = await buildPpmpExportData('plan')
    expect(getPpmpVersion).toHaveBeenCalledWith('plan', 2)
    const reprint = await buildPpmpExportData('plan', 2)
    expect(plain).toEqual(reprint)
    expect(plain!.filename).toBe('PPMP No 2 Final FY2027 CHO.xlsx')
    expect(plain!.data.isDraft).toBe(false)
    expect(plain!.data.total).toBe('500.00')
    expect(plain!.data.department).toBe('Office As Issued')
    expect(JSON.stringify(plain!.data.bands)).toContain('Mode As Issued')
    expect(JSON.stringify(plain!.data.bands)).not.toContain('Renamed After Issue')
  })

  it('prints a plan not yet issued from live data, as a draft', async () => {
    detailWith('submitted', 'final', 2)
    const plain = await buildPpmpExportData('plan')
    expect(getPpmpVersion).not.toHaveBeenCalled()
    expect(plain!.data.isDraft).toBe(true)
    expect(plain!.data.total).toBe('999.00')
  })

  it('prints an update under way live, not the version issued before it', async () => {
    detailWith('draft', null, 3)
    const plain = await buildPpmpExportData('plan')
    expect(getPpmpVersion).not.toHaveBeenCalled()
    expect(plain!.data.isDraft).toBe(true)
    expect(plain!.data.versionNo).toBe(3)
  })
})
