import { expect, test } from '@playwright/test';

test.describe('Phase 0 app shells & theme toggle', () => {
  test('renders public landing page with sign-in options and toggles dark mode', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Find a real open slot nearby/i })).toBeVisible();
    await expect(page.getByText(/Customer Sign In/i)).toBeVisible();
    await expect(page.getByText(/Shop Owner/i)).toBeVisible();
    await expect(page.getByText(/Admin Console/i)).toBeVisible();

    const html = page.locator('html');
    await page.getByRole('button', { name: /dark mode/i }).click();
    await expect(html).toHaveClass(/dark/);
  });

  test('renders unified login page with Team and Customer OTP tabs', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Welcome to QwikSlot/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Owner \/ Staff \/ Admin/i })).toBeVisible();
    await page.getByRole('tab', { name: /Customer \(OTP\)/i }).click();
    await expect(page.getByLabel(/Mobile number/i)).toBeVisible();
  });

  test('redirects unauthenticated access to protected areas to /login', async ({ page }) => {
    for (const path of ['/account', '/dashboard', '/admin']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('switches UI language across English, Telugu, and Hindi', async ({ page }) => {
    await page.goto('/');
    const select = page.locator('#locale-select');
    await select.selectOption('te');
    await expect(page.getByRole('heading', { name: /సమీపంలో అందుబాటులో ఉన్న స్లాట్/i })).toBeVisible();
    await select.selectOption('hi');
    await expect(page.getByRole('heading', { name: /पास में असली खाली स्लॉट खोजें/i })).toBeVisible();
    await select.selectOption('en');
    await expect(page.getByRole('heading', { name: /Find a real open slot nearby/i })).toBeVisible();
  });

  test('renders Not Found state for unapproved shop slug when DB is unavailable', async ({ page }) => {
    await page.goto('/s/velvet-boutique-hyd');
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  });
});

