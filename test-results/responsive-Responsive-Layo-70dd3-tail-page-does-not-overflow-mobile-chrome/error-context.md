# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive.test.ts >> Responsive Layout — Mobile >> mobile ad detail page does not overflow
- Location: tests\e2e\responsive.test.ts:81:3

# Error details

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/ad/canon-eos-80d-dslr-1782066125408
Call log:
  - navigating to "http://localhost:3000/ad/canon-eos-80d-dslr-1782066125408", waiting until "load"

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | import { findHeaderElement, assertNoHorizontalOverflow, waitForPageLoad } from './helpers';
  3   | 
  4   | const TEST_AD_SLUG = 'canon-eos-80d-dslr-1782066125408';
  5   | 
  6   | test.describe('Responsive Layout — Desktop', () => {
  7   |   test('desktop viewport renders without horizontal overflow', async ({ page }) => {
  8   |     await page.setViewportSize({ width: 1280, height: 800 });
  9   |     await page.goto('/');
  10  |     await waitForPageLoad(page);
  11  | 
  12  |     await assertNoHorizontalOverflow(page);
  13  | 
  14  |     // Page should render without errors
  15  |     await expect(page.locator('body')).toBeVisible();
  16  |   });
  17  | 
  18  |   test('desktop header renders without overflow', async ({ page }) => {
  19  |     await page.setViewportSize({ width: 1024, height: 768 });
  20  |     await page.goto('/');
  21  |     await waitForPageLoad(page);
  22  | 
  23  |     await assertNoHorizontalOverflow(page);
  24  | 
  25  |     // Body should render
  26  |     await expect(page.locator('body')).toBeVisible();
  27  |   });
  28  | 
  29  |   test('desktop ad detail page layout', async ({ page }) => {
  30  |     await page.setViewportSize({ width: 1280, height: 800 });
  31  |     await page.goto(TEST_AD_SLUG ? `/ad/${TEST_AD_SLUG}` : '/ad/canon-eos-80d-dslr-1782066125408');
  32  |     await waitForPageLoad(page);
  33  | 
  34  |     await assertNoHorizontalOverflow(page);
  35  | 
  36  |     // Page should render without errors
  37  |     await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  38  |   });
  39  | 
  40  |   test('desktop seller profile page layout', async ({ page }) => {
  41  |     await page.setViewportSize({ width: 1280, height: 800 });
  42  |     await page.goto('/seller/6');
  43  |     await waitForPageLoad(page);
  44  | 
  45  |     await assertNoHorizontalOverflow(page);
  46  | 
  47  |     // Page should render without errors
  48  |     await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  49  |   });
  50  | });
  51  | 
  52  | test.describe('Responsive Layout — Mobile', () => {
  53  |   test('mobile viewport renders without horizontal overflow', async ({ page }) => {
  54  |     await page.setViewportSize({ width: 375, height: 667 });
  55  |     await page.goto('/');
  56  |     await waitForPageLoad(page);
  57  | 
  58  |     await assertNoHorizontalOverflow(page);
  59  | 
  60  |     // Page should render without errors
  61  |     await expect(page.locator('body')).toBeVisible();
  62  |   });
  63  | 
  64  |   test('mobile header menu is accessible', async ({ page }) => {
  65  |     await page.setViewportSize({ width: 375, height: 667 });
  66  |     await page.goto('/');
  67  |     await waitForPageLoad(page);
  68  | 
  69  |     await assertNoHorizontalOverflow(page);
  70  | 
  71  |     // Look for mobile menu button (hamburger)
  72  |     const menuBtn = page.getByRole('button', { name: /menu|open/i }).first();
  73  |     if (await menuBtn.isVisible({ timeout: 5000 })) {
  74  |       await menuBtn.click();
  75  |       // Mobile menu may or may not open - just verify no crash
  76  |     } else {
  77  |       test.skip(true, 'Mobile menu button not found');
  78  |     }
  79  |   });
  80  | 
  81  |   test('mobile ad detail page does not overflow', async ({ page }) => {
  82  |     await page.setViewportSize({ width: 375, height: 667 });
> 83  |     await page.goto('/ad/canon-eos-80d-dslr-1782066125408');
      |                ^ Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/ad/canon-eos-80d-dslr-1782066125408
  84  |     await waitForPageLoad(page);
  85  | 
  86  |     await assertNoHorizontalOverflow(page);
  87  | 
  88  |     await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  89  |   });
  90  | 
  91  |   test('mobile seller profile page does not overflow', async ({ page }) => {
  92  |     await page.setViewportSize({ width: 375, height: 667 });
  93  |     await page.goto('/seller/6');
  94  |     await waitForPageLoad(page);
  95  | 
  96  |     await assertNoHorizontalOverflow(page);
  97  | 
  98  |     await expect(page.locator('body')).toBeVisible({ timeout: 5000 });
  99  |   });
  100 | });
  101 | 
  102 | test.describe('Name Display Consistency', () => {
  103 |   test('header does not display raw email usernames', async ({ page }) => {
  104 |     await page.setViewportSize({ width: 1280, height: 800 });
  105 |     await page.goto('/');
  106 |     await waitForPageLoad(page);
  107 | 
  108 |     await assertNoHorizontalOverflow(page);
  109 | 
  110 |     // Check that no email-style usernames (e.g., "uthmanabdulwahab") are shown in header
  111 |     const header = await findHeaderElement(page);
  112 |     const textContent = await header.textContent();
  113 | 
  114 |     if (textContent) {
  115 |       const rawUsernamePattern = /^[a-z]+[a-z]+$/; // e.g., "uthmanabdulwahab"
  116 |       const words = textContent.split(/\s+/);
  117 |       const suspicious = words.filter(w => rawUsernamePattern.test(w) && w.length > 10);
  118 |       expect(suspicious.length).toBe(0);
  119 |     }
  120 |   });
  121 | });
  122 | 
```