// The mapping from what the database returned to what the exporter prints, with
// no database in it, so a test can hand it a live plan and an issued snapshot that
// disagree and see which one is printed.

import { bandPpmpRows, type PpmpExportData } from './workbook'
import type { Ppmp, PpmpRow, PpmpStage, PpmpTotals, PpmpVersion } from '@/types/tracks'

/**
 * The number a plan prints. A plan never submitted has none, and the form's blank
 * stands. An update draft has been allocated its number (stage is cleared when it
 * starts, version_no is not), so it prints that number with neither box ticked.
 */
export function printedNumber(plan: Pick<Ppmp, 'stage' | 'version_no'>): number | null {
  return plan.stage !== null || plan.version_no > 1 ? plan.version_no : null
}

/** Only an issued plan is not a draft. */
export function isDraft(status: Ppmp['status']): boolean {
  return status !== 'issued'
}

/**
 * The issued version an export prints, if any. One that was asked for, or else the
 * plan's own when it stands issued: its version number and stage are then the
 * snapshot's, so printing live under the same filename would give two different
 * documents the one name. An update under way is a draft, and prints as one.
 */
export function versionToPrint(
  plan: Pick<Ppmp, 'status' | 'version_no'>, asked: number | undefined,
): number | undefined {
  return asked ?? (plan.status === 'issued' ? plan.version_no : undefined)
}

/** A plan as it stands now. */
export function mapLivePlan(input: {
  plan: Pick<Ppmp, 'status' | 'stage' | 'version_no'>
  totals: Pick<PpmpTotals, 'total'> | null
  rows: PpmpRow[]
  lguLine: string
  fiscalYear: number
  department: string
}): PpmpExportData {
  return {
    lguLine: input.lguLine,
    fiscalYear: input.fiscalYear,
    department: input.department,
    versionNo: printedNumber(input.plan),
    stage: input.plan.stage,
    isDraft: isDraft(input.plan.status),
    total: input.totals?.total ?? '0.00',
    bands: bandPpmpRows(input.rows),
  }
}

/**
 * An issued version, from its snapshot alone. The letterhead is the LGU's own name
 * and is passed in; everything about the plan is the snapshot's.
 */
export function mapSnapshot(snapshot: PpmpVersion['snapshot'], lguLine: string): PpmpExportData {
  return {
    lguLine,
    fiscalYear: snapshot.fiscal_year,
    department: snapshot.department,
    versionNo: snapshot.version_no,
    stage: snapshot.stage,
    isDraft: false,
    total: snapshot.total,
    bands: bandPpmpRows(snapshot.rows as unknown as Parameters<typeof bandPpmpRows>[0]),
  }
}

export function filenameFor(
  versionNo: number | null, stage: PpmpStage | null, year: number, code: string | null,
): string {
  const number = versionNo === null ? 'Draft' : versionNo
  const kind = stage === 'final' ? 'Final' : stage === 'indicative' ? 'Indicative' : 'Draft'
  return `PPMP No ${number} ${kind} FY${year} ${code ?? 'Office'}.xlsx`
    .replace(/[^\w .()-]/g, '')
}
