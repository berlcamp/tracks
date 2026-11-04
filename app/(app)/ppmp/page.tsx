import { Badge } from '@/components/ui/badge'
import { requireSession } from '@/lib/auth/session'
import { getPeriods, listAips, resolvePeriod } from '@/lib/data/aip'
import { listPpmpTotals } from '@/lib/data/ppmp'
import { isDepartmentUser } from '@/lib/auth/permissions'
import { submissionLabel } from '@/lib/aip/submissions'
import { PeriodPicker } from '@/components/aip/period-picker'
import { PpmpTable, type PpmpListRow } from '@/components/ppmp/ppmp-table'

export const dynamic = 'force-dynamic'

export default async function PpmpListPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>
}) {
  const session = await requireSession()
  const { period: requestedPeriod } = await searchParams
  // Opens on the current programme and reaches the demo year through the
  // picker, as /aip does: a plan encoded into a year nobody will print is a
  // mistake the landing page must not make for anyone.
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

  const [plans, documents] = await Promise.all([
    listPpmpTotals(period.id), listAips(period.id),
  ])
  const byAip = new Map(documents.map((d) => [d.aip_id, d]))

  // Every provisioned account may read every plan; a department account is
  // shown its own office's, as it is on /aip. This narrows the page and is not
  // the access rule.
  const departmentScoped = isDepartmentUser(session.role) && session.department
  const rows: PpmpListRow[] = plans
    .filter((p) => !departmentScoped || p.department_id === session.department!.id)
    .flatMap((p) => {
      const doc = byAip.get(p.aip_id)
      return doc
        ? [{ ...p, department_name: doc.department_name, document: submissionLabel(doc) }]
        : []
    })
    .sort((a, b) =>
      (byAip.get(a.aip_id)!.department_sort - byAip.get(b.aip_id)!.department_sort)
      || a.document.localeCompare(b.document))

  const emptyMessage = plans.length === 0
    ? 'PPMP encoding opens when this year’s AIP is approved.'
    : 'Your office has no procurement plan for this year yet.'

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">PPMP</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>
              CY {period.year}
              {departmentScoped ? ` · ${session.department!.display_name}` : ' · all offices'}
            </span>
            {period.is_demo ? <Badge variant="outline">DEMO</Badge> : null}
          </p>
        </div>
        {periods.length > 1 ? (
          <PeriodPicker periods={periods} currentId={period.id} />
        ) : null}
      </div>

      <PpmpTable rows={rows} emptyMessage={emptyMessage} />
    </div>
  )
}
