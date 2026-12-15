import { expect, test } from '@playwright/test'
import {
  DEPARTMENT_EMAIL, chooseCategory, chooseSector, openDraftSupplemental, pageLanded, signIn,
} from './helpers'

/**
 * A PPA belongs to a sector; an office does not (0037). The seeded CMO annual AIP
 * has four Public Services PPAs and one Social Services PPA, a scholarship.
 */
test.describe('the sector of a PPA', () => {
  test('is asked of every PPA, with no default, and never of a heading', async ({ page }) => {
    await signIn(page, DEPARTMENT_EMAIL)
    await openDraftSupplemental(page)
    const description = `E2E sector ${Date.now()}`

    await page.getByRole('button', { name: /^Actions for item 1$/ }).click()
    await page.getByRole('menuitem', { name: 'Add row below' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel(/^Sector/)).toContainText('The sector this PPA belongs to')

    await dialog.getByLabel('Row type').click()
    await page.getByRole('option', { name: /PPA header/ }).click()
    await expect(dialog.getByLabel(/^Sector/)).toHaveCount(0)
    await dialog.getByLabel('Row type').click()
    await page.getByRole('option', { name: /PPA row/ }).click()

    await dialog.getByLabel(/Program \/ Project \/ Activity Description/).fill(description)
    await dialog.getByLabel(/^MOOE/).fill('1000')
    await chooseCategory(page, 'MOOE')
    await dialog.getByRole('button', { name: 'Add item' }).click()
    await expect(dialog.getByText('Choose the sector this PPA belongs to')).toBeVisible()

    await chooseSector(page, 'Social Services')
    await dialog.getByRole('button', { name: 'Add item' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })

    // The office now has a band under two sectors, and the grid can show one.
    await expect(page.getByText(description)).toBeVisible({ timeout: 30_000 })
    const filter = page.getByLabel('Filter by sector')
    await filter.click()
    await page.getByRole('option', { name: /SOCIAL/ }).click()
    await expect(page.getByText(description)).toBeVisible()
    await expect(page.getByText('(filtered rows only)').first()).toBeVisible()
  })
})

test.describe('the Submissions filters', () => {
  test('a sector officer reads one sector, then opens a document on it', async ({ page }) => {
    await signIn(page, 'planstaff@tracks.local')
    await page.goto('/aip')
    await pageLanded(page)

    await page.getByLabel('Sector', { exact: true }).click()
    await page.getByRole('option', { name: 'Social Services', exact: true }).click()
    await page.waitForURL(/sector=/)
    await expect(page.getByText(/count only the Social Services PPAs/)).toBeVisible()

    // The CMO's document is here for its one scholarship, and for that money alone.
    const row = page.getByRole('row').filter({ hasText: '5,000,000.00' }).first()
    await expect(row).toContainText('Public Services · Social Services')
    await row.getByRole('link', { name: 'Open' }).click()
    await page.waitForURL(/\/aip\/[0-9a-f-]{36}\?sector=/)
    await pageLanded(page)
    await expect(page.getByText(/Scholarship for Under Graduate/)).toBeVisible()
    await expect(page.getByText('Acquisition of Office Supplies')).toHaveCount(0)
  })

  test('narrow to one department and clear again', async ({ page }) => {
    await signIn(page)
    await page.goto('/aip')
    await pageLanded(page)
    await page.getByLabel('Department', { exact: true }).click()
    await page.getByRole('option').nth(1).click()
    await page.waitForURL(/department=/)
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page).not.toHaveURL(/department=/)
  })

  test('a department account gets no department filter', async ({ page }) => {
    await signIn(page, DEPARTMENT_EMAIL)
    await page.goto('/aip')
    await pageLanded(page)
    await expect(page.getByLabel('Sector', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Department', { exact: true })).toHaveCount(0)
  })
})
