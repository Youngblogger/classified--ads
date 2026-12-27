# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.test.ts >> Authentication — Registration >> registration modal shows first name and last name fields
- Location: tests\e2e\auth.test.ts:14:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: /Login/i }).first()
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('button', { name: /Login/i }).first() with timeout 5000ms
  - waiting for getByRole('button', { name: /Login/i }).first()

```

```yaml
- banner:
  - link "iList":
    - /url: /
    - img "iList"
  - button "📍 all nigeria"
  - button "Open search": Search phones, cars, properties...
- button
- textbox "Search phones, cars, properties..."
- paragraph: Trending
- button "iPhone 16"
- button "Toyota Camry"
- button "Laptop"
- button "Generator"
- button "Land for Sale"
- button "Air conditioner"
- button "Samsung Galaxy"
- button "House for rent"
- text: Categories
- button
- main:
  - heading "Find Anything, Sell Everything" [level=1]
  - paragraph: Nigeria's trusted marketplace
  - link "Browse Ads":
    - /url: /ads
  - link "Post Free Ad":
    - /url: /post-ad
  - heading "Recommended for you" [level=2]
  - paragraph: Discover popular listings picked for you.
  - link "View all":
    - /url: /ads
  - button "Previous"
  - button "Next"
  - img
  - heading "Fresh Listings" [level=2]
  - paragraph: Latest ads from our community
- contentinfo:
  - heading "Company" [level=3]
  - list:
    - listitem:
      - link "About Us":
        - /url: /about
    - listitem:
      - link "Careers":
        - /url: /careers
    - listitem:
      - link "Blog":
        - /url: /blog
    - listitem:
      - link "Press":
        - /url: /press
  - heading "Categories" [level=3]
  - list
  - heading "Support" [level=3]
  - list:
    - listitem:
      - link "Help Center":
        - /url: /help
    - listitem:
      - link "Safety Tips":
        - /url: /safety-tips
    - listitem:
      - link "Contact Us":
        - /url: /contact
    - listitem:
      - link "Report Abuse":
        - /url: /report-abuse
  - heading "Services" [level=3]
  - list:
    - listitem:
      - link "Post Ad":
        - /url: /post-ad
    - listitem:
      - link "Promote Ad":
        - /url: /promote-ad
    - listitem:
      - link "Premium Plans":
        - /url: /premium-plans
    - listitem:
      - link "Business Accounts":
        - /url: /business-accounts
  - heading "Locations" [level=3]
  - list:
    - listitem:
      - link "Lagos":
        - /url: /ads?location=lagos
    - listitem:
      - link "Abuja":
        - /url: /ads?location=abuja
    - listitem:
      - link "Ibadan":
        - /url: /ads?location=ibadan
    - listitem:
      - link "Port Harcourt":
        - /url: /ads?location=port-harcourt
    - listitem:
      - link "Kano":
        - /url: /ads?location=kano
  - heading "Popular Searches" [level=3]
  - link "Used Cars Lagos":
    - /url: /ads?q=Used%20Cars%20Lagos
  - link "iPhones Abuja":
    - /url: /ads?q=iPhones%20Abuja
  - link "Houses for Rent":
    - /url: /ads?q=Houses%20for%20Rent
  - link "Used Laptops":
    - /url: /ads?q=Used%20Laptops
  - link "Fashion Clothing":
    - /url: /ads?q=Fashion%20Clothing
  - link "Jobs in Lagos":
    - /url: /ads?q=Jobs%20in%20Lagos
  - link "Real Estate":
    - /url: /ads?q=Real%20Estate
  - link "Motorcycles":
    - /url: /ads?q=Motorcycles
  - link "Privacy Policy":
    - /url: /privacy-policy
  - text: "|"
  - link "Terms of Service":
    - /url: /terms-of-service
  - text: "|"
  - link "Cookie Policy":
    - /url: /cookie-policy
  - link "Facebook":
    - /url: https://facebook.com/ilist
    - img
  - link "Instagram":
    - /url: https://instagram.com/ilist
    - img
  - link "X":
    - /url: https://twitter.com/ilist
    - img
  - text: © 2026 iList. All rights reserved.
- navigation:
  - button "Home"
  - button "Saved"
  - button "SELL"
  - button "Message"
  - button "Account"
- alert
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
  21 |   await page.goto('/');
  22 |   await waitForPageLoad(page);
  23 | 
  24 |   // Wait until the login button is available (auth state resolved)
  25 |   await page.waitForFunction(() => {
  26 |     const btns = Array.from(document.querySelectorAll('button'));
  27 |     return btns.some(b => /Login/i.test(b.textContent || ''));
  28 |   }, { timeout: 15000 });
  29 | 
  30 |   const loginBtn = page.getByRole('button', { name: /Login/i }).first();
> 31 |   await expect(loginBtn).toBeVisible({ timeout: 5000 });
     |                          ^ Error: expect(locator).toBeVisible() failed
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