import { Badge } from '@/components/ui/badge'
import { requireRole } from '@/lib/auth/session'
import { getPeriods, listAips, resolvePeriod } from '@/lib/data/aip'
import {
  listAdjustments, listEnactablePpas, listEnactmentPlans, listEnactments,
} from '@/lib/data/ppmp'
import { submissionLabel } from '@/lib/aip/submissions'
import { PeriodPicker } from '@/components/aip/period-picker'
import { EnactmentPanel, type EnactmentPlanRow } from '@/components/ppmp/enactment-panel'

export const dynamic = 'force-dynamic'

/**
 * Where Budget records what the City Council enacted: the ordinance, the limit
 * it set on a PPA where that differs from the AIP, and which plans it covers.
 * The AIP itself is never touched from here.
 */
export default async function EnactmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; enactment?: string }>
}) {
  await requireRole(['budget', 'planning_admin'])
  const { period: requestedPeriod, enactment: requestedEnactment } = await searchParams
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

  const [enactments, plans, documents, ppas] = await Promise.all([
    listEnactments(period.id),
    listEnactmentPlans(period.id),
    listAips(period.id),
    listEnactablePpas(period.id),
  ])
  // A stale id falls back to the first ordinance, as a stale ?period= does.
  const selected = enactments.find((e) => e.id === requestedEnactment) ?? enactments[0] ?? null
  const adjustments = selected ? await listAdjustments(selected.id) : []

  const byAip = new Map(documents.map((d) => [d.aip_id, d]))
  const planRows: EnactmentPlanRow[] = plans
    .flatMap((p) => {
      const doc = byAip.get(p.aip_id)
      return doc
        ? [{
            ppmpId: p.ppmp_id,
            department: doc.department_name,
            departmentSort: doc.department_sort,
            document: submissionLabel(doc),
            status: p.status,
            stage: p.stage,
            enactmentId: p.enactment_id,
          }]
        : []
    })
    .sort((a, b) => (a.departmentSort - b.departmentSort) || a.document.localeCompare(b.document))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Enacted budget</h1>
            {period.is_demo ? <Badge variant="outline">DEMO</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            CY {period.year} · the appropriation ordinances, the limits they set and the plans they cover.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            This page never changes an AIP figure; an enacted limit is recorded beside the one the Council approved.
          </p>
        </div>
        {periods.length > 1 ? (
          <PeriodPicker periods={periods} currentId={period.id} />
        ) : null}
      </div>

      <EnactmentPanel
        periodId={period.id}
        enactments={enactments}
        selectedId={selected?.id ?? null}
        adjustments={adjustments}
        ppas={ppas}
        plans={planRows}
      />
    </div>
  )
}
