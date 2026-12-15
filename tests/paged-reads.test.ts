import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAipDetail, getConsolidated, listAips, listPlanningReviewRows } from '@/lib/data/aip'
import { getMonitoring } from '@/lib/data/execution'
import { getPpmpDetail } from '@/lib/data/ppmp'
import { buildConsolidatedExportData, buildDepartmentExportData } from '@/lib/aip/export-data'
import { fakeClient, type FakeOptions } from './helpers/fake-postgrest'

const db = vi.hoisted(() => ({ client: null as unknown }))

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db.client }))
// The assembler has its own tests. Here it only hands back the rows it was given.
vi.mock('@/lib/aip/assemble', () => ({ assembleExportData: (input: unknown) => input }))
vi.mock('@/lib/aip/query', async (actual) => ({
  ...(await actual<object>()),
  toPpaRowSource: (row: unknown) => row,
}))

const TOTAL = 2500

const ppaRows = Array.from({ length: TOTAL }, (_, i) => ({
  id: `ppa-${i}`, aip_id: 'aip', period_id: 'period', aip_kind: 'annual', fund_id: null,
  row_kind: 'ppa', is_returned: true, planning_status: 'pending',
  sector_id: 's', sector_code: 'S', department_code: 'D',
  sector_sort: 1, department_sort: 1, sort_order: i,
}))

function connect(tables: FakeOptions['tables'], failAfter?: FakeOptions['failAfter']) {
  db.client = fakeClient({
    tables: {
      aip_periods: { id: 'period', year: 2027, draft_label: null, nta_amount: null },
      aips: { id: 'aip', period_id: 'period', department_id: 'dept', kind: 'annual', fund_id: null },
      departments: { id: 'dept', code: 'CMO' },
      ...tables,
    },
    failAfter,
  })
}

describe('a list longer than Max rows comes back whole', () => {
  beforeEach(() => connect({ v_ppa_rows: ppaRows }))

  it('the Consolidated AIP', async () => {
    expect((await getConsolidated('period'))!.rows).toHaveLength(TOTAL)
  })

  it('the printed consolidated workbook', async () => {
    const built = await buildConsolidatedExportData('period')
    expect((built!.data as unknown as { rows: unknown[] }).rows).toHaveLength(TOTAL)
  })

  it('one document on screen', async () => {
    expect((await getAipDetail('aip'))!.rows).toHaveLength(TOTAL)
  })

  it('one office\'s printed workbook', async () => {
    const built = await buildDepartmentExportData('aip')
    expect((built!.data as unknown as { rows: unknown[] }).rows).toHaveLength(TOTAL)
  })

  it('the count of open returns on the submissions list', async () => {
    connect({
      v_ppa_rows: ppaRows,
      v_aip_totals: [{ aip_id: 'aip', period_id: 'period', sector_sort: 1, department_sort: 1 }],
    })
    expect((await listAips('period'))[0]?.open_returns).toBe(TOTAL)
  })

  it('the review counts behind the finalise panel', async () => {
    expect(await listPlanningReviewRows('period')).toHaveLength(TOTAL)
  })

  it('monitoring, and Budget\'s worklist', async () => {
    connect({ v_monitoring: ppaRows.map((r, i) => ({
      ...r, ppa_id: r.id, sector_code: 'S', department_code: 'D', item_no: i + 1,
    })) })
    expect(await getMonitoring('period')).toHaveLength(TOTAL)
    expect(await getMonitoring('period', { fundId: null })).toHaveLength(TOTAL)
  })

  it('a plan\'s lines and its PPA standing', async () => {
    connect({
      ppmps: { id: 'plan', aip_id: 'aip' },
      v_ppmp_rows: ppaRows.map((r, i) => ({ ppmp_id: 'plan', line_no: i + 1, id: r.id })),
      v_ppmp_ppa_standing: ppaRows.map((r, i) => ({ ppmp_id: 'plan', ppa_id: r.id, ppa_sort_order: i })),
    })
    const detail = await getPpmpDetail('plan')
    expect(detail!.rows).toHaveLength(TOTAL)
    expect(detail!.standing).toHaveLength(TOTAL)
  })
})

describe('a page that fails is not a shorter list', () => {
  const midway = { table: 'v_ppa_rows', rows: 1000 }

  it('on the Consolidated AIP', async () => {
    connect({ v_ppa_rows: ppaRows }, midway)
    await expect(getConsolidated('period')).rejects.toThrow('statement timeout')
  })

  it('on the printed workbook', async () => {
    connect({ v_ppa_rows: ppaRows }, midway)
    await expect(buildConsolidatedExportData('period')).rejects.toThrow('statement timeout')
  })

  it('on monitoring', async () => {
    connect(
      { v_monitoring: ppaRows.map((r) => ({ ...r, sector_code: 'S', department_code: 'D', item_no: 1 })) },
      { table: 'v_monitoring', rows: 1000 },
    )
    await expect(getMonitoring('period')).rejects.toThrow('statement timeout')
  })
})
