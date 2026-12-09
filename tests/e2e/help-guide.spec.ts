import { test, expect } from '@playwright/test';

test.describe('Help & Documentation Page', () => {
  test('opens from sidebar, filters sections & search, switches ID/EN, and deep-links to modules', async ({ page }) => {
    await page.goto('/');

    // Login as Staf (Editor)
    await page.getByLabel('Alamat Email').fill('staf@safir.org');
    await page.getByLabel('Kata Sandi').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Masuk ke Sistem/i }).click();

    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' }).first()).toBeVisible();

    // Open Help from Sidebar bottom utility button
    await page.getByRole('button', { name: 'Bantuan' }).click();
    await expect(page.getByRole('heading', { name: 'Panduan & Dokumentasi' }).first()).toBeVisible();

    // Verify core sections are visible
    await expect(page.getByText('ALUR KERJA STANDAR')).toBeVisible();
    await expect(page.getByText('MATRIKS HAK AKSES PERAN')).toBeVisible();

    // Section tab filtering
    await page.getByRole('button', { name: 'Contoh Kasus' }).click();
    await expect(page.getByText('1. Pengajuan & Pertanggungjawaban Kas Kecil Operasional')).toBeVisible();
    await expect(page.getByText('ALUR KERJA STANDAR')).not.toBeVisible();

    // Switch back to Semua and test live search
    await page.getByRole('button', { name: 'Semua' }).click();
    const searchInput = page.getByPlaceholder('Cari fitur, panduan, peran, atau FAQ...');
    await searchInput.fill('Transfer Antar Rekening');
    await expect(page.getByRole('heading', { name: 'Transfer Antar Rekening' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan (Dashboard)' })).not.toBeVisible();

    // Clear search
    await searchInput.fill('');

    // Switch language to EN and verify Help page translates
    const switcher = page.getByRole('group', { name: 'Bahasa / Language' });
    await switcher.getByRole('button', { name: 'EN', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Help & Documentation' }).first()).toBeVisible();
    await expect(page.getByText('STANDARD WORKFLOW')).toBeVisible();
    await expect(page.getByText('ROLE PERMISSION MATRIX')).toBeVisible();

    // Deep-link button navigates to target module
    await page.getByRole('button', { name: 'Open View' }).first().click();
    await expect(page.getByRole('heading', { name: 'Group Settings' }).first()).toBeVisible();
  });
});
