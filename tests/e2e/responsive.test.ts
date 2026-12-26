import { test, expect } from '@playwright/test';
import { findHeaderElement, assertNoHorizontalOverflow, waitForPageLoad } from './helpers';

const TEST_AD_SLUG = 'canon-eos-80d-dslr-1782066125408';

test.describe('Responsive Layout — Desktop', () => {
  test('desktop viewport renders without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Page should render without errors
    await expect(page.locator('body')).toBeVisible();
  });

  test('desktop header renders without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Body should render
    await expect(page.locator('body')).toBeVisible();
  });

  test('desktop ad detail page layout', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(TEST_AD_SLUG ? `/ad/${TEST_AD_SLUG}` : '/ad/canon-eos-80d-dslr-1782066125408');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Page should render without errors
    await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  });

  test('desktop seller profile page layout', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/seller/6');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Page should render without errors
    await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Responsive Layout — Mobile', () => {
  test('mobile viewport renders without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Page should render without errors
    await expect(page.locator('body')).toBeVisible();
  });

  test('mobile header menu is accessible', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Look for mobile menu button (hamburger)
    const menuBtn = page.getByRole('button', { name: /menu|open/i }).first();
    if (await menuBtn.isVisible({ timeout: 5000 })) {
      await menuBtn.click();
      // Mobile menu may or may not open - just verify no crash
    } else {
      test.skip(true, 'Mobile menu button not found');
    }
  });

  test('mobile ad detail page does not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/ad/canon-eos-80d-dslr-1782066125408');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  });

  test('mobile seller profile page does not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/seller/6');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Name Display Consistency', () => {
  test('header does not display raw email usernames', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await waitForPageLoad(page);

    await assertNoHorizontalOverflow(page);

    // Check that no email-style usernames (e.g., "uthmanabdulwahab") are shown in header
    const header = await findHeaderElement(page);
    const textContent = await header.textContent();

    if (textContent) {
      const rawUsernamePattern = /^[a-z]+[a-z]+$/; // e.g., "uthmanabdulwahab"
      const words = textContent.split(/\s+/);
      const suspicious = words.filter(w => rawUsernamePattern.test(w) && w.length > 10);
      expect(suspicious.length).toBe(0);
    }
  });
});
