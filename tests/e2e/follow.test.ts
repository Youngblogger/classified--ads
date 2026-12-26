import { test, expect } from '@playwright/test';

// A known seller ID that exists in the database.
// Tests use this seller for follow/unfollow actions.
const SELLER_ID = '6';
const SELLER_URL = `/seller/${SELLER_ID}`;

async function registerAndLoginViaAPI(page: any, email: string) {
  // Register via API
  await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
    data: {
      first_name: 'Follower',
      last_name: 'Test',
      email,
      password: 'TestPass123!',
      password_confirmation: 'TestPass123!',
    },
  });
  const regData = await (await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
    data: {
      first_name: 'Follower',
      last_name: 'Test',
      email,
      password: 'TestPass123!',
      password_confirmation: 'TestPass123!',
    },
  })).json();
  const otp = regData?.otp;
  if (otp) {
    await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', {
      data: { email, otp },
    });
  }

  // Login via API to get token and user
  const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
    data: { login: email, password: 'TestPass123!' },
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  const user = loginData.user;

  // First navigate to the frontend to establish origin
  await page.goto('http://localhost:3000/');
  await page.waitForTimeout(1000);

  // Set both authToken (for http-client) and user-auth-storage (for Zustand persist)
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

  // Verify
  const tokenCheck = await page.evaluate(() => localStorage.getItem('authToken'));
  expect(tokenCheck).toBe(token);
}

test.describe('Follow System — Persistence', () => {
  test('follow a seller, refresh preserves Following and follower count', async ({ page }) => {
    const email = `e2e.follow.persist.${Date.now()}@example.com`;

    await registerAndLoginViaAPI(page, email);

    // Navigate to seller profile
    await page.goto(SELLER_URL);
    await page.waitForTimeout(3000);

    // Find the follow button
    const followBtn = page.getByRole('button', { name: /^Follow$/ }).first();
    const followingBtn = page.getByRole('button', { name: /^Following$/ }).first();

    // Initially should show "Follow" (not following)
    expect(await followBtn.isVisible({ timeout: 5000 })).toBe(true);

    // Get initial follower count from page
    const followerCountEl = page.locator('text=/\\d+ followers?/i').first();
    const initialCountText = await followerCountEl.textContent();
    const initialCount = parseInt(initialCountText?.match(/\\d+/)?.[0] || '0', 10);

    // Click follow
    await followBtn.click();

    // Button should change to "Following"
    await expect(followingBtn).toBeVisible({ timeout: 5000 });

    // Get follower count after follow
    const afterFollowCountText = await followerCountEl.textContent();
    const afterFollowCount = parseInt(afterFollowCountText?.match(/\\d+/)?.[0] || '0', 10);
    expect(afterFollowCount).toBeGreaterThanOrEqual(initialCount + 1);

    // Refresh the page
    await page.reload();
    await page.waitForTimeout(3000);

    // Should still show "Following" after refresh
    await expect(followingBtn).toBeVisible({ timeout: 5000 });

    // Follower count should remain the same after refresh
    const afterRefreshCountText = await followerCountEl.textContent();
    const afterRefreshCount = parseInt(afterRefreshCountText?.match(/\\d+/)?.[0] || '0', 10);
    expect(afterRefreshCount).toBe(afterFollowCount);

    // Verify via API that the relationship exists
    const tokenCheck = await page.evaluate(() => localStorage.getItem('authToken'));
    const statsRes = await page.request.get(`http://127.0.0.1:8000/api/users/${SELLER_ID}/stats`, {
      headers: { Authorization: `Bearer ${tokenCheck}` },
    });
    const stats = await statsRes.json();
    expect(stats.is_following).toBe(true);
    expect(stats.followers_count).toBeGreaterThanOrEqual(afterRefreshCount);

    // Unfollow
    await followingBtn.click();
    await expect(followBtn).toBeVisible({ timeout: 5000 });

    // Refresh again — count should remain decreased
    await page.reload();
    await page.waitForTimeout(3000);

    await expect(followBtn).toBeVisible({ timeout: 5000 });
    const finalCountText = await followerCountEl.textContent();
    const finalCount = parseInt(finalCountText?.match(/\\d+/)?.[0] || '0', 10);
    expect(finalCount).toBeLessThanOrEqual(afterFollowCount);
  });

  test('another logged-in account sees independent follow state', async ({ page }) => {
    const email1 = `e2e.follow.acc1.${Date.now()}@example.com`;
    const email2 = `e2e.follow.acc2.${Date.now()}@example.com`;

    // Account 1 follows seller 6
    await registerAndLoginViaAPI(page, email1);
    const token1 = await page.evaluate(() => localStorage.getItem('authToken'));

    await page.goto(SELLER_URL);
    await page.waitForTimeout(3000);

    const followBtn1 = page.getByRole('button', { name: /^Follow$/ }).first();
    await expect(followBtn1).toBeVisible({ timeout: 5000 });
    await followBtn1.click();
    await page.getByRole('button', { name: /^Following$/ }).first();

    // Get count after account 1 follows
    const stats1Res = await page.request.get(`http://127.0.0.1:8000/api/users/${SELLER_ID}/stats`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    const stats1 = await stats1Res.json();
    expect(stats1.is_following).toBe(true);

    // Clear auth and log in as account 2
    await page.evaluate(() => {
      localStorage.removeItem('authToken');
      localStorage.removeItem('user-auth-storage');
    });

    await registerAndLoginViaAPI(page, email2);
    const token2 = await page.evaluate(() => localStorage.getItem('authToken'));

    await page.goto(SELLER_URL);
    await page.waitForTimeout(3000);

    // Account 2 should see "Follow" (not following)
    const followBtn2 = page.getByRole('button', { name: /^Follow$/ }).first();
    await expect(followBtn2).toBeVisible({ timeout: 5000 });

    const stats2Res = await page.request.get(`http://127.0.0.1:8000/api/users/${SELLER_ID}/stats`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    const stats2 = await stats2Res.json();
    expect(stats2.is_following).toBe(false);
  });
});
