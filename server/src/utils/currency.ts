export const SUPPORTED_CURRENCIES = [
  'IDR',
  'USD',
  'EUR',
  'SGD',
  'MYR',
  'SAR',
  'AUD',
  'GBP',
  'JPY',
  'CNY',
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  decimals: number;
  excelNumFmt: string;
}

export const CURRENCY_META: Record<CurrencyCode, CurrencyMeta> = {
  IDR: { code: 'IDR', symbol: 'Rp', name: 'Rupiah Indonesia', decimals: 0, excelNumFmt: '#,##0' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2, excelNumFmt: '#,##0.00' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2, excelNumFmt: '#,##0.00' },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2, excelNumFmt: '#,##0.00' },
  MYR: { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', decimals: 2, excelNumFmt: '#,##0.00' },
  SAR: { code: 'SAR', symbol: 'SAR', name: 'Saudi Riyal', decimals: 2, excelNumFmt: '#,##0.00' },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2, excelNumFmt: '#,##0.00' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2, excelNumFmt: '#,##0.00' },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0, excelNumFmt: '#,##0' },
  CNY: { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', decimals: 2, excelNumFmt: '#,##0.00' },
};

export function isSupportedCurrency(code: string): code is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(code.toUpperCase());
}

export function normalizeCurrency(code?: string | null, fallback: CurrencyCode = 'IDR'): CurrencyCode {
  if (!code) return fallback;
  const upper = code.trim().toUpperCase();
  return isSupportedCurrency(upper) ? upper : fallback;
}

export function getCurrencyMeta(code?: string | null): CurrencyMeta {
  return CURRENCY_META[normalizeCurrency(code)];
}

export function roundForCurrency(amount: number, currency?: string | null): number {
  if (!Number.isFinite(amount)) return 0;
  const { decimals } = getCurrencyMeta(currency);
  const factor = Math.pow(10, decimals);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

export function buildConversionNote(params: {
  sourceCurrency?: string | null;
  targetCurrency?: string | null;
  originalTotalPrice?: number | null;
  exchangeRate?: number | null;
}): string | null {
  const src = normalizeCurrency(params.sourceCurrency);
  const dst = normalizeCurrency(params.targetCurrency);
  if (src === dst) return null;

  const rate = Number(params.exchangeRate);
  if (!Number.isFinite(rate) || rate <= 0) return null;

  const orig = Number(params.originalTotalPrice);
  const srcMeta = getCurrencyMeta(src);
  const origFormatted = Number.isFinite(orig)
    ? new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: srcMeta.decimals,
      }).format(roundForCurrency(orig, src))
    : '0';

  const rateFormatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: rate >= 1 ? 4 : 8,
  }).format(rate);

  return `Konversi ${src} ${origFormatted} → ${dst} (Kurs 1 ${src} = ${rateFormatted} ${dst})`;
}
