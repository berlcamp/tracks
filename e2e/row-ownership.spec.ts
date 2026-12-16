import { expect, test } from '@playwright/test'
import { chooseCategory, chooseSector, signIn, openDraftSupplemental } from '../e2e/helpers'

/**
 * Two encoders of one office, on a draft. Each owns the rows they wrote, and in
 * a draft each sees only those (0035): the colleague's row is not on their
 * screen at all. The head reads a row once its encoder submits it (0040).
 */
test('two encoders, each owning their own rows', async ({ page }) => {
  const description = `Elena row ${Date.now()}`

  // Elena writes a row.
  await signIn(page, 'cmo.encoder@tracks.local')
  await openDraftSupplemental(page)
  await page.getByRole('button', { name: /^Actions for item 1$/ }).click()
  await page.getByRole('menuitem', { name: 'Add row below' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Program \/ Project \/ Activity Description/).fill(description)
  await dialog.getByLabel(/^MOOE/).fill('1000')
  await chooseSector(page)
  await chooseCategory(page, 'MOOE')
  await dialog.getByRole('button', { name: 'Add item' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })

  const elenaRow = page.getByRole('row').filter({ hasText: description })
  await expect(elenaRow).toContainText('Elena Encoder (CMO)')
  await expect(elenaRow.getByRole('button', { name: /^Actions for/ })).toBeVisible()
  await expect(page.getByText('You see only the rows you encoded.')).toBeVisible()

  // Ramon works on the same draft and does not see her row at all.
  await signIn(page, 'cmo.encoder2@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText('You see only the rows you encoded.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: description })).toHaveCount(0)

  // The head is told that rows are outstanding, and does not see them.
  await signIn(page, 'cmo.head@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText(/Elena Encoder \(CMO\): \d+ rows?/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: description })).toHaveCount(0)

  // Elena submits, takes the row back, and submits again. Each time it is either
  // hers to edit or the head's, never both.
  await signIn(page, 'cmo.encoder@tracks.local')
  await openDraftSupplemental(page)
  const submitToHead = async () => {
    await page.getByRole('button', { name: 'Submit to Department Head' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(page.getByText('Your rows are with your department head.')).toBeVisible()
  }
  const openMenu = () => page.getByRole('row').filter({ hasText: description })
    .getByRole('button', { name: /^Actions for/ }).click()
  await expect(elenaRow).toContainText('Draft')
  await submitToHead()
  await openMenu()
  await expect(page.getByRole('menuitem', { name: 'Edit row' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Take back from the head' }).click()
  await expect(elenaRow).toContainText('Draft')
  await openMenu()
  await expect(page.getByRole('menuitem', { name: 'Edit row' })).toBeVisible()
  await page.keyboard.press('Escape')
  await submitToHead()

  // Now the head reads it, may fix it, and sends it back.
  await signIn(page, 'cmo.head@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText('This draft is private to your office.')).toBeVisible()
  const asHead = page.getByRole('row').filter({ hasText: description })
  await expect(asHead).toContainText('Elena Encoder (CMO)')
  await asHead.getByRole('button', { name: /^Actions for/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit row' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Return for revision' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Check the amount.')
  await page.getByRole('dialog').getByRole('button', { name: /Return/ }).click()
  await expect(asHead).toContainText('For revision')

  // Returned, it is Elena's again, and submitting it answers the return.
  await signIn(page, 'cmo.encoder@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText(/1 row returned for revision/)).toBeVisible()
  await submitToHead()
  await expect(elenaRow).toContainText('Not yet checked')

  // City Planning reads none of a draft, and is told why.
  await signIn(page, 'planstaff@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText('CMO has not submitted this document yet.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: description })).toHaveCount(0)
})

test('the bell tells the head of the rows submitted above, until they have looked', async ({ page }) => {
  const bell = page.getByRole('button', { name: /^Notifications/ })
  const list = page.getByRole('dialog', { name: 'Notifications' })

  // Whoever did it is not told of it.
  await signIn(page, 'cmo.encoder@tracks.local')
  await bell.click()
  await expect(list.getByText(/Nothing in the last|·/).first()).toBeVisible()
  await expect(list.getByText(/submitted for your review/)).toHaveCount(0)

  await signIn(page, 'cmo.head@tracks.local')
  await expect(page.getByRole('button', { name: /^Notifications, \d+ new$/ })).toBeVisible()
  await bell.click()
  const entry = list.getByRole('link', { name: /New: \d+ rows? submitted for your review/ }).first()
  await expect(entry).toBeVisible()
  if (process.env.BELL_SHOT) {
    await page.waitForTimeout(500)
    await page.screenshot({ path: process.env.BELL_SHOT })
  }
  await entry.click()
  await page.waitForURL(/\/aip\/[0-9a-f-]{36}/)
  await expect(list).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
  await bell.click()
  await expect(list.getByText(/submitted for your review/).first()).toBeVisible()
  await expect(list.getByText('New:')).toHaveCount(0)
})
