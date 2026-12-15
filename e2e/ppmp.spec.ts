import { expect, test, type Page } from '@playwright/test'
import {
  BAC_EMAIL, BUDGET_EMAIL, DEPARTMENT_EMAIL, OTHER_DEPARTMENT_EMAIL, pageLanded, signIn,
} from './helpers'

const BANNER = 'Demo mode is on.'
const ENCODER_EMAIL = 'cmo.encoder@tracks.local'
const TWO_OFFICES_EMAIL = 'two.offices@tracks.local'
const MAYORS_OFFICE = "City Mayor's Office"
const HEALTH_OFFICE = 'City Health Office'
const OPERATIONS = 'Maintenance and Other Operating Requirements'

/**
 * Turns the demo year on and returns its id. With `reset` the year is seeded
 * afresh, which leaves accepted documents without a plan — the state the
 * opening control exists for. Every test asks for what it needs rather than
 * relying on the one before it.
 */
async function enterDemo(page: Page, opts: { reset?: boolean } = {}): Promise<string> {
  await signIn(page)
  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Demo' }).click()
  const toggle = page.getByRole('switch', { name: 'Demo mode' })
  await expect(toggle).toBeVisible()
  if ((await toggle.getAttribute('data-state')) === 'unchecked') await toggle.click()
  await expect(page.getByText(BANNER, { exact: true })).toBeVisible({ timeout: 60_000 })

  if (opts.reset) {
    await page.getByRole('button', { name: 'Reset demo data' }).click()
    await page.getByRole('button', { name: 'Reset it' }).click()
    await expect(page.getByText('The demo year is back to its starting state.'))
      .toBeVisible({ timeout: 90_000 })
  }

  await page.goto('/dashboard')
  await page.getByRole('link', { name: 'Open it' }).click()
  await page.waitForURL(/period=/)
  return new URL(page.url()).searchParams.get('period')!
}

/**
 * The seeded CMO document is a draft, so it has no plan and cannot have one. It
 * is taken the whole way here through the same screens the office uses: the
 * head reads every row and submits, City Planning reads every row and accepts.
 * Each row is read from a fresh menu because the page revalidates under it.
 */
async function approveEveryRow(page: Page): Promise<void> {
  await pageLanded(page)
  const rows = await page.getByRole('button', { name: /^Actions for item \d+$/ }).count()
  expect(rows).toBeGreaterThan(0)
  for (let n = 0; n < rows; n += 1) {
    await page.getByRole('button', { name: /^Actions for item \d+$/ }).nth(n).click()
    await page.getByRole('menuitem', { name: /^Approve/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Approve' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })
    await expect(page.getByText(`${n + 1} of ${rows} rows approved`)).toBeVisible({ timeout: 30_000 })
  }
}

/** Opens encoding for whatever accepted document has no plan yet. Idempotent. */
async function openPlans(page: Page, periodId: string): Promise<void> {
  await signIn(page)
  await page.goto(`/consolidated?period=${periodId}`)
  await expect(page.getByRole('heading', { name: 'Consolidated AIP' })).toBeVisible()
  const open = page.getByRole('button', { name: /Open PPMP/ })
  if (await open.count() > 0) {
    await open.click()
    await expect(page.getByText(/Opened \d+ plans?\./)).toBeVisible({ timeout: 30_000 })
  }
}

/** A fresh demo year with the CMO's AIP accepted and every accepted plan open. */
async function freshCmoPlan(page: Page): Promise<string> {
  const periodId = await enterDemo(page, { reset: true })

  await signIn(page, DEPARTMENT_EMAIL)
  await page.goto(`/aip?period=${periodId}`)
  await page.getByRole('link', { name: 'Open', exact: true }).first().click()
  await page.waitForURL(/\/aip\/[0-9a-f-]{36}/)
  const aipUrl = page.url()
  await approveEveryRow(page)
  await page.getByRole('button', { name: 'Submit to Planning Office' }).click()
  await expect(page.getByText('Submitted to the City Planning Office.')).toBeVisible({ timeout: 30_000 })

  await signIn(page)
  await page.goto(aipUrl)
  await approveEveryRow(page)
  await page.getByRole('button', { name: 'Accept' }).click()
  await expect(page.getByText('Accepted into the consolidated AIP.')).toBeVisible({ timeout: 30_000 })

  await openPlans(page, periodId)
  return periodId
}

/** A fresh demo year with the CHO's plan open: its AIP is accepted in the seed. */
async function freshChoPlan(page: Page): Promise<string> {
  const periodId = await enterDemo(page, { reset: true })
  await openPlans(page, periodId)
  return periodId
}

/** Goes from the list to one office's plan, the way a reader does. */
async function openPlan(page: Page, periodId: string, office: string): Promise<void> {
  await page.goto(`/ppmp?period=${periodId}`)
  await page.locator('tbody tr').filter({ hasText: office })
    .getByRole('link', { name: 'Open', exact: true }).first().click()
  await page.waitForURL(/\/ppmp\/[0-9a-f-]{36}/)
}

/** One of the facts in the header: the number, the stage, the status. */
function planStands(page: Page, fact: string) {
  return page.getByLabel('Where this plan stands').getByText(fact, { exact: true })
}

function band(page: Page, description: string) {
  return page.locator('tbody tr').filter({ hasText: description }).first()
}

/** Fills the fields submit_ppmp asks of a procurement line. */
async function addCompleteLine(
  page: Page, ppa: string,
  line: { description: string; quantity: string; unitCost: string },
): Promise<void> {
  await band(page, ppa).getByRole('button', { name: 'Add line' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/^General description/).fill(line.description)
  await dialog.getByLabel(/^Quantity/).fill(line.quantity)
  await dialog.getByLabel(/^Unit of measure/).fill('pcs')
  await dialog.getByLabel(/^Mode of procurement/).click()
  await page.getByRole('option', { name: 'Small Value Procurement' }).click()
  await dialog.getByLabel(/^Pre-procurement conference/).click()
  await page.getByRole('option', { name: 'No', exact: true }).click()
  await dialog.getByLabel(/^Start of procurement/).fill('2025-02')
  await dialog.getByLabel(/^End of procurement/).fill('2025-03')
  await dialog.getByLabel(/^Delivery from/).fill('2025-04')
  await dialog.getByLabel(/^Unit cost/).fill(line.unitCost)
  await dialog.getByLabel(/^Market Scoping Checklist attached/).check()
  await dialog.getByRole('button', { name: 'Add line' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

/** Decides on line n from its menu. Remarks are optional on an approval. */
async function decide(
  page: Page, lineNo: number, decision: 'Approve' | 'Return for revision', remarks?: string,
): Promise<void> {
  await page.getByRole('button', { name: `Actions for line ${lineNo}`, exact: true }).click()
  await page.getByRole('menuitem', { name: decision }).click()
  const dialog = page.getByRole('dialog')
  if (remarks) await dialog.getByLabel(/^Remarks/).fill(remarks)
  await dialog.getByRole('button', { name: decision }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

/** Takes back the head's approval on line n, which is what thaws it. */
async function withdraw(page: Page, lineNo: number, reason: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for line ${lineNo}`, exact: true }).click()
  await page.getByRole('menuitem', { name: 'Withdraw approval' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/^Reason/).fill(reason)
  await dialog.getByRole('button', { name: 'Withdraw approval' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

/** The items line n's menu offers, closing it again. */
async function menuOf(page: Page, lineNo: number): Promise<string[]> {
  await page.getByRole('button', { name: `Actions for line ${lineNo}`, exact: true }).click()
  const items = page.getByRole('menuitem')
  await expect(items.first()).toBeVisible()
  const names = (await items.allTextContents()).map((name) => name.trim())
  await page.keyboard.press('Escape')
  await expect(items).toHaveCount(0)
  return names
}

async function submitPlan(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Submit to BAC' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit to BAC' }).click()
}

/** Budget records an ordinance for the year and leaves the page open on it. */
async function recordOrdinance(page: Page, periodId: string, ordinanceNo: string): Promise<void> {
  await signIn(page, BUDGET_EMAIL)
  await page.goto(`/ppmp/enactments?period=${periodId}`)
  await expect(page.getByRole('heading', { name: 'Enacted budget' })).toBeVisible()
  await page.getByLabel('Ordinance number').fill(ordinanceNo)
  await page.getByLabel('Date enacted').fill('2025-06-30')
  await page.getByRole('button', { name: 'Record ordinance' }).click()
  await expect(page.getByText('Ordinance recorded.')).toBeVisible({ timeout: 30_000 })
  // The demo year already holds an ordinance, and the page opens on the newest by date.
  await page.getByRole('link', { name: new RegExp(`^${ordinanceNo} `) }).click()
  await expect(page.getByRole('heading', { name: `Limits set by ${ordinanceNo}` }))
    .toBeVisible({ timeout: 30_000 })
}

/** Sets the limit on the Health Office's operations PPA, from the open enactments page. */
async function setOperationsLimit(page: Page, limit: string, reason: string): Promise<void> {
  await page.getByLabel('Search approved PPAs').fill(`${HEALTH_OFFICE} ${OPERATIONS}`)
  const row = page.locator('tbody tr').filter({ hasText: HEALTH_OFFICE }).filter({ hasText: OPERATIONS })
  await row.getByRole('button', { name: /^Set limit for/ }).click()
  const form = page.getByRole('form', { name: /^Limit for/ })
  await form.getByLabel('New limit (pesos)').fill(limit)
  await form.getByLabel('Reason').fill(reason)
  await form.getByRole('button', { name: 'Save limit' }).click()
  await expect(page.getByText('Limit recorded.')).toBeVisible({ timeout: 30_000 })
}

/** Links the Health Office's plan to the ordinance on screen, through the confirmation. */
async function linkHealthPlan(page: Page): Promise<void> {
  await page.getByRole('checkbox', { name: new RegExp(`^Select ${HEALTH_OFFICE}`) }).click()
  await page.getByRole('button', { name: /^Link to this ordinance/ }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('next submission Final')
  await expect(confirm).toContainText('issued as Indicative first')
  await confirm.getByRole('button', { name: 'Link plans' }).click()
  await expect(page.getByText('Linked 1 plan.')).toBeVisible({ timeout: 30_000 })
}

/** The CHO head encodes one line under the operations PPA, reads it and submits the plan. */
async function headSubmitsOneLine(
  page: Page, plan: string, line: { description: string; unitCost: string },
): Promise<void> {
  await signIn(page, OTHER_DEPARTMENT_EMAIL)
  await page.goto(plan)
  await addCompleteLine(page, OPERATIONS, { ...line, quantity: '1' })
  await expect(page.getByRole('row').filter({ hasText: line.description })).toBeVisible({ timeout: 30_000 })
  await decide(page, 1, 'Approve')
  await expect(page.getByText('1 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
  await submitPlan(page)
  await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })
}

/** The BAC reads the one line and issues the plan. */
async function bacIssues(page: Page, plan: string): Promise<void> {
  await signIn(page, BAC_EMAIL)
  await page.goto(plan)
  await decide(page, 1, 'Approve')
  await expect(page.getByText('BAC: Approved')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Issue' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Issue' }).click()
  await expect(planStands(page, 'Issued')).toBeVisible({ timeout: 30_000 })
}

// PARKED (2026-12-15): every fixture here was built by resetting the demo
// year from Settings → Demo, which 0036 removed. The suite comes back when a
// local seed can build an approved year with accepted AIPs to open plans on.
test.describe.fixme('procurement plans', () => {
  // Demo mode is shared state: left on, its banner puts a second "Open" link on
  // every page and the specs that open the first submission follow it into the
  // wrong year. The specs here turn it on, so they turn it off again.
  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000' })
    await signIn(page)
    await page.goto('/settings')
    await page.getByRole('tab', { name: 'Demo' }).click()
    const toggle = page.getByRole('switch', { name: 'Demo mode' })
    await expect(toggle).toBeVisible()
    if ((await toggle.getAttribute('data-state')) === 'checked') await toggle.click()
    await expect(toggle).toHaveAttribute('data-state', 'unchecked', { timeout: 60_000 })
    await expect(page.getByText(BANNER, { exact: true })).toHaveCount(0, { timeout: 60_000 })
    await page.close()
  })

  test('a department sees its own office\'s plans and nobody else\'s', async ({ page }) => {
    test.slow()
    const periodId = await enterDemo(page)

    // The CHO's document is accepted in the demo year; opening is idempotent,
    // so this leaves a plan for it whatever state the year was in.
    await page.goto(`/consolidated?period=${periodId}`)
    await expect(page.getByRole('heading', { name: 'Consolidated AIP' })).toBeVisible()
    const open = page.getByRole('button', { name: /Open PPMP/ })
    if (await open.count() > 0) {
      await open.click()
      await expect(page.getByText(/Opened \d+ plans?\./)).toBeVisible({ timeout: 30_000 })
    }

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(`/ppmp?period=${periodId}`)
    await expect(page.getByRole('heading', { name: 'PPMP' })).toBeVisible()
    const rows = page.locator('tbody tr')
    await expect(rows.first()).toContainText('City Health Office', { timeout: 30_000 })
    // Every row is the CHO's: no other office's name appears.
    expect(await rows.filter({ hasNotText: 'City Health Office' }).count()).toBe(0)
  })

  test('Budget sees several offices', async ({ page }) => {
    test.slow()
    const periodId = await enterDemo(page)

    await signIn(page, BUDGET_EMAIL)
    await page.goto(`/ppmp?period=${periodId}`)
    await expect(page.getByRole('heading', { name: 'PPMP' })).toBeVisible()
    await expect.poll(() => page.locator('tbody tr').count(), { timeout: 30_000 })
      .toBeGreaterThan(1)
  })

  test('the administrator opens the accepted document that has no plan', async ({ page }) => {
    test.slow()
    const periodId = await enterDemo(page, { reset: true })

    await page.goto(`/ppmp?period=${periodId}`)
    const before = await page.locator('tbody tr').count()

    await page.goto(`/consolidated?period=${periodId}`)
    await page.getByRole('button', { name: /Open PPMP/ }).click()
    const toast = page.getByText(/Opened \d+ plans?\./)
    await expect(toast).toBeVisible({ timeout: 30_000 })
    const opened = Number(/Opened (\d+)/.exec((await toast.textContent()) ?? '')![1])
    expect(opened).toBeGreaterThan(0)

    await page.goto(`/ppmp?period=${periodId}`)
    await expect.poll(() => page.locator('tbody tr').count(), { timeout: 30_000 })
      .toBe(before + opened)

    // Nothing left to open, so the control is gone.
    await page.goto(`/consolidated?period=${periodId}`)
    await expect(page.getByRole('heading', { name: 'Consolidated AIP' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Open PPMP/ })).toHaveCount(0)
  })

  test('a mode added in Settings is listed', async ({ page }) => {
    test.slow()
    await signIn(page)
    await page.goto('/settings')
    await page.getByRole('tab', { name: 'Procurement modes' }).click()

    const name = `E2E mode ${Date.now()}`
    await page.getByRole('button', { name: 'Add mode' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name').fill(name)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })
    await expect(page.getByRole('cell', { name })).toBeVisible({ timeout: 30_000 })
  })

  test('a plan goes from the encoder to the head to the BAC and is issued', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshCmoPlan(page)

    // The encoder adds a line, and the band's figure is the view's after saving.
    await signIn(page, ENCODER_EMAIL)
    await openPlan(page, periodId, MAYORS_OFFICE)
    await expect(band(page, OPERATIONS)).toContainText('Programmed 0.00')
    await addCompleteLine(page, OPERATIONS, {
      description: 'Bond paper, for the office', quantity: '100', unitCost: '150.50',
    })
    await expect(band(page, OPERATIONS)).toContainText('Programmed 15,050.00', { timeout: 30_000 })
    const plan = page.url()

    // The head reads it and signs for it.
    await signIn(page, DEPARTMENT_EMAIL)
    await page.goto(plan)
    await expect(page.getByRole('row').filter({ hasText: 'Bond paper, for the office' })).toBeVisible()
    await decide(page, 1, 'Approve')
    await page.getByRole('button', { name: 'Submit to BAC' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toContainText('1 line')
    await expect(confirm).toContainText('15,050.00')
    await confirm.getByRole('button', { name: 'Submit to BAC' }).click()
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })

    // The submission lock: the encoder keeps the trail and loses the pen.
    await signIn(page, ENCODER_EMAIL)
    await page.goto(plan)
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: 'History' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Edit line' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // The BAC reads, marks, and only then sends it back.
    await signIn(page, BAC_EMAIL)
    await page.goto(plan)
    await decide(page, 1, 'Return for revision', 'State the paper size and weight.')
    await page.getByRole('button', { name: 'Send back' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Send back' }).click()
    await expect(planStands(page, 'Returned for correction')).toBeVisible({ timeout: 30_000 })

    // The head sees why, corrects it, reads it again and resubmits.
    await signIn(page, DEPARTMENT_EMAIL)
    await page.goto(plan)
    await expect(page.getByText('State the paper size and weight.')).toBeVisible()
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Edit line' }).click()
    const edit = page.getByRole('dialog')
    await edit.getByLabel(/^Size/).fill('A4, 80 gsm')
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(edit).toBeHidden({ timeout: 30_000 })
    await expect(page.getByRole('row').filter({ hasText: 'A4, 80 gsm' })).toBeVisible({ timeout: 30_000 })
    await decide(page, 1, 'Approve')
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })

    // The BAC approves and issues. The header reads as the form will.
    await signIn(page, BAC_EMAIL)
    await page.goto(plan)
    await decide(page, 1, 'Approve')
    await page.getByRole('button', { name: 'Issue' }).click()
    const issue = page.getByRole('alertdialog')
    await expect(issue).toContainText('1 line')
    await issue.getByRole('button', { name: 'Issue' }).click()
    await expect(planStands(page, 'Issued')).toBeVisible({ timeout: 30_000 })
    await expect(planStands(page, 'No. 1')).toBeVisible()
    await expect(planStands(page, 'Indicative')).toBeVisible()

    // The trail names what was done to the line, in the form's own words.
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'History' }).click()
    await expect(page.getByRole('dialog')).toContainText('Quantity and size (3)', { timeout: 30_000 })
  })

  test('a tab left on the old office is told to switch back', async ({ page, context }) => {
    test.setTimeout(300_000)
    const periodId = await freshCmoPlan(page)

    // Tab A opens the CMO's plan while working as the CMO…
    await signIn(page, TWO_OFFICES_EMAIL)
    await openPlan(page, periodId, MAYORS_OFFICE)

    // …tab B switches to the CHO…
    const other = await context.newPage()
    await other.goto('/dashboard')
    const switcher = other.getByRole('button', { name: /^Working as .*Switch office$/ })
    await switcher.click()
    await other.getByRole('menuitem', { name: new RegExp(HEALTH_OFFICE) }).click()
    await expect(switcher).toContainText('CHO · Department Head')
    await other.close()

    // …and tab A, still showing the CMO, tries to save a line.
    await band(page, OPERATIONS).getByRole('button', { name: 'Add line' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(/^General description/).fill('A stale tab line')
    await dialog.getByLabel(/^Quantity/).fill('1')
    await dialog.getByLabel(/^Unit of measure/).fill('lot')
    await dialog.getByLabel(/^Unit cost/).fill('10')
    await dialog.getByRole('button', { name: 'Add line' }).click()
    await expect(dialog).toContainText('Switch back to CMO', { timeout: 30_000 })
  })

  test('a plan over its limit cannot be submitted, and the refusal names the PPA', async ({ page }) => {
    test.setTimeout(240_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await addCompleteLine(page, OPERATIONS, {
      description: 'Far more than the limit', quantity: '1', unitCost: '999999999',
    })

    // An overage is shown and allowed while encoding…
    await expect(band(page, OPERATIONS)).toContainText('Over limit by', { timeout: 30_000 })

    // …and refused at submission, naming the PPA.
    await decide(page, 1, 'Approve')
    await submitPlan(page)
    await expect(page.getByRole('alertdialog')).toContainText('Lines exceed the limit on', { timeout: 30_000 })
    await expect(page.getByRole('alertdialog')).toContainText(/1000-000-2-1-01-\d{3}-002 \(programmed 999999999\.00, limit /)
    await expect(planStands(page, 'Draft')).toBeVisible({ timeout: 30_000 })
  })

  test('a line by administration takes no mode and no procurement months', async ({ page }) => {
    test.setTimeout(180_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await band(page, OPERATIONS).getByRole('button', { name: 'Add line' }).click()
    const dialog = page.getByRole('dialog')

    const mode = dialog.getByLabel(/^Mode of procurement/)
    const conference = dialog.getByLabel(/^Pre-procurement conference/)
    const start = dialog.getByLabel(/^Start of procurement/)
    const end = dialog.getByLabel(/^End of procurement/)
    await expect(mode).toBeEnabled()
    await expect(start).toBeEnabled()

    await dialog.getByRole('switch', { name: /By administration/ }).click()
    await expect(mode).toBeDisabled()
    await expect(conference).toBeDisabled()
    await expect(start).toBeDisabled()
    await expect(end).toBeDisabled()
    // Delivery still happens, so its months stay open.
    await expect(dialog.getByLabel(/^Delivery from/)).toBeEnabled()

    await dialog.getByRole('switch', { name: /By administration/ }).click()
    await expect(mode).toBeEnabled()
    await expect(start).toBeEnabled()
  })

  test('a new line starts from the one before it, and lands where it was asked', async ({ page }) => {
    test.setTimeout(240_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)

    // The first line under a PPA takes column (7) from the PPA.
    await band(page, OPERATIONS).getByRole('button', { name: 'Add line' }).click()
    await expect(page.getByRole('dialog').getByLabel(/^Source of funds/)).toHaveValue('GF')
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

    await addCompleteLine(page, OPERATIONS, { description: 'First line', quantity: '1', unitCost: '10' })
    await expect(page.getByRole('row').filter({ hasText: 'First line' })).toBeVisible({ timeout: 30_000 })
    await addCompleteLine(page, OPERATIONS, { description: 'Last line', quantity: '1', unitCost: '10' })
    await expect(page.getByRole('row').filter({ hasText: 'Last line' })).toBeVisible({ timeout: 30_000 })

    // Between the two: the schedule and funds come over, the quantity does not.
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Add line below' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel(/^Start of procurement/)).toHaveValue('2025-02')
    await expect(dialog.getByLabel(/^Delivery from/)).toHaveValue('2025-04')
    await expect(dialog.getByLabel(/^Mode of procurement/)).toContainText('Small Value Procurement')
    await expect(dialog.getByLabel(/^Source of funds/)).toHaveValue('GF')
    await expect(dialog.getByLabel(/^Quantity/)).toHaveValue('')
    await dialog.getByLabel(/^General description/).fill('Middle line')
    await dialog.getByLabel(/^Quantity/).fill('1')
    await dialog.getByLabel(/^Unit of measure/).fill('lot')
    await dialog.getByLabel(/^Unit cost/).fill('10')
    await dialog.getByRole('button', { name: 'Add line' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })

    const lines = page.locator('tbody tr').filter({ hasText: /(First|Middle|Last) line/ })
    await expect(lines).toHaveCount(3, { timeout: 30_000 })
    await expect(lines.nth(0)).toContainText('First line')
    await expect(lines.nth(1)).toContainText('Middle line')
    await expect(lines.nth(2)).toContainText('Last line')

    // Above the first: there is nothing before it, so nothing to tie with.
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Add line above' }).click()
    await dialog.getByLabel(/^General description/).fill('Above line')
    await dialog.getByLabel(/^Quantity/).fill('1')
    await dialog.getByLabel(/^Unit of measure/).fill('lot')
    await dialog.getByLabel(/^Unit cost/).fill('10')
    await dialog.getByRole('button', { name: 'Add line' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })

    const all = page.locator('tbody tr').filter({ hasText: /(Above|First|Middle|Last) line/ })
    await expect(all).toHaveCount(4, { timeout: 30_000 })
    await expect(all.nth(0)).toContainText('Above line')
    await expect(all.nth(1)).toContainText('First line')
  })

  test('withdrawing an approval thaws a frozen line', async ({ page }) => {
    test.setTimeout(240_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await addCompleteLine(page, OPERATIONS, { description: 'A line to freeze', quantity: '2', unitCost: '50' })
    await expect(page.getByRole('row').filter({ hasText: 'A line to freeze' })).toBeVisible({ timeout: 30_000 })
    expect(await menuOf(page, 1)).toContain('Edit line')

    await decide(page, 1, 'Approve')
    await expect(page.getByText('1 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    const frozen = await menuOf(page, 1)
    expect(frozen).not.toContain('Edit line')
    expect(frozen).not.toContain('Delete line')
    expect(frozen).toContain('Withdraw approval')

    await withdraw(page, 1, 'The quantity is being recounted.')
    await expect(page.getByText('0 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    const thawed = await menuOf(page, 1)
    expect(thawed).toContain('Edit line')
    expect(thawed).not.toContain('Withdraw approval')
  })

  test('a trail that cannot be read says so', async ({ page }) => {
    test.setTimeout(180_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await addCompleteLine(page, OPERATIONS, { description: 'A line with a trail', quantity: '1', unitCost: '10' })
    await expect(page.getByRole('row').filter({ hasText: 'A line with a trail' })).toBeVisible({ timeout: 30_000 })

    // The action's request dies on the way out, as it does when the network drops.
    await page.route(page.url(), (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue())
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'History' }).click()
    await expect(page.getByRole('dialog')).toContainText('could not be read', { timeout: 30_000 })
    await expect(page.getByRole('dialog')).not.toContainText('Reading the trail')
  })

  test('the head deletes a line the BAC returned, and only that one', async ({ page }) => {
    test.setTimeout(300_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await addCompleteLine(page, OPERATIONS, { description: 'A line that stands', quantity: '1', unitCost: '10' })
    await expect(page.getByRole('row').filter({ hasText: 'A line that stands' })).toBeVisible({ timeout: 30_000 })
    await addCompleteLine(page, OPERATIONS, { description: 'A line to remove', quantity: '1', unitCost: '20' })
    await expect(page.getByRole('row').filter({ hasText: 'A line to remove' })).toBeVisible({ timeout: 30_000 })
    await expect(band(page, OPERATIONS)).toContainText('Programmed 30.00', { timeout: 30_000 })
    await decide(page, 1, 'Approve')
    await expect(page.getByText('1 of 2 approved by the head')).toBeVisible({ timeout: 30_000 })
    await decide(page, 2, 'Approve')
    await expect(page.getByText('2 of 2 approved by the head')).toBeVisible({ timeout: 30_000 })
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })

    await signIn(page, BAC_EMAIL)
    await page.goto(plan)
    await decide(page, 1, 'Approve')
    await expect(page.getByText('BAC: Approved')).toBeVisible({ timeout: 30_000 })
    await decide(page, 2, 'Return for revision', 'This is already under the other PPA.')
    await expect(page.getByText('BAC: For revision')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Send back' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Send back' }).click()
    await expect(planStands(page, 'Returned for correction')).toBeVisible({ timeout: 30_000 })

    // Nothing may be added now, and the line the BAC passed stays out of reach.
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    await expect(band(page, OPERATIONS).getByRole('button', { name: 'Add line' })).toHaveCount(0)
    expect(await menuOf(page, 1)).not.toContain('Delete line')

    await page.getByRole('button', { name: 'Actions for line 2', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Delete line' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete line' }).click()

    await expect(page.getByRole('row').filter({ hasText: 'A line to remove' })).toHaveCount(0, { timeout: 30_000 })
    await expect(page.getByRole('row').filter({ hasText: 'A line that stands' })).toBeVisible()
    await expect(band(page, OPERATIONS)).toContainText('Programmed 10.00', { timeout: 30_000 })
    await expect(planStands(page, 'Returned for correction')).toBeVisible()
  })

  test('an update takes the next number, and a changed line needs its basis', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)

    // A plan issued as No. 1.
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await addCompleteLine(page, OPERATIONS, { description: 'A line to update', quantity: '5', unitCost: '100' })
    await expect(page.getByRole('row').filter({ hasText: 'A line to update' })).toBeVisible({ timeout: 30_000 })
    await decide(page, 1, 'Approve')
    await expect(page.getByText('1 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })

    await signIn(page, BAC_EMAIL)
    await page.goto(plan)
    await decide(page, 1, 'Approve')
    await expect(page.getByText('BAC: Approved')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Issue' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Issue' }).click()
    await expect(planStands(page, 'Issued')).toBeVisible({ timeout: 30_000 })

    // The head starts the update, and has to say why.
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    await page.getByRole('button', { name: 'Start update' }).click()
    const start = page.getByRole('dialog')
    await start.getByRole('button', { name: 'Start update' }).click()
    await expect(start).toContainText('A reason is required.')
    await start.getByLabel(/^Reason/).fill('The quantities were recounted.')
    await start.getByRole('button', { name: 'Start update' }).click()
    await expect(start).toBeHidden({ timeout: 30_000 })
    await expect(planStands(page, 'No. 2')).toBeVisible({ timeout: 30_000 })
    await expect(planStands(page, 'Draft')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Issued versions' })).toContainText('No. 1')

    // The line kept its approval, so it has to be withdrawn before it can change.
    expect(await menuOf(page, 1)).not.toContain('Edit line')
    await withdraw(page, 1, 'Changing the mode.')
    await expect(page.getByText('0 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Edit line' }).click()
    const edit = page.getByRole('dialog')
    await edit.getByLabel(/^Mode of procurement/).click()
    await page.getByRole('option', { name: 'Repeat Order' }).click()
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(edit).toBeHidden({ timeout: 30_000 })
    await expect(page.getByRole('row').filter({ hasText: 'Repeat Order' })).toBeVisible({ timeout: 30_000 })

    // The trail says from what, to what.
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'History' }).click()
    await expect(page.getByRole('dialog'))
      .toContainText('Mode of procurement (4): Small Value Procurement → Repeat Order', { timeout: 30_000 })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // Approved again, and still refused: the database asks for the basis.
    await decide(page, 1, 'Approve')
    await expect(page.getByText('1 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    await submitPlan(page)
    await expect(page.getByRole('alertdialog'))
      .toContainText('1 line(s) changed in this update need the basis of change in the remarks (line no. 1).', { timeout: 30_000 })
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(planStands(page, 'Draft')).toBeVisible()

    // The basis goes in column (12), and then it goes through.
    await withdraw(page, 1, 'Adding the basis of change.')
    await expect(page.getByText('0 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Edit line' }).click()
    await edit.getByLabel(/^Remarks/).fill('Repeat order of the earlier contract.')
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(edit).toBeHidden({ timeout: 30_000 })
    await expect(page.getByRole('row').filter({ hasText: 'Repeat order of the earlier contract.' }))
      .toBeVisible({ timeout: 30_000 })
    await decide(page, 1, 'Approve')
    await expect(page.getByText('1 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })
    await expect(planStands(page, 'No. 2')).toBeVisible()
  })

  test('Budget records an ordinance, sets a limit and links a plan, and the next submission is Final', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)

    await recordOrdinance(page, periodId, 'AO-E2E-1')
    await setOperationsLimit(page, '5000', 'The Council cut this line.')
    await expect(page.getByRole('heading', { name: 'Limits set by AO-E2E-1' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'The Council cut this line.' })).toBeVisible({ timeout: 30_000 })
    await linkHealthPlan(page)

    // The head's plan now reads on the enacted basis, with the new limit.
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await expect(band(page, OPERATIONS)).toContainText('Enacted', { timeout: 30_000 })
    await expect(band(page, OPERATIONS)).toContainText('5,000.00')

    await addCompleteLine(page, OPERATIONS, { description: 'A line within the Council\'s figure', quantity: '1', unitCost: '4000' })
    await expect(page.getByRole('row').filter({ hasText: 'within the Council' })).toBeVisible({ timeout: 30_000 })
    await decide(page, 1, 'Approve')
    await expect(page.getByText('1 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })
    await expect(planStands(page, 'Final')).toBeVisible()
  })

  test('a department account cannot reach the enacted budget', async ({ page }) => {
    test.slow()
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto('/ppmp/enactments')
    await page.waitForURL(/\/dashboard/)
    await expect(page.getByRole('heading', { name: 'Enacted budget' })).toHaveCount(0)
  })

  test('an issued Indicative plan with an ordinance linked prompts the head to start the update', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await headSubmitsOneLine(page, plan, { description: 'A line issued as Indicative', unitCost: '100' })
    await bacIssues(page, plan)
    await expect(planStands(page, 'Indicative')).toBeVisible()

    // The ordinance is enacted afterwards, so the issued version stands as printed.
    await recordOrdinance(page, periodId, 'AO-E2E-2')
    await linkHealthPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    await expect(page.getByText('An appropriation ordinance is linked to this plan.')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Start the update' })).toBeVisible()
    await expect(planStands(page, 'Indicative')).toBeVisible()
  })

  test('an issued plan left over its limit shows a warning naming the PPA', async ({ page }) => {
    test.setTimeout(480_000)
    const periodId = await freshChoPlan(page)

    // Enacted at 50,000 and linked while a draft, so the plan is issued as a Final…
    await recordOrdinance(page, periodId, 'AO-E2E-3')
    await setOperationsLimit(page, '50000', 'Enacted figure.')
    await linkHealthPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await headSubmitsOneLine(page, plan, { description: 'A line near the limit', unitCost: '40000' })
    await bacIssues(page, plan)
    await expect(planStands(page, 'Final')).toBeVisible()
    await expect(page.getByText('This issued plan now stands over its limit.')).toHaveCount(0)

    // …and a lower limit set afterwards leaves it over, without rewriting it.
    await signIn(page, BUDGET_EMAIL)
    await page.goto(`/ppmp/enactments?period=${periodId}`)
    await page.getByRole('link', { name: /^AO-E2E-3 / }).click()
    await expect(page.getByRole('heading', { name: 'Limits set by AO-E2E-3' })).toBeVisible({ timeout: 30_000 })
    await setOperationsLimit(page, '10000', 'The Council revised the figure.')

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    const warning = page.getByText('This issued plan now stands over its limit.')
    await expect(warning).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(new RegExp(`${OPERATIONS}.*The issued version stands as printed`)))
      .toBeVisible()
    await expect(planStands(page, 'Issued')).toBeVisible()
  })

  test('a plan that cannot be read is not found, a hidden demo plan included', async ({ page }) => {
    test.setTimeout(180_000)
    const periodId = await freshChoPlan(page)
    await signIn(page)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()

    // The skeleton is already streaming when the plan turns out not to be there, so the
    // response is a 200 that says "not found". What it must not do is show the plan.
    const notFound = page.getByText('This page could not be found')
    await page.goto('/ppmp/00000000-0000-4000-8000-000000000000')
    await expect(notFound).toBeVisible()

    await page.goto('/settings')
    await page.getByRole('tab', { name: 'Demo' }).click()
    const toggle = page.getByRole('switch', { name: 'Demo mode' })
    await toggle.click()
    await expect(toggle).toHaveAttribute('data-state', 'unchecked', { timeout: 60_000 })
    await expect(async () => {
      await page.goto(plan)
      await expect(notFound).toBeVisible({ timeout: 3_000 })
    }).toPass({ timeout: 30_000 })
    await expect(page.getByText(HEALTH_OFFICE)).toHaveCount(0)
  })

  test('an issued plan and each of its versions download as the form, and an unreadable one is 404', async ({ page }) => {
    test.setTimeout(180_000)
    const periodId = await enterDemo(page)
    await openPlan(page, periodId, "City Administrator's Office")
    const id = page.url().match(/\/ppmp\/([0-9a-f-]{36})/)![1]!

    const [plan] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Export to Excel' }).click(),
    ])
    expect(plan.suggestedFilename()).toMatch(/^PPMP No 2 Final FY\d{4} CAdmO\.xlsx$/)

    const [first] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Export No. 1 to Excel' }).click(),
    ])
    expect(first.suggestedFilename()).toMatch(/^PPMP No 1 Indicative FY\d{4} CAdmO\.xlsx$/)

    for (const path of [
      '/api/ppmp/00000000-0000-4000-8000-000000000000/export',
      '/api/ppmp/not-an-id/export',
      `/api/ppmp/${id}/export?version=99`,
      `/api/ppmp/${id}/export?version=abc`,
    ]) {
      expect((await page.request.get(path)).status(), path).toBe(404)
    }
  })

  test('the BAC opens on the plans awaiting it, and clearing the filter shows every office with its subtotal', async ({ page }) => {
    test.setTimeout(600_000)
    const periodId = await freshCmoPlan(page)

    // The CHO's plan goes to the BAC; the CMO's stays a draft.
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await headSubmitsOneLine(page, page.url(), { description: 'A line in the queue', unitCost: '250' })

    await signIn(page, BAC_EMAIL)
    await page.goto(`/ppmp/consolidated?period=${periodId}`)
    await expect(page.getByRole('heading', { name: 'PPMP — all offices' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Awaiting BAC review' })).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('cell', { name: new RegExp(`^${HEALTH_OFFICE} \\(`) })).toBeVisible()
    await expect(page.getByRole('cell', { name: new RegExp(`^${MAYORS_OFFICE} \\(`) })).toHaveCount(0)
    await expect(page.getByText('Subtotals show on the unfiltered view.')).toBeVisible()
    await expect(page.getByText(/^Subtotal — /)).toHaveCount(0)
    await expect(page.getByRole('cell', { name: 'All offices' })).toHaveCount(0)

    await page.getByRole('link', { name: 'All', exact: true }).click()
    await expect(page.getByRole('cell', { name: new RegExp(`^${MAYORS_OFFICE} \\(`) })).toBeVisible()
    await expect(page.getByRole('cell', { name: new RegExp(`^${HEALTH_OFFICE} \\(`) })).toBeVisible()
    await expect(page.getByText(`Subtotal — ${HEALTH_OFFICE}`)).toBeVisible()
    await expect(page.getByText(`Subtotal — ${MAYORS_OFFICE}`)).toBeVisible()
    await expect(page.getByRole('cell', { name: 'All offices' })).toBeVisible()
    await expect(page.getByText('Subtotals show on the unfiltered view.')).toHaveCount(0)

    const text = await page.locator('main').innerText()
    expect(text).not.toMatch(/Annual Procurement Plan/i)
    expect(text).not.toMatch(/\bAPP\b/)

    // A row leads to its plan.
    await page.getByRole('link', { name: new RegExp(`Open.*${HEALTH_OFFICE}`) }).first().click()
    await page.waitForURL(/\/ppmp\/[0-9a-f-]{36}/)
  })

  test('a resubmitted plan whose corrected line still reads returned stays in the queue', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await headSubmitsOneLine(page, plan, { description: 'A line sent back', unitCost: '100' })

    await signIn(page, BAC_EMAIL)
    await page.goto(plan)
    await decide(page, 1, 'Return for revision', 'Say which size.')
    await page.getByRole('button', { name: 'Send back' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Send back' }).click()
    await expect(planStands(page, 'Returned for correction')).toBeVisible({ timeout: 30_000 })

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    await page.getByRole('button', { name: 'Actions for line 1', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Edit line' }).click()
    const edit = page.getByRole('dialog')
    await edit.getByLabel(/^Size/).fill('A4')
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(edit).toBeHidden({ timeout: 30_000 })
    await decide(page, 1, 'Approve')
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })

    // The line still reads 'returned' until the BAC decides again, so it has no
    // pending line; the queue holds it all the same.
    await signIn(page, BAC_EMAIL)
    await page.goto(`/ppmp/consolidated?period=${periodId}`)
    await expect(page.getByRole('cell', { name: new RegExp(`^${HEALTH_OFFICE} \\(`) })).toBeVisible({ timeout: 30_000 })
  })

  test('an update resubmitted unchanged is in the queue with nothing unread', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await headSubmitsOneLine(page, plan, { description: 'A line left as it was', unitCost: '100' })
    await bacIssues(page, plan)

    await recordOrdinance(page, periodId, 'AO-E2E-3')
    await linkHealthPlan(page)

    // The line keeps both approvals, so the update goes back with nothing to read.
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    await page.getByRole('button', { name: 'Start the update' }).click()
    const start = page.getByRole('dialog')
    await start.getByLabel(/^Reason/).fill('The ordinance was enacted as proposed.')
    await start.getByRole('button', { name: 'Start update' }).click()
    await expect(start).toBeHidden({ timeout: 30_000 })
    await expect(planStands(page, 'No. 2')).toBeVisible({ timeout: 30_000 })
    await submitPlan(page)
    await expect(planStands(page, 'Submitted to BAC')).toBeVisible({ timeout: 30_000 })

    // Only the BAC can issue it, so the default view has to say it is waiting.
    await signIn(page, BAC_EMAIL)
    await page.goto(`/ppmp/consolidated?period=${periodId}`)
    await expect(page.getByRole('link', { name: 'Awaiting BAC review' })).toHaveAttribute('aria-current', 'true')
    const row = page.locator('tbody tr')
      .filter({ has: page.getByRole('link', { name: new RegExp(`Open.*${HEALTH_OFFICE}`) }) })
    await expect(row).toBeVisible({ timeout: 30_000 })
    // Document, No., stage, status, lines, then the unread figure on its own.
    await expect(row.getByRole('cell').nth(5)).toHaveText('0')

    await row.getByRole('link', { name: new RegExp(`Open.*${HEALTH_OFFICE}`) }).click()
    await page.waitForURL(/\/ppmp\/[0-9a-f-]{36}/)
    await page.getByRole('button', { name: 'Issue' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Issue' }).click()
    await expect(planStands(page, 'Issued')).toBeVisible({ timeout: 30_000 })
    await expect(planStands(page, 'Final')).toBeVisible()
  })

  test('the head recalls a submitted plan and can change it again', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)
    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    await headSubmitsOneLine(page, page.url(), { description: 'A line taken back', unitCost: '100' })

    // Submitted: nothing to edit, and nowhere to add.
    await expect(band(page, OPERATIONS).getByRole('button', { name: 'Add line' })).toHaveCount(0)
    expect(await menuOf(page, 1)).not.toContain('Edit line')

    await page.getByRole('button', { name: 'Recall' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Recall plan' }).click()
    await expect(dialog).toContainText('A reason is required.')
    await dialog.getByLabel(/^Reason/).fill('One more line is needed.')
    await dialog.getByRole('button', { name: 'Recall plan' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })
    await expect(planStands(page, 'Draft')).toBeVisible({ timeout: 30_000 })

    // A draft again, with the head's approval still on the line until it is withdrawn.
    await expect(band(page, OPERATIONS).getByRole('button', { name: 'Add line' })).toBeVisible()
    expect(await menuOf(page, 1)).not.toContain('Edit line')
    await withdraw(page, 1, 'Changing it after the recall.')
    await expect(page.getByText('0 of 1 approved by the head')).toBeVisible({ timeout: 30_000 })
    expect(await menuOf(page, 1)).toContain('Edit line')
  })

  test('reopening the AIP freezes its plan, and the plan says why', async ({ page }) => {
    test.setTimeout(420_000)
    const periodId = await freshChoPlan(page)

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await openPlan(page, periodId, HEALTH_OFFICE)
    const plan = page.url()
    await expect(page.getByText('This plan is frozen.')).toHaveCount(0)
    await expect(band(page, OPERATIONS).getByRole('button', { name: 'Add line' })).toBeVisible()

    await page.goto(`/aip?period=${periodId}`)
    await page.getByRole('link', { name: 'Open', exact: true }).first().click()
    await page.waitForURL(/\/aip\/[0-9a-f-]{36}/)
    const aip = page.url()

    await signIn(page)
    await page.goto(aip)
    await page.getByRole('button', { name: 'Reopen' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(/reason/i).fill('A figure has to be corrected.')
    await dialog.getByRole('button', { name: 'Reopen submission' }).click()
    await expect(page.getByText('Reopened. The office owns it again.')).toBeVisible({ timeout: 30_000 })

    await signIn(page, OTHER_DEPARTMENT_EMAIL)
    await page.goto(plan)
    await expect(page.getByText('This plan is frozen.')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/not accepted, so\s+no line can be changed/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add line' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Submit to BAC' })).toHaveCount(0)
  })

  test('a department account is sent away from the consolidated PPMP, and has no link to it', async ({ page }) => {
    await signIn(page, DEPARTMENT_EMAIL)
    await expect(page.getByRole('link', { name: 'Consolidated PPMP' })).toHaveCount(0)
    await page.goto('/ppmp/consolidated')
    await page.waitForURL(/\/dashboard/)
    await signIn(page, BAC_EMAIL)
    await expect(page.getByRole('link', { name: 'Consolidated PPMP' })).toBeVisible()
  })
})
