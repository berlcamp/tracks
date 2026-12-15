import { expect, test } from '@playwright/test'
import { chooseCategory, chooseSector, signIn, openDraftSupplemental } from '../e2e/helpers'

/**
 * Two encoders of one office, on a draft. Each owns the rows they wrote, and in
 * a draft each sees only those (0035): the colleague's row is not on their
 * screen at all. The head reads, and may fix, every row of the office.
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

  // The head answers for the whole office, so the row is theirs to read and fix.
  await signIn(page, 'cmo.head@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText('This draft is private to your office.')).toBeVisible()
  const asHead = page.getByRole('row').filter({ hasText: description })
  await expect(asHead).toContainText('Elena Encoder (CMO)')
  await asHead.getByRole('button', { name: /^Actions for/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Edit row' })).toBeVisible()
  await page.keyboard.press('Escape')

  // City Planning reads none of a draft, and is told why.
  await signIn(page, 'planstaff@tracks.local')
  await openDraftSupplemental(page)
  await expect(page.getByText('CMO has not submitted this document yet.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: description })).toHaveCount(0)
})
