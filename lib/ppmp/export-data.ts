// Assembles the PPMP exporter's input from the database, through the RLS-bound
// client: a reader gets what policy lets them read, and a plan they cannot see
// comes back null.
//
// A plan not issued is read as it stands, from v_ppmp_rows and v_ppmp_totals. An
// issued version prints the plan from `ppmp_versions.snapshot` and from nothing else,
// whichever button asked, so a mode renamed or a line edited since is not in it. Two
// things are read live and neither is plan content: the file's name takes the office's
// code, which the snapshot does not hold, and the letterhead (A1) is the LGU's own name
// from lgu_settings.

import { createClient } from '@/lib/supabase/server'
import { getPpmpDetail, getPpmpVersion } from '@/lib/data/ppmp'
import { filenameFor, mapLivePlan, mapSnapshot, versionToPrint } from './export-map'
import type { PpmpExportData } from './workbook'

interface Placement {
  fiscal_year: number
  department: string
  department_code: string | null
}

/** The year, office name and code of the document a plan belongs to. */
async function placement(aipId: string): Promise<Placement | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('aips')
    .select('period:aip_periods(year), department:departments(display_name, code)')
    .eq('id', aipId)
    .maybeSingle<{
      period: { year: number } | null
      department: { display_name: string; code: string } | null
    }>()
  // Null means nothing to print, so a failed read may not come back as one.
  if (error) throw new Error(error.message)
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

export async function buildPpmpExportData(
  id: string, versionNo?: number,
): Promise<{ data: PpmpExportData; filename: string } | null> {
  const detail = await getPpmpDetail(id)
  if (!detail) return null
  const place = await placement(detail.plan.aip_id)
  if (!place) return null
  const lgu = await lguLine()

  const printed = versionToPrint(detail.plan, versionNo)
  if (printed !== undefined) {
    const version = await getPpmpVersion(id, printed)
    if (!version) return null
    const snap = version.snapshot
    return {
      data: mapSnapshot(snap, lgu),
      filename: filenameFor(snap.version_no, snap.stage, snap.fiscal_year, place.department_code),
    }
  }

  const { plan, totals, rows } = detail
  const data = mapLivePlan({
    plan, totals, rows, lguLine: lgu, fiscalYear: place.fiscal_year, department: place.department,
  })
  return {
    data,
    filename: filenameFor(data.versionNo, plan.stage, place.fiscal_year, place.department_code),
  }
}
