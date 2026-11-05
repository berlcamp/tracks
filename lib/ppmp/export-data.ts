// Assembles the PPMP exporter's input from the database, through the RLS-bound
// client: a reader gets what policy lets them read, and a plan they cannot see
// comes back null.
//
// A plan as it stands is read from v_ppmp_rows and v_ppmp_totals. An issued
// version is read from `ppmp_versions.snapshot` and from nothing else, so a mode
// renamed or a line edited since is not in the reprint. Only the file's name
// reaches for a live row, for the office's code, which the snapshot does not hold.

import { createClient } from '@/lib/supabase/server'
import { getPpmpDetail, getPpmpVersion } from '@/lib/data/ppmp'
import { bandPpmpRows, type PpmpExportData } from './workbook'

interface Placement {
  fiscal_year: number
  department: string
  department_code: string | null
}

/** The year, office name and code of the document a plan belongs to. */
async function placement(aipId: string): Promise<Placement | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('aips')
    .select('period:aip_periods(year), department:departments(display_name, code)')
    .eq('id', aipId)
    .maybeSingle<{
      period: { year: number } | null
      department: { display_name: string; code: string } | null
    }>()
  if (!data?.period || !data.department) return null
  return {
    fiscal_year: data.period.year,
    department: data.department.display_name,
    department_code: data.department.code,
  }
}

async function lguLine(): Promise<string> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lgu_settings').select('lgu_name, lgu_type').maybeSingle<{ lgu_name: string; lgu_type: string }>()
  return `${data?.lgu_type ?? 'City'} of ${data?.lgu_name ?? 'Bayugan'}`
}

function filenameFor(
  versionNo: number | null, stage: 'indicative' | 'final' | null, year: number, code: string | null,
): string {
  const number = versionNo === null ? 'Draft' : versionNo
  const kind = stage === 'final' ? 'Final' : stage === 'indicative' ? 'Indicative' : 'Draft'
  return `PPMP No ${number} ${kind} FY${year} ${code ?? 'Office'}.xlsx`.replace(/[^\w .()-]/g, '')
}

export async function buildPpmpExportData(
  id: string, versionNo?: number,
): Promise<{ data: PpmpExportData; filename: string } | null> {
  const detail = await getPpmpDetail(id)
  if (!detail) return null
  const place = await placement(detail.plan.aip_id)
  if (!place) return null
  const lgu = await lguLine()

  if (versionNo !== undefined) {
    const version = await getPpmpVersion(id, versionNo)
    if (!version) return null
    const snap = version.snapshot
    const data: PpmpExportData = {
      lguLine: lgu,
      fiscalYear: snap.fiscal_year,
      department: snap.department,
      versionNo: snap.version_no,
      stage: snap.stage,
      isDraft: false,
      total: snap.total,
      bands: bandPpmpRows(snap.rows as unknown as Parameters<typeof bandPpmpRows>[0]),
    }
    return {
      data,
      filename: filenameFor(snap.version_no, snap.stage, snap.fiscal_year, place.department_code),
    }
  }

  const { plan, totals, rows } = detail
  const printed = plan.stage === null ? null : plan.version_no
  const data: PpmpExportData = {
    lguLine: lgu,
    fiscalYear: place.fiscal_year,
    department: place.department,
    versionNo: printed,
    stage: plan.stage,
    isDraft: plan.status !== 'issued',
    total: totals?.total ?? '0.00',
    bands: bandPpmpRows(rows),
  }
  return {
    data,
    filename: filenameFor(printed, plan.stage, place.fiscal_year, place.department_code),
  }
}
