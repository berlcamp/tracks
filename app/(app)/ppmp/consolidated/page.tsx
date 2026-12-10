import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { requireRole } from '@/lib/auth/session'
import { getPeriods, listAips, resolvePeriod } from '@/lib/data/aip'
import { getFundTotals } from '@/lib/data/statutory'
import { listPeriodPpmpTotals, listPpmpTotals } from '@/lib/data/ppmp'
import { PPMP_STATUS_LABELS } from '@/lib/auth/permissions'
import { awaitsBac } from '@/lib/ppmp/model'
import { submissionLabel } from '@/lib/aip/submissions'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { PeriodPicker } from '@/components/aip/period-picker'
import {
  ConsolidatedPpmp, type ConsolidatedPpmpBand,
} from '@/components/ppmp/consolidated-ppmp'
import type { PpmpListRow } from '@/components/ppmp/ppmp-table'
import type { PpmpStatus } from '@/types/tracks'

export const dynamic = 'force-dynamic'

type StatusFilter = 'awaiting' | 'all' | PpmpStatus

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'awaiting', label: 'Awaiting BAC review' },
  { value: 'all', label: 'All' },
  { value: 'draft', label: PPMP_STATUS_LABELS.draft },
  { value: 'submitted', label: PPMP_STATUS_LABELS.submitted },
  { value: 'returned', label: PPMP_STATUS_LABELS.returned },
  { value: 'issued', label: PPMP_STATUS_LABELS.issued },
]

export default async function ConsolidatedPpmpPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; kind?: string; fund?: string; status?: string }>
}) {
  // Gated as the Consolidated AIP is: a department account reads its own
  // office's plans on /ppmp and is sent home from here.
  const session = await requireRole([
    'planning_staff', 'planning_admin', 'budget', 'accounting', 'viewer',
    'bac_secretariat',
  ])

  const { period: requestedPeriod, kind: requestedKind, fund: requestedFund, status: requestedStatus } =
    await searchParams
  // Annual, supplemental and each fund are separate documents; none is ever
  // folded into another.
  const kind = requestedKind === 'supplemental' ? 'supplemental' as const : 'annual' as const

  const [period, periods] = await Promise.all([
    resolvePeriod(requestedPeriod), getPeriods(),
  ])
  if (!period) {
    return (
      <div className="rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <h2 className="text-lg font-medium">No AIP period yet</h2>
      </div>
    )
  }

  const documentsRead = listAips(period.id)
  documentsRead.catch(() => {})
  const funds = await getFundTotals(period.id)
  const fund = funds.find((f) => f.fund_id === requestedFund) ?? null
  const fundId = fund?.fund_id ?? null

  // The BAC Secretariat comes here to find what it has yet to read; everyone
  // else comes to see the whole.
  const defaultFilter: StatusFilter = session.role === 'bac_secretariat' ? 'awaiting' : 'all'
  const filter: StatusFilter = FILTERS.some((f) => f.value === requestedStatus)
    ? requestedStatus as StatusFilter
    : defaultFilter
  const filtered = filter !== 'all'

  const [plans, documents, totals] = await Promise.all([
    listPpmpTotals(period.id, { kind, fundId }),
    documentsRead,
    listPeriodPpmpTotals(period.id, kind, fundId),
  ])
  const byAip = new Map(documents.map((d) => [d.aip_id, d]))
  const subtotalOf = new Map(
    totals.filter((t) => !t.is_city && t.department_id).map((t) => [t.department_id!, t]))
  const city = totals.find((t) => t.is_city) ?? null

  const visible = plans.filter((p) =>
    filter === 'all' ? true
      : filter === 'awaiting' ? awaitsBac(p)
        : p.status === filter)

  const bands: ConsolidatedPpmpBand[] = []
  const bandOf = new Map<string, ConsolidatedPpmpBand>()
  const ordered = visible
    .flatMap((p) => {
      const doc = byAip.get(p.aip_id)
      return doc
        ? [{ row: { ...p, department_name: doc.department_name, document: submissionLabel(doc) } as PpmpListRow,
            sort: doc.department_sort, supplemental: doc.supplemental_no ?? 0 }]
        : []
    })
    .sort((a, b) => a.sort - b.sort || a.supplemental - b.supplemental)
  for (const { row } of ordered) {
    let band = bandOf.get(row.department_id)
    if (!band) {
      band = {
        departmentId: row.department_id,
        departmentName: row.department_name,
        rows: [],
        subtotal: filtered ? null : subtotalOf.get(row.department_id) ?? null,
      }
      bandOf.set(row.department_id, band)
      bands.push(band)
    }
    band.rows.push(row)
  }

  const emptyMessage = plans.length === 0
    ? 'No plans have been opened for this document yet.'
    : filter === 'awaiting'
      ? 'No plan is waiting on the BAC.'
      : 'No plan matches this filter.'

  const href = (over: { kind?: 'annual' | 'supplemental'; fund?: string | null; status?: StatusFilter }) => {
    const params = new URLSearchParams({ period: period.id })
    const nextFund = over.fund === undefined ? fundId : over.fund
    const nextKind = over.kind ?? (nextFund ? 'annual' : kind)
    if (nextKind === 'supplemental') params.set('kind', 'supplemental')
    if (nextFund) params.set('fund', nextFund)
    params.set('status', over.status ?? filter)
    return `${routes.ppmpConsolidated}?${params.toString()}`
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">PPMP — all offices</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>
              CY {period.year} · {fund ? fund.fund_name : kind === 'supplemental' ? 'Supplementals' : 'Annual programme'}
            </span>
            {period.is_demo ? <Badge variant="outline">DEMO</Badge> : null}
          </p>
        </div>
        {periods.length > 1 ? (
          <PeriodPicker periods={periods} currentId={period.id} />
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <nav aria-label="Document" className="flex w-fit flex-wrap items-center gap-1 rounded-lg border border-border p-1">
          <Tab href={href({ kind: 'annual', fund: null })} label="Annual" active={!fundId && kind === 'annual'} />
          <Tab href={href({ kind: 'supplemental', fund: null })} label="Supplementals" active={!fundId && kind === 'supplemental'} />
          {funds.map((f) => (
            <Tab key={f.fund_id} href={href({ kind: 'annual', fund: f.fund_id })}
              label={f.fund_label} active={fundId === f.fund_id} />
          ))}
        </nav>
        <nav aria-label="Status" className="flex w-fit flex-wrap items-center gap-1 rounded-lg border border-border p-1">
          {FILTERS.map((f) => (
            <Tab key={f.value} href={href({ status: f.value })} label={f.label} active={filter === f.value} />
          ))}
        </nav>
      </div>

      {filtered ? (
        <p className="text-sm text-muted-foreground">
          Subtotals show on the unfiltered view.
        </p>
      ) : null}

      <ConsolidatedPpmp
        bands={bands}
        city={filtered ? null : city}
        emptyMessage={emptyMessage}
      />
    </div>
  )
}

function Tab({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Button
      asChild
      size="sm"
      variant={active ? 'secondary' : 'ghost'}
      className={cn(!active && 'text-muted-foreground')}
    >
      <Link href={href as never} aria-current={active ? 'true' : undefined}>{label}</Link>
    </Button>
  )
}
