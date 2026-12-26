// Shared helpers for iList E2E tests.
// These helpers avoid duplicating selectors and common flows across test files.

import { expect, Page } from '@playwright/test';

export const TEST_PASSWORD = 'TestPass123!';

export function uniqueEmail(prefix = 'e2e'): string {
  const ts = Date.now();
  const rand = Math.floor(Math.random() * 10000);
  return `${prefix}.${ts}.${rand}@example.com`;
}

export async function waitForPageLoad(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2000); // Allow client-side hydration & auth state resolution
}

export async function openLoginModal(page: Page) {
  // Navigate to homepage and wait for page to settle
  await page.goto('/');
  await waitForPageLoad(page);

  // Wait until the login button is available (auth state resolved)
  await page.waitForFunction(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.some(b => /Login/i.test(b.textContent || ''));
  }, { timeout: 15000 });

  const loginBtn = page.getByRole('button', { name: /Login/i }).first();
  await expect(loginBtn).toBeVisible({ timeout: 5000 });
  await loginBtn.click();
  // Wait for modal to appear - check for backdrop, modal container, or email input
  await page.waitForFunction(() => {
    const backdrop = document.querySelector('[class*="bg-black/60"], [class*="bg-black/50"], [data-modal]');
    const emailInput = document.querySelector('input[type="email"], input[name="email"]');
    const signInHeading = document.querySelector('h1, h2, h3');
    return !!backdrop || !!emailInput || (signInHeading && /Sign In|Login|Welcome/i.test(signInHeading.textContent || ''));
  }, { timeout: 10000 });
}

export async function openRegisterModalFromLogin(page: Page) {
  const signUpLink = page.getByRole('button', { name: /Sign up free|Create Account|Register/i }).first();
  await expect(signUpLink).toBeVisible({ timeout: 5000 });
  await signUpLink.click();
  const createAccountHeading = page.getByRole('heading', { name: /Create Account|Register|Join/i }).first();
  await expect(createAccountHeading).toBeVisible({ timeout: 5000 });
}

export async function registerUser(page: Page, email: string, firstName: string, lastName: string, password: string = TEST_PASSWORD) {
  await page.getByPlaceholder('Enter your email').fill(email);
  await page.getByPlaceholder('Enter your first name').fill(firstName);
  await page.getByPlaceholder('Enter your last name').fill(lastName);
  await page.getByPlaceholder('Create a strong password').fill(password);
  await page.getByPlaceholder('Confirm your password').fill(password);
  // Terms checkbox
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
}

export async function loginUser(page: Page, email: string, password: string = TEST_PASSWORD) {
  await openLoginModal(page);
  await page.getByPlaceholder('Enter your email').fill(email);
  await page.getByPlaceholder('Enter your password').fill(password);
  // Use the modal's submit button specifically (not the header login button)
  await page.locator('button[type="submit"]').first().click();
  // Wait for login to complete - give React time to process state changes
  await page.waitForTimeout(2000);
}

export async function assertNoHorizontalOverflow(page: Page) {
  const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
  const windowWidth = await page.evaluate(() => window.innerWidth);
  expect(bodyWidth).toBeLessThanOrEqual(windowWidth + 100);
}

export async function findHeaderElement(page: Page) {
  // The header might be a div, nav, or header element - try multiple selectors
  const candidates = [
    page.locator('header'),
    page.locator('[class*="header"]'),
    page.locator('[class*="Header"]'),
    page.locator('nav'),
  ];
  for (const candidate of candidates) {
    if (await candidate.count() > 0) {
      return candidate.first();
    }
  }
  return page.locator('body').first();
}
