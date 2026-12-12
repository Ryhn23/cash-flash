import { test, expect } from '@playwright/test';

test.describe('Mobile Viewport UX (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('supports bottom navigation, mobile cards, collapsible filters, bottom-sheet modals, and zero horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/');

    // Login
    await page.getByLabel('Alamat Email').fill('bendahara@safir.org');
    await page.getByLabel('Kata Sandi').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Masuk ke Sistem/i }).click();

    await expect(page.locator('header button[title="Pilih Grup"]')).toContainText('KAS UTAMA SAFIR');
    await page.locator('header button[title="Pilih Grup"]').click();
    await page.locator('header').getByRole('button', { name: /BELANJA SAFIR/i }).click();
    await expect(page.locator('header button[title="Pilih Grup"]')).toContainText('BELANJA SAFIR');
    await expect(page.locator('header h1')).toBeHidden();
    await expect(page.locator('header').getByRole('button', { name: /Aktivitas/i })).toBeHidden();

    const assertNoHorizontalOverflow = async () => {
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    };

    // Dashboard check
    await assertNoHorizontalOverflow();

    // Bottom Navigation bar visible on mobile
    const bottomNav = page.locator('nav[aria-label="Mobile navigation"]');
    await expect(bottomNav).toBeVisible();

    // Navigate to Ledger via Bottom Nav
    await bottomNav.getByRole('button', { name: /Transaksi/i }).click();
    await expect(page.getByRole('heading', { name: 'Daftar Transaksi' }).first()).toBeVisible();
    await assertNoHorizontalOverflow();

    // Desktop table should be hidden on mobile; mobile filter toggle should work
    await expect(page.locator('table')).toBeHidden();
    const filterBtn = page.getByRole('button', { name: /Filter/i });
    await expect(filterBtn).toBeVisible();
    await filterBtn.click();
    await expect(page.getByLabel('Filter Kategori')).toBeVisible();

    // Open Add Transaction bottom-sheet modal and close it
    await page.getByRole('button', { name: /Catat Transaksi|Tambah Transaksi/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Tutup dialog' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Navigate to Documents via Bottom Nav
    await bottomNav.getByRole('button', { name: /Dokumen/i }).click();
    await expect(page.getByRole('heading', { name: 'Arsip Dokumen & Struk' }).first()).toBeVisible();
    await assertNoHorizontalOverflow();

    // Navigate to Reports via Bottom Nav
    await bottomNav.getByRole('button', { name: /Laporan/i }).click();
    await expect(page.locator('main').getByText('Realisasi vs Anggaran')).toBeVisible();
    await assertNoHorizontalOverflow();

    // Open Menu drawer via Bottom Nav -> Pengaturan
    await bottomNav.getByRole('button', { name: /Menu/i }).click();
    await page.getByRole('button', { name: 'Pengaturan Grup' }).click();
    await expect(page.locator('main').getByText('Profil Grup')).toBeVisible();
    await assertNoHorizontalOverflow();

    // Open Menu drawer via Bottom Nav -> Bantuan
    await bottomNav.getByRole('button', { name: /Menu/i }).click();
    await page.getByRole('button', { name: 'Bantuan' }).click();
    await expect(page.locator('main footer')).toBeVisible();
    await assertNoHorizontalOverflow();
  });
});
