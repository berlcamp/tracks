import { expect, test, type Page } from '@playwright/test'
import { BUDGET_EMAIL, OTHER_DEPARTMENT_EMAIL, signIn } from './helpers'

const BANNER = 'Demo mode is on.'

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

test.describe('procurement plans', () => {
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
})
