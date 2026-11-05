'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { addPpmpItem, updatePpmpItem } from '@/app/actions/ppmp'
import { PPMP_TYPE_LABELS } from '@/lib/auth/permissions'
import { moneyTotal } from '@/lib/format'
import { ppmpSchema } from '@/lib/validations/ppmp'
import type { PpmpRow, ProcurementMode, ProcurementType } from '@/types/tracks'

/**
 * Adding or editing one procurement line.
 *
 * Saving part of a line is allowed: the table holds only what must always be true,
 * and submit_ppmp asks for the rest. So almost nothing here is required.
 */

/** Where a new line goes. Both neighbours travel, or a mid-PPA insert can tie. */
export interface LinePosition {
  ppaId: string
  ppaDescription: string
  /** Column (7) of the PPA, for the first line under it. */
  ppaFunding: string | null
  /** The line before this one in its PPA, which a new line copies. */
  previous: PpmpRow | null
  afterId: string | null
  beforeId: string | null
}

export interface PpmpItemDialogProps {
  ppmpId: string
  modes: ProcurementMode[]
  budgetCaption: string
  /** The line being edited, or null to add one at `position`. */
  row: PpmpRow | null
  position: LinePosition | null
  /** The PPA's description, when editing. */
  ppaDescription?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface FormState {
  description: string
  procurementType: ProcurementType
  byAdministration: boolean
  lotLabel: string
  quantity: string
  unit: string
  sizeSpec: string
  modeId: string
  conference: '' | 'yes' | 'no'
  procurementStart: string
  procurementEnd: string
  deliveryStart: string
  deliveryEnd: string
  sourceOfFunds: string
  unitCost: string
  marketScoping: boolean
  documents: string
  remarks: string
}

const NO_CHOICE = 'none'

/** A stored first-of-month as the month input wants it. */
const monthField = (date: string | null) => date?.slice(0, 7) ?? ''

const conferenceField = (value: boolean | null): FormState['conference'] =>
  value === true ? 'yes' : value === false ? 'no' : ''

function fromRow(row: PpmpRow): FormState {
  return {
    description: row.description,
    procurementType: row.procurement_type,
    byAdministration: row.by_administration,
    lotLabel: row.lot_label ?? '',
    quantity: String(row.quantity),
    unit: row.unit,
    sizeSpec: row.size_spec ?? '',
    modeId: row.mode_id ?? '',
    conference: conferenceField(row.pre_procurement_conference),
    procurementStart: monthField(row.procurement_start),
    procurementEnd: monthField(row.procurement_end),
    deliveryStart: monthField(row.delivery_start),
    deliveryEnd: monthField(row.delivery_end),
    sourceOfFunds: row.source_of_funds ?? '',
    unitCost: String(row.unit_cost),
    marketScoping: row.market_scoping_attached,
    documents: row.supporting_documents.join('\n'),
    remarks: row.remarks ?? '',
  }
}

/**
 * Several lines under one project share their mode, schedule, funds and documents,
 * so a new line starts from the one before it; what makes a line that line is left
 * blank. The first line in a PPA has nothing to copy and takes column (7). A mode
 * since deactivated is not copied: it stays on the line that has it, and is not
 * chosen afresh.
 */
function fromPosition(position: LinePosition | null, modes: ProcurementMode[]): FormState {
  const previous = position?.previous ?? null
  const activeMode = previous?.mode_id
    && modes.some((m) => m.id === previous.mode_id && m.active)
  return {
    description: '',
    procurementType: 'goods',
    byAdministration: false,
    lotLabel: '',
    quantity: '',
    unit: '',
    sizeSpec: '',
    modeId: activeMode ? previous.mode_id! : '',
    conference: previous ? conferenceField(previous.pre_procurement_conference) : '',
    procurementStart: monthField(previous?.procurement_start ?? null),
    procurementEnd: monthField(previous?.procurement_end ?? null),
    deliveryStart: monthField(previous?.delivery_start ?? null),
    deliveryEnd: monthField(previous?.delivery_end ?? null),
    sourceOfFunds: (previous ? previous.source_of_funds : position?.ppaFunding) ?? '',
    unitCost: '',
    marketScoping: false,
    documents: previous?.supporting_documents.join('\n') ?? '',
    remarks: '',
  }
}

/**
 * quantity × unit cost for the box in the dialog, rounded as the generated column
 * rounds, in whole numbers so a float cannot print a centavo the table will not
 * hold. It is shown and never sent: the figure that counts is the database's.
 */
function amountPreview(quantity: string, unitCost: string): string | null {
  const q = /^(\d+)(?:\.(\d{1,3}))?$/.exec(quantity.trim().replace(/,/g, ''))
  const c = /^(\d+)(?:\.(\d{1,2}))?$/.exec(unitCost.trim().replace(/,/g, ''))
  if (!q || !c) return null
  const scaledQ = BigInt(q[1]! + (q[2] ?? '').padEnd(3, '0'))
  const scaledC = BigInt(c[1]! + (c[2] ?? '').padEnd(2, '0'))
  const centavos = (scaledQ * scaledC + 500n) / 1000n
  const text = centavos.toString().padStart(3, '0')
  return `${text.slice(0, -2)}.${text.slice(-2)}`
}

/** The shell remounts the form by `key`, so opening never resets state from an effect. */
export function PpmpItemDialog(props: PpmpItemDialogProps) {
  const { open, onOpenChange, row, position } = props
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
        {open ? (
          <ItemForm
            key={row?.id ?? `new-${position?.ppaId}-${position?.afterId}-${position?.beforeId}`}
            {...props}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ItemForm({
  ppmpId, modes, budgetCaption, row, position, ppaDescription, onOpenChange,
}: PpmpItemDialogProps) {
  const [form, setForm] = useState<FormState>(() =>
    row ? fromRow(row) : fromPosition(position, modes))
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // A mode since deactivated stays offered on the one line that already has it.
  const offered = modes.filter((m) => m.active || m.id === row?.mode_id)

  const set = <K extends keyof FormState>(key: K) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }))

  const unchanged = row !== null
    && form.quantity === String(row.quantity) && form.unitCost === String(row.unit_cost)
  const amount = unchanged ? row.amount : amountPreview(form.quantity, form.unitCost)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    const input = {
      ppmpId,
      description: form.description,
      procurementType: form.procurementType,
      byAdministration: form.byAdministration,
      lotLabel: form.lotLabel,
      quantity: form.quantity,
      unit: form.unit,
      sizeSpec: form.sizeSpec,
      modeId: form.modeId || null,
      preProcurementConference: form.conference === '' ? null : form.conference === 'yes',
      procurementStart: form.procurementStart,
      procurementEnd: form.procurementEnd,
      deliveryStart: form.deliveryStart,
      deliveryEnd: form.deliveryEnd,
      sourceOfFunds: form.sourceOfFunds,
      unitCost: form.unitCost,
      marketScopingAttached: form.marketScoping,
      supportingDocuments: form.documents.split('\n').map((d) => d.trim()).filter(Boolean),
      remarks: form.remarks,
    }

    // Asked here first so a slip reads as a sentence and not as a validator's dump.
    const checked = ppmpSchema.safeParse(input)
    if (!checked.success) {
      setError(checked.error.issues[0]?.message ?? 'Check the line and try again.')
      return
    }

    startTransition(async () => {
      const result = row
        ? await updatePpmpItem(row.id, input)
        : await addPpmpItem({
            ...input,
            ppaId: position!.ppaId,
            afterId: position!.afterId,
            beforeId: position!.beforeId,
          })
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(row ? 'Line updated.' : 'Line added.')
      onOpenChange(false)
    })
  }

  const noTender = form.byAdministration

  return (
    <>
      <DialogHeader>
        <DialogTitle>{row ? `Edit line ${row.line_no}` : 'Add line'}</DialogTitle>
        <DialogDescription>
          {row ? ppaDescription : position?.ppaDescription}
          {row?.bac_status === 'returned' && row.bac_remarks ? (
            <span className="mt-1 block">Returned by the BAC: {row.bac_remarks}</span>
          ) : null}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={submit} className="grid gap-5">
        <Field label="General description" htmlFor="ppmp-description" hint="(1)" required>
          <Textarea id="ppmp-description" value={form.description} onChange={set('description')}
                    rows={2} autoFocus />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type of project" htmlFor="ppmp-type" hint="(2)">
            <Select value={form.procurementType}
                    onValueChange={(v) => setForm((c) => ({ ...c, procurementType: v as ProcurementType }))}>
              <SelectTrigger id="ppmp-type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(PPMP_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="flex items-center gap-3 self-end pb-2">
            <Switch id="ppmp-administration" checked={form.byAdministration}
                    onCheckedChange={(v) => setForm((c) => ({ ...c, byAdministration: v }))} />
            <Label htmlFor="ppmp-administration">
              By administration
              <span className="ml-1 text-xs font-normal text-muted-foreground">no tender</span>
            </Label>
          </div>
        </div>

        <fieldset className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-4">
          <legend className="px-1.5 text-sm font-medium">Quantity and size (3)</legend>
          <Field label="Lot" htmlFor="ppmp-lot">
            <Input id="ppmp-lot" value={form.lotLabel} onChange={set('lotLabel')} placeholder="Lot 1" />
          </Field>
          <Field label="Quantity" htmlFor="ppmp-quantity" required>
            <Input id="ppmp-quantity" inputMode="decimal" value={form.quantity}
                   onChange={set('quantity')} className="text-right font-mono" />
          </Field>
          <Field label="Unit of measure" htmlFor="ppmp-unit" required>
            <Input id="ppmp-unit" value={form.unit} onChange={set('unit')} placeholder="pcs" />
          </Field>
          <Field label="Size" htmlFor="ppmp-size">
            <Input id="ppmp-size" value={form.sizeSpec} onChange={set('sizeSpec')} />
          </Field>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mode of procurement" htmlFor="ppmp-mode" hint="(4)">
            <Select value={form.modeId} disabled={noTender}
                    onValueChange={(v) => setForm((c) => ({ ...c, modeId: v === NO_CHOICE ? '' : v }))}>
              <SelectTrigger id="ppmp-mode" className="w-full">
                <SelectValue placeholder="Not chosen" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CHOICE}>Not chosen</SelectItem>
                {offered.map((mode) => (
                  <SelectItem key={mode.id} value={mode.id}>
                    {mode.name}{mode.active ? '' : ' (inactive)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Pre-procurement conference" htmlFor="ppmp-conference" hint="(5)">
            <Select value={form.conference} disabled={noTender}
                    onValueChange={(v) => setForm((c) => ({
                      ...c, conference: v === NO_CHOICE ? '' : v as FormState['conference'],
                    }))}>
              <SelectTrigger id="ppmp-conference" className="w-full">
                <SelectValue placeholder="Not answered" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CHOICE}>Not answered</SelectItem>
                <SelectItem value="yes">Yes</SelectItem>
                <SelectItem value="no">No</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Start of procurement" htmlFor="ppmp-start" hint="(6)">
            <Input id="ppmp-start" type="month" value={form.procurementStart}
                   onChange={set('procurementStart')} disabled={noTender} />
          </Field>
          <Field label="End of procurement" htmlFor="ppmp-end" hint="(7)">
            <Input id="ppmp-end" type="month" value={form.procurementEnd}
                   onChange={set('procurementEnd')} disabled={noTender} />
          </Field>
          <Field label="Delivery from" htmlFor="ppmp-delivery-start" hint="(8)">
            <Input id="ppmp-delivery-start" type="month" value={form.deliveryStart}
                   onChange={set('deliveryStart')} />
          </Field>
          <Field label="Delivery to" htmlFor="ppmp-delivery-end" hint="(8)">
            <Input id="ppmp-delivery-end" type="month" value={form.deliveryEnd}
                   onChange={set('deliveryEnd')} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Source of funds" htmlFor="ppmp-funds" hint="(9)">
            <Input id="ppmp-funds" value={form.sourceOfFunds} onChange={set('sourceOfFunds')} />
          </Field>
          <Field label="Unit cost" htmlFor="ppmp-unit-cost" required>
            <Input id="ppmp-unit-cost" inputMode="decimal" value={form.unitCost}
                   onChange={set('unitCost')} className="text-right font-mono" placeholder="0.00" />
            <p className="text-xs text-muted-foreground">On screen only; the form has no such column.</p>
          </Field>
          <div className="grid content-start gap-1.5">
            <span className="text-sm font-medium">
              {budgetCaption}
              <span className="ml-1 text-xs font-normal text-muted-foreground">(10)</span>
            </span>
            <span className="py-1.5 text-right font-mono text-lg font-semibold tabular-nums">
              {amount === null ? '—' : moneyTotal(amount)}
            </span>
            <p className="text-xs text-muted-foreground">
              {unchanged ? 'As saved.' : 'Quantity × unit cost. The saved figure is the database’s.'}
            </p>
          </div>
        </div>

        <fieldset className="grid gap-3 rounded-lg border border-border p-4">
          <legend className="px-1.5 text-sm font-medium">Supporting documents (11)</legend>
          <div className="flex items-center gap-2">
            <Checkbox id="ppmp-market-scoping" checked={form.marketScoping}
                      onCheckedChange={(v) => setForm((c) => ({ ...c, marketScoping: v === true }))} />
            <Label htmlFor="ppmp-market-scoping">Market Scoping Checklist attached</Label>
          </div>
          <Field label="Other documents" htmlFor="ppmp-documents">
            <Textarea id="ppmp-documents" value={form.documents} onChange={set('documents')}
                      rows={2} placeholder="One per line" />
          </Field>
        </fieldset>

        <Field label="Remarks" htmlFor="ppmp-remarks" hint="(12)">
          <Textarea id="ppmp-remarks" value={form.remarks} onChange={set('remarks')} rows={2}
                    placeholder="In an update, the basis of the change from the previous PPMP." />
        </Field>

        {error ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : row ? 'Save changes' : 'Add line'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

function Field({ label, htmlFor, hint, required, children }: {
  label: string
  htmlFor: string
  hint?: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={htmlFor}>
        {label}
        {hint ? <span className="ml-1 text-xs font-normal text-muted-foreground">{hint}</span> : null}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
    </div>
  )
}
