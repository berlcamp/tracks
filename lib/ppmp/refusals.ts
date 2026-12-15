// Postgres speaks in constraint names; officers do not.

const CEILING = '₱1,000,000,000,000'

/** A write to a procurement line, a mode or a limit, in words. Anything else passes as it came. */
export function friendlyPpmpRefusal(message: string): string {
  if (message.includes('row-level security')) {
    return 'This plan is locked. A line can be changed only while the plan is a draft, '
      + 'or while it is returned and the BAC returned that line.'
  }
  if (message.includes('ppmp_items_administration_has_no_tender')) {
    return 'A line done by administration has no mode, conference or procurement dates.'
  }
  if (message.includes('ppmp_items_procurement_order')) {
    return 'Procurement cannot end before it starts.'
  }
  if (message.includes('ppmp_items_delivery_order')) {
    return 'Delivery cannot end before it starts.'
  }
  if (message.includes('procurement_modes_name_key')) {
    return 'A mode of procurement with that name already exists.'
  }
  // Each figure can be within bounds and their product past the column, which raises
  // before the ceiling's own check is reached. Both mean the same to whoever typed it.
  if (message.includes('ppmp_items_amount_cap') || message.includes('numeric field overflow')) {
    return `This line comes to more than ${CEILING}. Check the quantity and the unit cost.`
  }
  if (message.includes('ppa_budget_adjustments_limit_cap')) {
    return `A limit cannot be more than ${CEILING}.`
  }
  return message
}

/**
 * Deleting a PPA that procurement stands on. Both keys are RESTRICT, and the block
 * stays: what changes is that the message is one somebody can act on.
 *
 * A PPA can only be deleted from a reopened AIP, and a reopened AIP freezes its plan,
 * so "remove the lines first" cannot be done from where the refusal is read. An
 * adjustment is append-only, so a PPA with one has no route out at all.
 */
export function ppaDeleteRefusal(message: string): string | null {
  if (message.includes('ppa_budget_adjustments')) {
    return 'An enacted limit is on record for this PPA, and that record is permanent, '
      + 'so this PPA cannot be deleted.'
  }
  if (message.includes('ppmp_items')) {
    return 'This PPA has procurement lines, and the plan is frozen while the AIP is back with the office, '
      + 'so they cannot be removed from here. Approve this row and have City Planning '
      + 'accept the AIP again. The head then has to recall the plan if it is with the BAC, or '
      + 'start an update if it is issued, withdraw the approval on each line under this PPA '
      + 'and delete it. City Planning can then return the AIP to the office, and this PPA can be deleted.'
  }
  return null
}
