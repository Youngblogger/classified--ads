# iList E2E Tests — Playwright

This directory contains Playwright end-to-end tests for the iList classified ads marketplace.

## Prerequisites

Before running tests, both the frontend and backend must be running:

1. **Next.js frontend** (port 3000):
   ```bash
   npm run dev
   ```

2. **Laravel backend** (port 8000):
   ```bash
   cd backend
   php artisan serve --host=127.0.0.1 --port=8000
   ```

   Make sure the `first_name` and `last_name` migrations have been applied:
   ```bash
   cd backend
   php artisan migrate
   ```

## Project Structure

```
tests/e2e/
├── helpers.ts           # Shared test helpers and utilities
├── auth.test.ts         # Registration, login, logout, OAuth tests
├── follow.test.ts       # Follow/unfollow system tests
├── ad-views.test.ts     # Ad view tracking and deduplication tests
├── responsive.test.ts   # Desktop/mobile layout tests
└── README.md            # This file
```

## Available Scripts

| Script | Description |
|--------|-------------|
| `npm run test:e2e` | Run all E2E tests (headless Chromium) |
| `npm run test:e2e:headed` | Run tests with visible browser window |
| `npm run test:e2e:debug` | Run tests in debug mode (step-through) |
| `npm run test:e2e:report` | Open the HTML test report |

## Running Tests

### 1. Start both servers

Terminal 1 — Frontend:
```bash
npm run dev
```

Terminal 2 — Backend:
```bash
cd backend
php artisan serve --host=127.0.0.1 --port=8000
```

### 2. Run the full test suite

```bash
npm run test:e2e
```

### 3. Run specific test file

```bash
npx playwright test tests/e2e/auth.test.ts
npx playwright test tests/e2e/follow.test.ts
npx playwright test tests/e2e/ad-views.test.ts
npx playwright test tests/e2e/responsive.test.ts
```

### 4. Run with visible browser

```bash
npm run test:e2e:headed
```

### 5. View HTML report

```bash
npm run test:e2e:report
```

## Test Coverage

### Authentication (`auth.test.ts`)
- Registration form shows first name and last name fields
- Registration with first and last names succeeds via UI
- Registration rejects missing first or last name
- Login with email and password succeeds
- User name persists after page refresh
- Logout removes authentication state
- Google login button exists (OAuth not clicked — no real credentials)
- Facebook login button exists (OAuth not clicked — no real credentials)

### Follow System (`follow.test.ts`)
- Follow a seller, button changes to "Following"
- Refresh preserves "Following" status
- Navigate away and return — status remains correct
- Unfollow restores "Follow" button
- Follower count updates after follow/unfollow
- Logged-out user behavior on follow

### Ad Views (`ad-views.test.ts`)
- Guest view is counted once within 24-hour window
- `X-Visitor-Id` header is sent for guest requests
- Different browser context generates independent view
- Logged-in user view tracked with user ID
- 24-hour deduplication prevents double-counting
- Displayed view count matches backend analytics

### Responsive Layout (`responsive.test.ts`)
- Desktop viewport renders without horizontal overflow
- Desktop header name truncation
- Desktop ad detail page layout
- Desktop seller profile page layout
- Mobile viewport renders without horizontal overflow
- Mobile header menu accessibility
- Mobile ad detail page layout
- Mobile seller profile page layout
- Name display consistency (no email usernames shown)

## Test Data

Tests create temporary users via the Laravel API with timestamp-based emails
(e.g., `e2e.1234567890.1234@example.com`). These users are cleaned up by the
test itself where applicable (unfollow, etc.).

No production accounts or real Google/Facebook credentials are used. OAuth
buttons are verified for presence but not clicked.

## Screenshots and Reports

- Screenshots are captured automatically on test failure (`screenshot: 'only-on-failure'`)
- Videos are retained on failure (`video: 'retain-on-failure'`)
- HTML report is generated in `playwright-report/`
- Traces are captured on first retry

## Configuration

See `playwright.config.ts` at the project root for full configuration:
- Base URL: `http://localhost:3000`
- Browsers: Chromium (desktop), Pixel 7 (mobile Chrome), iPhone 15 (mobile Safari)
- Retries: 2 in CI, 0 locally
- Screenshots: only on failure

## Troubleshooting

**Tests fail with connection refused:**
- Make sure both `npm run dev` and `php artisan serve` are running
- Verify ports 3000 and 8000 are accessible

**Registration test fails:**
- Ensure the `first_name`/`last_name` migration is applied (`php artisan migrate`)
- Check that the backend is running on port 8000

**Follow test fails:**
- Verify the seller ID (`6`) exists in your database
- Update `SELLER_ID` in `follow.test.ts` if needed

**Ad view test fails:**
- Verify ad ID `18913` exists in your database
- Update `TEST_AD_SLUG` and `adId` values in `ad-views.test.ts` if needed

## Writing New Tests

1. Create a new `.test.ts` file in `tests/e2e/`
2. Import helpers from `./helpers` for common actions
3. Use `page.getByLabel()`, `page.getByRole()`, and `page.locator()` for selectors
4. Call `assertNoHorizontalOverflow(page)` to check for layout issues
5. Use `uniqueEmail()` to generate temporary test emails
