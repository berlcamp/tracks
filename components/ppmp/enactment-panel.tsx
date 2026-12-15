'use client'

import { Amount } from '@/components/ui/amount'
import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { linkEnactment, recordAdjustment, recordEnactment } from '@/app/actions/ppmp'
import { PPMP_STATUS_LABELS } from '@/lib/auth/permissions'
import { routes } from '@/lib/routes'
import type {
  BudgetEnactment, EnactablePpa, PpaBudgetAdjustment, PpmpStage, PpmpStatus,
} from '@/types/tracks'

export interface EnactmentPlanRow {
  ppmpId: string
  department: string
  departmentSort: number
  document: string
  status: PpmpStatus
  stage: PpmpStage | null
  enactmentId: string | null
}

/** More than this on screen is a list nobody reads; the search narrows it. */
const SHOWN = 40

export function EnactmentPanel({ periodId, enactments, selectedId, adjustments, ppas, plans }: {
  periodId: string
  enactments: BudgetEnactment[]
  selectedId: string | null
  adjustments: PpaBudgetAdjustment[]
  ppas: EnactablePpa[]
  plans: EnactmentPlanRow[]
}) {
  const selected = enactments.find((e) => e.id === selectedId) ?? null

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="ordinances-heading" className="flex flex-col gap-3">
        <h2 id="ordinances-heading" className="text-lg font-medium">Ordinances</h2>
        <OrdinanceForm periodId={periodId} />
        {enactments.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            No ordinance has been recorded for this year.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {enactments.map((e) => (
              <li key={e.id}>
                <Button asChild size="sm" variant={e.id === selectedId ? 'default' : 'outline'}>
                  <Link href={`${routes.ppmpEnactmentsFor(periodId)}&enactment=${e.id}` as never}>
                    {e.ordinance_no} · {e.enacted_on}
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selected ? (
        <>
          <AdjustmentList selected={selected} adjustments={adjustments} ppas={ppas} />
          <LimitSearch key={selected.id} enactment={selected} ppas={ppas} />
          <LinkPlans enactment={selected} enactments={enactments} plans={plans} />
        </>
      ) : null}
    </div>
  )
}

function OrdinanceForm({ periodId }: { periodId: string }) {
  const [pending, startTransition] = useTransition()
  const [ordinanceNo, setOrdinanceNo] = useState('')
  const [enactedOn, setEnactedOn] = useState('')
  const [remarks, setRemarks] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await recordEnactment({ periodId, ordinanceNo, enactedOn, remarks })
      if (!result.ok) { toast.error(result.error); return }
      toast.success('Ordinance recorded.')
      setOrdinanceNo(''); setEnactedOn(''); setRemarks('')
    })
  }

  return (
    <form onSubmit={submit}
          className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_12rem_2fr_auto] sm:items-end">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ordinance-no">Ordinance number</Label>
        <Input id="ordinance-no" value={ordinanceNo}
               onChange={(e) => setOrdinanceNo(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ordinance-date">Date enacted</Label>
        <Input id="ordinance-date" type="date" value={enactedOn}
               onChange={(e) => setEnactedOn(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ordinance-remarks">Remarks</Label>
        <Input id="ordinance-remarks" value={remarks}
               onChange={(e) => setRemarks(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending}>{pending ? 'Recording…' : 'Record ordinance'}</Button>
    </form>
  )
}

function AdjustmentList({ selected, adjustments, ppas }: {
  selected: BudgetEnactment
  adjustments: PpaBudgetAdjustment[]
  ppas: EnactablePpa[]
}) {
  const byId = useMemo(() => new Map(ppas.map((p) => [p.ppa_id, p])), [ppas])
  return (
    <section aria-labelledby="adjustments-heading" className="flex flex-col gap-3">
      <h2 id="adjustments-heading" className="text-lg font-medium">
        Limits set by {selected.ordinance_no}
      </h2>
      <div className="rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Office</TableHead>
              <TableHead>PPA</TableHead>
              <TableHead className="text-right">Enacted limit</TableHead>
              <TableHead>Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {adjustments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  This ordinance has set no limit yet. A PPA with none keeps its AIP limit.
                </TableCell>
              </TableRow>
            ) : null}
            {adjustments.map((a) => {
              const ppa = byId.get(a.ppa_id)
              return (
                <TableRow key={a.id}>
                  <TableCell>{ppa?.department_name ?? '—'}</TableCell>
                  <TableCell>
                    {ppa ? `${ppa.ref_code ?? ''} ${ppa.description}`.trim() : 'A PPA no longer approved'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums"><Amount value={a.enacted_limit} /></TableCell>
                  <TableCell>{a.reason}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

function LimitSearch({ enactment, ppas }: { enactment: BudgetEnactment; ppas: EnactablePpa[] }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const matches = useMemo(() => {
    // Every word has to appear somewhere in the row, so "health supplies" finds
    // an office and a description that are not next to each other.
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (terms.length === 0) return ppas
    return ppas.filter((p) => {
      const haystack = `${p.department_name} ${p.ref_code ?? ''} ${p.description}`.toLowerCase()
      return terms.every((term) => haystack.includes(term))
    })
  }, [ppas, query])
  const shown = matches.slice(0, SHOWN)

  return (
    <section aria-labelledby="limits-heading" className="flex flex-col gap-3">
      <h2 id="limits-heading" className="text-lg font-medium">Set a limit</h2>
      <div className="flex flex-col gap-1.5 sm:max-w-md">
        <Label htmlFor="ppa-search">Search approved PPAs</Label>
        <Input id="ppa-search" value={query} placeholder="Office, reference or description"
               onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="pin-actions overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Office</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">AIP limit</TableHead>
              <TableHead className="text-right">Latest enacted limit</TableHead>
              <TableHead><span className="sr-only">Set limit</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No approved PPA matches.
                </TableCell>
              </TableRow>
            ) : null}
            {shown.map((p) => (
              <PpaRow key={p.ppa_id} ppa={p} enactment={enactment}
                      open={open === p.ppa_id}
                      onOpen={() => setOpen(p.ppa_id)} onClose={() => setOpen(null)} />
            ))}
          </TableBody>
        </Table>
      </div>
      {matches.length > shown.length ? (
        <p className="text-sm text-muted-foreground">
          Showing {shown.length} of {matches.length}. Narrow the search to reach the rest.
        </p>
      ) : null}
    </section>
  )
}

function PpaRow({ ppa, enactment, open, onOpen, onClose }: {
  ppa: EnactablePpa
  enactment: BudgetEnactment
  open: boolean
  onOpen: () => void
  onClose: () => void
}) {
  const label = `${ppa.ref_code ?? ''} ${ppa.description}`.trim()
  return (
    <>
      <TableRow>
        <TableCell>{ppa.department_name}</TableCell>
        <TableCell className="font-mono text-xs">{ppa.ref_code ?? '—'}</TableCell>
        <TableCell>{ppa.description}</TableCell>
        <TableCell className="text-right tabular-nums"><Amount value={ppa.aip_limit} /></TableCell>
        <TableCell className="text-right tabular-nums">
          {ppa.current_limit === null ? '—' : (
            <span className="flex flex-col items-end">
              <span><Amount value={ppa.current_limit} /></span>
              <span className="text-xs text-muted-foreground">{ppa.current_ordinance_no}</span>
            </span>
          )}
        </TableCell>
        <TableCell className="text-right">
          <Button size="sm" variant="outline" aria-label={`Set limit for ${label}`}
                  disabled={open} onClick={onOpen}>
            Set limit
          </Button>
        </TableCell>
      </TableRow>
      {open ? (
        <TableRow>
          <TableCell colSpan={6} className="bg-muted/30">
            <LimitForm ppa={ppa} enactment={enactment} label={label} onDone={onClose} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  )
}

function LimitForm({ ppa, enactment, label, onDone }: {
  ppa: EnactablePpa
  enactment: BudgetEnactment
  label: string
  onDone: () => void
}) {
  const [limit, setLimit] = useState('')
  const [reason, setReason] = useState('')
  const [pending, startTransition] = useTransition()
  const id = `limit-${ppa.ppa_id}`

  function submit(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await recordAdjustment({
        periodId: ppa.period_id,
        enactmentId: enactment.id,
        ppaId: ppa.ppa_id,
        enactedLimit: limit,
        reason,
      })
      if (!result.ok) { toast.error(result.error); return }
      toast.success('Limit recorded.')
      onDone()
    })
  }

  return (
    <form onSubmit={submit} aria-label={`Limit for ${label}`}
          className="grid gap-3 sm:grid-cols-[12rem_1fr_auto_auto] sm:items-end">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-amount`}>New limit (pesos)</Label>
        <Input id={`${id}-amount`} inputMode="decimal" value={limit}
               onChange={(e) => setLimit(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-reason`}>Reason</Label>
        <Input id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save limit'}</Button>
      <Button type="button" variant="ghost" disabled={pending} onClick={onDone}>Cancel</Button>
    </form>
  )
}

function LinkPlans({ enactment, enactments, plans }: {
  enactment: BudgetEnactment
  enactments: BudgetEnactment[]
  plans: EnactmentPlanRow[]
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const ordinance = useMemo(
    () => new Map(enactments.map((e) => [e.id, e.ordinance_no])), [enactments])

  function toggle(id: string, on: boolean) {
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id); else next.delete(id)
      return next
    })
  }

  function link() {
    startTransition(async () => {
      const result = await linkEnactment({ enactmentId: enactment.id, ppmpIds: [...picked] })
      setConfirming(false)
      if (!result.ok) { toast.error(result.error); return }
      const n = result.data.linked
      toast.success(n === 1 ? 'Linked 1 plan.' : `Linked ${n} plans.`)
      setPicked(new Set())
    })
  }

  return (
    <section aria-labelledby="link-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="link-heading" className="text-lg font-medium">Plans covered</h2>
        <Button disabled={picked.size === 0 || pending} onClick={() => setConfirming(true)}>
          Link to this ordinance{picked.size > 0 ? ` (${picked.size})` : ''}
        </Button>
      </div>
      <div className="rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"><span className="sr-only">Select</span></TableHead>
              <TableHead>Office</TableHead>
              <TableHead>Document</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Ordinance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  No procurement plan is open for this year.
                </TableCell>
              </TableRow>
            ) : null}
            {plans.map((p) => (
              <TableRow key={p.ppmpId}>
                <TableCell>
                  <Checkbox checked={picked.has(p.ppmpId)}
                            aria-label={`Select ${p.department}, ${p.document}`}
                            onCheckedChange={(on) => toggle(p.ppmpId, on === true)} />
                </TableCell>
                <TableCell className="font-medium">{p.department}</TableCell>
                <TableCell>{p.document}</TableCell>
                <TableCell>
                  <Badge variant={p.status === 'issued' ? 'secondary' : 'outline'}>
                    {PPMP_STATUS_LABELS[p.status]}
                  </Badge>
                </TableCell>
                <TableCell>
                  {p.enactmentId ? (ordinance.get(p.enactmentId) ?? 'Another ordinance') : '—'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={confirming} onOpenChange={(next) => { if (!next && !pending) setConfirming(false) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Link {picked.size} plan{picked.size === 1 ? '' : 's'} to {enactment.ordinance_no}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Linking makes each draft&rsquo;s next submission Final, and each returned
              plan&rsquo;s next submission Final too. A plan under review is issued as Indicative
              first. A plan already issued stands as printed, and its office is then prompted to
              start an update. A plan already linked to another ordinance is moved to this one.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending}
                               onClick={(event) => { event.preventDefault(); link() }}>
              {pending ? 'Linking…' : 'Link plans'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
