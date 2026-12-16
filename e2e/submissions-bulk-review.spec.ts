import { expect, test } from '@playwright/test'
import { pageLanded, signIn } from './helpers'

/** Runs last by name: it leaves the CMO's annual AIP returned to its office. */
test('City Planning approves and returns several rows of a submission at once', async ({ page }) => {
  await signIn(page, 'planstaff@tracks.local')
  await page.goto('/aip')
  await page.getByRole('row').filter({ hasText: "City Mayor's Office" }).filter({ hasText: 'Annual' })
    .getByRole('link', { name: 'Open' }).first().click()
  await page.waitForURL(/\/aip\/[0-9a-f-]{36}/)
  await pageLanded(page)

  const all = page.getByRole('checkbox', { name: /^Select every row/ })
  const status = (name: string) => page.locator('h1 + p').getByText(name, { exact: true })
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toHaveCount(0)
  await all.click()
  await page.getByRole('button', { name: /^Approve (selected|the \d+ waiting)$/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByText(/\d+ PPAs? approved\./)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeVisible()

  // The rows just approved are no longer ticked, or the next press would act on them too.
  await expect(page.getByText(/PPAs? selected/)).toHaveCount(0)
  for (const item of [1, 2]) {
    await page.getByRole('checkbox', { name: `Select item ${item}`, exact: true }).click()
  }
  await expect(page.getByText('2 PPAs selected')).toBeVisible()
  await page.getByRole('button', { name: 'Return for revision' }).click()
  await expect(dialog).toContainText('can edit only the rows you return')
  await dialog.getByLabel(/^Reason/).fill('Check the schedule.')
  await dialog.getByRole('button', { name: 'Return for revision' }).click()
  await expect(page.getByText('2 PPAs returned for revision.')).toBeVisible()
  await expect(status('Returned for correction')).toBeVisible()
  await expect(page.getByText('2 items returned', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Select item 1', exact: true })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Select item 3', exact: true })).toBeVisible()
})
