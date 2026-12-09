import { test, expect } from '@playwright/test';

test.describe('Language Switcher (ID / EN)', () => {
  test('switches language on LoginPage and updates <html lang>', async ({ page }) => {
    await page.goto('/');

    const switcher = page.getByRole('group', { name: 'Bahasa / Language' });
    await expect(switcher).toBeVisible();

    // Default should be Indonesian
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    await expect(page.getByLabel('Alamat Email')).toBeVisible();
    await expect(page.getByLabel('Kata Sandi')).toBeVisible();
    await expect(page.getByRole('button', { name: /Masuk ke Sistem/i })).toBeVisible();

    // Switch to English
    await switcher.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByLabel('Email Address')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign In/i })).toBeVisible();

    // Switch back to Indonesian
    await switcher.getByRole('button', { name: 'ID', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    await expect(page.getByRole('button', { name: /Masuk ke Sistem/i })).toBeVisible();
  });

  test('persists selected language across login, navigation, and page reload', async ({ page }) => {
    await page.goto('/');

    const switcher = page.getByRole('group', { name: 'Bahasa / Language' });
    await switcher.getByRole('button', { name: 'EN', exact: true }).click();

    await page.getByLabel('Email Address').fill('staf@safir.org');
    await page.getByLabel('Password').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Sign In/i }).click();

    // Dashboard in English
    await expect(page.getByRole('heading', { name: 'Financial Summary' })).toBeVisible();
    await expect(page.getByText('TOTAL EXPENSES')).toBeVisible();
    await expect(page.getByText('BUDGET LIMIT')).toBeVisible();
    await expect(page.getByText('REMAINING BUDGET')).toBeVisible();

    // Navigate to Transactions in English
    await page.locator('button[title="Transactions"]').click();
    await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Add Transaction/i })).toBeVisible();

    // Reload page and confirm EN persists via localStorage (nextcash_lang)
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Financial Summary' })).toBeVisible();

    const storedLang = await page.evaluate(() => localStorage.getItem('nextcash_lang'));
    expect(storedLang).toBe('en');

    // Switch back to ID and verify Indonesian UI is restored
    await page.getByRole('group', { name: 'Bahasa / Language' }).getByRole('button', { name: 'ID', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' })).toBeVisible();

    await page.locator('button[title="Transaksi"]').click();
    await expect(page.getByRole('heading', { name: 'Transaksi' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tambah Transaksi/i })).toBeVisible();
  });
});
