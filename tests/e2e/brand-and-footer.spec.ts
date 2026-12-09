import { test, expect } from '@playwright/test';

test.describe('Custom Brand Name & Ray Footer', () => {
  test('displays footer and lets manager customize & reset brand name in Pengaturan', async ({ page }) => {
    await page.goto('/');

    // LoginPage should show footer
    await expect(page.getByText('Dibuat dengan')).toBeVisible();
    await expect(page.getByText('oleh Ray')).toBeVisible();

    // Login as Manager (Bendahara)
    await page.getByLabel('Alamat Email').fill('bendahara@safir.org');
    await page.getByLabel('Kata Sandi').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Masuk ke Sistem/i }).click();

    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' }).first()).toBeVisible();

    // Workspace footer visible
    const footer = page.locator('footer');
    await expect(footer).toContainText('Dibuat dengan');
    await expect(footer).toContainText('oleh Ray');

    // Open Pengaturan -> Umum -> Identitas & Brand Aplikasi
    await page.getByRole('button', { name: /Pengaturan/i }).click();
    await expect(page.getByText('Identitas & Brand Aplikasi')).toBeVisible();

    const brandInput = page.getByLabel('Nama Brand');
    await brandInput.fill('Safir Treasury');

    // Save brand card form
    const brandForm = page.locator('form').filter({ has: brandInput });
    await brandForm.getByRole('button', { name: /Simpan/i }).click();

    await expect(page.getByText('Nama brand berhasil diperbarui.')).toBeVisible();
    await expect(page.locator('header')).toContainText('Safir Treasury');
    await expect(footer).toContainText('Safir Treasury');

    // Verify persistence across reload
    await page.reload();
    await expect(page.locator('header')).toContainText('Safir Treasury');
    await expect(page.locator('footer')).toContainText('Safir Treasury');

    // Reset back to default Next-Cash
    await page.getByRole('button', { name: /Pengaturan/i }).click();
    await page.getByRole('button', { name: 'Reset Default' }).click();
    await expect(page.locator('header')).toContainText('Next-Cash');
  });
});
