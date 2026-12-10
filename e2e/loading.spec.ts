import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

const DELAY = 1500

test.describe('waiting for a page', () => {
  test('a click shows the bar and a skeleton, and both leave when the page lands', async ({ page }) => {
    await signIn(page)
    // Only the navigation itself is held back; the skeleton comes from the prefetch.
    await page.waitForLoadState('networkidle')
    await page.route(/\/monitoring\?.*_rsc=/, async (route) => {
      if (!route.request().headers()['next-router-prefetch']) {
        await new Promise((resolve) => setTimeout(resolve, DELAY))
      }
      await route.continue()
    })

    await page.getByRole('link', { name: 'Monitoring' }).first().click()
    await expect(page.getByTestId('loading-bar')).toHaveAttribute('data-phase', 'running')
    await expect(page.locator('[data-slot=skeleton]').first()).toBeVisible({ timeout: DELAY })

    await expect(page.getByRole('heading', { name: 'Monitoring', exact: true })).toBeVisible()
    await expect(page.locator('[data-slot=skeleton]')).toHaveCount(0)
    await expect(page.getByTestId('loading-bar')).toHaveAttribute('data-phase', 'idle')
  })

  test('turning a slide asks the server for nothing', async ({ page }) => {
    await signIn(page)
    await page.goto('/planning/reports')
    await page.waitForLoadState('networkidle')
    const requests: string[] = []
    page.on('request', (r) => { if (r.url().includes('/planning/reports')) requests.push(r.url()) })
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/slide=/)
    await expect(page.getByText(/^Slide 2 of/)).toBeVisible()
    await page.goBack()
    await expect(page.getByText(/^Slide 1 of/)).toBeVisible()
    expect(requests).toEqual([])
  })
})
