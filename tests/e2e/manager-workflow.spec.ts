import { test, expect } from '@playwright/test';

test.describe('E2E Stage 3: GROUP_MANAGER User Workflow (Anomaly Resolution & Group Governance)', () => {
  test.beforeEach(async ({ page }) => {
    // Login as GROUP_MANAGER (Bendahara)
    await page.goto('/');
    await page.getByLabel('Alamat Email').fill('bendahara@safir.org');
    await page.getByLabel('Kata Sandi').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Masuk/i }).click();
    await expect(page.locator('header')).toContainText('Fathir Bendahara');
    // Switch from Main Group (KAS UTAMA SAFIR) to Sub-Group (BELANJA SAFIR) for operational ledger/KPI checks
    await page.locator('header').getByRole('button', { name: /KAS UTAMA SAFIR/i }).click();
    await page.getByRole('button', { name: /BELANJA SAFIR/i }).click();
    await expect(page.locator('header')).toContainText('BELANJA SAFIR');
  });

  test('MANAGER can review Dashboard KPIs and Category Breakdown', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' })).toBeVisible();

    // Verify KPI Cards are present on Sub-Group
    await expect(page.getByText('TOTAL PENGELUARAN')).toBeVisible();
    await expect(page.getByText('PAGU PROGRAM')).toBeVisible();
    await expect(page.getByText('SISA PAGU')).toBeVisible();
    await expect(page.getByText('JUMLAH TRANSAKSI')).toBeVisible();
    await expect(page.getByText('STATUS SALDO')).toBeVisible();

    // Verify Category Breakdown Table
    await expect(page.getByRole('heading', { name: 'Pengeluaran per Kategori' })).toBeVisible();
  });

  test('MANAGER can verify duplicate transaction and resolve anomaly flag', async ({ page }) => {
    // Navigate to Ledger
    await page.locator('button[title="Transaksi"]').click();
    await expect(page.getByRole('heading', { name: 'Transaksi' })).toBeVisible();

    // Find row with "Bukan Ganda" button (only GROUP_MANAGER has canManage: true)
    const bukanGandaBtn = page.getByRole('button', { name: 'Bukan Ganda' }).first();

    if (await bukanGandaBtn.isVisible()) {
      await bukanGandaBtn.click();

      // Modal opens
      const modal = page.locator('div[role="dialog"]');
      await expect(modal).toBeVisible();
      await expect(modal.getByRole('heading', { name: 'Konfirmasi Transaksi Ganda' })).toBeVisible();

      // Fill mandatory verification note
      const noteInput = modal.locator('textarea');
      await noteInput.fill('Pengeluaran terpisah untuk sesi pagi dan sore yang sah');

      // Click Confirm
      await modal.getByRole('button', { name: /Bukan Ganda/i }).click();
      await expect(modal).not.toBeVisible();

      // Verify row status updated to Terverifikasi
      await expect(page.locator('table')).toContainText('Terverifikasi');
    }
  });

  test('MANAGER can update group settings and budget limit', async ({ page }) => {
    // Navigate to Group Settings
    await page.locator('button[title="Pengaturan Grup"]').click();
    await expect(page.getByRole('heading', { name: 'Pengaturan Grup & Anggaran' })).toBeVisible();

    // Fill new budget limit
    const budgetInput = page.locator('input[value*="Rp"]').first();
    await budgetInput.fill('85000000');

    // Submit settings form
    await page.getByRole('button', { name: 'Simpan Perubahan' }).first().click();

    // Verify alert message
    await expect(page.getByText('Pengaturan grup berhasil disimpan!')).toBeVisible();
  });

  test('MANAGER can open Audit Trail drawer and inspect live log entries', async ({ page }) => {
    // Open Audit Trail drawer
    await page.getByTitle(/Riwayat Aktivitas/i).first().click();

    // Verify drawer is open with heading "Riwayat Aktivitas & Log"
    const drawer = page.locator('.fixed.inset-y-0.right-0');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('heading', { name: /Riwayat/i })).toBeVisible();

    // Close drawer via xmark button
    await drawer.locator('button:has(i.fa-xmark)').click();
    await expect(drawer).not.toBeVisible();
  });
});
