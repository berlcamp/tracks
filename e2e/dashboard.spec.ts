import { expect, test } from '@playwright/test'
import { DEPARTMENT_EMAIL, VIEWER_EMAIL, signIn } from './helpers'

/**
 * The dashboard.
 *
 * Its figures are `presentation_deck()`'s, which 09_presentation.sql asserts
 * against the views; there is nothing new to check about them here. What a
 * browser is for is the scope — a department account reads its own office and
 * says so, and the city-only panels are not rendered inside one — and that the
 * dashboard is its own screen, not the presentation deck in a panel.
 */
test.describe('the dashboard', () => {
  test('a department account reads its own office, and says so', async ({ page }) => {
    await signIn(page, DEPARTMENT_EMAIL)
    const main = page.getByRole('main')

    await expect(main.getByText('own programme for CY', { exact: false })).toBeVisible()
    await expect(main.getByRole('heading', { name: 'Execution this year' })).toBeVisible()
    await expect(main.getByRole('heading', { name: 'Your documents' })).toBeVisible()

    // The city's rankings and the submissions table belong to no office.
    await expect(main.getByRole('heading', { name: 'Investment by sector' })).toHaveCount(0)
    await expect(main.getByRole('heading', { name: 'Submissions by office' })).toHaveCount(0)
  })

  test('a city-wide role reads the whole programme', async ({ page }) => {
    await signIn(page, VIEWER_EMAIL)
    const main = page.getByRole('main')

    await expect(main.getByText('own programme for CY', { exact: false })).toHaveCount(0)
    await expect(main.getByRole('heading', { name: 'Investment by sector' })).toBeVisible()
    await expect(main.getByRole('heading', { name: 'Submissions by office' })).toBeVisible()
  })

  test('is not the presentation deck, and links to it', async ({ page }) => {
    await signIn(page, VIEWER_EMAIL)
    const main = page.getByRole('main')

    // The deck's report picker is gone from the dashboard.
    await expect(page.getByLabel('Report', { exact: true })).toHaveCount(0)
    await expect(main.getByRole('link', { name: 'Open the AIP Presentation' }))
      .toHaveAttribute('href', /\/planning\/reports/)
  })
})
