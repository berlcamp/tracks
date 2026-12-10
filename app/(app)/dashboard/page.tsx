import Link from 'next/link'
import {
  AlertTriangle, ArrowRight, Banknote, Building2, ClipboardCheck, FileSpreadsheet, FileWarning,
  HandCoins, Hourglass, Landmark, MonitorPlay, PackageSearch, ReceiptText, Send, Timer, Wallet,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { requireSession } from '@/lib/auth/session'
import { getLandingPeriod, listAips } from '@/lib/data/aip'
import { getPresentationDeck, type PresentationDeck } from '@/lib/data/presentation'
import { createClient } from '@/lib/supabase/server'
import {
  AIP_STATUS_LABELS, PERIOD_STATUS_LABELS, isDepartmentUser, isPlanning,
} from '@/lib/auth/permissions'
import { compactPeso, count, percent, ppas, STAGE_LABELS, STAGE_SHORT } from '@/lib/reports/deck'
import { moneyTotal } from '@/lib/format'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { AipListRow } from '@/lib/data/aip'
import type { AipPeriod, AipStatus, UserRole } from '@/types/tracks'
import { ExecutionCurve, RankBars, type RankDatum } from '@/components/dashboard/charts'
import {
  AttentionList, Cascade, KpiTile, Panel, PanelLink, PartitionBar, type AttentionItem,
} from '@/components/dashboard/widgets'

export const metadata = { title: 'Dashboard · TRACKS' }

/**
 * The dashboard: where the year stands, at a glance, for whoever signed in.
 *
 * It is NOT the presentation deck. The deck at /planning/reports is twelve
 * slides for a projector; this is a working screen read at a desk, with the
 * headline figures, the execution curve and what is waiting on somebody.
 *
 * The figures still come from ONE read — `presentation_deck()` — so every
 * total here is the database's, aggregated from the same snapshot the deck and
 * the printed workbook use. Nothing below adds up a peso.
 *
 * A department account reads its own office and nothing else. The scope is
 * applied here, on the server, before the RPC is called: `ppas_read` is
 * `is_provisioned()`, so the database would hand a department every office's
 * rows, as the consolidated view and the execution ledger require. A
 * department user with no office on record gets no figures at all rather than
 * the city's.
 */
export default async function DashboardPage() {
  // The demo year while demo mode is on, otherwise the latest programme. Only
  // this screen (and /budget) switches — see getLandingPeriod().
  const [session, period] = await Promise.all([requireSession(), getLandingPeriod()])

  if (!period) {
    return (
      <div className="rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <h1 className="text-lg font-medium">No AIP period yet</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The City Planning Office has not opened an investment programme year.
        </p>
      </div>
    )
  }

  const scoped = isDepartmentUser(session.role) && !session.isSuperAdmin
  const office = scoped ? session.department : null
  const supabase = await createClient()

  const [aips, deck, departments] = await Promise.all([
    listAips(period.id),
    scoped && !office
      ? Promise.resolve(null)
      : getPresentationDeck(period.id, { kind: 'annual', fundId: null },
        { departmentId: office?.id ?? null }, 6),
    scoped
      ? Promise.resolve([])
      : supabase.from('departments').select('id, code, display_name, sort_order')
        .eq('active', true).order('sort_order')
        .then(({ data }) => (data ?? []) as Array<{
          id: string; code: string; display_name: string; sort_order: number
        }>),
  ])

  // Carrying the period keeps a demonstration inside the demo: these screens
  // open on the real programme by default, so a bare link from a demo dashboard
  // would land on the real year with one office in it.
  const links = {
    aips: period.is_demo ? routes.aipsFor(period.id) : routes.aips,
    consolidated: period.is_demo ? routes.consolidatedFor(period.id) : routes.consolidated,
    ppmps: period.is_demo ? routes.ppmpsFor(period.id) : routes.ppmps,
    ppmpConsolidated: period.is_demo ? routes.ppmpConsolidatedFor(period.id) : routes.ppmpConsolidated,
    deck: routes.planningReportsFor(period.is_demo ? period.id : undefined),
    budget: routes.budget,
    monitoring: routes.monitoring,
  }

  const mine = office ? aips.filter((a) => a.department_id === office.id) : []
  // The annual programme only: a statutory filing is `kind = 'annual'` too, and
  // counting it would put a 20% CDF on the same footing as the AIP itself.
  const annual = aips.filter((a) => a.kind === 'annual' && a.fund_id === null)
  const relevant = scoped ? mine : aips
  const openReturns = relevant.reduce((n, a) => n + a.open_returns, 0)

  return (
    <div className="flex flex-col gap-6">
      <Header period={period} session={session} officeName={office?.display_name ?? null} />
      <QuickActions role={session.role} isSuperAdmin={session.isSuperAdmin} links={links} />

      {scoped && !office ? (
        <Card className="p-5 text-sm text-muted-foreground">
          Your account has no office on record, so there is no programme to show. Ask the City
          Planning Office to assign you to your department.
        </Card>
      ) : null}

      {deck ? (
        <>
          <Headlines deck={deck} annual={annual} departmentCount={departments.length}
                     office={office ? { docs: mine } : null} openReturns={openReturns} />

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel
              className="lg:col-span-2"
              title="Execution this year"
              description={`Cumulative obligation and disbursement, January to December CY ${period.year}`}
              action={<PanelLink href={links.monitoring}>Monitoring</PanelLink>}
            >
              <ul className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Series">
                <SeriesKey colour="var(--viz-cat-1)" label="Obligated to date"
                           value={deck.execution.obligated} />
                <SeriesKey colour="var(--viz-cat-2)" label="Disbursed to date"
                           value={deck.execution.disbursed} />
              </ul>
              <ExecutionCurve data={deck.monthly.map((m) => ({
                label: m.label,
                obligated: Number(m.obligated_cumulative),
                disbursed: Number(m.disbursed_cumulative),
              }))} />
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  Show the figures as a table
                </summary>
                <MonthTable deck={deck} />
              </details>
            </Panel>

            <Panel title="From programme to payment"
                   description="Each step measured against the programme">
              <Cascade
                base={Number(deck.execution.programmed)}
                steps={[
                  { label: 'Programmed', amount: Number(deck.execution.programmed) },
                  { label: 'Allotted', amount: Number(deck.execution.allotted),
                    rate: { value: deck.execution.allotment_rate, of: 'the programme' } },
                  { label: 'Obligated', amount: Number(deck.execution.obligated),
                    rate: { value: deck.execution.obligation_rate, of: 'the allotment' } },
                  { label: 'Disbursed', amount: Number(deck.execution.disbursed),
                    rate: { value: deck.execution.disbursement_rate, of: 'the allotment' } },
                ]}
              />
              <p className="mt-auto border-t border-border pt-3 text-xs text-muted-foreground">
                {/* Progress never reported is its own state, never 0%. */}
                {Number(deck.execution.physical_reported_count) === 0 ? (
                  <>No physical progress reported yet.</>
                ) : (
                  <>
                    Physical progress{' '}
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {percent(deck.execution.physical_weighted_pct)}
                    </span>
                    , weighted by amount over the {count(deck.execution.physical_reported_count)} of{' '}
                    {ppas(deck.execution.ppa_count)} that reported.
                  </>
                )}
              </p>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Review pipeline" description="Where every PPA has got to"
                   action={<PanelLink href={links.aips}>{scoped ? 'Our AIP' : 'Submissions'}</PanelLink>}>
              <RankBars
                unit="PPAs"
                nameWidth={150}
                emptyMessage="Nothing encoded yet."
                data={deck.stages.map((s): RankDatum => ({
                  key: s.stage,
                  label: STAGE_SHORT[s.stage] ?? s.stage,
                  value: Number(s.ppa_count),
                  display: count(s.ppa_count),
                  note: `${STAGE_LABELS[s.stage] ?? s.stage} · ${compactPeso(s.total_amount)}`,
                  flagged: s.stage === 'dept_returned' || s.stage === 'planning_returned',
                }))}
              />
              <p className="text-xs text-muted-foreground">
                <span aria-hidden className="mr-1 inline-block size-2 rounded-[2px] bg-warning" />
                Amber bars are rows sent back for revision.
              </p>
            </Panel>

            <Panel title="By expense class" description={`How the ${compactPeso(deck.overview.total_amount)} splits`}>
              <PartitionBar
                total={Number(deck.overview.total_amount)}
                slices={[
                  { key: 'ps', label: 'Personal Services', amount: Number(deck.overview.total_ps) },
                  { key: 'mooe', label: 'MOOE', amount: Number(deck.overview.total_mooe) },
                  { key: 'fe', label: 'Financial Expenses', amount: Number(deck.overview.total_fe) },
                  { key: 'co', label: 'Capital Outlay', amount: Number(deck.overview.total_co) },
                ]}
              />
              <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">New PPAs</dt>
                  <dd className="font-mono font-medium tabular-nums">
                    {count(deck.overview.new_count)} · {compactPeso(deck.overview.new_amount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Continuing</dt>
                  <dd className="font-mono font-medium tabular-nums">
                    {count(deck.overview.continuing_count)} · {compactPeso(deck.overview.continuing_amount)}
                  </dd>
                </div>
              </dl>
            </Panel>

            <Panel title="Needs attention" description="Counted from the database, as of now">
              <AttentionList items={attentionItems(deck, {
                scoped, openReturns, links, role: session.role, isSuperAdmin: session.isSuperAdmin,
                notStarted: scoped ? 0 : departments.filter((d) => !annual.some((a) => a.department_id === d.id)).length,
              })} />
            </Panel>
          </div>

          {!scoped ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Investment by sector" description="Annual programme, largest first"
                     action={<PanelLink href={links.consolidated}>Consolidated AIP</PanelLink>}>
                <RankBars
                  unit="Programmed"
                  data={deck.sectors.map((s) => ({
                    key: s.sector_id,
                    label: s.name,
                    value: Number(s.total_amount),
                    display: compactPeso(s.total_amount),
                    note: `${percent(s.share_pct)} of the programme · ${ppas(s.ppa_count)}`,
                  }))}
                />
              </Panel>
              <Panel title="Largest offices"
                     description={`The top ${Math.min(8, deck.offices.length)} of ${count(deck.offices.length)} offices by amount programmed`}>
                <RankBars
                  unit="Programmed"
                  nameWidth={120}
                  data={deck.offices.slice(0, 8).map((o) => ({
                    key: o.department_id,
                    label: o.code,
                    value: Number(o.total_amount),
                    display: compactPeso(o.total_amount),
                    note: `${o.name} · ${percent(o.share_pct)} of the programme · ${ppas(o.ppa_count)}`,
                  }))}
                />
              </Panel>
            </div>
          ) : null}

          <TopPpas deck={deck} scoped={scoped} />
        </>
      ) : null}

      {office ? (
        <OfficeDocuments docs={mine} year={period.year} officeName={office.display_name} />
      ) : (
        <SubmissionsTable annual={annual} departments={departments} year={period.year}
                          canReview={isPlanning(session.role, session.isSuperAdmin)} links={links} />
      )}

      {!scoped ? (
        <Card className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MonitorPlay className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-semibold">Presenting to the Mayor, the LDC or the Council?</h2>
              <p className="text-sm text-muted-foreground">
                The AIP Presentation has twelve reports laid out for a projector, with drill-downs
                and a full-screen mode.
              </p>
            </div>
          </div>
          <Button asChild variant="outline">
            <Link href={links.deck as never}>Open the AIP Presentation <ArrowRight className="size-4" /></Link>
          </Button>
        </Card>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------

function Header({ period, session, officeName }: {
  period: AipPeriod
  session: Awaited<ReturnType<typeof requireSession>>
  officeName: string | null
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{period.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Welcome back, {session.profile.full_name.split(' ')[0]}.{' '}
          {officeName
            ? <>Every figure here is <strong className="font-medium text-foreground">{officeName}</strong>&apos;s own programme for CY {period.year}; the city&apos;s is on the Consolidated AIP.</>
            : <>The city&apos;s annual programme for CY {period.year}.</>}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {/* The heading carries "(DEMO)" from the period's own title, but this
            screen states figures before anything else on it, and a reader
            should not have to parse a title to know whether the money is real. */}
        {period.is_demo ? <Badge variant="outline">DEMO</Badge> : null}
        <Badge variant="secondary">{PERIOD_STATUS_LABELS[period.status]}</Badge>
      </div>
    </div>
  )
}

type Links = Record<'aips' | 'consolidated' | 'ppmps' | 'ppmpConsolidated' | 'deck' | 'budget' | 'monitoring', string>

function QuickActions({ role, isSuperAdmin, links }: {
  role: UserRole | null; isSuperAdmin: boolean; links: Links
}) {
  const actions: Array<{ href: string; label: string; icon: typeof Send; primary?: boolean }> = []
  if (isDepartmentUser(role)) {
    actions.push({ href: links.aips, label: 'Open our AIP', icon: FileSpreadsheet, primary: true })
    actions.push({ href: links.ppmps, label: 'Our PPMP', icon: PackageSearch })
    actions.push({ href: links.monitoring, label: 'Monitoring', icon: Timer })
  } else {
    if (isPlanning(role, isSuperAdmin)) {
      actions.push({ href: links.aips, label: 'Review submissions', icon: ClipboardCheck, primary: true })
    }
    actions.push({ href: links.consolidated, label: 'Consolidated AIP', icon: FileSpreadsheet })
    if (role === 'budget' || role === 'accounting' || isPlanning(role, isSuperAdmin)) {
      actions.push({ href: links.budget, label: 'Budget & Obligations', icon: Wallet,
        primary: role === 'budget' || role === 'accounting' })
    }
    if (role === 'bac_secretariat') {
      actions.push({ href: links.ppmpConsolidated, label: 'Consolidated PPMP', icon: PackageSearch, primary: true })
    }
  }
  return (
    <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
      {actions.map((a) => (
        <Button key={a.label} asChild variant={a.primary ? 'default' : 'outline'} size="sm">
          <Link href={a.href as never}><a.icon className="size-4" aria-hidden /> {a.label}</Link>
        </Button>
      ))}
    </nav>
  )
}

function Headlines({ deck, annual, departmentCount, office, openReturns }: {
  deck: PresentationDeck
  annual: AipListRow[]
  departmentCount: number
  office: { docs: AipListRow[] } | null
  openReturns: number
}) {
  const ov = deck.overview
  const ex = deck.execution
  const submitted = annual.filter((a) => a.status !== 'draft').length
  const accepted = annual.filter((a) => a.status === 'accepted').length
  const own = office?.docs.find((d) => d.kind === 'annual' && d.fund_id === null) ?? null

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiTile icon={Landmark} label="Programmed" value={compactPeso(ov.total_amount)}
               exact={moneyTotal(ov.total_amount)}
               hint={office
                 ? `${ppas(ov.ppa_count)} in the annual AIP`
                 : `${ppas(ov.ppa_count)} across ${count(ov.department_count)} offices and ${count(ov.sector_count)} sectors`} />
      {office ? (
        <KpiTile icon={ClipboardCheck} label="Your annual AIP"
                 value={own ? AIP_STATUS_LABELS[own.status] : 'Not started'}
                 hint={openReturns > 0
                   ? `${count(openReturns)} item${openReturns === 1 ? '' : 's'} returned for correction`
                   : own ? 'No item waiting on a correction' : 'Start it from Our AIP'} />
      ) : (
        <KpiTile icon={Building2} label="Offices submitted"
                 value={`${count(submitted)} of ${count(departmentCount)}`}
                 hint={`${count(accepted)} accepted · ${count(openReturns)} item${openReturns === 1 ? '' : 's'} returned`} />
      )}
      <KpiTile icon={HandCoins} label="Obligated" value={compactPeso(ex.obligated)} exact={moneyTotal(ex.obligated)}
               meter={{ value: ex.obligation_rate, label: 'of the allotment' }}
               hint={`${compactPeso(ex.allotted)} allotted so far`} />
      <KpiTile icon={Banknote} label="Disbursed" value={compactPeso(ex.disbursed)} exact={moneyTotal(ex.disbursed)}
               meter={{ value: ex.disbursement_rate, label: 'of the allotment' }}
               hint={`${compactPeso(ex.unpaid)} obligated, not yet paid`} />
    </div>
  )
}

function SeriesKey({ colour, label, value }: { colour: string; label: string; value: number }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: colour, height: 3 }} />
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono font-semibold tabular-nums" title={moneyTotal(value)}>{compactPeso(value)}</span>
    </li>
  )
}

function MonthTable({ deck }: { deck: PresentationDeck }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[28rem] text-sm">
        <caption className="sr-only">Obligation and disbursement by month</caption>
        <thead className="bg-muted/50 text-left">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Month</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Obligated</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Disbursed</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Obligated to date</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Disbursed to date</th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {deck.monthly.map((m) => (
            <tr key={m.month} className="border-t border-border">
              <th scope="row" className="px-3 py-1.5 text-left font-sans font-normal">{m.label}</th>
              <td className="px-3 py-1.5 text-right">{moneyTotal(m.obligated)}</td>
              <td className="px-3 py-1.5 text-right">{moneyTotal(m.disbursed)}</td>
              <td className="px-3 py-1.5 text-right">{moneyTotal(m.obligated_cumulative)}</td>
              <td className="px-3 py-1.5 text-right">{moneyTotal(m.disbursed_cumulative)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function attentionItems(deck: PresentationDeck, ctx: {
  scoped: boolean
  openReturns: number
  notStarted: number
  links: Links
  role: UserRole | null
  isSuperAdmin: boolean
}): AttentionItem[] {
  const d = deck.decisions
  const money = ctx.role === 'budget' || ctx.role === 'accounting' || isPlanning(ctx.role, ctx.isSuperAdmin)
  const unread = deck.stages.find((s) => s.stage === 'encoded')?.ppa_count ?? 0
  const items: AttentionItem[] = [
    { key: 'returns', icon: FileWarning, count: ctx.openReturns, tone: 'warning',
      title: ctx.openReturns === 1 ? 'item returned for correction' : 'items returned for correction',
      detail: ctx.scoped ? 'Open the document to correct them' : 'Waiting on the offices',
      href: ctx.links.aips },
    { key: 'not-started', icon: Hourglass, count: ctx.notStarted, tone: 'neutral',
      title: ctx.notStarted === 1 ? 'office has not started its AIP' : 'offices have not started their AIP',
      href: ctx.links.aips },
    { key: 'unread', icon: ClipboardCheck, count: ctx.scoped ? Number(unread) : 0, tone: 'neutral',
      title: 'PPAs encoded, not yet read by the head', href: ctx.links.aips },
    { key: 'unfunded', icon: AlertTriangle, count: Number(d.unfunded_count), tone: 'warning',
      title: 'PPAs with no funding source stated',
      detail: `${compactPeso(d.unfunded_amount)} in column (7) left blank`,
      href: ctx.scoped ? ctx.links.aips : ctx.links.consolidated },
    { key: 'unallotted', icon: Wallet, count: Number(d.accepted_unallotted), tone: 'neutral',
      title: 'accepted PPAs with no allotment yet',
      detail: compactPeso(d.accepted_unallotted_amount),
      href: money ? ctx.links.budget : ctx.links.monitoring },
    { key: 'unreported', icon: Timer, count: Number(d.allotted_unreported), tone: 'neutral',
      title: 'allotted PPAs with no physical progress reported', href: ctx.links.monitoring },
    { key: 'lagging', icon: AlertTriangle, count: Number(d.lagging_physical), tone: 'warning',
      title: 'PPAs where delivery trails the money by over 25 points', href: ctx.links.monitoring },
  ]
  if (!ctx.scoped) {
    items.push({
      key: 'over-ceiling', icon: ReceiptText, count: d.funds_over_ceiling.length, tone: 'warning',
      title: d.funds_over_ceiling.length === 1 ? 'statutory fund over its ceiling' : 'statutory funds over their ceiling',
      detail: d.funds_over_ceiling.map((f) => `${f.label} by ${compactPeso(f.over_by)}`).join(' · '),
      href: ctx.links.consolidated,
    })
  }
  return items
}

function TopPpas({ deck, scoped }: { deck: PresentationDeck; scoped: boolean }) {
  const rows = deck.top_ppas.slice(0, 6)
  return (
    <Panel title="Largest PPAs" description={scoped ? 'Your office’s biggest commitments' : 'The biggest commitments in the programme'}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing encoded yet.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Largest PPAs</caption>
            <thead className="border-y border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">PPA</th>
                <th scope="col" className="px-3 py-2 font-medium">Stage</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Programmed</th>
                <th scope="col" className="px-5 py-2 text-right font-medium">Obligated / allotted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.ppa_id} className="border-b border-border last:border-b-0 hover:bg-muted/30">
                  <td className="max-w-md px-5 py-2.5">
                    <Link prefetch={false} href={routes.monitoringPpa(p.ppa_id) as never}
                          className="line-clamp-2 font-medium hover:underline">
                      {p.description}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {p.department_code}{scoped ? '' : ` · ${p.sector_name}`}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                    {STAGE_SHORT[p.workflow_stage] ?? p.workflow_stage}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                      title={moneyTotal(p.amount_total)}>
                    {compactPeso(p.amount_total)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right font-mono tabular-nums">
                    {percent(p.obligation_rate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

const STATUS_TONE: Record<AipStatus | 'none', string> = {
  none: 'border-dashed text-muted-foreground',
  draft: 'text-muted-foreground',
  submitted: 'border-primary/40 bg-primary/10 text-primary',
  returned: 'border-warning/50 bg-warning/15 text-warning-foreground dark:text-warning',
  accepted: 'border-success/40 bg-success/10 text-success',
}

function StatusPill({ status }: { status: AipStatus | null }) {
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap', STATUS_TONE[status ?? 'none'])}>
      {status ? AIP_STATUS_LABELS[status] : 'Not started'}
    </Badge>
  )
}

function SubmissionsTable({ annual, departments, year, canReview, links }: {
  annual: AipListRow[]
  departments: Array<{ id: string; code: string; display_name: string }>
  year: number
  canReview: boolean
  links: Links
}) {
  const byOffice = new Map(annual.map((a) => [a.department_id, a]))
  // Offices that filed, in the workbook's order, then any that have not.
  const rows = [
    ...annual.map((a) => ({ id: a.department_id, code: a.department_code, name: a.department_name, aip: a })),
    ...departments.filter((d) => !byOffice.has(d.id))
      .map((d) => ({ id: d.id, code: d.code, name: d.display_name, aip: null as AipListRow | null })),
  ]

  return (
    <Panel
      title="Submissions by office"
      description={`Every department's submission for CY ${year}.`}
      action={
        <div className="flex flex-wrap gap-1">
          {canReview ? <PanelLink href={links.aips}>Review submissions</PanelLink> : null}
          <PanelLink href={links.consolidated}>Consolidated AIP</PanelLink>
        </div>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No offices on record.</p>
      ) : (
        <div className="-mx-5 max-h-[28rem] overflow-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Annual AIP status by office</caption>
            <thead className="sticky top-0 z-10 border-y border-border bg-card text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">Office</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">PPAs</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Returned</th>
                <th scope="col" className="px-5 py-2 text-right font-medium">Programmed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-b-0 hover:bg-muted/30">
                  <td className="px-5 py-2">
                    {r.aip ? (
                      <Link prefetch={false} href={routes.aip(r.aip.aip_id) as never} className="font-medium hover:underline">
                        {r.code}
                      </Link>
                    ) : <span className="font-medium">{r.code}</span>}
                    <span className="ml-2 text-muted-foreground">{r.name}</span>
                  </td>
                  <td className="px-3 py-2"><StatusPill status={r.aip?.status ?? null} /></td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{r.aip ? count(r.aip.ppa_count) : '—'}</td>
                  <td className={cn('px-3 py-2 text-right font-mono tabular-nums',
                    (r.aip?.open_returns ?? 0) > 0 && 'font-semibold text-warning-foreground dark:text-warning')}>
                    {r.aip ? count(r.aip.open_returns) : '—'}
                  </td>
                  <td className="px-5 py-2 text-right font-mono tabular-nums" title={r.aip ? moneyTotal(r.aip.total_amount) : undefined}>
                    {r.aip ? compactPeso(r.aip.total_amount) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

function OfficeDocuments({ docs, year, officeName }: { docs: AipListRow[]; year: number; officeName: string }) {
  return (
    <Panel title="Your documents" description={`${officeName} — every document filed for CY ${year}.`}>
      {docs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No AIP started for CY {year} yet.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {docs.map((aip) => (
            <li key={aip.aip_id}>
              <Link prefetch={false} href={routes.aip(aip.aip_id) as never}
                    className="flex h-full items-center justify-between gap-3 rounded-lg border border-border px-4 py-3
                               transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {aip.fund_label
                      ? `${aip.fund_label}${aip.kind === 'supplemental' ? ` — Supplemental No. ${aip.supplemental_no}` : ''}`
                      : aip.kind === 'supplemental'
                        ? `Supplemental AIP No. ${aip.supplemental_no}`
                        : 'Annual Investment Program'}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {ppas(aip.ppa_count)} ·{' '}
                    <span className="font-mono tabular-nums">{moneyTotal(aip.total_amount)}</span>
                    {aip.open_returns > 0 ? ` · ${aip.open_returns} returned` : ''}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <StatusPill status={aip.status} />
                  <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
