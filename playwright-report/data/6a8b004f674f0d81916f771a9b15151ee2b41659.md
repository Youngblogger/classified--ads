# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: follow-full.test.ts >> complete follow persistence test
- Location: tests\e2e\follow-full.test.ts:78:1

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
  3   | const SELLER_ID = '6';
  4   | const SELLER_URL = `/seller/${SELLER_ID}`;
  5   | 
  6   | async function registerAndLoginViaAPI(page: any, email: string) {
  7   |   const regRes = await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
  8   |     data: {
  9   |       first_name: 'Follower',
  10  |       last_name: 'Test',
  11  |       email,
  12  |       password: 'TestPass123!',
  13  |       password_confirmation: 'TestPass123!',
  14  |     },
  15  |   });
  16  |   const regData = await regRes.json();
  17  |   const otp = regData?.otp;
  18  |   if (otp) {
  19  |     await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', { data: { email, otp } });
  20  |   }
  21  | 
  22  |   const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
  23  |     data: { login: email, password: 'TestPass123!' },
  24  |   });
  25  |   const loginData = await loginRes.json();
  26  |   const token = loginData.token;
  27  |   const user = loginData.user;
  28  | 
  29  |   await page.goto('http://localhost:3000/');
  30  |   await page.waitForTimeout(1000);
  31  | 
  32  |   await page.evaluate(({ t, u }: { t: string; u: any }) => {
  33  |     localStorage.setItem('authToken', t);
  34  |     localStorage.setItem(
  35  |       'user-auth-storage',
  36  |       JSON.stringify({
  37  |         state: { user: u, isAuthenticated: true, hasHydrated: true },
  38  |         version: 0,
  39  |       }),
  40  |     );
  41  |   }, { t: token, u: user });
  42  | 
> 43  |   await page.goto(SELLER_URL);
      |              ^ TimeoutError: page.goto: Timeout 30000ms exceeded.
  44  |   return { token, user };
  45  | }
  46  | 
  47  | async function uiCount(page: any): Promise<number> {
  48  |   const el = page.locator('text=/\\d+ followers?/i').first();
  49  |   await el.waitFor({ state: 'visible', timeout: 90000 });
  50  |   const text = (await el.textContent()) || '';
  51  |   return parseInt(text.match(/\d+/)?.[0] || '0', 10);
  52  | }
  53  | 
  54  | async function expectCount(page: any, expected: number) {
  55  |   await expect
  56  |     .poll(async () => uiCount(page), { timeout: 90000, intervals: [1000, 2000, 3000, 5000] })
  57  |     .toBe(expected);
  58  | }
  59  | 
  60  | async function getStats(page: any, token: string, attempts = 4) {
  61  |   let lastErr: any;
  62  |   for (let i = 0; i < attempts; i++) {
  63  |     try {
  64  |       const res = await page.request.get(`http://127.0.0.1:8000/api/users/${SELLER_ID}/stats`, {
  65  |         headers: { Authorization: `Bearer ${token}` },
  66  |         timeout: 30000,
  67  |       });
  68  |       if (res.ok()) return res.json();
  69  |       lastErr = new Error(`stats ${res.status()}`);
  70  |     } catch (e: any) {
  71  |       lastErr = e;
  72  |     }
  73  |     await page.waitForTimeout(1500);
  74  |   }
  75  |   throw lastErr;
  76  | }
  77  | 
  78  | test('complete follow persistence test', async ({ page }) => {
  79  |   test.setTimeout(240000);
  80  |   const email = `e2e.finaltest.${Date.now()}@example.com`;
  81  |   const { token } = await registerAndLoginViaAPI(page, email);
  82  | 
  83  |   const initialStats = await getStats(page, token);
  84  |   console.log(`API stats:`, JSON.stringify(initialStats));
  85  |   expect(initialStats.is_following).toBe(false);
  86  |   await expectCount(page, initialStats.followers_count);
  87  |   const initialCount = initialStats.followers_count;
  88  |   console.log(`Initial follower count: ${initialCount}`);
  89  | 
  90  |   const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
  91  |   const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();
  92  |   await expect(followBtn).toBeVisible({ timeout: 90000 });
  93  | 
  94  |   await followBtn.click();
  95  |   await expect(followingBtn).toBeVisible({ timeout: 20000 });
  96  |   console.log('Button changed to Following');
  97  | 
  98  |   const stats2 = await getStats(page, token);
  99  |   console.log(`API stats after follow:`, JSON.stringify(stats2));
  100 |   expect(stats2.is_following).toBe(true);
  101 |   expect(stats2.followers_count).toBe(initialCount + 1);
  102 |   await expectCount(page, stats2.followers_count);
  103 | 
  104 |   console.log('Refreshing page...');
  105 |   await page.reload();
  106 |   await expect(followingBtn).toBeVisible({ timeout: 90000 });
  107 |   console.log('Button still shows Following after refresh');
  108 | 
  109 |   const stats3 = await getStats(page, token);
  110 |   expect(stats3.is_following).toBe(true);
  111 |   expect(stats3.followers_count).toBe(stats2.followers_count);
  112 |   await expectCount(page, stats3.followers_count);
  113 |   console.log(`Count after refresh: ${stats3.followers_count}`);
  114 | 
  115 |   console.log('Unfollowing...');
  116 |   await followingBtn.click();
  117 |   await expect(followBtn).toBeVisible({ timeout: 20000 });
  118 |   console.log('Button changed back to Follow');
  119 | 
  120 |   const stats4 = await getStats(page, token);
  121 |   expect(stats4.is_following).toBe(false);
  122 |   expect(stats4.followers_count).toBe(stats3.followers_count - 1);
  123 |   await expectCount(page, stats4.followers_count);
  124 |   console.log(`Count after unfollow: ${stats4.followers_count}`);
  125 | 
  126 |   console.log('Refreshing again...');
  127 |   await page.reload();
  128 |   await expect(followBtn).toBeVisible({ timeout: 90000 });
  129 |   console.log('Button shows Follow after second refresh');
  130 | 
  131 |   const stats5 = await getStats(page, token);
  132 |   expect(stats5.is_following).toBe(false);
  133 |   expect(stats5.followers_count).toBe(stats4.followers_count);
  134 |   await expectCount(page, stats5.followers_count);
  135 |   console.log(`Count after second refresh: ${stats5.followers_count}`);
  136 | 
  137 |   console.log('ALL CHECKS PASSED!', {
  138 |     initialCount,
  139 |     followedTo: stats2.followers_count,
  140 |     afterRefresh: stats3.followers_count,
  141 |     unfollowedTo: stats4.followers_count,
  142 |     final: stats5.followers_count,
  143 |   });
```