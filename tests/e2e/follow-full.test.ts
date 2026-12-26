import { test, expect } from '@playwright/test';

const SELLER_ID = '6';
const SELLER_URL = `/seller/${SELLER_ID}`;

async function registerAndLoginViaAPI(page: any, email: string) {
  const regRes = await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
    data: {
      first_name: 'Follower',
      last_name: 'Test',
      email,
      password: 'TestPass123!',
      password_confirmation: 'TestPass123!',
    },
  });
  const regData = await regRes.json();
  const otp = regData?.otp;
  if (otp) {
    await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', { data: { email, otp } });
  }

  const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
    data: { login: email, password: 'TestPass123!' },
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  const user = loginData.user;

  await page.goto('http://localhost:3000/');
  await page.waitForTimeout(1000);

  await page.evaluate(({ t, u }: { t: string; u: any }) => {
    localStorage.setItem('authToken', t);
    localStorage.setItem(
      'user-auth-storage',
      JSON.stringify({
        state: { user: u, isAuthenticated: true, hasHydrated: true },
        version: 0,
      }),
    );
  }, { t: token, u: user });

  await page.goto(SELLER_URL);
  return { token, user };
}

async function uiCount(page: any): Promise<number> {
  const el = page.locator('text=/\\d+ followers?/i').first();
  await el.waitFor({ state: 'visible', timeout: 90000 });
  const text = (await el.textContent()) || '';
  return parseInt(text.match(/\d+/)?.[0] || '0', 10);
}

async function expectCount(page: any, expected: number) {
  await expect
    .poll(async () => uiCount(page), { timeout: 90000, intervals: [1000, 2000, 3000, 5000] })
    .toBe(expected);
}

async function getStats(page: any, token: string, attempts = 4) {
  let lastErr: any;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await page.request.get(`http://127.0.0.1:8000/api/users/${SELLER_ID}/stats`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 30000,
      });
      if (res.ok()) return res.json();
      lastErr = new Error(`stats ${res.status()}`);
    } catch (e: any) {
      lastErr = e;
    }
    await page.waitForTimeout(1500);
  }
  throw lastErr;
}

test('complete follow persistence test', async ({ page }) => {
  test.setTimeout(240000);
  const email = `e2e.finaltest.${Date.now()}@example.com`;
  const { token } = await registerAndLoginViaAPI(page, email);

  const initialStats = await getStats(page, token);
  console.log(`API stats:`, JSON.stringify(initialStats));
  expect(initialStats.is_following).toBe(false);
  await expectCount(page, initialStats.followers_count);
  const initialCount = initialStats.followers_count;
  console.log(`Initial follower count: ${initialCount}`);

  const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
  const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();
  await expect(followBtn).toBeVisible({ timeout: 90000 });

  await followBtn.click();
  await expect(followingBtn).toBeVisible({ timeout: 20000 });
  console.log('Button changed to Following');

  const stats2 = await getStats(page, token);
  console.log(`API stats after follow:`, JSON.stringify(stats2));
  expect(stats2.is_following).toBe(true);
  expect(stats2.followers_count).toBe(initialCount + 1);
  await expectCount(page, stats2.followers_count);

  console.log('Refreshing page...');
  await page.reload();
  await expect(followingBtn).toBeVisible({ timeout: 90000 });
  console.log('Button still shows Following after refresh');

  const stats3 = await getStats(page, token);
  expect(stats3.is_following).toBe(true);
  expect(stats3.followers_count).toBe(stats2.followers_count);
  await expectCount(page, stats3.followers_count);
  console.log(`Count after refresh: ${stats3.followers_count}`);

  console.log('Unfollowing...');
  await followingBtn.click();
  await expect(followBtn).toBeVisible({ timeout: 20000 });
  console.log('Button changed back to Follow');

  const stats4 = await getStats(page, token);
  expect(stats4.is_following).toBe(false);
  expect(stats4.followers_count).toBe(stats3.followers_count - 1);
  await expectCount(page, stats4.followers_count);
  console.log(`Count after unfollow: ${stats4.followers_count}`);

  console.log('Refreshing again...');
  await page.reload();
  await expect(followBtn).toBeVisible({ timeout: 90000 });
  console.log('Button shows Follow after second refresh');

  const stats5 = await getStats(page, token);
  expect(stats5.is_following).toBe(false);
  expect(stats5.followers_count).toBe(stats4.followers_count);
  await expectCount(page, stats5.followers_count);
  console.log(`Count after second refresh: ${stats5.followers_count}`);

  console.log('ALL CHECKS PASSED!', {
    initialCount,
    followedTo: stats2.followers_count,
    afterRefresh: stats3.followers_count,
    unfollowedTo: stats4.followers_count,
    final: stats5.followers_count,
  });
});