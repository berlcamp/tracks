import { notFound } from 'next/navigation'
import { requireSession } from '@/lib/auth/session'
import { getAipDetail } from '@/lib/data/aip'
import { getPpmpDetail, listProcurementModes } from '@/lib/data/ppmp'
import { PpmpWorkspace } from '@/components/ppmp/ppmp-workspace'
import type { PpmpContext } from '@/lib/auth/permissions'

export const dynamic = 'force-dynamic'

export default async function PpmpPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await requireSession()

  // RLS returns nothing for a plan the caller may not read, and a demo plan is one
  // of those while demo mode is off, so a missing detail is "not found" to them.
  const detail = await getPpmpDetail(id)
  if (!detail) notFound()

  const [aip, modes] = await Promise.all([
    getAipDetail(detail.plan.aip_id),
    listProcurementModes({ includeInactive: true }),
  ])
  if (!aip) notFound()

  const ctx: PpmpContext = {
    role: session.role,
    isSuperAdmin: session.isSuperAdmin,
    profileId: session.profile.id,
    departmentId: session.department?.id ?? null,
    plan: { status: detail.plan.status, departmentId: aip.aip.department_id },
    aipStatus: aip.aip.status,
    periodStatus: aip.period.status,
  }

  const documentLabel = aip.fundLabel
    ? (aip.aip.kind === 'supplemental'
        ? `${aip.fundLabel} — Supplemental No. ${aip.aip.supplemental_no}`
        : aip.fundLabel)
    : aip.aip.kind === 'supplemental'
      ? `Supplemental AIP No. ${aip.aip.supplemental_no}`
      : 'Annual Investment Program'

  return (
    <PpmpWorkspace
      plan={detail.plan}
      totals={detail.totals}
      standing={detail.standing}
      rows={detail.rows}
      versions={detail.versions}
      modes={modes}
      ppaFunding={Object.fromEntries(aip.rows.map((row) => [row.id, row.funding_source]))}
      ctx={ctx}
      departmentName={aip.department.display_name}
      fiscalYear={aip.period.year}
      isDemo={aip.period.is_demo}
      documentLabel={documentLabel}
    />
  )
}
