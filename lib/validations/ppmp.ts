import { z } from 'zod'

/**
 * A procurement line as the form collects it.
 *
 * Quantity and money stay strings: the database holds numeric, and a float in
 * between would round what an officer typed. They are checked for shape here and
 * judged for range by the table's own constraints. The ceilings are repeated only
 * so that a figure past them gets a sentence: each compares one typed figure, and
 * what the two multiply to is the table's to judge.
 */
const decimal = (places: number) =>
  z.string().trim()
    .transform((v) => v.replace(/,/g, ''))
    .pipe(z.string().regex(new RegExp(`^\\d+(\\.\\d{1,${places}})?$`), 'Enter a number'))

/** ppmp_items_amount_cap and ppa_budget_adjustments_limit_cap. */
const PESO_CEILING = 1_000_000_000_000
/** quantity is numeric(14,3). */
const QUANTITY_LIMIT = 100_000_000_000

const text = z.string().trim().max(2000).nullish()
  .transform((v) => (v ? v : null))

/** A month input ("2026-06") or a stored date; both land on the first of the month. */
const month = z.union([z.string().trim(), z.null()]).optional()
  .transform((v) => (v ? v : null))
  .pipe(z.string().regex(/^\d{4}-\d{2}(-01)?$/, 'Pick a month').nullable())
  .transform((v) => (v ? `${v.slice(0, 7)}-01` : null))

const optionalUuid = z.uuid().nullish().transform((v) => v ?? null)

export const ppmpSchema = z.object({
  description: z.string().trim().min(1, 'A description is required').max(2000),
  procurementType: z.enum(['goods', 'goods_gss', 'infrastructure', 'consulting']),
  byAdministration: z.boolean().default(false),
  lotLabel: text,
  quantity: decimal(3)
    .refine((v) => Number(v) > 0, 'Quantity must be more than zero')
    .refine((v) => Number(v) < QUANTITY_LIMIT, 'That quantity is too large.'),
  unit: z.string().trim().min(1, 'A unit is required').max(100),
  sizeSpec: text,
  modeId: optionalUuid,
  preProcurementConference: z.boolean().nullish().transform((v) => v ?? null),
  procurementStart: month,
  procurementEnd: month,
  deliveryStart: month,
  deliveryEnd: month,
  sourceOfFunds: text,
  unitCost: decimal(2)
    .refine((v) => Number(v) <= PESO_CEILING, 'A unit cost cannot be more than ₱1,000,000,000,000.'),
  supportingDocuments: z.array(z.string().trim().min(1)).default([]),
  marketScopingAttached: z.boolean().default(false),
  remarks: text,
})
  .refine((v) => !v.procurementStart || !v.procurementEnd || v.procurementEnd >= v.procurementStart, {
    message: 'Procurement cannot end before it starts', path: ['procurementEnd'],
  })
  .refine((v) => !v.deliveryStart || !v.deliveryEnd || v.deliveryEnd >= v.deliveryStart, {
    message: 'Delivery cannot end before it starts', path: ['deliveryEnd'],
  })
  // A line done by administration has no tender, which is what
  // ppmp_items_administration_has_no_tender holds the table to.
  .transform((v) => v.byAdministration
    ? { ...v, modeId: null, preProcurementConference: null,
        procurementStart: null, procurementEnd: null }
    : v)

/** Both neighbours travel, either may be null: one alone can tie on sort_order. */
export const addPpmpItemSchema = z.object({
  ppmpId: z.uuid(),
  ppaId: z.uuid(),
  afterId: optionalUuid,
  beforeId: optionalUuid,
}).and(ppmpSchema)

export const ppmpReviewSchema = z.object({
  ppmpId: z.uuid(),
  itemId: z.uuid(),
  decision: z.enum(['approved', 'returned']),
  remarks: z.string().trim().max(2000).optional().transform((v) => (v ? v : null)),
}).refine((v) => v.decision !== 'returned' || (v.remarks?.length ?? 0) > 0, {
  message: 'Say what needs correcting before sending a line back', path: ['remarks'],
})

export const reasonSchema = z.string().trim().min(1, 'A reason is required').max(2000)

export const enactmentSchema = z.object({
  periodId: z.uuid(),
  ordinanceNo: z.string().trim().min(1, 'The ordinance number is required').max(200),
  enactedOn: z.iso.date(),
  remarks: text,
})

export const adjustmentSchema = z.object({
  periodId: z.uuid(),
  enactmentId: z.uuid(),
  ppaId: z.uuid(),
  enactedLimit: decimal(2)
    .refine((v) => Number(v) <= PESO_CEILING, 'A limit cannot be more than ₱1,000,000,000,000.'),
  reason: reasonSchema,
})

export const procurementModeSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'A name is required').max(200),
  active: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
})

export type PpmpInput = z.infer<typeof ppmpSchema>
