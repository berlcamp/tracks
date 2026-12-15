import { expect, type Page } from '@playwright/test'

export const DEV_EMAIL = 'planning@tracks.local'
export const DEPARTMENT_EMAIL = 'cmo.head@tracks.local'
export const OTHER_DEPARTMENT_EMAIL = 'cho.head@tracks.local'
export const BUDGET_EMAIL = 'budget@tracks.local'
export const ACCOUNTING_EMAIL = 'accounting@tracks.local'
export const BAC_EMAIL = 'bac@tracks.local'
export const VIEWER_EMAIL = 'viewer@tracks.local'
export const DEV_PASSWORD = 'localdev12345'

/**
 * Signs in through the local password panel and waits for the dashboard.
 *
 * The local Supabase can be slow when several stacks share the machine, so this
 * retries the sign-in once rather than failing the whole suite on a cold auth
 * container.
 */
export async function signIn(page: Page, email = DEV_EMAIL): Promise<void> {
  // Drop any existing session first. Without this, /login redirects a signed-in
  // visitor straight to /dashboard and the form is never rendered — so a test
  // that switches roles mid-run would silently keep the previous identity.
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(DEV_PASSWORD)
  await page.getByRole('button', { name: 'Sign in locally' }).click()

  try {
    await page.waitForURL('**/dashboard', { timeout: 25_000 })
  } catch {
    await page.goto('/dashboard')
    await page.waitForURL('**/dashboard', { timeout: 25_000 })
  }
}

/**
 * Waits for the page itself. A navigation commits its URL while the skeleton is still
 * up, so a test that reads without retrying has to wait for the skeleton to go.
 */
export async function pageLanded(page: Page): Promise<void> {
  await expect(page.locator('[data-slot=skeleton]')).toHaveCount(0)
}

/** The first AIP in the submissions table. */
export async function openFirstAip(page: Page): Promise<void> {
  await page.goto('/aip')
  await page.getByRole('link', { name: 'Open' }).first().click()
  await page.waitForURL(/\/aip\/[0-9a-f-]{36}/)
  await pageLanded(page)
}

/**
 * The CMO's supplemental, which the seed leaves a draft. The annual programme is
 * seeded submitted so every reader has a programme to read (0035 makes a draft
 * private to its office), so encoding as the office happens here.
 */
export async function openDraftSupplemental(page: Page): Promise<void> {
  await page.goto('/aip')
  await page.getByRole('row').filter({ hasText: /Supplemental No\. 1/ })
    .getByRole('link', { name: 'Open' }).first().click()
  await page.waitForURL(/\/aip\/[0-9a-f-]{36}/)
  await pageLanded(page)
}

/**
 * Picks the PPA dialog's category. Every PPA row must have one before it saves;
 * a Development PPA then needs its Project Profile.
 */
export async function chooseCategory(
  page: Page,
  label: 'Personal Services' | 'MOOE' | 'Development PPA',
): Promise<void> {
  await page.getByRole('dialog').getByLabel(/^Category/).click()
  await page.getByRole('option', { name: label, exact: true }).click()
}

/** Picks the PPA dialog's sector. Every PPA belongs to one; an office does not. */
export async function chooseSector(
  page: Page,
  label: 'Public Services' | 'Economic Services' | 'Social Services' = 'Public Services',
): Promise<void> {
  await page.getByRole('dialog').getByLabel(/^Sector/).click()
  await page.getByRole('option', { name: label, exact: true }).click()
}
