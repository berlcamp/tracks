import { expect, test, type Page } from '@playwright/test'
import { chooseCategory, chooseSector, openDraftSupplemental, signIn } from './helpers'

async function addRow(page: Page, description: string) {
  await page.getByRole('button', { name: /^Actions for item 1$/ }).click()
  await page.getByRole('menuitem', { name: 'Add row below' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Program \/ Project \/ Activity Description/).fill(description)
  await dialog.getByLabel(/^MOOE/).fill('1000')
  await chooseSector(page)
  await chooseCategory(page, 'MOOE')
  await dialog.getByRole('button', { name: 'Add item' }).click()
  await expect(page.getByRole('row').filter({ hasText: description })).toBeVisible({ timeout: 30_000 })
}

test('the head approves and returns several rows at once, and only those on screen', async ({ page }) => {
  const mark = `Bulk ${Date.now()}`
  await signIn(page, 'cmo.encoder@tracks.local')
  await openDraftSupplemental(page)
  for (const n of ['one', 'two', 'three']) await addRow(page, `${mark} ${n}`)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await page.getByRole('button', { name: 'Submit to Department Head' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
  await expect(page.getByText('Your rows are with your department head.')).toBeVisible()

  await signIn(page, 'cmo.head@tracks.local')
  await openDraftSupplemental(page)
  const row = (n: string) => page.getByRole('row').filter({ hasText: `${mark} ${n}` })
  const search = page.getByPlaceholder(/Filter by description/)

  await page.getByLabel('Filter by encoder').click()
  await page.getByRole('option', { name: 'Elena Encoder (CMO)' }).click()
  await search.fill(mark)
  await page.getByRole('checkbox', { name: /^Select every row/ }).click()
  await expect(page.getByText('3 PPAs selected')).toBeVisible()
  await row('three').getByRole('checkbox').click()
  await expect(page.getByText('2 PPAs selected')).toBeVisible()

  // A ticked row that a filter hides is not among those approved.
  await search.fill(`${mark} one`)
  await expect(page.getByText('1 PPA selected')).toBeVisible()
  await search.fill(mark)
  await page.getByRole('button', { name: 'Approve selected' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByText('2 PPAs approved.')).toBeVisible()

  // On the page as it stands, and again once it has been read afresh.
  for (const reload of [false, true]) {
    if (reload) { await page.reload(); await search.fill(mark) }
    await expect(row('one')).toContainText('Approved')
    await expect(row('two')).toContainText('Approved')
    await expect(row('three')).toContainText('Not yet checked')
  }

  await page.getByLabel('Filter by review status').click()
  await page.getByRole('option', { name: 'Approved' }).click()
  await expect(row('one')).toBeVisible()
  await expect(row('three')).toHaveCount(0)

  // With everything on screen approved, the box at the top still selects it all, to return.
  await page.getByRole('checkbox', { name: /^Select every row/ }).click()
  await expect(page.getByText('2 PPAs selected')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Return for revision' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Return for revision' }).click()
  await expect(dialog.getByText(/^Say what needs correcting/)).toBeVisible()
  await dialog.getByLabel(/^Reason/).fill('Check the amounts.')
  await dialog.getByRole('button', { name: 'Return for revision' }).click()
  await expect(page.getByText('2 PPAs returned for revision.')).toBeVisible()
  await page.reload()
  await search.fill(mark)
  await expect(row('one')).toContainText('For revision')
  await expect(row('two')).toContainText('For revision')
  await expect(row('three')).toContainText('Not yet checked')
  await expect(row('one').getByRole('checkbox')).toHaveCount(0)
})
