export type LocaleLang = 'id' | 'en';

/**
 * Format number as Indonesian Rupiah (e.g. Rp 18.500.000)
 */
export function formatRupiah(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return 'Rp 0';
  }
  const formatted = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);

  return formatted;
}

/**
 * Format quantity with locale-aware decimal separator
 */
export function formatQuantity(qty: number | null | undefined, lang: LocaleLang = 'id'): string {
  if (qty === null || qty === undefined || isNaN(qty)) return '0';
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'id-ID', {
    maximumFractionDigits: 2,
  }).format(qty);
}

/**
 * Format date to human-readable format (e.g. 18 Okt 2026 / Oct 18, 2026)
 */
export function formatDateIndo(dateStr: string | null | undefined, lang: LocaleLang = 'id'): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return dateStr;
  }
}

export const formatDate = formatDateIndo;

/**
 * Format compact Rupiah for chart axes and donut center labels
 */
export function formatCompactRupiah(amount: number | null | undefined, lang: LocaleLang = 'id'): string {
  if (amount === null || amount === undefined || isNaN(amount)) return 'Rp 0';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '');
    return lang === 'en' ? `${sign}Rp ${val}B` : `${sign}Rp ${val} M`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return lang === 'en' ? `${sign}Rp ${val}M` : `${sign}Rp ${val} Jt`;
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000);
    return lang === 'en' ? `${sign}Rp ${val}K` : `${sign}Rp ${val} Rb`;
  }
  return formatRupiah(amount);
}

/**
 * Parse raw string to positive integer Rupiah
 */
export function parseRupiahInput(value: string): number {
  const cleanStr = value.replace(/[^0-9]/g, '');
  return parseInt(cleanStr, 10) || 0;
}
