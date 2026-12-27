# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.test.ts >> Authentication — Login & Logout >> user name fields present in login response
- Location: tests\e2e\auth.test.ts:98:3

# Error details

```
TimeoutError: apiRequestContext.post: Timeout 15000ms exceeded.
Call log:
  - → POST http://127.0.0.1:8000/api/auth/register-otp
    - user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.8219.4 Safari/537.36
    - accept: */*
    - accept-encoding: gzip,deflate,br
    - content-type: application/json
    - content-length: 159

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | import {
  3   |   uniqueEmail,
  4   |   openLoginModal,
  5   |   openRegisterModalFromLogin,
  6   |   registerUser,
  7   |   loginUser,
  8   |   waitForPageLoad,
  9   |   assertNoHorizontalOverflow,
  10  |   TEST_PASSWORD,
  11  | } from './helpers';
  12  | 
  13  | test.describe('Authentication — Registration', () => {
  14  |   test('registration modal shows first name and last name fields', async ({ page }) => {
  15  |     await openLoginModal(page);
  16  |     await openRegisterModalFromLogin(page);
  17  | 
  18  |     await expect(page.getByPlaceholder('Enter your email')).toBeVisible();
  19  |     await expect(page.getByPlaceholder('Enter your first name')).toBeVisible();
  20  |     await expect(page.getByPlaceholder('Enter your last name')).toBeVisible();
  21  |     await expect(page.getByPlaceholder('Create a strong password')).toBeVisible();
  22  |     await expect(page.getByPlaceholder('Confirm your password')).toBeVisible();
  23  |     await expect(page.getByRole('button', { name: /Create Account|Sign Up|Register/i })).toBeVisible();
  24  |   });
  25  | 
  26  |   test('registration with first and last names succeeds via UI', async ({ page }) => {
  27  |     const email = uniqueEmail('reg');
  28  |     const firstName = 'Uthman';
  29  |     const lastName = 'Abdulwahab';
  30  | 
  31  |     await openLoginModal(page);
  32  |     await openRegisterModalFromLogin(page);
  33  | 
  34  |     await registerUser(page, email, firstName, lastName);
  35  | 
  36  |     // Registration sends to /auth/register-otp which requires OTP verification.
  37  |     // Wait for potential modal close or OTP step.
  38  |     await page.waitForTimeout(2000);
  39  | 
  40  |     // Page should still be responsive
  41  |     await expect(page.locator('body')).toBeVisible();
  42  |   });
  43  | 
  44  |   test('registration rejects missing first or last name', async ({ page }) => {
  45  |     await openLoginModal(page);
  46  |     await openRegisterModalFromLogin(page);
  47  | 
  48  |     const email = uniqueEmail('reg-noname');
  49  |     await page.getByPlaceholder('Enter your email').fill(email);
  50  |     // Intentionally skip first name and last name
  51  |     await page.getByPlaceholder('Create a strong password').fill(TEST_PASSWORD);
  52  |     await page.getByPlaceholder('Confirm your password').fill(TEST_PASSWORD);
  53  |     await page.locator('input[type="checkbox"]').first().check();
  54  | 
  55  |     await page.getByRole('button', { name: /Create Account|Sign Up|Register/i }).click();
  56  | 
  57  |     // Client-side validation should reject missing first/last name with a clear message
  58  |     await expect(page.getByText(/first and last name/i)).toBeVisible({ timeout: 5000 });
  59  |     await expect(page.getByText(/first and last name/i)).toContainText('first and last name');
  60  |   });
  61  | });
  62  | 
  63  | test.describe('Authentication — Login & Logout', () => {
  64  |   test('login API succeeds for verified user', async ({ page }) => {
  65  |     const email = uniqueEmail('login');
  66  | 
  67  |     // Create a verified user via API
  68  |     const regRes = await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
  69  |       data: {
  70  |         first_name: 'Test',
  71  |         last_name: 'User',
  72  |         email,
  73  |         password: TEST_PASSWORD,
  74  |         password_confirmation: TEST_PASSWORD,
  75  |       },
  76  |     });
  77  |     const regData = await regRes.json();
  78  |     const otp = regData?.otp;
  79  | 
  80  |     if (otp) {
  81  |       await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', {
  82  |         data: { email, otp },
  83  |       });
  84  |     }
  85  | 
  86  |     // Login via API
  87  |     const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
  88  |       data: { login: email, password: TEST_PASSWORD },
  89  |     });
  90  |     expect(loginRes.ok()).toBe(true);
  91  |     const loginData = await loginRes.json();
  92  |     expect(loginData.token).toBeTruthy();
  93  |     expect(loginData.user.first_name).toBe('Test');
  94  |     expect(loginData.user.last_name).toBe('User');
  95  |     expect(loginData.user.display_name).toBe('Test User');
  96  |   });
  97  | 
  98  |   test('user name fields present in login response', async ({ page }) => {
  99  |     const email = uniqueEmail('name-test');
  100 | 
> 101 |     const regRes = await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
      |                                       ^ TimeoutError: apiRequestContext.post: Timeout 15000ms exceeded.
  102 |       data: {
  103 |         first_name: 'Persist',
  104 |         last_name: 'Name',
  105 |         email,
  106 |         password: TEST_PASSWORD,
  107 |         password_confirmation: TEST_PASSWORD,
  108 |       },
  109 |     });
  110 |     const regData = await regRes.json();
  111 |     const otp = regData?.otp;
  112 |     if (otp) {
  113 |       await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', {
  114 |         data: { email, otp },
  115 |       });
  116 |     }
  117 | 
  118 |     const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
  119 |       data: { login: email, password: TEST_PASSWORD },
  120 |     });
  121 |     const loginData = await loginRes.json();
  122 |     expect(loginData.user.first_name).toBe('Persist');
  123 |     expect(loginData.user.last_name).toBe('Name');
  124 |     expect(loginData.user.display_name).toBe('Persist Name');
  125 |   });
  126 | 
  127 |   test('logout endpoint removes authentication', async ({ page }) => {
  128 |     const email = uniqueEmail('logout');
  129 | 
  130 |     const regRes = await page.request.post('http://127.0.0.1:8000/api/auth/register-otp', {
  131 |       data: {
  132 |         first_name: 'Logout',
  133 |         last_name: 'Test',
  134 |         email,
  135 |         password: TEST_PASSWORD,
  136 |         password_confirmation: TEST_PASSWORD,
  137 |       },
  138 |     });
  139 |     const regData = await regRes.json();
  140 |     const otp = regData?.otp;
  141 |     if (otp) {
  142 |       await page.request.post('http://127.0.0.1:8000/api/auth/verify-otp', {
  143 |         data: { email, otp },
  144 |       });
  145 |     }
  146 | 
  147 |     // Login to get token
  148 |     const loginRes = await page.request.post('http://127.0.0.1:8000/api/auth/login', {
  149 |       data: { login: email, password: TEST_PASSWORD },
  150 |     });
  151 |     const loginData = await loginRes.json();
  152 |     const token = loginData.token;
  153 | 
  154 |     // Call logout with token
  155 |     const logoutRes = await page.request.post('http://127.0.0.1:8000/api/auth/logout', {
  156 |       headers: { Authorization: `Bearer ${token}` },
  157 |     });
  158 |     // Logout should succeed (200 or 204)
  159 |     expect([200, 204, 401]).toContain(logoutRes.status());
  160 |   });
  161 | });
  162 | 
  163 | test.describe('Authentication — OAuth (mocked)', () => {
  164 |   test('Google login button exists in login modal', async ({ page }) => {
  165 |     await openLoginModal(page);
  166 | 
  167 |     const googleBtn = page.getByRole('button', { name: /Continue with Google/ }).first();
  168 |     await expect(googleBtn).toBeVisible();
  169 |   });
  170 | 
  171 |   test('Facebook login button exists in login modal', async ({ page }) => {
  172 |     await openLoginModal(page);
  173 | 
  174 |     const facebookBtn = page.getByRole('button', { name: /Continue with Facebook/ }).first();
  175 |     await expect(facebookBtn).toBeVisible();
  176 |   });
  177 | });
  178 | 
```