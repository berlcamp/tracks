import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Client } from 'pg'

/**
 * The sample CY 2026 programme as e2e starting data.
 *
 * The PPMP specs need an approved year with accepted AIPs to open plans on. That
 * is what `supabase/deploy/2026-12-15-sample-data-cy2026.sql` builds for
 * demonstrations, so the specs load the same file rather than keeping a second
 * seed that could drift from it. Reloading is remove-then-load, through the
 * sample's own removal script, which leaves every non-sample document alone.
 *
 * LOCAL ONLY. The scripts are written to the database directly as its owner,
 * so this refuses any host but this machine, as `export:demo` does.
 */

const DB_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54822/postgres'
const DEPLOY = join(__dirname, '..', 'supabase', 'deploy')

async function withDb<T>(work: (db: Client) => Promise<T>): Promise<T> {
  const host = new URL(DB_URL).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`refusing to write the sample into ${host}: the e2e fixture only runs locally`)
  }
  const db = new Client({ connectionString: DB_URL })
  await db.connect()
  try {
    return await work(db)
  } finally {
    await db.end()
  }
}

async function runScript(db: Client, file: string): Promise<void> {
  await db.query(await readFile(join(DEPLOY, file), 'utf8'))
}

/** Whether the sample is loaded, so a suite can leave the database as it found it. */
export async function sampleLoaded(): Promise<boolean> {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select exists (select 1 from tracks.ppas where ref_code like 'SAMPLE-%') as loaded`)
    return rows[0].loaded as boolean
  })
}

/**
 * The sample year's id, reloaded from scratch with `reset`, or loaded if absent.
 *
 * `fresh` names offices (by code) whose annual plan is replaced by an empty
 * draft, so a test starts where every plan's life begins without depending on
 * the state the sample left that office's plan in. `periodStatus` moves the year
 * off Approved afterwards, which `set_period_status` allows in both directions.
 */
export async function samplePeriod(
  opts: { reset?: boolean; fresh?: string[]; periodStatus?: 'consolidating' } = {},
): Promise<string> {
  return withDb(async (db) => {
    const loaded = (await db.query(
      `select exists (select 1 from tracks.ppas where ref_code like 'SAMPLE-%') as loaded`)).rows[0].loaded
    if (opts.reset || !loaded) {
      // The ordinances the specs record carry no SAMPLE- mark, and two specs
      // record the same number, so a reset takes them out too.
      await db.query(`begin;
        update tracks.ppmps set enactment_id = null where enactment_id in
          (select id from tracks.budget_enactments where ordinance_no like 'AO-E2E-%');
        delete from tracks.ppa_budget_adjustments where enactment_id in
          (select id from tracks.budget_enactments where ordinance_no like 'AO-E2E-%');
        delete from tracks.budget_enactments where ordinance_no like 'AO-E2E-%';
        commit;`)
      if (loaded) await runScript(db, '2026-12-15-remove-sample-data.sql')
      await runScript(db, '2026-12-15-sample-data-cy2026.sql')
    }

    if (opts.fresh?.length) {
      const docs = `select a.id from tracks.aips a
                      join tracks.aip_periods per on per.id = a.period_id
                      join tracks.departments d on d.id = a.department_id
                     where per.year = 2026 and a.kind = 'annual' and a.fund_id is null
                       and d.code = any ($1)`
      const plans = `select id from tracks.ppmps where aip_id in (${docs})`
      await db.query('begin')
      await db.query(`delete from tracks.ppmp_versions where ppmp_id in (${plans})`, [opts.fresh])
      await db.query(`delete from tracks.ppmp_item_reviews where item_id in
                        (select id from tracks.ppmp_items where ppmp_id in (${plans}))`, [opts.fresh])
      await db.query(`delete from tracks.ppmp_items where ppmp_id in (${plans})`, [opts.fresh])
      await db.query(`delete from tracks.ppmps where id in (${plans})`, [opts.fresh])
      await db.query(`insert into tracks.ppmps (aip_id, opened_by)
                      select d.id, (select id from tracks.profiles where email = 'planning@tracks.local')
                        from (${docs}) d`, [opts.fresh])
      await db.query('commit')
    }

    if (opts.periodStatus) {
      await db.query(`update tracks.aip_periods set status = $1 where year = 2026`, [opts.periodStatus])
    }

    const { rows } = await db.query(`select id from tracks.aip_periods where year = 2026`)
    return rows[0].id as string
  })
}

/**
 * An office whose annual plan the sample issued twice, Indicative then Final,
 * for the specs that print an issued plan and its first version.
 */
export async function officeWithTwoVersions(): Promise<{ name: string; code: string }> {
  return withDb(async (db) => {
    const { rows } = await db.query(`
      select d.display_name as name, d.code
        from tracks.ppmps m
        join tracks.aips a on a.id = m.aip_id
        join tracks.aip_periods per on per.id = a.period_id
        join tracks.departments d on d.id = a.department_id
       where per.year = 2026 and a.kind = 'annual' and a.fund_id is null
         and m.status = 'issued' and m.version_no = 2 and d.code not in ('CMO', 'CHO')
       order by d.sort_order limit 1`)
    if (!rows[0]) throw new Error('the sample has no plan issued as No. 2')
    return rows[0] as { name: string; code: string }
  })
}

/** Takes the sample out again, leaving everything else. */
export async function removeSample(): Promise<void> {
  await withDb((db) => runScript(db, '2026-12-15-remove-sample-data.sql'))
}
