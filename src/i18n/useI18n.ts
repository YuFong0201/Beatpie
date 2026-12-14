import { create } from 'zustand';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { ru } from './locales/ru';
import { zhCN } from './locales/zh-CN';
import { zhTW } from './locales/zh-TW';
import type { Locale, TranslationMessages } from './types';

export const LOCALE_STORAGE_KEY = 'beatpie-studio:locale:v1';

export const MESSAGES_BY_LOCALE: Record<Locale, TranslationMessages> = {
  'zh-TW': zhTW,
  en,
  'zh-CN': zhCN,
  ja,
  ko,
  fr,
  es,
  ru,
};

export function resolveSupportedLocale(raw?: string | null): Locale {
  if (!raw) return 'zh-TW';
  const norm = raw.trim().toLowerCase();
  if (norm === 'zh-tw' || norm === 'zh-hk' || norm === 'zh-mo' || norm.includes('hant')) {
    return 'zh-TW';
  }
  if (norm === 'zh-cn' || norm === 'zh-sg' || norm.includes('hans') || norm === 'zh') {
    return 'zh-CN';
  }
  if (norm.startsWith('en')) return 'en';
  if (norm.startsWith('ja')) return 'ja';
  if (norm.startsWith('ko')) return 'ko';
  if (norm.startsWith('fr')) return 'fr';
  if (norm.startsWith('es')) return 'es';
  if (norm.startsWith('ru')) return 'ru';
  return 'zh-TW';
}

function getInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'zh-TW';
  try {
    const saved = window.localStorage?.getItem(LOCALE_STORAGE_KEY);
    if (saved && saved in MESSAGES_BY_LOCALE) {
      return saved as Locale;
    }
  } catch {
    // Ignore storage errors
  }
  return resolveSupportedLocale(window.navigator?.language);
}

interface I18nStore {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const initialLocale = getInitialLocale();
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLocale;
}

export const useI18nStore = create<I18nStore>((set) => ({
  locale: initialLocale,
  setLocale: (locale) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
      } catch {
        // Ignore storage errors
      }
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    set({ locale });
  },
}));

export function useI18n() {
  const locale = useI18nStore((s) => s.locale);
  const setLocale = useI18nStore((s) => s.setLocale);
  const t = MESSAGES_BY_LOCALE[locale];
  return { locale, setLocale, t };
}
