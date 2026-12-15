import { expect, test, type Page } from '@playwright/test'
import { BUDGET_EMAIL, DEPARTMENT_EMAIL, pageLanded, signIn } from './helpers'

/** A picture of a given colour, drawn by the page so that no fixture file is needed. */
async function picture(page: Page, colour: string, name: string) {
  const base64 = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = 2400
    canvas.height = 1800
    const context = canvas.getContext('2d')!
    context.fillStyle = fill
    context.fillRect(0, 0, 2400, 1800)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, colour)
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
}

async function openLedger(page: Page) {
  await page.goto('/monitoring')
  await page.getByRole('link', { name: 'Ledger' }).first().click()
  await expect(page).toHaveURL(/\/monitoring\/[0-9a-f-]{36}/)
  await pageLanded(page)
  await page.getByRole('tab', { name: 'Progress' }).click()
}

test('an office attaches photos to a progress report and views them in a modal', async ({ page }) => {
  test.setTimeout(90_000)
  await signIn(page, DEPARTMENT_EMAIL)
  await openLedger(page)
  const ledger = page.url()
  const remark = `Photos ${Date.now()}`

  await page.getByRole('button', { name: 'Report progress' }).click()
  const form = page.getByRole('dialog')
  // A date of its own, so that a second run does not add to the first one's report.
  const day = new Date(Date.UTC(2027, 0, 1) + (Math.floor(Date.now() / 1000) % 3000) * 86_400_000)
  await form.getByLabel('As of date').fill(day.toISOString().slice(0, 10))
  await form.getByLabel('Percent complete').fill('45')
  await form.getByLabel('Remarks').fill(remark)
  await form.getByLabel('Photos (optional)').setInputFiles([
    await picture(page, '#2563eb', 'footing.png'),
    await picture(page, '#16a34a', 'columns.png'),
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') },
  ])
  await expect(form.getByText('2 of 10')).toBeVisible()
  await expect(form.getByRole('alert')).toContainText('Could not read notes.txt')
  await form.getByLabel('Caption for photo 1').fill('Footing poured')
  await form.getByRole('button', { name: 'Record' }).click()
  await expect(form).toBeHidden({ timeout: 30_000 })

  const report = page.getByRole('list', { name: 'Progress reports' }).getByRole('listitem')
    .filter({ hasText: remark })
  await report.getByRole('button', { name: 'View photo 1 of 2: Footing poured' }).click()

  const viewer = page.getByRole('dialog')
  const shown = viewer.getByRole('img', { name: 'Footing poured' })
  await expect(shown).toBeVisible()
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1600)

  await page.keyboard.press('ArrowRight')
  await expect(viewer.getByText('Photo 2 of 2')).toBeVisible()
  await expect(viewer.getByText('No caption')).toBeVisible()
  await viewer.getByRole('button', { name: 'Next photo' }).click()
  await expect(viewer.getByText('Photo 1 of 2')).toBeVisible()

  await viewer.getByRole('button', { name: 'Remove photo' }).click()
  await viewer.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(viewer.getByText('Photo 1 of 1')).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()

  // Budget looks, and is offered nothing to change.
  await signIn(page, BUDGET_EMAIL)
  await page.goto(ledger)
  await page.getByRole('tab', { name: 'Progress' }).click()
  await expect(page.getByRole('button', { name: 'Report progress' })).toHaveCount(0)
  await report.getByRole('button', { name: 'View photo 1 of 1' }).click()
  await expect(viewer.getByRole('img')).toBeVisible()
  await expect(viewer.getByRole('button', { name: 'Remove photo' })).toHaveCount(0)
})
