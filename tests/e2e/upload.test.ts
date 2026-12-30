import { test, expect } from '@playwright/test';
import { execSync } from 'child_process';

// Generate a fresh Sanctum personal access token for an existing user (user 1)
// so the browser-based upload tests have a valid, non-expired access token.
// Runs at module load time so test.skip() can evaluate it.
const PHP = 'C:\\laragon\\bin\\php\\php-8.3.30-Win32-vs16-x64\\php.exe';
let authToken = '';
try {
  authToken = execSync(`"${PHP}" backend/make_token.php`, {
    cwd: 'C:\\Users\\uthma\\Documents\\iList',
    encoding: 'utf-8',
    maxBuffer: 1024 * 1024,
  }).trim();
} catch {
  authToken = '';
}

test.skip(!authToken, 'Requires a generated Sanctum access token (PHP/Laravel backend)');

// Runs inside the browser: builds a JPEG, posts it to /api/upload, returns the result.
async function uploadViaNextJs(page: any, token: string | null) {
  return page.evaluate(async ({ token }: { token: string | null }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas context unavailable');
    ctx.fillStyle = '#ff6600';
    ctx.fillRect(0, 0, 200, 200);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.9)
    );
    const file = new File([blob], 'e2e-test.jpg', { type: 'image/jpeg' });

    const formData = new FormData();
    formData.append('images', file);
    formData.append('folder', 'classified-ads');
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch('/api/upload', { method: 'POST', body: formData, headers });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, statusText: res.statusText, body };
  }, { token });
}

async function imageExistsOnBackend(urlPath: string) {
  const res = await fetch(`http://127.0.0.1:8000${urlPath}`, { method: 'HEAD' });
  return res.ok;
}

test.describe('Image upload pipeline', () => {
  test('authenticated image upload returns 200 and stores the image', async ({ page }) => {
    // Persist a valid access token exactly as the app login flow does (localStorage 'authToken').
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => localStorage.setItem('authToken', t), authToken);

    const stored = await page.evaluate(() => localStorage.getItem('authToken'));
    expect(stored).toBe(authToken);

    const result = await uploadViaNextJs(page, authToken);

    expect(result.status).toBe(200);
    expect(result.body.data?.[0]?.secure_url).toBeTruthy();
    const url = result.body.data[0].secure_url as string;
    expect(url).toMatch(/^\/storage\/ads\/general\/original\/.*\.jpg$/);

    // Image persisted to local filesystem storage.
    const exists = await imageExistsOnBackend(url);
    expect(exists).toBe(true);
  });

  test('multiple authenticated image uploads succeed', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => localStorage.setItem('authToken', t), authToken);

    const results = await Promise.all([
      uploadViaNextJs(page, authToken),
      uploadViaNextJs(page, authToken),
    ]);

    for (const result of results) {
      expect(result.status).toBe(200);
      expect(result.body.data?.[0]?.secure_url).toBeTruthy();
    }
  });

  test('invalid file type is rejected with 400', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => localStorage.setItem('authToken', t), authToken);

    const result = await page.evaluate(async ({ token }) => {
      const file = new File([new Uint8Array([1, 2, 3])], 'not-an-image.txt', {
        type: 'text/plain',
      });
      const formData = new FormData();
      formData.append('images', file);
      formData.append('folder', 'classified-ads');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/upload', { method: 'POST', body: formData, headers });
      const body = await res.json().catch(() => ({}));
      return { status: res.status, body };
    }, { token: authToken });

    expect(result.status).toBe(400);
    expect(result.body.message).toMatch(/not allowed/i);
  });

  test('unauthenticated upload is rejected with 401 (not 500)', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.removeItem('authToken');
      document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    });

    const result = await uploadViaNextJs(page, null);

    expect(result.status).toBe(401);
    expect(result.body.message).toBe('Your session has expired. Please sign in again to continue.');
  });

  test('fallback Laravel upload endpoint accepts an authenticated image', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const result = await page.evaluate(async ({ token }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 200;
      canvas.height = 200;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas context unavailable');
      ctx.fillStyle = '#0066cc';
      ctx.fillRect(0, 0, 200, 200);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.9)
      );
      const file = new File([blob], 'e2e-fallback.jpg', { type: 'image/jpeg' });

      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch('/api-backend/uploads/image', {
        method: 'POST',
        body: formData,
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      return { status: res.status, body };
    }, { token: authToken });

    expect(result.status).toBe(200);
    const url = result.body?.data?.url as string;
    expect(url).toMatch(/^\/storage\/ads\/general\/original\/.+\.jpg$/);
    expect(await imageExistsOnBackend(url)).toBe(true);
  });

  test('real post-ad UI upload completes once and shows Completed', async ({ page }) => {
    test.setTimeout(90000);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => {
      localStorage.setItem('authToken', t);
      document.cookie = `token=${encodeURIComponent(t)}; path=/; max-age=604800; SameSite=Lax`;
      localStorage.setItem('user-auth-storage', JSON.stringify({
        state: {
          user: { id: 1, name: 'Emeka Okonkwo', email: 'emeka@example.com', role: 'user' },
          isAuthenticated: true,
          hasHydrated: true,
        },
        version: 0,
      }));
    }, authToken);

    await page.goto('/post-ad', { waitUntil: 'domcontentloaded' });
    // Let auth/profile/draft hydration settle before inspecting step 1.
    await page.waitForTimeout(3000);

    const input = page.locator('input[type="file"]');
    if ((await input.count()) === 0) {
      const continueBtn = page.getByRole('button', { name: 'Continue to Details' });
      if (await page.getByRole('button', { name: /Select Category/i }).isVisible().catch(() => false)) {
        await page.getByRole('button', { name: /Select Category/i }).click();
        await page.getByRole('option', { name: /Vehicles/i }).first().click();
        await page.getByRole('option', { name: /Cars/i }).first().click();
      }
      if (await page.getByRole('button', { name: /Select Location/i }).isVisible().catch(() => false)) {
        await page.getByRole('button', { name: /Select Location/i }).click();
        await page.getByRole('button', { name: /^Lagos$/ }).click();
        await page.getByRole('button', { name: /All Lagos/i }).click();
      }
      await expect(continueBtn).toBeEnabled();
      await continueBtn.click();
    }

    const uploadResponses: number[] = [];
    let uploadRequestCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/upload')) uploadRequestCount++;
    });
    page.on('response', (res) => {
      if (res.url().includes('/api/upload')) uploadResponses.push(res.status());
    });

    await expect(input).toHaveCount(1);
    await input.setInputFiles('C:\\Users\\uthma\\Documents\\iList\\testImage.jpg');

    // Card reaches Completed (the earlier double-wrapped response left it
    // retrying forever and showing "Image upload failed. Please try again.").
    await expect(
      page.locator('main').getByText('Completed', { exact: true })
    ).toBeVisible({ timeout: 60000 });

    expect(uploadResponses).toEqual([200]);
    expect(uploadRequestCount).toBe(1);
    await expect(page.locator('main').getByText('Failed', { exact: true })).toHaveCount(0);
  });

  test('posting an ad redirects to homepage and its image renders on listings and detail pages', async ({ page }) => {
    test.setTimeout(180000);
    const title = `E2E Redirect Image Test ${Date.now()}`;

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => {
      localStorage.setItem('authToken', t);
      document.cookie = `token=${encodeURIComponent(t)}; path=/; max-age=604800; SameSite=Lax`;
      localStorage.setItem('user-auth-storage', JSON.stringify({
        state: {
          user: { id: 1, name: 'Emeka Okonkwo', email: 'emeka@example.com', role: 'user' },
          isAuthenticated: true,
          hasHydrated: true,
        },
        version: 0,
      }));
    }, authToken);

    await page.goto('/post-ad', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);

    // Step 1: category + location
    if (await page.getByRole('button', { name: /Select Category/i }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: /Select Category/i }).click();
      await page.getByRole('option', { name: /Vehicles/i }).first().click();
      await page.getByRole('option', { name: /Cars/i }).first().click();
    }
    if (await page.getByRole('button', { name: /Select Location/i }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: /Select Location/i }).click();
      await page.getByRole('button', { name: /^Lagos$/ }).click();
      await page.getByRole('button', { name: /All Lagos/i }).click();
    }
    await page.getByRole('button', { name: 'Continue to Details' }).click();

    // Step 2: details + image upload
    const input = page.locator('input[type="file"]');
    await expect(input).toHaveCount(1);
    await input.setInputFiles('C:\\Users\\uthma\\Documents\\iList\\testImage.jpg');
    await expect(page.locator('main').getByText('Completed', { exact: true })).toBeVisible({ timeout: 60000 });

    await page.getByPlaceholder('e.g. iPhone 14 Pro Max 256GB').fill(title);
    await page.getByPlaceholder(/Describe your item/).fill('End-to-end verification that posted ad images persist and display across the website.');
    await page.getByRole('button', { name: 'Used', exact: true }).click();
    await page.getByPlaceholder('Enter price').fill('7600');
    const phoneInput = page.getByPlaceholder('e.g. 08034567890');
    if (await phoneInput.count()) await phoneInput.fill('08031234567');
    await page.getByRole('button', { name: 'Preview' }).click();

    // Step 3: publish and capture API response
    const adResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/ads') && res.request().method() === 'POST',
      { timeout: 30000 }
    );
    await page.locator('button:has-text("Publish Ad"):visible').first().click();
    const adRes = await adResponsePromise;
    expect(adRes.status()).toBe(201);
    const body = await adRes.json();
    const created = body.data as { id: number; slug: string; images: any[] };
    expect(created.images.length).toBeGreaterThan(0);
    expect(created.images[0].url).toMatch(/^\/storage\/ads\/general\/original\/.*\.jpg$/);

    // Redirect back to homepage after success
    await page.waitForURL(/^http:\/\/localhost:3000\/?$/, { timeout: 15000 });

    // Listings page shows the new ad with its uploaded image loaded
    await page.goto('/ads', { waitUntil: 'domcontentloaded' });
    const listingCard = page.locator(`a[href="/ad/${created.slug}"]`).first();
    await expect(listingCard).toBeVisible({ timeout: 15000 });
    await expect(listingCard).toContainText(title);
    await listingCard.scrollIntoViewIfNeeded();
    const listingImage = listingCard.locator('img[src*="/storage/ads/"]').first();
    await expect(listingImage).toBeVisible({ timeout: 10000 });
    await expect
      .poll(() => listingImage.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), {
        timeout: 15000,
      })
      .toBe(true);

    // Ad detail page shows the uploaded image (Next/Image encodes the storage path in its optimizer URL)
    await page.goto(`/ad/${created.slug}`, { waitUntil: 'domcontentloaded' });
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Array.from(document.images).some((img) => {
              const src = img.currentSrc || img.src || '';
              let decoded = src;
              try { decoded = decodeURIComponent(src); } catch { /* ignore */ }
              return (src.includes('/storage/ads/') || decoded.includes('/storage/ads/')) && img.complete && img.naturalWidth > 0;
            })
          ),
        { timeout: 15000 }
      )
      .toBe(true);
  });
});
