import { Amount } from '@/components/ui/amount'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PrintButton } from '@/components/aip/print-button'
import { createClient } from '@/lib/supabase/server'
import { getAipProfiles } from '@/lib/data/aip'
import { profileYears } from '@/lib/aip/profile'
import { routes } from '@/lib/routes'
import type { PpaProfile } from '@/types/tracks'

export const dynamic = 'force-dynamic'

/**
 * The Project Profiles of a document's Development PPAs, one landscape page
 * each, laid out as the City Planning Office's one-slide form. `?ppa=` prints
 * one. Outside the app shell, in the (present) group, so the printer gets the
 * form and nothing else.
 *
 * Every figure is the database's: each component's total is a generated
 * column and the Total row is tracks.v_ppa_profile_totals. An incomplete
 * profile prints with its gaps blank and a note outside the form, as a PPMP not
 * yet issued prints with a DRAFT note.
 */
export default async function ProfilesPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ ppa?: string }>
}) {
  const [{ id }, { ppa }] = await Promise.all([params, searchParams])
  const supabase = await createClient()
  const [all, { data: lgu }] = await Promise.all([
    getAipProfiles(id),
    supabase.from('lgu_settings').select('lgu_name, lgu_type')
      .maybeSingle<{ lgu_name: string; lgu_type: string }>(),
  ])
  const profiles = ppa ? all.filter((p) => p.ppa_id === ppa) : all
  if (ppa && profiles.length === 0) notFound()

  const city = lgu ? `${lgu.lgu_type} of ${lgu.lgu_name}` : null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6 print:max-w-none print:p-0">
      <div className="deck-print-hide flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" asChild>
          <Link href={routes.aip(id)}><ArrowLeft className="size-4" /> Back to the AIP</Link>
        </Button>
        <span className="text-sm text-muted-foreground">
          {profiles.length} project profile{profiles.length === 1 ? '' : 's'} · one per page
        </span>
        {profiles.length > 0 ? <PrintButton /> : null}
      </div>

      {profiles.length === 0 ? (
        <p className="py-24 text-center text-muted-foreground">
          This document has no Development PPAs, so it has no project profiles.
        </p>
      ) : profiles.map((profile) => (
        <ProfileSheet key={profile.ppa_id} profile={profile} city={city} />
      ))}
    </div>
  )
}

const CELL = 'border border-neutral-400 px-2 py-1 align-top'

function ProfileSheet({ profile, city }: { profile: PpaProfile; city: string | null }) {
  const years = profileYears(profile.period_year)
  const location = [profile.purok, profile.barangay, city].filter(Boolean).join(', ')
  const before: [string, string | null][] = [
    ['Project Title', profile.description],
    ['Alignment to SDG, LGC and SmartCity Roadmap', profile.alignment],
    ['Outcomes', profile.outcomes],
    ['Target Beneficiaries', profile.beneficiaries],
    ['Project Objectives', profile.objectives],
    ['Project Location (Purok, Brgy, City)', profile.barangay ? location : null],
  ]

  return (
    <section className="break-after-page break-inside-avoid rounded-lg border border-border bg-white p-6 text-[11px] leading-snug text-neutral-900 last:break-after-auto print:rounded-none print:border-0 print:p-0">
      <header className="mb-3 flex items-end justify-between gap-4 border-b border-neutral-400 pb-2">
        <div>
          <h1 className="text-base font-bold tracking-wide">PROJECT PROFILE</h1>
          <p>{profile.department_name} · CY {profile.period_year} Annual Investment Program</p>
        </div>
        {profile.ref_code ? <p className="font-mono">AIP Ref. Code {profile.ref_code}</p> : null}
      </header>

      {profile.gaps.length > 0 ? (
        <p className="mb-2 border border-amber-600 px-2 py-1 font-medium text-amber-800">
          INCOMPLETE — not yet approvable. Missing: {profile.gaps.join('; ')}.
        </p>
      ) : null}

      <table className="w-full border-collapse">
        <tbody>
          {before.map(([label, value]) => <SheetRow key={label} label={label} value={value} />)}
          <tr>
            <th className={`${CELL} w-56 text-left font-semibold`}>
              Project Components and Investment Requirement
            </th>
            <td className={`${CELL} w-3 text-center`}>:</td>
            <td className={`${CELL} p-0`}>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th rowSpan={2} className={`${CELL} text-left font-semibold`}>Project Component</th>
                    <th colSpan={4} className={`${CELL} text-center font-semibold`}>Investment Requirement</th>
                  </tr>
                  <tr>
                    {years.map((year) => (
                      <th key={year} className={`${CELL} w-28 text-center font-semibold`}>{year}</th>
                    ))}
                    <th className={`${CELL} w-28 text-center font-semibold`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.components.length === 0 ? (
                    <tr><td colSpan={5} className={`${CELL} h-6`} /></tr>
                  ) : profile.components.map((c) => (
                    <tr key={c.id}>
                      <td className={CELL}>{c.component}</td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={c.amount_year1} blankZero /></td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={c.amount_year2} blankZero /></td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={c.amount_year3} blankZero /></td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={c.amount_total} /></td>
                    </tr>
                  ))}
                  {profile.totals ? (
                    <tr className="font-semibold">
                      <td className={`${CELL} text-right`}>Total</td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={profile.totals.amount_year1} /></td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={profile.totals.amount_year2} /></td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={profile.totals.amount_year3} /></td>
                      <td className={`${CELL} text-right tabular-nums`}><Amount value={profile.totals.amount_total} /></td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </td>
          </tr>
          <SheetRow label="Justifications" value={profile.justification} />
          <SheetRow label="Proof of Implementation Readiness" value={profile.readiness} />
        </tbody>
      </table>
    </section>
  )
}

function SheetRow({ label, value }: { label: string; value: string | null }) {
  return (
    <tr>
      <th className={`${CELL} w-56 text-left font-semibold`}>{label}</th>
      <td className={`${CELL} w-3 text-center`}>:</td>
      <td className={`${CELL} whitespace-pre-wrap`}>{value ?? ''}</td>
    </tr>
  )
}
