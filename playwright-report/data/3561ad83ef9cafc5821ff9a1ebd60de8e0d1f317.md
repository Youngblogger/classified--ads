# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: follow.test.ts >> Follow System — Persistence >> follow a seller, refresh preserves Following and follower count
- Location: tests\e2e\follow.test.ts:82:3

# Error details

```
TimeoutError: page.goto: Timeout 30000ms exceeded.
Call log:
  - navigating to "http://localhost:3000/seller/6", waiting until "load"

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | // A known seller ID that exists in the database.
  4   | // Tests use this seller for follow/unfollow actions.
  5   | const SELLER_ID = '6';
  6   | const SELLER_URL = `/seller/${SELLER_ID}`;
  7   | const API = 'http://127.0.0.1:8000/api';
  8   | 
  9   | async function persistAuth(page: any, token: string, user: any) {
  10  |   await page.goto('http://localhost:3000/');
  11  |   await page.waitForTimeout(800);
  12  |   await page.evaluate(({ t, u }: { t: string; u: any }) => {
  13  |     localStorage.setItem('authToken', t);
  14  |     localStorage.setItem(
  15  |       'user-auth-storage',
  16  |       JSON.stringify({ state: { user: u, isAuthenticated: true, hasHydrated: true }, version: 0 }),
  17  |     );
  18  |   }, { t: token, u: user });
  19  | }
  20  | 
  21  | async function registerAndLoginViaAPI(page: any, email: string, password = 'TestPass123!') {
  22  |   const regRes = await page.request.post(`${API}/auth/register-otp`, {
  23  |     data: {
  24  |       first_name: 'Follower',
  25  |       last_name: 'Test',
  26  |       email,
  27  |       password,
  28  |       password_confirmation: password,
  29  |     },
  30  |   });
  31  |   const regData = await regRes.json();
  32  |   if (regData?.otp) {
  33  |     await page.request.post(`${API}/auth/verify-otp`, { data: { email, otp: regData.otp } });
  34  |   }
  35  |   const loginRes = await page.request.post(`${API}/auth/login`, {
  36  |     data: { login: email, password },
  37  |   });
  38  |   const loginData = await loginRes.json();
  39  |   await persistAuth(page, loginData.token, loginData.user);
  40  |   return { token: loginData.token as string, user: loginData.user };
  41  | }
  42  | 
  43  | async function goToSeller(page: any) {
> 44  |   await page.goto(SELLER_URL);
      |              ^ TimeoutError: page.goto: Timeout 30000ms exceeded.
  45  |   const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
  46  |   const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();
  47  |   await expect(followBtn.or(followingBtn)).toBeVisible({ timeout: 120000 });
  48  | }
  49  | 
  50  | async function uiCount(page: any): Promise<number> {
  51  |   const el = page.locator('text=/\\d+ followers?/i').first();
  52  |   await el.waitFor({ state: 'visible', timeout: 120000 });
  53  |   const text = (await el.textContent()) || '';
  54  |   return parseInt(text.match(/\d+/)?.[0] || '0', 10);
  55  | }
  56  | 
  57  | async function expectCount(page: any, expected: number) {
  58  |   await expect
  59  |     .poll(async () => uiCount(page), { timeout: 120000, intervals: [1000, 2000, 3000, 5000] })
  60  |     .toBe(expected);
  61  | }
  62  | 
  63  | async function getStats(page: any, token: string) {
  64  |   let lastErr: any;
  65  |   for (let i = 0; i < 4; i++) {
  66  |     try {
  67  |       const res = await page.request.get(`${API}/users/${SELLER_ID}/stats`, {
  68  |         headers: { Authorization: `Bearer ${token}` },
  69  |         timeout: 30000,
  70  |       });
  71  |       if (res.ok()) return res.json();
  72  |       lastErr = new Error(`stats ${res.status()}`);
  73  |     } catch (e: any) {
  74  |       lastErr = e;
  75  |     }
  76  |     await page.waitForTimeout(1500);
  77  |   }
  78  |   throw lastErr;
  79  | }
  80  | 
  81  | test.describe('Follow System — Persistence', () => {
  82  |   test('follow a seller, refresh preserves Following and follower count', async ({ page }) => {
  83  |     test.setTimeout(300000);
  84  |     const email = `e2e.follow.persist.${Date.now()}@example.com`;
  85  |     const { token } = await registerAndLoginViaAPI(page, email);
  86  | 
  87  |     await goToSeller(page);
  88  | 
  89  |     const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
  90  |     const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();
  91  | 
  92  |     const initialStats = await getStats(page, token);
  93  |     expect(initialStats.is_following).toBe(false);
  94  |     await expectCount(page, initialStats.followers_count);
  95  |     console.log(`Initial follower count: ${initialStats.followers_count}`);
  96  | 
  97  |     await followBtn.click();
  98  |     await expect(followingBtn).toBeVisible({ timeout: 60000 });
  99  |     console.log('Button changed to Following');
  100 | 
  101 |     const stats2 = await getStats(page, token);
  102 |     expect(stats2.is_following).toBe(true);
  103 |     expect(stats2.followers_count).toBe(initialStats.followers_count + 1);
  104 |     await expectCount(page, stats2.followers_count);
  105 | 
  106 |     await page.reload();
  107 |     await expect(followingBtn).toBeVisible({ timeout: 120000 });
  108 |     console.log('Button still shows Following after refresh');
  109 | 
  110 |     const stats3 = await getStats(page, token);
  111 |     expect(stats3.is_following).toBe(true);
  112 |     expect(stats3.followers_count).toBe(stats2.followers_count);
  113 |     await expectCount(page, stats3.followers_count);
  114 |     console.log(`Count after refresh: ${stats3.followers_count}`);
  115 | 
  116 |     await followingBtn.click();
  117 |     await expect(followBtn).toBeVisible({ timeout: 60000 });
  118 | 
  119 |     const stats4 = await getStats(page, token);
  120 |     expect(stats4.is_following).toBe(false);
  121 |     expect(stats4.followers_count).toBe(stats3.followers_count - 1);
  122 |     await expectCount(page, stats4.followers_count);
  123 |     console.log(`Count after unfollow: ${stats4.followers_count}`);
  124 | 
  125 |     await page.reload();
  126 |     await expect(followBtn).toBeVisible({ timeout: 120000 });
  127 |     console.log('Button shows Follow after second refresh');
  128 | 
  129 |     const stats5 = await getStats(page, token);
  130 |     expect(stats5.is_following).toBe(false);
  131 |     expect(stats5.followers_count).toBe(stats4.followers_count);
  132 |     await expectCount(page, stats5.followers_count);
  133 |     console.log(`Count after second refresh: ${stats5.followers_count}`);
  134 | 
  135 |     console.log('PERSISTENCE CHECKS PASSED!');
  136 |   });
  137 | 
  138 |   test('another logged-in account sees independent follow state', async ({ page }) => {
  139 |     test.setTimeout(300000);
  140 |     const email1 = `e2e.follow.acc1.${Date.now()}@example.com`;
  141 |     const email2 = `e2e.follow.acc2.${Date.now()}@example.com`;
  142 | 
  143 |     const acc1 = await registerAndLoginViaAPI(page, email1);
  144 |     await goToSeller(page);
```