# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.test.ts >> Authentication — OAuth (mocked) >> Facebook login button exists in login modal
- Location: tests\e2e\auth.test.ts:171:3

# Error details

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/
Call log:
  - navigating to "http://localhost:3000/", waiting until "load"

```

# Test source

```ts
  1  | // Shared helpers for iList E2E tests.
  2  | // These helpers avoid duplicating selectors and common flows across test files.
  3  | 
  4  | import { expect, Page } from '@playwright/test';
  5  | 
  6  | export const TEST_PASSWORD = 'TestPass123!';
  7  | 
  8  | export function uniqueEmail(prefix = 'e2e'): string {
  9  |   const ts = Date.now();
  10 |   const rand = Math.floor(Math.random() * 10000);
  11 |   return `${prefix}.${ts}.${rand}@example.com`;
  12 | }
  13 | 
  14 | export async function waitForPageLoad(page: Page) {
  15 |   await page.waitForLoadState('domcontentloaded');
  16 |   await page.waitForTimeout(2000); // Allow client-side hydration & auth state resolution
  17 | }
  18 | 
  19 | export async function openLoginModal(page: Page) {
  20 |   // Navigate to homepage and wait for page to settle
> 21 |   await page.goto('/');
     |              ^ Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/
  22 |   await waitForPageLoad(page);
  23 | 
  24 |   // Wait until the login button is available (auth state resolved)
  25 |   await page.waitForFunction(() => {
  26 |     const btns = Array.from(document.querySelectorAll('button'));
  27 |     return btns.some(b => /Login/i.test(b.textContent || ''));
  28 |   }, { timeout: 15000 });
  29 | 
  30 |   const loginBtn = page.getByRole('button', { name: /Login/i }).first();
  31 |   await expect(loginBtn).toBeVisible({ timeout: 5000 });
  32 |   await loginBtn.click();
  33 |   // Wait for modal to appear - check for backdrop, modal container, or email input
  34 |   await page.waitForFunction(() => {
  35 |     const backdrop = document.querySelector('[class*="bg-black/60"], [class*="bg-black/50"], [data-modal]');
  36 |     const emailInput = document.querySelector('input[type="email"], input[name="email"]');
  37 |     const signInHeading = document.querySelector('h1, h2, h3');
  38 |     return !!backdrop || !!emailInput || (signInHeading && /Sign In|Login|Welcome/i.test(signInHeading.textContent || ''));
  39 |   }, { timeout: 10000 });
  40 | }
  41 | 
  42 | export async function openRegisterModalFromLogin(page: Page) {
  43 |   const signUpLink = page.getByRole('button', { name: /Sign up free|Create Account|Register/i }).first();
  44 |   await expect(signUpLink).toBeVisible({ timeout: 5000 });
  45 |   await signUpLink.click();
  46 |   const createAccountHeading = page.getByRole('heading', { name: /Create Account|Register|Join/i }).first();
  47 |   await expect(createAccountHeading).toBeVisible({ timeout: 5000 });
  48 | }
  49 | 
  50 | export async function registerUser(page: Page, email: string, firstName: string, lastName: string, password: string = TEST_PASSWORD) {
  51 |   await page.getByPlaceholder('Enter your email').fill(email);
  52 |   await page.getByPlaceholder('Enter your first name').fill(firstName);
  53 |   await page.getByPlaceholder('Enter your last name').fill(lastName);
  54 |   await page.getByPlaceholder('Create a strong password').fill(password);
  55 |   await page.getByPlaceholder('Confirm your password').fill(password);
  56 |   // Terms checkbox
  57 |   await page.locator('input[type="checkbox"]').first().check();
  58 |   await page.locator('button[type="submit"]').first().click();
  59 | }
  60 | 
  61 | export async function loginUser(page: Page, email: string, password: string = TEST_PASSWORD) {
  62 |   await openLoginModal(page);
  63 |   await page.getByPlaceholder('Enter your email').fill(email);
  64 |   await page.getByPlaceholder('Enter your password').fill(password);
  65 |   // Use the modal's submit button specifically (not the header login button)
  66 |   await page.locator('button[type="submit"]').first().click();
  67 |   // Wait for login to complete - give React time to process state changes
  68 |   await page.waitForTimeout(2000);
  69 | }
  70 | 
  71 | export async function assertNoHorizontalOverflow(page: Page) {
  72 |   const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
  73 |   const windowWidth = await page.evaluate(() => window.innerWidth);
  74 |   expect(bodyWidth).toBeLessThanOrEqual(windowWidth + 100);
  75 | }
  76 | 
  77 | export async function findHeaderElement(page: Page) {
  78 |   // The header might be a div, nav, or header element - try multiple selectors
  79 |   const candidates = [
  80 |     page.locator('header'),
  81 |     page.locator('[class*="header"]'),
  82 |     page.locator('[class*="Header"]'),
  83 |     page.locator('nav'),
  84 |   ];
  85 |   for (const candidate of candidates) {
  86 |     if (await candidate.count() > 0) {
  87 |       return candidate.first();
  88 |     }
  89 |   }
  90 |   return page.locator('body').first();
  91 | }
  92 | 
```