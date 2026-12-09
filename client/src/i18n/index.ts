import { useAppStore } from '../store/useAppStore.js';
import { idTranslations, type TranslationKey } from './id.js';
import { enTranslations } from './en.js';

export type Language = 'id' | 'en';
export type { TranslationKey };

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
  id: idTranslations,
  en: enTranslations,
};

export function translate(
  lang: Language,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[lang] || DICTIONARIES.id;
  let template = dict[key] ?? idTranslations[key] ?? key;

  if (params) {
    for (const [k, v] of Object.entries(params)) {
      template = template.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }

  return template;
}

export function useTranslation() {
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);

  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(language, key, params);

  return { t, lang: language, setLanguage };
}
