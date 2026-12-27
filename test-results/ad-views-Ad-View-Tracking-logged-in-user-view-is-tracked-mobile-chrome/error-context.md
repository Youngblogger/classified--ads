# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ad-views.test.ts >> Ad View Tracking >> logged-in user view is tracked
- Location: tests\e2e\ad-views.test.ts:66:3

# Error details

```
TimeoutError: apiRequestContext.post: Timeout 15000ms exceeded.
Call log:
  - → POST http://127.0.0.1:8000/api/auth/register-otp
    - user-agent: Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.8219.4 Mobile Safari/537.36
    - accept: */*
    - accept-encoding: gzip,deflate,br
    - content-type: application/json
    - content-length: 152

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | import { waitForPageLoad, assertNoHorizontalOverflow, loginUser } from './helpers';
  3   | 
  4   | // Known ad ID that exists in the database
  5   | const TEST_AD_ID = '18913';
  6   | const TEST_AD_SLUG = 'canon-eos-80d-dslr-1782066125408';
  7   | const TEST_AD_URL = `/ad/${TEST_AD_SLUG}`;
  8   | 
  9   | async function getRecordViewResponse(suffix: string) {
  10  |   const visitorId = `guest-e2e-${Date.now()}-${suffix}`;
  11  |   const res = await fetch(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
  12  |     method: 'POST',
  13  |     headers: {
  14  |       'Content-Type': 'application/json',
  15  |       'X-Visitor-Id': visitorId,
  16  |     },
  17  |   });
  18  |   return { status: res.status, data: await res.json(), visitorId };
  19  | }
  20  | 
  21  | test.describe('Ad View Tracking', () => {
  22  |   test('guest view is counted once within 24-hour window', async ({ page }) => {
  23  |     const visitorId = `guest-e2e-${Date.now()}-dup`;
  24  |     // First view should be counted
  25  |     const firstRes = await fetch(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
  26  |       method: 'POST',
  27  |       headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': visitorId },
  28  |     });
  29  |     const first = await firstRes.json();
  30  |     expect(firstRes.status).toBe(200);
  31  |     expect(first.success).toBe(true);
  32  |     expect(first.counted).toBe(true);
  33  | 
  34  |     // Duplicate view within 24h should be ignored (same visitor)
  35  |     const dupRes = await fetch(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
  36  |       method: 'POST',
  37  |       headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': visitorId },
  38  |     });
  39  |     const duplicate = await dupRes.json();
  40  |     expect(dupRes.status).toBe(200);
  41  |     expect(duplicate.counted).toBe(false);
  42  |     expect(duplicate.message).toBe('Duplicate view ignored');
  43  | 
  44  |     // Navigate to ad page as guest
  45  |     await page.goto(TEST_AD_URL);
  46  |     await waitForPageLoad(page);
  47  | 
  48  |     // Page should render without error
  49  |     await expect(page.locator('body')).toBeVisible();
  50  |     await assertNoHorizontalOverflow(page);
  51  |   });
  52  | 
  53  |   test('different visitor generates independent view', async ({ page }) => {
  54  |     const ts = Date.now();
  55  |     const view1 = await getRecordViewResponse(`${ts}-a`);
  56  |     expect(view1.data.counted).toBe(true);
  57  | 
  58  |     const view2 = await getRecordViewResponse(`${ts}-b`);
  59  |     expect(view2.data.counted).toBe(true);
  60  | 
  61  |     await page.goto(TEST_AD_URL);
  62  |     await waitForPageLoad(page);
  63  |     await assertNoHorizontalOverflow(page);
  64  |   });
  65  | 
  66  |   test('logged-in user view is tracked', async ({ page }) => {
  67  |     const email = `e2e.adview.${Date.now()}@example.com`;
  68  | 
  69  |     // Register and verify via API
> 70  |     await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
      |                        ^ TimeoutError: apiRequestContext.post: Timeout 15000ms exceeded.
  71  |       data: {
  72  |         first_name: 'Ad',
  73  |         last_name: 'Viewer',
  74  |         email,
  75  |         password: 'TestPass123!',
  76  |         password_confirmation: 'TestPass123!',
  77  |       },
  78  |     });
  79  |     const regData = await (await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
  80  |       data: {
  81  |         first_name: 'Ad',
  82  |         last_name: 'Viewer',
  83  |         email,
  84  |         password: 'TestPass123!',
  85  |         password_confirmation: 'TestPass123!',
  86  |       },
  87  |     })).json();
  88  |     const otp = regData?.otp;
  89  |     if (otp) {
  90  |       await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', {
  91  |         data: { email, otp },
  92  |       });
  93  |     }
  94  | 
  95  |     // Login to get token
  96  |     const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
  97  |       data: { login: email, password: 'TestPass123!' },
  98  |     });
  99  |     const loginData = await loginRes.json();
  100 |     const token = loginData.token;
  101 | 
  102 |     // Record view as authenticated user (no visitor_id needed)
  103 |     const viewRes = await page.request.post(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
  104 |       headers: { Authorization: `Bearer ${token}` },
  105 |     });
  106 |     const viewData = await viewRes.json();
  107 |     expect(viewRes.ok()).toBe(true);
  108 |     expect(viewData.success).toBe(true);
  109 | 
  110 |     // Navigate to ad page while logged in
  111 |     await loginUser(page, email);
  112 |     await page.goto(TEST_AD_URL);
  113 |     await waitForPageLoad(page);
  114 | 
  115 |     await expect(page.locator('body')).toBeVisible();
  116 |     await assertNoHorizontalOverflow(page);
  117 |   });
  118 | 
  119 |   test('displayed view count on ad page', async ({ page }) => {
  120 |     await page.goto(TEST_AD_URL);
  121 |     await waitForPageLoad(page);
  122 | 
  123 |     await expect(page.locator('body')).toBeVisible();
  124 | 
  125 |     // Check if view count is displayed somewhere on the page
  126 |     const viewCountEl = page.locator('text=/\\d+ views?/i').first();
  127 |     if (await viewCountEl.isVisible({ timeout: 5000 })) {
  128 |       const viewText = await viewCountEl.textContent();
  129 |       const views = parseInt(viewText?.match(/\\d+/)?.[0] || '0', 10);
  130 |       expect(views).toBeGreaterThanOrEqual(0);
  131 |     }
  132 | 
  133 |     await assertNoHorizontalOverflow(page);
  134 |   });
  135 | });
  136 | 
```