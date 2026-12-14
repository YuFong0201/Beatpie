import { describe, expect, it } from 'vitest';
import { LOCALE_OPTIONS } from '../types';
import {
  MESSAGES_BY_LOCALE,
  resolveSupportedLocale,
  useI18nStore,
} from '../useI18n';

describe('i18n multi-language support (8 locales)', () => {
  it('provides complete translations for all 8 locales including all 10 instruments', () => {
    expect(LOCALE_OPTIONS).toHaveLength(8);
    for (const opt of LOCALE_OPTIONS) {
      const dict = MESSAGES_BY_LOCALE[opt.code];
      expect(dict).toBeDefined();
      expect(Object.keys(dict.instruments)).toHaveLength(10);
      expect(dict.settings.aboutTitle.length).toBeGreaterThan(0);
      expect(dict.settings.reportBug.length).toBeGreaterThan(0);
      expect(dict.timeline.segmentsCount(2, 6).length).toBeGreaterThan(0);
    }
  });

  it('resolves browser navigator.language strings accurately', () => {
    expect(resolveSupportedLocale('zh-TW')).toBe('zh-TW');
    expect(resolveSupportedLocale('zh-Hant-HK')).toBe('zh-TW');
    expect(resolveSupportedLocale('zh-CN')).toBe('zh-CN');
    expect(resolveSupportedLocale('en-US')).toBe('en');
    expect(resolveSupportedLocale('ja-JP')).toBe('ja');
    expect(resolveSupportedLocale('ko-KR')).toBe('ko');
    expect(resolveSupportedLocale('fr-FR')).toBe('fr');
    expect(resolveSupportedLocale('es-ES')).toBe('es');
    expect(resolveSupportedLocale('ru-RU')).toBe('ru');
    expect(resolveSupportedLocale('de-DE')).toBe('zh-TW');
  });

  it('switches locale cleanly in useI18nStore and updates document.documentElement.lang', () => {
    useI18nStore.getState().setLocale('ja');
    expect(useI18nStore.getState().locale).toBe('ja');
    expect(document.documentElement.lang).toBe('ja');

    useI18nStore.getState().setLocale('zh-TW');
    expect(useI18nStore.getState().locale).toBe('zh-TW');
  });
});
