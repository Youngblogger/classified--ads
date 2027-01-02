import { chromium } from '@playwright/test';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

const captured = [];
await page.route('**/api/ads', async route => {
  const req = route.request();
  if (req.method() === 'POST') {
    let body = {};
    try {
      const post = req.postData();
      body = { postDataType: typeof post, raw: post?.slice(0,500) };
      // try to parse formData fields
      if (req.headers()['content-type']?.includes('multipart/form-data')) {
        body.note = 'multipart';
      }
    } catch {}
    // also capture via postDataJSON if possible
    try { body.json = req.postDataJSON(); } catch {}
    captured.push({ url: req.url(), method: req.method(), headers: { ct: req.headers()['content-type'] }, body });
    // Abort to avoid creating real ad
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ data: { id: 999999, slug: 'test-not-created' }, message: 'intercepted' }) });
    return;
  }
  await route.continue();
});

await page.goto('http://localhost:3000/post-ad', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(4000);

async function openModal() {
  const btn = page.locator('label:has-text("Category")').locator('xpath=..').locator('button').first();
  await btn.click();
  await page.waitForTimeout(1500);
}
async function clickOption(text) {
  await page.locator(`[role="dialog"] [role="option"]`).filter({ hasText: text }).first().click();
  await page.waitForTimeout(1200);
}
async function getBreadcrumb() {
  return await page.evaluate(() => {
    const label = Array.from(document.querySelectorAll('label')).find(l => l.textContent?.trim().startsWith('Category'));
    const btn = label?.parentElement?.querySelector('button');
    return btn?.textContent?.replace(/\s+/g,' ').trim() || null;
  });
}

// 1) validation: no category selected, click Next
await page.locator('button:has-text("Next")').first().click();
await page.waitForTimeout(1000);
const validationMsg = await page.evaluate(() => {
  return Array.from(document.querySelectorAll('p,div,span')).map(e=>e.textContent?.trim()).filter(t=>/category/i.test(t||'') && /select|required|please/i.test(t||''));
});
const stepAfterValidation = await page.evaluate(() => document.body.innerText.includes('Choose your category'));

// 2) Existing: Vehicles > Cars
await openModal();
await clickOption('Vehicles');
await clickOption('Cars');
const breadcrumb1 = await getBreadcrumb();

// 3) Change parent to Agriculture & Food then pick Farm Produce (tests incompatible subcategory cleared by replacement)
await openModal();
await clickOption('Agriculture & Food');
const afterParentOnly = await getBreadcrumb(); // before picking sub
await clickOption('Farm Produce');
const breadcrumb2 = await getBreadcrumb();

console.log(JSON.stringify({ validationMsg, stepAfterValidation, breadcrumb1, afterParentOnly, breadcrumb2, captured: captured.length }, null, 2));
await browser.close();
