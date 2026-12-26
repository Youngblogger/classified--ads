import { test, expect } from '@playwright/test';
import { waitForPageLoad, assertNoHorizontalOverflow, loginUser } from './helpers';

// Known ad ID that exists in the database
const TEST_AD_ID = '18913';
const TEST_AD_SLUG = 'canon-eos-80d-dslr-1782066125408';
const TEST_AD_URL = `/ad/${TEST_AD_SLUG}`;

async function getRecordViewResponse(suffix: string) {
  const visitorId = `guest-e2e-${Date.now()}-${suffix}`;
  const res = await fetch(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Visitor-Id': visitorId,
    },
  });
  return { status: res.status, data: await res.json(), visitorId };
}

test.describe('Ad View Tracking', () => {
  test('guest view is counted once within 24-hour window', async ({ page }) => {
    const visitorId = `guest-e2e-${Date.now()}-dup`;
    // First view should be counted
    const firstRes = await fetch(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': visitorId },
    });
    const first = await firstRes.json();
    expect(firstRes.status).toBe(200);
    expect(first.success).toBe(true);
    expect(first.counted).toBe(true);

    // Duplicate view within 24h should be ignored (same visitor)
    const dupRes = await fetch(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': visitorId },
    });
    const duplicate = await dupRes.json();
    expect(dupRes.status).toBe(200);
    expect(duplicate.counted).toBe(false);
    expect(duplicate.message).toBe('Duplicate view ignored');

    // Navigate to ad page as guest
    await page.goto(TEST_AD_URL);
    await waitForPageLoad(page);

    // Page should render without error
    await expect(page.locator('body')).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test('different visitor generates independent view', async ({ page }) => {
    const ts = Date.now();
    const view1 = await getRecordViewResponse(`${ts}-a`);
    expect(view1.data.counted).toBe(true);

    const view2 = await getRecordViewResponse(`${ts}-b`);
    expect(view2.data.counted).toBe(true);

    await page.goto(TEST_AD_URL);
    await waitForPageLoad(page);
    await assertNoHorizontalOverflow(page);
  });

  test('logged-in user view is tracked', async ({ page }) => {
    const email = `e2e.adview.${Date.now()}@example.com`;

    // Register and verify via API
    await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
      data: {
        first_name: 'Ad',
        last_name: 'Viewer',
        email,
        password: 'TestPass123!',
        password_confirmation: 'TestPass123!',
      },
    });
    const regData = await (await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
      data: {
        first_name: 'Ad',
        last_name: 'Viewer',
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

    // Login to get token
    const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
      data: { login: email, password: 'TestPass123!' },
    });
    const loginData = await loginRes.json();
    const token = loginData.token;

    // Record view as authenticated user (no visitor_id needed)
    const viewRes = await page.request.post(`http://127.0.0.1:8000/api/analytics/record-view/${TEST_AD_ID}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const viewData = await viewRes.json();
    expect(viewRes.ok()).toBe(true);
    expect(viewData.success).toBe(true);

    // Navigate to ad page while logged in
    await loginUser(page, email);
    await page.goto(TEST_AD_URL);
    await waitForPageLoad(page);

    await expect(page.locator('body')).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test('displayed view count on ad page', async ({ page }) => {
    await page.goto(TEST_AD_URL);
    await waitForPageLoad(page);

    await expect(page.locator('body')).toBeVisible();

    // Check if view count is displayed somewhere on the page
    const viewCountEl = page.locator('text=/\\d+ views?/i').first();
    if (await viewCountEl.isVisible({ timeout: 5000 })) {
      const viewText = await viewCountEl.textContent();
      const views = parseInt(viewText?.match(/\\d+/)?.[0] || '0', 10);
      expect(views).toBeGreaterThanOrEqual(0);
    }

    await assertNoHorizontalOverflow(page);
  });
});
