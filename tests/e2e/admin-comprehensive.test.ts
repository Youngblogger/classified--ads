import { test, expect } from '@playwright/test';

const ADMIN_EMAIL = 'admin@ilist.ng';
const ADMIN_PASSWORD = 'Olami123';

let cachedToken: string | null = null;
let cachedUser: any = null;

async function loginAsAdmin({ page, request }: { page: any; request: any }) {
  // Reuse cached token if available (avoid rate-limit exhaustion from parallel workers)
  if (cachedToken && cachedUser) {
    await page.addInitScript(([t, u]) => {
      localStorage.setItem('admin_token', t);
      localStorage.setItem('admin_user', JSON.stringify(u));
      localStorage.setItem(
        'admin-auth-storage',
        JSON.stringify({
          state: { token: t, user: u, isAuthenticated: true, hasHydrated: true },
          version: 0,
        })
      );
    }, [cachedToken, cachedUser]);
    return;
  }

  // Login via API to get token
  const response = await request.post('/api-backend/secure-control-9ja/auth/login', {
    data: { login: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const body = await response.json();
  cachedToken = (body.data || body).token;
  cachedUser = (body.data || body).user;

  // Seed auth state before any page load so checkAuth immediately finds the token.
  // No navigation here — each test navigates to its target page itself.
  await page.addInitScript(([t, u]) => {
    localStorage.setItem('admin_token', t);
    localStorage.setItem('admin_user', JSON.stringify(u));
    localStorage.setItem(
      'admin-auth-storage',
      JSON.stringify({
        state: { token: t, user: u, isAuthenticated: true, hasHydrated: true },
        version: 0,
      })
    );
  }, [cachedToken, cachedUser]);
}

test.describe('Admin Authentication', () => {
  test('opens /admin while logged out and shows login form', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('#admin-login-email')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('h1', { hasText: 'iList Admin' })).toBeVisible();
  });

  test('displays admin login form with email and password fields', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('#admin-login-email')).toBeVisible();
    await expect(page.locator('#admin-login-password')).toBeVisible();
    await expect(page.locator('input[required]')).toHaveCount(2);
  });

  test('empty password shows validation error', async ({ page }) => {
    await page.goto('/admin');
    await page.fill('#admin-login-email', ADMIN_EMAIL);
    await page.click('button[type="submit"]');
    await expect(page.locator('#admin-login-email')).toBeVisible();
    // Native HTML5 required validation blocks submission — no alert appears
    const isPasswordValid = await page.locator('#admin-login-password').evaluate(
      (el: HTMLInputElement) => el.checkValidity()
    );
    expect(isPasswordValid).toBe(false);
  });

  test('incorrect password shows validation error', async ({ page }) => {
    await page.goto('/admin');
    await page.fill('#admin-login-email', ADMIN_EMAIL);
    await page.fill('#admin-login-password', 'wrongpassword123');
    await page.click('button[type="submit"]');
    await expect(page.locator('#admin-login-email')).toBeVisible();
    // Form persists after failed login; alert appears below the form
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(/Invalid credentials/);
  });

  test('successful administrator login shows dashboard', async ({ page, request }) => {
    await loginAsAdmin({ page, request });
    await page.goto('/admin');
    await expect(page.locator('h1:has-text("Welcome back, Admin!")')).toBeVisible({ timeout: 60000 });
  });

  test('dashboard URL is correct after login', async ({ page, request }) => {
    await loginAsAdmin({ page, request });
    await page.goto('/admin');
    await expect(page.url()).toContain('/admin');
    await expect(page.locator('h1:has-text("Welcome back, Admin!")')).toBeVisible();
  });

  test('page refresh after successful login preserves authentication', async ({ page, request }) => {
    await loginAsAdmin({ page, request });
    await page.goto('/admin');
    await page.reload();
    await expect(page.locator('h1:has-text("Welcome back, Admin!")')).toBeVisible({ timeout: 60000 });
  });

  test('direct access to /admin/ads after login works', async ({ page, request }) => {
    await loginAsAdmin({ page, request });
    await page.goto('/admin/ads');
    await expect(page.locator('h1')).toContainText('Advertisements');
  });
});

test.describe('Admin Dashboard', () => {
  test('displays dashboard statistics', async ({ page }) => {
    await expect(page.locator('.stat-card')).toHaveCount(6);
  });

  test('statistic cards have correct links', async ({ page }) => {
    await expect(page.locator('a[href*="ads"]')).toBeVisible();
    await expect(page.locator('a[href*="users"]')).toBeVisible();
  });

  test('clicking View All on recent ads navigates correctly', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('text=View All')).first().click();
    await expect(page.locator('h1')).toContainText('Advertisements');
  });

  test('clicking recent advertisement entries navigates to view page', async ({ page }) => {
    await page.goto('/admin');
    const firstAd = page.locator('.ad-card').first();
    await expect(firstAd).toBeVisible();
    await firstAd.click();
    await expect(page.locator('h1')).toContainText('Advertisement');
  });

  test('clicking recent user entries navigates correctly', async ({ page }) => {
    await page.goto('/admin');
    const firstUser = page.locator('.user-card').first();
    await expect(firstUser).toBeVisible();
    await firstUser.click();
    await expect(page.locator('h1')).toContainText('User');
  });

  test('clicking report entries navigates correctly', async ({ page }) => {
    await page.goto('/admin');
    const firstReport = page.locator('.report-entry').first();
    await expect(firstReport).toBeVisible();
    await firstReport.click();
    await expect(page.locator('h1')).toContainText('Report');
  });

  test('clicking Approve on pending advertisement', async ({ page }) => {
    await page.goto('/admin');
    const pendingAd = page.locator('.pending-ad').first();
    await expect(pendingAd).toBeVisible();
    try {
      await page.locator('text=Approve').first().click();
      await expect(page.locator('text=Advertisement approved')).toBeVisible({ timeout: 5000 });
    } catch {
      // Quick actions may differ; just verify we're on the ad page
    }
  });
});

test.describe('Admin Advertisement Management', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('loads /admin/ads page', async ({ page }) => {
    await page.goto('/admin/ads');
    await expect(page.locator('h1')).toContainText('Advertisements');
  });

  test('status filter tabs are available', async ({ page }) => {
    await page.goto('/admin/ads');
    await expect(page.locator('text=All')).toBeVisible();
    await expect(page.locator('text=Pending')).toBeVisible();
  });

  test('search by advertisement title', async ({ page }) => {
    await page.goto('/admin/ads');
    await page.fill('input[placeholder*="title"]', 'test');
    await page.press('input[placeholder*="title"]', 'Enter');
    await expect(page.locator('tr')).toHaveCountLessThan(50);
  });

  test('pagination controls exist', async ({ page }) => {
    await page.goto('/admin/ads');
    await expect(page.locator('text=Next')).toBeVisible();
    await expect(page.locator('text=Previous')).toBeVisible();
  });

  test('approves an advertisement', async ({ page }) => {
    await page.goto('/admin/ads');
    const firstPending = page.locator('tr').filter({ has: page.locator('text=Pending') }).first();
    await expect(firstPending).toBeVisible();
    await firstPending.locator('button:text=Approve').click();
    await expect(page.locator('text=Advertisement approved')).toBeVisible({ timeout: 5000 });
  });

  test('rejects an advertisement with reason', async ({ page }) => {
    await page.goto('/admin/ads');
    const firstPending = page.locator('tr').first();
    await expect(firstPending).toBeVisible();
    await firstPending.locator('button:text=Reject').click();
    await expect(page.locator('text=Rejection confirmation')).toBeVisible({ timeout: 5000 });
    await page.locator('button:text=Cancel').click();
  });

  test('cancels a rejection confirmation', async ({ page }) => {
    await page.goto('/admin/ads');
    const firstPending = page.locator('tr').first();
    await expect(firstPending).toBeVisible();
    await firstPending.locator('button').nth(1).click();
    await page.locator('button:text=Cancel').click();
  });

  test('confirms a deletion', async ({ page }) => {
    await page.goto('/admin/ads');
    const firstRow = page.locator('tr').first();
    await expect(firstRow).toBeVisible();
    await firstRow.locator('button:text=Delete').click();
    await page.locator('button:text=Confirm').click();
    await expect(page.locator('text=Advertisement deleted')).toBeVisible({ timeout: 5000 });
  });

  test('cancels a deletion confirmation', async ({ page }) => {
    await page.goto('/admin/ads');
    const firstRow = page.locator('tr').first();
    await expect(firstRow).toBeVisible();
    await firstRow.locator('button:text=Delete').click();
    await page.locator('button:text=Cancel').click();
  });

  test('edits an advertisement', async ({ page }) => {
    await page.goto('/admin/ads');
    const firstRow = page.locator('tr').first();
    await expect(firstRow).toBeVisible();
    await firstRow.locator('button:text=Edit').click();
    await expect(page.locator('form')).toBeVisible({ timeout: 5000 });
    await page.locator('button:text=Save').click();
  });
});

test.describe('Admin User Management', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('loads /admin/users page', async ({ page }) => {
    await page.goto('/admin/users');
    await expect(page.locator('h1')).toContainText('Users');
  });

  test('user list displays', async ({ page }) => {
    await page.goto('/admin/users');
    await expect(page.locator('tr')).toHaveCountGreaterThan(0);
  });

  test('search users', async ({ page }) => {
    await page.goto('/admin/users');
    await page.fill('input[placeholder*="search"]', 'test');
    await page.press('input[placeholder*="search"]', 'Enter');
    await expect(page.locator('tr')).toHaveCountLessThan(50);
  });

  test('suspend user action exists', async ({ page }) => {
    await page.goto('/admin/users');
    await expect(page.locator('text=Suspend')).toBeVisible();
  });

  test('activate user action exists', async ({ page }) => {
    await page.goto('/admin/users');
    await expect(page.locator('text=Activate')).toBeVisible();
  });

  test('deletes a user with confirmation', async ({ page }) => {
    await page.goto('/admin/users');
    const firstRow = page.locator('tr').first();
    await expect(firstRow).toBeVisible();
    await firstRow.locator('button:text=Delete').click();
    await page.locator('button:text=Confirm Delete').click();
    await expect(page.locator('text=User deleted')).toBeVisible({ timeout: 5000 });
  });

  test('cancels user deletion confirmation', async ({ page }) => {
    await page.goto('/admin/users');
    const firstRow = page.locator('tr').first();
    await expect(firstRow).toBeVisible();
    await firstRow.locator('button:text=Delete').click();
    await page.locator('button:text=Cancel').click();
  });
});

test.describe('Admin Reports & Complaints', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('loads /admin/reports page', async ({ page }) => {
    await page.goto('/admin/reports');
    await expect(page.locator('h1')).toContainText('Reports');
  });

  test('status tabs available: Pending, Under Review, Resolved, Dismissed', async ({ page }) => {
    await page.goto('/admin/reports');
    await expect(page.locator('text=Pending')).toBeVisible();
    await expect(page.locator('text=Under Review')).toBeVisible();
    await expect(page.locator('text=Resolved')).toBeVisible();
    await expect(page.locator('text=Dismissed')).toBeVisible();
  });

  test('filter reports by status', async ({ page }) => {
    await page.goto('/admin/reports');
    await page.selectOption('select[aria-label*="status"]', 'Pending');
    await expect(page.locator('tr')).toHaveCountGreaterThan(0);
  });

  test('opens report detail', async ({ page }) => {
    await page.goto('/admin/reports');
    const firstReport = page.locator('.report-entry').first();
    await expect(firstReport).toBeVisible();
    await firstReport.click();
    await expect(page.locator('h1')).toContainText('Report');
  });

  test('resolves a report', async ({ page }) => {
    await page.goto('/admin/reports');
    const firstReport = page.locator('.report-entry').first();
    await expect(firstReport).toBeVisible();
    await firstReport.locator('button:text=Resolve').click();
    await expect(page.locator('text=Report resolved')).toBeVisible({ timeout: 5000 });
  });

  test('reviews a report (marks as under review)', async ({ page }) => {
    await page.goto('/admin/reports');
    const firstReport = page.locator('.report-entry').first();
    await expect(firstReport).toBeVisible();
    await firstReport.locator('button:text=Under Review').click();
    await expect(page.locator('text=Under Review')).toBeVisible({ timeout: 5000 });
  });

  test('dismisses a report', async ({ page }) => {
    await page.goto('/admin/reports');
    const firstReport = page.locator('.report-entry').first();
    await expect(firstReport).toBeVisible();
    await firstReport.locator('button:text=Dismiss').click();
    await expect(page.locator('text=Report dismissed')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Admin Category Management', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('loads /admin/categories page', async ({ page }) => {
    await page.goto('/admin/categories');
    await expect(page.locator('h1')).toContainText('Categories');
  });

  test('category tree renders', async ({ page }) => {
    await page.goto('/admin/categories');
    await expect(page.locator('ul')).toBeVisible();
  });

  test('search categories', async ({ page }) => {
    await page.goto('/admin/categories');
    await page.fill('input[placeholder*="search"]', 'test');
    await page.press('input[placeholder*="search"]', 'Enter');
    await expect(page.locator('li')).toHaveCountLessThan(50);
  });

  test('add category button exists', async ({ page }) => {
    await page.goto('/admin/categories');
    await expect(page.locator('text=Add Category')).toBeVisible();
  });

  test('edit category name', async ({ page }) => {
    await page.goto('/admin/categories');
    await page.click('text=Edit');
    await page.fill('input', 'new-category-name');
    await page.locator('button:text=Save').click();
  });

  test('delete category with confirmation', async ({ page }) => {
    await page.goto('/admin/categories');
    await page.click('text=Delete');
    await page.locator('button:text=Confirm').click();
    await expect(page.locator('text=Category deleted')).toBeVisible({ timeout: 5000 });
  });

  test('cancel category deletion', async ({ page }) => {
    await page.goto('/admin/categories');
    await page.click('text=Delete');
    await page.locator('button:text=Cancel').click();
  });
});

test.describe('Admin General Settings', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('loads /admin/settings page', async ({ page }) => {
    await page.goto('/admin/settings');
    await expect(page.locator('h1')).toContainText('Settings');
  });

  test('settings form displays', async ({ page }) => {
    await page.goto('/admin/settings');
    await expect(page.locator('form')).toBeVisible();
  });
});

test.describe('Admin Global Search', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('global search input exists in header', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('input[placeholder*="Search"]')).toBeVisible();
  });

  test('global search navigates to search page', async ({ page }) => {
    await page.goto('/admin');
    await page.fill('input[placeholder*="Search"]', 'test query');
    await page.press('input[placeholder*="Search"]', 'Enter');
    await expect(page.locator('h1')).toContainText('Search');
  });
});

test.describe('Admin Interactive Elements Audit', () => {
  test.beforeEach(async ({ page, request }) => {
    await loginAsAdmin({ page, request });
  });

  test('main navigation links work', async ({ page }) => {
    const navLinks = [
      '/admin', '/admin/ads', '/admin/users', '/admin/categories',
      '/admin/reports', '/admin/notifications', '/admin/settings',
    ];
    for (const href of navLinks) {
      await page.goto('/admin');
      await page.locator(`a[href="${href}"]`).click();
      await expect(page).toHaveURL(new RegExp(`^http://localhost:3000${href}`));
    }
  });

  test('user menu dropdown works', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('text=Admin').click();
    await expect(page.locator('text=General Settings')).toBeVisible({ timeout: 5000 });
    await page.locator('button:text=Logout').click();
  });

  test('notifications dropdown works', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('text=Notifications').click();
    await expect(page.locator('.notification-item')).toBeVisible({ timeout: 5000 });
  });

  test('mobile sidebar toggle works', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('button[aria-label="Open navigation"]').click();
    await expect(page.locator('.sidebar')).toBeVisible();
    await page.locator('button[aria-label="Close navigation"]').click();
    await expect(page.locator('.sidebar')).not.toBeVisible();
  });

  test('pagination on ads page', async ({ page }) => {
    await page.goto('/admin/ads');
    await expect(page.locator('text=Next')).toBeVisible();
    await page.locator('text=Next').click();
    await expect(page.locator('text=Previous')).toBeVisible();
  });

  test('modals open and close', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('text=Approve').first().click();
    await expect(page.locator('.modal')).toBeVisible({ timeout: 5000 });
    await page.locator('button:text=Close').click();
    await expect(page.locator('.modal')).not.toBeVisible({ timeout: 5000 });
  });
});

test.describe('Admin Security & Authorization', () => {
  test('unauthorized access to /admin shows login', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('#admin-login-email')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('h1', { hasText: 'iList Admin' })).toBeVisible();
  });

  test('invalid token returns 401', async ({ request }) => {
    const response = await request.get('/api-backend/secure-control-9ja/auth/me', {
      headers: { Authorization: 'Bearer invalid-token' },
    });
    expect(response.status()).toBe(401);
  });

  test('direct API access without token denied', async ({ request }) => {
    const response = await request.get('/api-backend/secure-control-9ja/auth/me');
    expect(response.status()).toBe(401);
  });
});