import { expect, test } from '@playwright/test'
import { DEPARTMENT_EMAIL, chooseCategory, chooseSector, openDraftSupplemental, signIn } from './helpers'

/**
 * A Development PPA and its Project Profile, as the department head meets
 * them: the row cannot be approved until the profile is complete, and the
 * screen says so before the database has to.
 *
 * Needs a CMO document in draft: the seeded supplemental. On a stack where it
 * has been submitted the head cannot add a row, and the test skips itself
 * rather than fail on state.
 */
test('a Development PPA cannot be approved until its Project Profile is complete',
  async ({ page }) => {
    await signIn(page, DEPARTMENT_EMAIL)
    await openDraftSupplemental(page)

    const first = page.getByRole('button', { name: /^Actions for item 1$/ })
    test.skip(await first.count() === 0, 'the CMO supplemental has no rows to add beside')
    await first.click()
    const addBelow = page.getByRole('menuitem', { name: 'Add row below' })
    test.skip(await addBelow.count() === 0, 'the CMO supplemental is not a draft')
    await addBelow.click()

    const description = `E2E development PPA ${Date.now()}`
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(/Program \/ Project \/ Activity Description/).fill(description)
    await dialog.getByLabel(/^Capital Outlay/).fill('500000')
    await chooseSector(page)
    await chooseCategory(page, 'Development PPA')
    await expect(dialog).toContainText('needs a complete Project Profile')
    await dialog.getByRole('button', { name: 'Add item' }).click()

    // Saving a Development PPA opens its profile next.
    const profile = page.getByRole('dialog', { name: 'Project profile' })
    await expect(profile).toBeVisible({ timeout: 30_000 })
    await expect(profile).toContainText('Not yet complete')
    await profile.getByRole('button', { name: 'Cancel' }).click()

    const row = page.getByRole('row').filter({ hasText: description })
    await expect(row).toContainText('Development')
    await expect(row).toContainText('Profile incomplete')

    // The head is told why Approve is unavailable before pressing it.
    await row.getByRole('button', { name: /^Actions for item/ }).click()
    await page.getByRole('menuitem', { name: 'Approve', exact: true }).click()
    const review = page.getByRole('dialog')
    await expect(review).toContainText('cannot be approved until its Project Profile is complete')
    await expect(review.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
    await review.getByRole('button', { name: 'Cancel' }).click()

    // Fill it in.
    await row.getByRole('button', { name: /^Actions for item/ }).click()
    await page.getByRole('menuitem', { name: 'Project profile' }).click()
    await expect(profile).toBeVisible()
    await profile.getByLabel('Alignment to SDG, LGC and Smart City Roadmap').fill('SDG 9')
    await profile.getByLabel('Outcomes').fill('Faster farm-to-market travel')
    await profile.getByLabel('Target Beneficiaries').fill('412 farming households')
    await profile.getByLabel('Project Objectives').fill('Concrete 1.2 km of road')
    await profile.getByLabel(/^Barangay/).fill('Maygatasan')
    await profile.getByLabel('Component 1', { exact: true }).fill('Road concreting')
    await profile.getByLabel(/^Component 1, \d{4}$/).first().fill('500000')
    await profile.getByLabel('Justifications').fill('Impassable in the rains')
    await profile.getByLabel(/^Proof of Implementation Readiness/).fill('Detailed engineering done')
    await profile.getByRole('button', { name: 'Save profile' }).click()
    await expect(profile).toBeHidden({ timeout: 30_000 })
    await expect(row).toContainText('Profile complete', { timeout: 30_000 })

    await row.getByRole('button', { name: /^Actions for item/ }).click()
    await page.getByRole('menuitem', { name: 'Approve', exact: true }).click()
    await expect(review.getByRole('button', { name: 'Approve', exact: true })).toBeEnabled()
    await review.getByRole('button', { name: 'Cancel' }).click()

    // It prints as the office's form.
    const aipUrl = page.url().split('?')[0]
    const print = await page.context().newPage()
    await print.goto(`${aipUrl}/profiles`)
    const sheet = print.locator('section').filter({ hasText: description })
    await expect(sheet).toContainText('PROJECT PROFILE')
    await expect(sheet).toContainText('Maygatasan')
    await expect(sheet).toContainText('500,000.00')
    await print.close()

    // Leave the document as it was.
    await row.getByRole('button', { name: /^Actions for item/ }).click()
    await page.getByRole('menuitem', { name: 'Delete row' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete row' }).click()
    await expect(page.getByText(description)).toHaveCount(0, { timeout: 30_000 })
  })
