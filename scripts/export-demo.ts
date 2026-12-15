// Generates a real .xlsx from the local database, end to end:
//   views -> mappers -> assembler -> workbook
//
//   npm run export:demo [outfile] [ppmp-outfile]
//
// Connects with the PG* environment (PGHOST, PGPORT, PGUSER, PGPASSWORD), and
// only to a local server: it reads whatever it is pointed at and exists for a
// throwaway database.
//
// Reads the throwaway `tracks_demo` database built by supabase/tests/run-local.sh
// plus supabase/seed.sql. It exists to prove the whole path works against real
// SQL, not just fixtures — and to give the office something to open.

import { Client } from 'pg'
import { writeFile } from 'node:fs/promises'
import { assembleExportData } from '../lib/aip/assemble'
import { buildAipWorkbook } from '../lib/aip/workbook'
import { bandPpmpRows, buildPpmpWorkbook } from '../lib/ppmp/workbook'
import { inWorksheetOrder } from '../lib/aip/document-order'
import {
  isPlaced, toAmountSet, toDepartmentTotal, toPpaRowSource, toSectorTotal, type VPpaRow,
} from '../lib/aip/query'

const DB = process.env.TRACKS_DB ?? 'tracks_demo'
const OUT = process.argv[2] ?? 'CY2027-AIP-Consolidated.xlsx'
const PPMP_OUT = process.argv[3] ?? 'CY2027-PPMP-Issued.xlsx'

function assertLocal() {
  const host = process.env.PGHOST ?? 'localhost'
  // A socket directory (Postgres.app) starts with a slash.
  if (!host.startsWith('/') && !['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`refusing to read ${host}: export:demo only runs against a local database`)
  }
}

async function main() {
  assertLocal()
  const client = new Client({ database: DB })
  await client.connect()

  const { rows: periods } = await client.query(
    `select id, year, draft_label, nta_amount from tracks.aip_periods order by year desc limit 1`,
  )
  const period = periods[0]
  if (!period) throw new Error(`no AIP period in ${DB}`)

  const { rows: lgu } = await client.query(`select lgu_name, lgu_type from tracks.lgu_settings`)

  const { rows: sectors } = await client.query(
    `select id, summary_label from tracks.sectors`,
  )
  const summaryLabels = new Map<string, string>(sectors.map((s) => [s.id, s.summary_label]))

  const { rows: departments } = await client.query(
    `select id, code_number from tracks.departments`,
  )
  const codeNumbers = new Map<string, number | null>(departments.map((d) => [d.id, d.code_number]))

  // A stale tracks_demo silently produces a WRONG workbook rather than an
  // error: without row_kind every heading maps to undefined and prints as an
  // ordinary PPA row. Fail loudly instead — this script exists to prove the
  // real SQL path, so it must not be run against a schema that is behind.
  const { rows: shape } = await client.query(
    `select 1 from information_schema.columns
      where table_schema = 'tracks' and table_name = 'v_ppa_rows'
        and column_name = 'row_kind'`,
  )
  if (shape.length === 0) {
    throw new Error(
      `${DB} is behind the migrations — v_ppa_rows has no row_kind. `
      + `Rebuild it: ./supabase/tests/run-local.sh ${DB} && psql -d ${DB} -f supabase/seed.sql`)
  }

  const { rows: ppaRows } = await client.query(
    `select * from tracks.v_ppa_rows
      where period_id = $1 and aip_kind = 'annual' and fund_id is null`,
    [period.id],
  )

  const { rows: deptTotals } = await client.query(
    `select * from tracks.v_department_sector_totals
      where period_id = $1 and kind = 'annual' and fund_id is null`, [period.id],
  )
  const { rows: sectorTotals } = await client.query(
    `select * from tracks.v_sector_totals
      where period_id = $1 and kind = 'annual' and fund_id is null`, [period.id],
  )
  const { rows: periodTotals } = await client.query(
    `select * from tracks.v_period_totals
      where period_id = $1 and kind = 'annual' and fund_id is null`, [period.id],
  )

  const { rows: issued } = await client.query(
    `select v.snapshot from tracks.ppmp_versions v
      where jsonb_array_length(v.snapshot->'rows') > 0
      order by v.issued_at desc limit 1`,
  )

  await client.end()

  const data = assembleExportData({
    year: period.year,
    lguName: lgu[0]?.lgu_name ?? 'Bayugan',
    lguType: lgu[0]?.lgu_type ?? 'City',
    draftLabel: period.draft_label,
    ntaAmount: period.nta_amount === null ? null : Number(period.nta_amount),
    scope: 'consolidated',
    rows: inWorksheetOrder(ppaRows as VPpaRow[]).filter(isPlaced).map((r) =>
      toPpaRowSource(r, {
        summaryLabel: summaryLabels.get(r.sector_id) ?? r.sector_heading,
        codeNumber: codeNumbers.get(r.department_id) ?? null,
      }),
    ),
    departmentTotals: deptTotals.map(toDepartmentTotal),
    sectorTotals: sectorTotals.map(toSectorTotal),
    grandTotals: periodTotals[0]
      ? toAmountSet(periodTotals[0])
      : { ps: 0, mooe: 0, fe: 0, co: 0, total: 0 },
  })

  const buffer = await buildAipWorkbook(data).xlsx.writeBuffer()
  await writeFile(OUT, Buffer.from(buffer))

  const rowCount = data.sectors.reduce(
    (n, s) => n + s.departments.reduce((m, d) => m + d.rows.length, 0), 0)
  console.log(
    `${OUT}\n  ${data.sectors.length} sector sheet(s), ${rowCount} PPA row(s), ` +
    `grand total ${data.grandTotals.total.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`,
  )

  // One issued plan, printed from its snapshot alone, as the route prints it.
  const snapshot = issued[0]?.snapshot
  if (!snapshot) {
    console.log('  no issued PPMP with lines in this database; PPMP workbook skipped')
  } else {
    const plan = buildPpmpWorkbook({
      lguLine: `${lgu[0]?.lgu_type ?? 'City'} of ${lgu[0]?.lgu_name ?? 'Bayugan'}`,
      fiscalYear: snapshot.fiscal_year,
      department: snapshot.department,
      versionNo: snapshot.version_no,
      stage: snapshot.stage,
      isDraft: false,
      total: snapshot.total,
      bands: bandPpmpRows(snapshot.rows),
    })
    await writeFile(PPMP_OUT, Buffer.from(await plan.xlsx.writeBuffer()))
    console.log(`${PPMP_OUT}\n  ${snapshot.department}, No. ${snapshot.version_no}, total ${snapshot.total}`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
