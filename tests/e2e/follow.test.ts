import { test, expect } from '@playwright/test';

// A known seller ID that exists in the database.
// Tests use this seller for follow/unfollow actions.
const SELLER_ID = '6';
const SELLER_URL = `/seller/${SELLER_ID}`;
const API = 'http://127.0.0.1:8000/api';

async function persistAuth(page: any, token: string, user: any) {
  await page.goto('http://localhost:3000/');
  await page.waitForTimeout(800);
  await page.evaluate(({ t, u }: { t: string; u: any }) => {
    localStorage.setItem('authToken', t);
    localStorage.setItem(
      'user-auth-storage',
      JSON.stringify({ state: { user: u, isAuthenticated: true, hasHydrated: true }, version: 0 }),
    );
  }, { t: token, u: user });
}

async function registerAndLoginViaAPI(page: any, email: string, password = 'TestPass123!') {
  const regRes = await page.request.post(`${API}/auth/register-otp`, {
    data: {
      first_name: 'Follower',
      last_name: 'Test',
      email,
      password,
      password_confirmation: password,
    },
  });
  const regData = await regRes.json();
  if (regData?.otp) {
    await page.request.post(`${API}/auth/verify-otp`, { data: { email, otp: regData.otp } });
  }
  const loginRes = await page.request.post(`${API}/auth/login`, {
    data: { login: email, password },
  });
  const loginData = await loginRes.json();
  await persistAuth(page, loginData.token, loginData.user);
  return { token: loginData.token as string, user: loginData.user };
}

async function goToSeller(page: any) {
  await page.goto(SELLER_URL);
  const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
  const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();
  await expect(followBtn.or(followingBtn)).toBeVisible({ timeout: 120000 });
}

async function uiCount(page: any): Promise<number> {
  const el = page.locator('text=/\\d+ followers?/i').first();
  await el.waitFor({ state: 'visible', timeout: 120000 });
  const text = (await el.textContent()) || '';
  return parseInt(text.match(/\d+/)?.[0] || '0', 10);
}

async function expectCount(page: any, expected: number) {
  await expect
    .poll(async () => uiCount(page), { timeout: 120000, intervals: [1000, 2000, 3000, 5000] })
    .toBe(expected);
}

async function getStats(page: any, token: string) {
  let lastErr: any;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await page.request.get(`${API}/users/${SELLER_ID}/stats`, {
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

test.describe('Follow System — Persistence', () => {
  test('follow a seller, refresh preserves Following and follower count', async ({ page }) => {
    test.setTimeout(300000);
    const email = `e2e.follow.persist.${Date.now()}@example.com`;
    const { token } = await registerAndLoginViaAPI(page, email);

    await goToSeller(page);

    const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
    const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();

    const initialStats = await getStats(page, token);
    expect(initialStats.is_following).toBe(false);
    await expectCount(page, initialStats.followers_count);
    console.log(`Initial follower count: ${initialStats.followers_count}`);

    await followBtn.click();
    await expect(followingBtn).toBeVisible({ timeout: 60000 });
    console.log('Button changed to Following');

    const stats2 = await getStats(page, token);
    expect(stats2.is_following).toBe(true);
    expect(stats2.followers_count).toBe(initialStats.followers_count + 1);
    await expectCount(page, stats2.followers_count);

    await page.reload();
    await expect(followingBtn).toBeVisible({ timeout: 120000 });
    console.log('Button still shows Following after refresh');

    const stats3 = await getStats(page, token);
    expect(stats3.is_following).toBe(true);
    expect(stats3.followers_count).toBe(stats2.followers_count);
    await expectCount(page, stats3.followers_count);
    console.log(`Count after refresh: ${stats3.followers_count}`);

    await followingBtn.click();
    await expect(followBtn).toBeVisible({ timeout: 60000 });

    const stats4 = await getStats(page, token);
    expect(stats4.is_following).toBe(false);
    expect(stats4.followers_count).toBe(stats3.followers_count - 1);
    await expectCount(page, stats4.followers_count);
    console.log(`Count after unfollow: ${stats4.followers_count}`);

    await page.reload();
    await expect(followBtn).toBeVisible({ timeout: 120000 });
    console.log('Button shows Follow after second refresh');

    const stats5 = await getStats(page, token);
    expect(stats5.is_following).toBe(false);
    expect(stats5.followers_count).toBe(stats4.followers_count);
    await expectCount(page, stats5.followers_count);
    console.log(`Count after second refresh: ${stats5.followers_count}`);

    console.log('PERSISTENCE CHECKS PASSED!');
  });

  test('another logged-in account sees independent follow state', async ({ page }) => {
    test.setTimeout(300000);
    const email1 = `e2e.follow.acc1.${Date.now()}@example.com`;
    const email2 = `e2e.follow.acc2.${Date.now()}@example.com`;

    const acc1 = await registerAndLoginViaAPI(page, email1);
    await goToSeller(page);

    const followBtn1 = page.getByRole('button', { name: /^Follow$/ }).first();
    const followingBtn1 = page.getByRole('button', { name: /^Following$/ }).first();
    await followBtn1.click();
    await expect(followingBtn1).toBeVisible({ timeout: 30000 });

    const stats1 = await getStats(page, acc1.token);
    expect(stats1.is_following).toBe(true);

    // Account 2 should see an independent "Follow" state.
    const acc2 = await registerAndLoginViaAPI(page, email2);
    await goToSeller(page);

    const followBtn2 = page.getByRole('button', { name: /^Follow$/ }).first();
    await expect(followBtn2).toBeVisible({ timeout: 120000 });

    const stats2 = await getStats(page, acc2.token);
    expect(stats2.is_following).toBe(false);

    // Cleanup: account 1 unfollows via API so the seller count is left clean.
    const del = await page.request.delete(`${API}/unfollow`, {
      params: { following_id: SELLER_ID },
      headers: { Authorization: `Bearer ${acc1.token}` },
    });
    expect(del.ok()).toBeTruthy();
    const statsClean = await getStats(page, acc1.token);
    expect(statsClean.is_following).toBe(false);

    console.log('INDEPENDENT FOLLOW STATE PASSED!');
  });
});