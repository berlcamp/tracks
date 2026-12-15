import { expect, test, type Page } from '@playwright/test'
import { DEPARTMENT_EMAIL, pageLanded, signIn } from './helpers'

const SUPER_EMAIL = 'super@tracks.local'

async function pick(page: Page, label: 'Test as role' | 'Test as department', option: RegExp) {
  await page.getByLabel(label).click()
  await page.getByRole('option', { name: option }).click()
}

test.describe('a super administrator testing as a role', () => {
  test('becomes that role in that office, and comes back', async ({ page }) => {
    await signIn(page, SUPER_EMAIL)
    await expect(page.getByLabel('Test as department')).toBeDisabled()

    await pick(page, 'Test as role', /^Department Head$/)
    await expect(page.getByText(/Testing as Department Head/)).toBeVisible()
    await pick(page, 'Test as department', /City Health Office/)
    await expect(page.getByText(/Testing as Department Head, City Health Office/)).toBeVisible()
    await expect(page.locator('[data-sidebar=menu]').getByRole('link', { name: 'Our AIP' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0)
    await page.goto('/settings')
    await expect(page).toHaveURL(/\/dashboard/)

    // A city-wide role leaves the office behind.
    await pick(page, 'Test as role', /^Budget/)
    await expect(page.getByText(/Testing as Budget/)).toBeVisible()
    await expect(page.getByLabel('Test as department')).toBeDisabled()

    await page.getByRole('button', { name: 'Back to Super Administrator' }).click()
    await expect(page.getByText(/Testing as/)).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()
  })

  test('is offered to nobody else', async ({ page }) => {
    for (const email of ['planning@tracks.local', DEPARTMENT_EMAIL]) {
      await signIn(page, email)
      await pageLanded(page)
      await expect(page.getByLabel('Test as role')).toHaveCount(0)
    }
  })
})

test('Settings offers no Deactivate on a super administrator', async ({ page }) => {
  await signIn(page, SUPER_EMAIL)
  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Access' }).click()
  await expect(page.getByRole('row').filter({ hasText: SUPER_EMAIL })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: SUPER_EMAIL })
    .getByRole('button', { name: 'Deactivate' })).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: 'planning@tracks.local' })
    .getByRole('button', { name: 'Deactivate' })).toBeVisible()
})
