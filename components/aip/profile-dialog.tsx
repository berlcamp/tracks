'use client'

import { Amount } from '@/components/ui/amount'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { AlertTriangle, CheckCircle2, Plus, Printer, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { ppaProfile, savePpaProfile } from '@/app/actions/ppa'
import { profileYears } from '@/lib/aip/profile'
import { moneyTotal } from '@/lib/format'
import { routes } from '@/lib/routes'
import type { PpaProfile } from '@/types/tracks'

/**
 * A Development PPA's Project Profile — the City Planning Office's one-slide
 * form, filled in on the row it belongs to.
 *
 * It replaces the WFP or PPMP an office would otherwise attach, and the row
 * cannot be approved while any part of it is empty (ppa_reviews_require_profile
 * says so in the database; this dialog says so first). It may be SAVED half
 * done: an office fills a profile over several sittings.
 *
 * Editable exactly where the row is (`canEdit` is canEditPpa for the row), and
 * read-only everywhere else, so a reviewer reads what they are approving.
 */
export function ProfileDialog({
  ppaId, canEdit, open, onOpenChange,
}: {
  ppaId: string | null
  canEdit: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-4xl">
        {open && ppaId ? (
          <ProfileLoader key={ppaId} ppaId={ppaId} canEdit={canEdit}
                         onOpenChange={onOpenChange} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ProfileLoader({
  ppaId, canEdit, onOpenChange,
}: {
  ppaId: string
  canEdit: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [profile, setProfile] = useState<PpaProfile | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    ppaProfile(ppaId).then((result) => {
      if (!live) return
      if (result.ok) setProfile(result.data)
      else setError(result.error)
    })
    return () => { live = false }
  }, [ppaId])

  if (error) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Project profile</DialogTitle>
          <DialogDescription>{error}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </>
    )
  }

  if (!profile) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Project profile</DialogTitle>
          <DialogDescription>Loading…</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-32" />
        </div>
      </>
    )
  }

  return canEdit
    ? <ProfileForm profile={profile} onOpenChange={onOpenChange} />
    : <ProfileView profile={profile} onOpenChange={onOpenChange} />
}

/** The form's own labels, in the form's own order. */
const TEXT_FIELDS = [
  { key: 'alignment', label: 'Alignment to SDG, LGC and Smart City Roadmap', rows: 2 },
  { key: 'outcomes', label: 'Outcomes', rows: 2 },
  { key: 'beneficiaries', label: 'Target Beneficiaries', rows: 2 },
  { key: 'objectives', label: 'Project Objectives', rows: 3 },
] as const

const CLOSING_FIELDS = [
  { key: 'justification', label: 'Justifications', rows: 3 },
  { key: 'readiness', label: 'Proof of Implementation Readiness', rows: 3,
    hint: 'e.g. detailed engineering done, lot or right-of-way secured, permits filed' },
] as const

type TextKey = (typeof TEXT_FIELDS)[number]['key'] | (typeof CLOSING_FIELDS)[number]['key']
  | 'purok' | 'barangay'

interface ComponentDraft {
  /** The stored component's id; absent on one added in this sitting. */
  id?: string
  /** Stable React key, for rows that have no id yet. */
  key: string
  component: string
  year1: string
  year2: string
  year3: string
}

function amountField(value: number | string): string {
  const n = Number(value)
  return !Number.isFinite(n) || n === 0 ? '' : String(value)
}

function ProfileForm({
  profile, onOpenChange,
}: {
  profile: PpaProfile
  onOpenChange: (open: boolean) => void
}) {
  const [text, setText] = useState<Record<TextKey, string>>({
    alignment: profile.alignment ?? '',
    outcomes: profile.outcomes ?? '',
    beneficiaries: profile.beneficiaries ?? '',
    objectives: profile.objectives ?? '',
    purok: profile.purok ?? '',
    barangay: profile.barangay ?? '',
    justification: profile.justification ?? '',
    readiness: profile.readiness ?? '',
  })
  const [components, setComponents] = useState<ComponentDraft[]>(() =>
    profile.components.length > 0
      ? profile.components.map((c) => ({
          id: c.id, key: c.id, component: c.component,
          year1: amountField(c.amount_year1), year2: amountField(c.amount_year2),
          year3: amountField(c.amount_year3),
        }))
      : [{ key: 'new-0', component: '', year1: '', year2: '', year3: '' }])
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const years = profileYears(profile.period_year)

  // A preview while typing, as the PPA dialog previews column (12). What is
  // printed and stored comes from the database's generated totals.
  const preview = useMemo(() => {
    const parse = (value: string) => {
      const n = Number(value.replace(/,/g, ''))
      return Number.isFinite(n) ? n : 0
    }
    const rows = components.map((c) => parse(c.year1) + parse(c.year2) + parse(c.year3))
    const firstYear = components.reduce((sum, c) => sum + parse(c.year1), 0)
    return { rows, grand: rows.reduce((a, b) => a + b, 0), firstYear }
  }, [components])

  const setField = (key: TextKey) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setText((current) => ({ ...current, [key]: event.target.value }))

  const setComponent = (index: number, key: keyof Omit<ComponentDraft, 'id' | 'key'>) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setComponents((current) => current.map((c, i) =>
        i === index ? { ...c, [key]: event.target.value } : c))

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    // A row left wholly blank is a row nobody meant to add.
    const filled = components.filter((c) =>
      c.component.trim() || c.year1.trim() || c.year2.trim() || c.year3.trim())

    startTransition(async () => {
      const result = await savePpaProfile({
        ppaId: profile.ppa_id,
        aipId: profile.aip_id,
        ...text,
        components: filled.map(({ id, component, year1, year2, year3 }) =>
          ({ id, component, year1, year2, year3 })),
      })
      if (!result.ok) {
        setError(readableError(result.error))
        return
      }
      toast.success('Project profile saved.')
      onOpenChange(false)
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <ProfileHeader profile={profile} />

      {TEXT_FIELDS.map((field) => (
        <Field key={field.key} label={field.label} htmlFor={`profile-${field.key}`}>
          <Textarea id={`profile-${field.key}`} rows={field.rows}
                    value={text[field.key]} onChange={setField(field.key)} />
        </Field>
      ))}

      <fieldset className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-3">
        <legend className="px-1.5 text-sm font-medium">
          Project Location (Purok, Barangay, City)
        </legend>
        <Field label="Purok" htmlFor="profile-purok" hint="optional">
          <Input id="profile-purok" value={text.purok} onChange={setField('purok')} />
        </Field>
        <Field label="Barangay" htmlFor="profile-barangay" hint="or “City-wide”">
          <Input id="profile-barangay" value={text.barangay} onChange={setField('barangay')} />
        </Field>
        <div className="grid gap-2">
          <span className="text-sm font-medium">City</span>
          <span className="flex h-9 items-center text-sm text-muted-foreground">
            From the LGU settings
          </span>
        </div>
      </fieldset>

      <fieldset className="grid gap-3 rounded-lg border border-border p-4">
        <legend className="px-1.5 text-sm font-medium">
          Project Components and Investment Requirement
        </legend>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-2 pr-2 font-medium">Project Component</th>
                {years.map((year) => (
                  <th key={year} className="w-36 pb-2 pr-2 text-right font-medium">{year}</th>
                ))}
                <th className="w-36 pb-2 pr-2 text-right font-medium">Total</th>
                <th className="w-10 pb-2"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {components.map((c, index) => (
                <tr key={c.key}>
                  <td className="py-1 pr-2">
                    <Input aria-label={`Component ${index + 1}`} value={c.component}
                           onChange={setComponent(index, 'component')} />
                  </td>
                  {(['year1', 'year2', 'year3'] as const).map((key, y) => (
                    <td key={key} className="py-1 pr-2">
                      <Input aria-label={`Component ${index + 1}, ${years[y]}`}
                             inputMode="decimal" placeholder="0.00"
                             className="text-right tabular-nums"
                             value={c[key]} onChange={setComponent(index, key)} />
                    </td>
                  ))}
                  <td className="py-1 pr-2 text-right tabular-nums">
                    <Amount value={preview.rows[index] ?? 0} />
                  </td>
                  <td className="py-1">
                    <Button type="button" size="icon" variant="ghost" className="size-8"
                            aria-label={`Remove component ${index + 1}`}
                            onClick={() => setComponents((current) =>
                              current.filter((_, i) => i !== index))}>
                      <Trash2 className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <Button type="button" size="sm" variant="outline"
                  onClick={() => setComponents((current) => [...current, {
                    key: `new-${Date.now()}`, component: '', year1: '', year2: '', year3: '',
                  }])}>
            <Plus className="size-4" /> Add component
          </Button>
          <div className="text-right text-sm">
            <div>
              <span className="text-muted-foreground">Total investment requirement </span>
              <span className="font-semibold tabular-nums">
                <Amount value={preview.grand} />
              </span>
            </div>
            {/* Stated, never enforced — like a statutory ceiling. */}
            <div className="text-xs text-muted-foreground">
              {years[0]}: {moneyTotal(preview.firstYear)} · AIP amount, column (12):{' '}
              {moneyTotal(profile.amount_total)}
            </div>
          </div>
        </div>
      </fieldset>

      {CLOSING_FIELDS.map((field) => (
        <Field key={field.key} label={field.label} htmlFor={`profile-${field.key}`}
               hint={'hint' in field ? field.hint : undefined}>
          <Textarea id={`profile-${field.key}`} rows={field.rows}
                    value={text[field.key]} onChange={setField(field.key)} />
        </Field>
      ))}

      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter className="sm:justify-between">
        <Button type="button" variant="ghost" asChild>
          <a href={routes.aipProfiles(profile.aip_id, profile.ppa_id)} target="_blank"
             rel="noreferrer">
            <Printer className="size-4" /> Print
          </a>
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}

function ProfileView({
  profile, onOpenChange,
}: {
  profile: PpaProfile
  onOpenChange: (open: boolean) => void
}) {
  const years = profileYears(profile.period_year)
  const location = [profile.purok, profile.barangay].filter(Boolean).join(', ')
  const rows: [string, string | null][] = [
    ['Alignment to SDG, LGC and Smart City Roadmap', profile.alignment],
    ['Outcomes', profile.outcomes],
    ['Target Beneficiaries', profile.beneficiaries],
    ['Project Objectives', profile.objectives],
    ['Project Location (Purok, Barangay)', location || null],
  ]

  return (
    <div className="grid gap-5">
      <ProfileHeader profile={profile} />
      <dl className="grid gap-3 text-sm">
        {rows.map(([label, value]) => <ViewRow key={label} label={label} value={value} />)}
      </dl>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-muted text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Project Component</th>
              {years.map((year) => (
                <th key={year} className="px-3 py-2 text-right font-medium">{year}</th>
              ))}
              <th className="px-3 py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {profile.components.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">
                  No components entered.
                </td>
              </tr>
            ) : profile.components.map((c) => (
              <tr key={c.id} className="border-t border-border">
                <td className="px-3 py-1.5">{c.component}</td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={c.amount_year1} blankZero /></td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={c.amount_year2} blankZero /></td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={c.amount_year3} blankZero /></td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={c.amount_total} /></td>
              </tr>
            ))}
            {profile.totals ? (
              <tr className="border-t border-border font-semibold">
                <td className="px-3 py-1.5 text-right">Total</td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={profile.totals.amount_year1} /></td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={profile.totals.amount_year2} /></td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={profile.totals.amount_year3} /></td>
                <td className="px-3 py-1.5 text-right tabular-nums"><Amount value={profile.totals.amount_total} /></td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <dl className="grid gap-3 text-sm">
        <ViewRow label="Justifications" value={profile.justification} />
        <ViewRow label="Proof of Implementation Readiness" value={profile.readiness} />
      </dl>
      <DialogFooter className="sm:justify-between">
        <Button variant="ghost" asChild>
          <a href={routes.aipProfiles(profile.aip_id, profile.ppa_id)} target="_blank"
             rel="noreferrer">
            <Printer className="size-4" /> Print
          </a>
        </Button>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
      </DialogFooter>
    </div>
  )
}

function ProfileHeader({ profile }: { profile: PpaProfile }) {
  return (
    <DialogHeader>
      <DialogTitle>Project profile</DialogTitle>
      <DialogDescription asChild>
        <div className="grid gap-2">
          <span className="text-foreground">
            <span className="font-medium">Project Title: </span>{profile.description}
          </span>
          <span>
            {profile.department_name}
            {profile.ref_code ? <> · <span className="font-mono">{profile.ref_code}</span></> : null}
            {' '}· CY {profile.period_year}
          </span>
          {profile.category !== 'development' ? (
            <span className="text-amber-700 dark:text-amber-400">
              This row is no longer a Development PPA, so this profile is not required.
            </span>
          ) : profile.gaps.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5" /> Complete — this row can be approved.
            </span>
          ) : (
            <span className="inline-flex items-start gap-1 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Not yet complete, so the row cannot be approved. Missing:{' '}
                {profile.gaps.join('; ')}.
              </span>
            </span>
          )}
        </div>
      </DialogDescription>
    </DialogHeader>
  )
}

function ViewRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[16rem_1fr] sm:gap-4">
      <dt className="font-medium">{label}</dt>
      <dd className={value ? 'whitespace-pre-wrap' : 'italic text-muted-foreground'}>
        {value ?? 'Not filled in'}
      </dd>
    </div>
  )
}

/** A Zod refusal arrives as its issues serialised; say the first one. */
function readableError(message: string): string {
  try {
    const issues = JSON.parse(message) as { message?: string }[]
    if (Array.isArray(issues) && issues[0]?.message) return issues[0].message
  } catch {
    // Not a Zod refusal: the database's own sentence.
  }
  return message
}

function Field({
  label, htmlFor, hint, children,
}: {
  label: string
  htmlFor: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor} className="flex items-baseline gap-1.5">
        {label}
        {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
      </Label>
      {children}
    </div>
  )
}
