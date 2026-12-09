import { test, expect } from '@playwright/test';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test.describe('Documents Vault (Arsip Dokumen & Struk)', () => {
  test('MANAGER can upload, rename, switch ID/EN, and delete a document in DocumentsPage', async ({ page }) => {
    const ts = Date.now();
    const initialTitle = `Nota Uji Arsip ${ts}`;
    const renamedTitle = `Nota Uji Renamed ${ts}`;

    await page.goto('/');
    await page.getByLabel('Alamat Email').fill('bendahara@safir.org');
    await page.getByLabel('Kata Sandi').fill('SafirPassword123!');
    await page.getByRole('button', { name: /Masuk ke Sistem/i }).click();

    await expect(page.getByRole('heading', { name: 'Ringkasan Keuangan' })).toBeVisible();

    // Navigate to Documents tab
    await page.locator('button[title="Arsip Dokumen & Struk"]').click();
    await expect(page.getByRole('heading', { name: 'Arsip Dokumen & Struk' }).first()).toBeVisible();

    // Upload a new document with custom title
    await page.getByRole('button', { name: /Unggah Dokumen/i }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'struk-uji.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await page.getByPlaceholder(/Contoh: Nota ATK Tokopedia/i).fill(initialTitle);
    await page.locator('form').getByRole('button', { name: /Unggah Dokumen/i }).click();

    await expect(page.getByRole('button', { name: initialTitle })).toBeVisible();

    // Open detail modal & rename
    await page.getByRole('button', { name: initialTitle }).click();
    await page.getByLabel(/Nama Dokumen/i).fill(renamedTitle);
    await page.getByRole('button', { name: /Simpan Perubahan/i }).click();
    await expect(page.getByRole('button', { name: renamedTitle })).toBeVisible();

    // Verify EN language switch on DocumentsPage
    const switcher = page.getByRole('group', { name: 'Bahasa / Language' });
    await switcher.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Receipts & Documents' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Export Excel/i })).toBeVisible();

    // Switch back to ID and delete test document to leave DB clean
    await switcher.getByRole('button', { name: 'ID', exact: true }).click();
    const row = page.locator('tr', { hasText: renamedTitle });
    page.once('dialog', (dialog) => dialog.accept());
    await row.locator('button[title="Hapus"]').click();
    await expect(page.getByRole('button', { name: renamedTitle })).toHaveCount(0);
  });
});
