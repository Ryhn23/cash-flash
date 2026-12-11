export type LocaleLang = 'id' | 'en';

export type CurrencyCode =
  | 'IDR'
  | 'USD'
  | 'EUR'
  | 'SGD'
  | 'MYR'
  | 'SAR'
  | 'AUD'
  | 'GBP'
  | 'JPY'
  | 'CNY';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  nameId: string;
  nameEn: string;
  decimals: number;
  locale: string;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyConfig[] = [
  { code: 'IDR', symbol: 'Rp', nameId: 'Rupiah Indonesia', nameEn: 'Indonesian Rupiah', decimals: 0, locale: 'id-ID' },
  { code: 'USD', symbol: '$', nameId: 'Dolar AS', nameEn: 'US Dollar', decimals: 2, locale: 'en-US' },
  { code: 'EUR', symbol: '€', nameId: 'Euro', nameEn: 'Euro', decimals: 2, locale: 'en-IE' },
  { code: 'SGD', symbol: 'S$', nameId: 'Dolar Singapura', nameEn: 'Singapore Dollar', decimals: 2, locale: 'en-SG' },
  { code: 'MYR', symbol: 'RM', nameId: 'Ringgit Malaysia', nameEn: 'Malaysian Ringgit', decimals: 2, locale: 'ms-MY' },
  { code: 'SAR', symbol: 'SAR', nameId: 'Riyal Saudi', nameEn: 'Saudi Riyal', decimals: 2, locale: 'en-US' },
  { code: 'AUD', symbol: 'A$', nameId: 'Dolar Australia', nameEn: 'Australian Dollar', decimals: 2, locale: 'en-AU' },
  { code: 'GBP', symbol: '£', nameId: 'Pound Inggris', nameEn: 'British Pound', decimals: 2, locale: 'en-GB' },
  { code: 'JPY', symbol: '¥', nameId: 'Yen Jepang', nameEn: 'Japanese Yen', decimals: 0, locale: 'ja-JP' },
  { code: 'CNY', symbol: '¥', nameId: 'Yuan Tiongkok', nameEn: 'Chinese Yuan', decimals: 2, locale: 'zh-CN' },
] as const;

const CURRENCY_MAP = new Map<string, CurrencyConfig>(
  SUPPORTED_CURRENCIES.map((c) => [c.code, c])
);

export function getCurrencyConfig(code?: string | null): CurrencyConfig {
  if (code) {
    const upper = code.trim().toUpperCase();
    const found = CURRENCY_MAP.get(upper);
    if (found) return found;
  }
  return SUPPORTED_CURRENCIES[0];
}

export function getCurrencySymbol(code?: string | null): string {
  return getCurrencyConfig(code).symbol;
}

export function getCurrencyDecimals(code?: string | null): number {
  return getCurrencyConfig(code).decimals;
}

export function getCurrencyPlaceholder(code?: string | null): string {
  return `${getCurrencySymbol(code)} 0`;
}

export function roundForCurrency(amount: number, currency?: string | null): number {
  if (!Number.isFinite(amount)) return 0;
  const { decimals } = getCurrencyConfig(currency);
  const factor = Math.pow(10, decimals);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

export function formatCurrency(
  amount: number,
  currency: string = 'IDR',
  lang: LocaleLang = 'id'
): string {
  const cfg = getCurrencyConfig(currency);
  if (amount == null || !Number.isFinite(amount)) return `${cfg.symbol} 0`;

  const rounded = roundForCurrency(amount, cfg.code);
  const isNegative = rounded < 0;
  const abs = Math.abs(rounded);

  if (cfg.code === 'IDR') {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(rounded);
  }

  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.0001;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: cfg.decimals > 0 && hasFraction ? 2 : 0,
    maximumFractionDigits: cfg.decimals,
  }).format(abs);

  const space = cfg.symbol.length > 2 ? ' ' : '';
  return isNegative ? `-${cfg.symbol}${space}${formatted}` : `${cfg.symbol}${space}${formatted}`;
}

export function formatCompactCurrency(
  amount: number,
  currency: string = 'IDR',
  lang: LocaleLang = 'id'
): string {
  const cfg = getCurrencyConfig(currency);
  if (!Number.isFinite(amount)) return `${cfg.symbol} 0`;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const unitLabels =
    lang === 'en'
      ? { b: 'B', m: 'M', k: 'K' }
      : { b: 'M', m: 'Jt', k: 'Rb' };

  const prefix = cfg.code === 'IDR' || cfg.symbol.length > 2 ? `${cfg.symbol} ` : cfg.symbol;

  if (abs >= 1_000_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')} ${unitLabels.b}`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')} ${unitLabels.m}`;
  }
  if (abs >= 1_000) {
    return `${sign}${prefix}${(abs / 1_000).toFixed(0)} ${unitLabels.k}`;
  }
  return `${sign}${prefix}${roundForCurrency(abs, cfg.code)}`;
}

export function parseCurrencyInput(value: string, currency: string = 'IDR'): number {
  const cfg = getCurrencyConfig(currency);
  if (!value) return 0;

  if (cfg.decimals === 0) {
    const cleaned = value.replace(/[^0-9]/g, '');
    return cleaned ? parseInt(cleaned, 10) : 0;
  }

  // Support decimal input ('.' or ',') cleanly for 2-decimal currencies
  let cleaned = value.replace(/[^0-9.,]/g, '');
  if (!cleaned) return 0;

  // If both ',' and '.' exist, treat the last separator as decimal point
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    if (lastDot > lastComma) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (lastComma !== -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (afterComma.length <= 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? roundForCurrency(parsed, cfg.code) : 0;
}

export function formatExchangeRate(rate: number, lang: LocaleLang = 'id'): string {
  if (!Number.isFinite(rate) || rate <= 0) return '0';
  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const maxFrac = rate >= 100 ? 2 : rate >= 1 ? 4 : 6;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  }).format(rate);
}

/**
 * Format integer Rupiah to Indonesian currency format (e.g. Rp 1.000.000)
 */
export function formatRupiah(amount: number): string {
  return formatCurrency(amount, 'IDR', 'id');
}

/**
 * Format compact currency for charts & badges (e.g. Rp 1,5 jt / Rp 1.5 M)
 */
export function formatCompactRupiah(amount: number, lang: LocaleLang = 'id'): string {
  return formatCompactCurrency(amount, 'IDR', lang);
}

/**
 * Format ISO date string YYYY-MM-DD to readable date (e.g. 12 Okt 2026 / Oct 12, 2026)
 */
export function formatDateIndo(dateStr: string, lang: LocaleLang = 'id'): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;

  const monthsId = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const months = lang === 'en' ? monthsEn : monthsId;

  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return dateStr;
  return lang === 'en'
    ? `${months[monthIdx]} ${day}, ${year}`
    : `${day} ${months[monthIdx]} ${year}`;
}

/**
 * Format number with localized thousands separator (e.g. 1.250,5 / 1,250.5)
 */
export function formatQuantity(qty: number, lang: LocaleLang = 'id'): string {
  if (qty == null || !Number.isFinite(qty)) return '0';
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'id-ID', {
    maximumFractionDigits: 2,
  }).format(qty);
}

/**
 * Parse currency input string back to number
 */
export function parseRupiahInput(value: string): number {
  return parseCurrencyInput(value, 'IDR');
}
