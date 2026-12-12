import { test, expect } from '@playwright/test';

test.describe('NextCash Brand, Optional Organization Name, Login Screen & Ray Footer', () => {
  test('shows NextCash with optional organization name, configures web & login settings in Pengaturan, and shows nextray link in Help', async ({
    page,
  }) => {
    await page.goto('/');

    // LoginPage displays NextCash, atmospheric backdrop, and password toggle, without nextray footer
    await expect(page.getByRole('heading', { name: 'NextCash' })).toBeVisible();
    await expect(page.locator('img[src="/images/login-bg.jpg"]')).toBeVisible();
    await expect(page.getByText('oleh nextray')).toHaveCount(0);

    const passwordInput = page.locator('#login-password');
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Tampilkan teks' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');

    // Login as SUPER_ADMIN (system-wide settings owner)
    await page.getByLabel('Alamat Email').fill('admin@nextcash.io');
    await passwordInput.fill('AdminPassword123!');
    await page.getByRole('button', { name: /Masuk ke Sistem/i }).click();

    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' }).first()).toBeVisible();
    await expect(page.locator('header')).toContainText('NextCash');

    // Dashboard should NOT show footer
    await expect(page.locator('footer')).toHaveCount(0);

    // Pengaturan -> Umum should NOT show Web & Login Settings anymore
    await page.getByRole('button', { name: /Pengaturan/i }).click();
    await expect(page.getByText('Identitas & Brand Aplikasi')).toHaveCount(0);
    await expect(page.getByText('Pengaturan Web & Halaman Masuk')).toHaveCount(0);

    // Open Admin -> Pengaturan Web: Web & Login Settings card is visible here
    await page.locator('button[title="Manajemen Sistem"]').click();
    await page.getByRole('button', { name: 'Pengaturan Web' }).click();
    await expect(page.getByText('Pengaturan Web & Halaman Masuk')).toBeVisible();

    // Set optional organization name
    const orgInput = page.getByLabel('Nama Organisasi / Yayasan (Opsional)');
    await orgInput.fill('Cinta Kasih Fatimah Foundation');
    const orgForm = page.locator('form').filter({ has: orgInput });
    await orgForm.getByRole('button', { name: /Simpan/i }).click();
    await expect(page.getByText('Nama organisasi berhasil diperbarui.')).toBeVisible();
    await expect(page.locator('header')).toContainText('NextCash untuk Cinta Kasih Fatimah Foundation');

    // Switch to Minimalis mode, save, verify, then reset back to Default
    await page.getByRole('button', { name: 'Minimalis', exact: true }).click();
    const bgForm = page.locator('form').filter({ hasText: 'Mode Latar' });
    await bgForm.getByRole('button', { name: /Simpan/i }).click();
    await expect(page.getByText('Tampilan halaman masuk berhasil diperbarui.')).toBeVisible();

    await bgForm.getByRole('button', { name: 'Reset Default' }).click();
    await expect(page.getByText('Tampilan halaman masuk berhasil diperbarui.')).toBeVisible();

    // Open Bantuan and verify footer appears at bottom with NextCash + org & clickable nextray link
    await page.getByRole('button', { name: 'Bantuan' }).click();
    const footer = page.locator('footer');
    await expect(footer).toBeVisible();
    await expect(footer).toContainText('NextCash untuk Cinta Kasih Fatimah Foundation');
    await expect(footer).toContainText('Dibuat dengan');
    const nextrayLink = footer.getByRole('link', { name: 'nextray' });
    await expect(nextrayLink).toBeVisible();
    await expect(nextrayLink).toHaveAttribute('href', 'https://nextray.id');

    // Clean up optional organization name back to empty via Admin -> Pengaturan Web
    await page.locator('button[title="Manajemen Sistem"]').click();
    await page.getByRole('button', { name: 'Pengaturan Web' }).click();
    await orgInput.fill('');
    await orgForm.getByRole('button', { name: /Simpan/i }).click();
    await expect(page.getByText('Nama organisasi berhasil diperbarui.')).toBeVisible();
  });
});
