import { z } from 'zod'

/**
 * A PPA as the modal collects it.
 *
 * Amounts arrive as strings from the form and are coerced here — the four
 * expense classes are separate columns on the form and at least one of them must
 * carry money, which is the same rule the database enforces
 * (ppas_amount_positive).
 */
const amount = z
  .string()
  .trim()
  .transform((value) => (value === '' ? 0 : Number(value.replace(/,/g, ''))))
  .pipe(z.number().nonnegative('Amounts cannot be negative').finite())

const optionalText = z.string().trim().max(2000).optional()
  .transform((value) => (value === '' ? null : (value ?? null)))

export const ppaSchema = z
  .object({
    aipId: z.uuid(),
    rowKind: z.enum(['ppa', 'header']).default('ppa'),
    // Required of a PPA row in the form, and nothing on a heading. The database
    // allows null only because rows encoded before 0033 have none.
    category: z.union([z.enum(['ps', 'mooe', 'development']), z.literal('')]).optional()
      .transform((value) => (value ? value : null)),
    // Required of a PPA and absent from a heading, as ppas_sector_by_kind has it.
    sectorId: z.union([z.uuid(), z.literal('')]).optional()
      .transform((value) => (value ? value : null)),
    refCode: optionalText,
    description: z.string().trim().min(1, 'A description is required').max(2000),
    implementingOffice: optionalText,
    startDate: z.union([z.iso.date(), z.literal('')]).optional()
      .transform((value) => (value ? value : null)),
    endDate: z.union([z.iso.date(), z.literal('')]).optional()
      .transform((value) => (value ? value : null)),
    expectedOutput: optionalText,
    fundingSource: optionalText,
    amountPs: amount,
    amountMooe: amount,
    amountFe: amount,
    amountCo: amount,
  })
  // A heading is a caption: it carries a description and nothing else, which is
  // the same rule ppas_header_is_caption_only enforces in the database.
  .refine(
    (v) => v.rowKind === 'header'
      || v.amountPs + v.amountMooe + v.amountFe + v.amountCo > 0,
    { message: 'Enter an amount in at least one expense class', path: ['amountMooe'] })
  .refine((v) => v.rowKind === 'header' || v.category !== null, {
    message: 'Choose a category: Personal Services, MOOE or Development PPA',
    path: ['category'],
  })
  .refine((v) => v.rowKind === 'header' || v.sectorId !== null, {
    message: 'Choose the sector this PPA belongs to',
    path: ['sectorId'],
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: 'Completion cannot be before the start',
    path: ['endDate'],
  })

/** Where a new row goes: beside an existing one, or at the end. */
export const insertRowSchema = z.object({
  relativeToId: z.uuid().optional(),
  placement: z.enum(['above', 'below', 'end']),
})

export type PpaInput = z.infer<typeof ppaSchema>

/** One peso figure of the investment requirement: blank is zero, never negative. */
const profileAmount = z
  .string()
  .trim()
  .transform((value) => (value === '' ? '0' : value.replace(/,/g, '')))
  .refine((value) => /^\d+(\.\d{1,2})?$/.test(value),
    'Enter an amount in pesos, up to two decimals')
  .refine((value) => Number(value) <= 1_000_000_000_000,
    'An amount cannot exceed ₱1,000,000,000,000')

const profileText = (max: number) => z.string().trim().max(max).optional()
  .transform((value) => value ?? '')

/**
 * A Development PPA's Project Profile, as the dialog sends it.
 *
 * Every field may be saved blank: an office fills a profile over several
 * sittings, and refusing a half-done one would lose the half. Completeness is
 * the gate on APPROVAL, decided by tracks.ppa_profile_gaps. Amounts stay
 * strings to the database, so no peso ever passes through a float.
 */
export const profileSchema = z.object({
  ppaId: z.uuid(),
  aipId: z.uuid(),
  alignment: profileText(4000),
  outcomes: profileText(4000),
  beneficiaries: profileText(4000),
  objectives: profileText(4000),
  purok: profileText(500),
  barangay: profileText(500),
  justification: profileText(4000),
  readiness: profileText(4000),
  components: z.array(z.object({
    id: z.uuid().optional(),
    component: z.string().trim().min(1, 'Name each component').max(1000),
    year1: profileAmount,
    year2: profileAmount,
    year3: profileAmount,
  })).max(100),
})

export type ProfileInput = z.infer<typeof profileSchema>
