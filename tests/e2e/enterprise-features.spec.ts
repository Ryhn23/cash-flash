import { test, expect } from '@playwright/test';

test.describe('Enterprise Finance Features (Accounts, Transfer, Period Lock, Reports)', () => {
  test('MANAGER can view Reports in ID & EN, manage Cash Accounts & Period Lock', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Alamat Email').fill('bendahara@safir.org');
    await page.getByLabel('Kata Sandi').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Masuk ke Sistem/i }).click();

    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' })).toBeVisible();

    // 1. Dashboard shows Cash Accounts strip
    await expect(page.getByText('Total Saldo Kas:')).toBeVisible();
    await expect(page.getByText('Kas Utama').first()).toBeVisible();

    // 2. Reports Page in ID and EN
    await page.locator('button[title="Laporan Keuangan"]').click();
    await expect(page.getByRole('heading', { name: 'Laporan Keuangan' })).toBeVisible();
    await expect(page.getByText('Saldo per Rekening')).toBeVisible();
    await expect(page.getByText('Realisasi per Sub-Grup')).toBeVisible();
    await expect(page.getByRole('button', { name: /Cetak \/ PDF/i })).toBeVisible();

    // Switch to EN on Reports page
    const switcher = page.getByRole('group', { name: 'Bahasa / Language' });
    await switcher.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Financial Reports' })).toBeVisible();
    await expect(page.getByText('Cash Flow by Account')).toBeVisible();
    await expect(page.getByText('Actuals by Sub-Group')).toBeVisible();
    await expect(page.getByRole('button', { name: /Print \/ PDF/i })).toBeVisible();

    // Switch back to ID
    await switcher.getByRole('button', { name: 'ID', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Laporan Keuangan' })).toBeVisible();

    // 3. Settings: Accounts & Period Lock (close then reopen test month to keep DB clean)
    await page.locator('button[title="Pengaturan Grup"]').click();
    await expect(page.getByRole('heading', { name: 'Pengaturan Grup' })).toBeVisible();

    // Rekening tab
    await page.getByRole('button', { name: /Rekening Kas/i }).click();
    await expect(page.getByText('Kas Utama').first()).toBeVisible();

    // Tutup Buku tab: close 2026-09, verify Closed badge, then reopen 2026-09
    await page.getByRole('button', { name: /Tutup Buku/i }).click();
    await page.locator('input[type="month"]').fill('2026-09');
    await page.locator('form').getByRole('button', { name: 'Tutup Buku' }).click();
    await expect(page.getByText('2026-09')).toBeVisible();
    await expect(page.getByText('Ditutup').first()).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Buka Kembali' }).first().click();
    await expect(page.getByRole('button', { name: 'Buka Kembali' })).toHaveCount(0);
  });
});
