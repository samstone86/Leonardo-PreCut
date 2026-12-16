import { afterEach, describe, expect, it } from 'vitest';
import deLocale from '@/locales/de.json';
import enLocale from '@/locales/en.json';
import {
  registerLocaleDictionary,
  setLocale,
  t,
  translateBackendText,
  useI18n,
  type LocaleDictionary,
} from '@/i18n';

function flattenKeys(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, string> = {},
): Record<string, string> {
  for (const [key, value] of Object.entries(obj)) {
    if (prefix === '' && key === '_meta') {
      continue;
    }
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out[fullKey] = value;
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      flattenKeys(value as Record<string, unknown>, fullKey, out);
    }
  }
  return out;
}

function extractPlaceholders(template: string): string[] {
  const matches = template.matchAll(/\{([a-zA-Z0-9_]+)\}/g);
  const unique = new Set<string>();
  for (const match of matches) {
    if (match[1]) {
      unique.add(match[1]);
    }
  }
  return Array.from(unique).sort();
}

const bundledLocales = import.meta.glob<LocaleDictionary>('../../locales/*.json', {
  eager: true,
  import: 'default',
});

describe('i18n bundled locale files', () => {
  it('every bundled JSON file in src/locales/*.json has valid _meta metadata', () => {
    const entries = Object.entries(bundledLocales);
    expect(entries.length).toBeGreaterThanOrEqual(2);

    for (const [filePath, dict] of entries) {
      expect(dict._meta, `${filePath} missing _meta`).toBeDefined();
      expect(typeof dict._meta.code, `${filePath} _meta.code`).toBe('string');
      expect(dict._meta.code.trim().length, `${filePath} _meta.code non-empty`).toBeGreaterThan(0);
      expect(typeof dict._meta.name, `${filePath} _meta.name`).toBe('string');
      expect(dict._meta.name.trim().length, `${filePath} _meta.name non-empty`).toBeGreaterThan(0);
      expect(typeof dict._meta.englishName, `${filePath} _meta.englishName`).toBe('string');
      expect(
        dict._meta.englishName.trim().length,
        `${filePath} _meta.englishName non-empty`,
      ).toBeGreaterThan(0);
    }
  });

  it('de.json and en.json have 100% key parity and non-empty string values', () => {
    const deFlat = flattenKeys(deLocale as unknown as Record<string, unknown>);
    const enFlat = flattenKeys(enLocale as unknown as Record<string, unknown>);

    const deKeys = Object.keys(deFlat).sort();
    const enKeys = Object.keys(enFlat).sort();

    expect(deKeys).toEqual(enKeys);
    expect(deKeys.length).toBeGreaterThan(200);

    for (const key of deKeys) {
      expect(deFlat[key]?.trim().length, `de.json "${key}" must be non-empty`).toBeGreaterThan(0);
      expect(enFlat[key]?.trim().length, `en.json "${key}" must be non-empty`).toBeGreaterThan(0);
    }
  });

  it('de.json and en.json have 100% identical {param} placeholders for every key', () => {
    const deFlat = flattenKeys(deLocale as unknown as Record<string, unknown>);
    const enFlat = flattenKeys(enLocale as unknown as Record<string, unknown>);

    for (const key of Object.keys(deFlat)) {
      const deParams = extractPlaceholders(deFlat[key] ?? '');
      const enParams = extractPlaceholders(enFlat[key] ?? '');
      expect(enParams, `Placeholder mismatch for key "${key}"`).toEqual(deParams);
    }
  });
});

describe('i18n runtime engine', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('resolves keys in de and en and interpolates {param} placeholders', () => {
    expect(setLocale('de')).toBe(true);
    expect(t('nav.import')).toBe('Projekt & Import');
    expect(t('common.language')).toBe('Sprache');
    expect(t('import.clipsSummary', { total: 12, active: 9 })).toBe('12 Clips (9 aktiv)');

    expect(setLocale('en')).toBe(true);
    expect(t('nav.import')).toBe('Project & Import');
    expect(t('common.language')).toBe('Language');
    expect(t('import.clipsSummary', { total: 12, active: 9 })).toBe('12 Clips (9 active)');
  });

  it('falls back through custom -> en -> de -> key when keys are missing', () => {
    const registered = registerLocaleDictionary({
      _meta: {
        code: 'es',
        name: 'Español',
        englishName: 'Spanish',
      },
      nav: {
        import: 'Proyecto e Importación',
      },
    });
    expect(registered).toBe(true);

    // Add a de-only key to verify en -> de fallback step
    registerLocaleDictionary({
      _meta: {
        code: 'de',
        name: 'Deutsch',
        englishName: 'German',
      },
      __testOnly: {
        deOnlyKey: 'Nur auf Deutsch',
      },
    });

    expect(setLocale('es')).toBe(true);
    // Present in custom locale
    expect(t('nav.import')).toBe('Proyecto e Importación');
    // Missing in custom locale -> falls back to en
    expect(t('nav.export')).toBe('Export');
    expect(t('nav.rules')).toBe('Cut Rules');
    // Missing in custom and en -> falls back to de
    expect(t('__testOnly.deOnlyKey')).toBe('Nur auf Deutsch');
    // Missing everywhere -> returns key itself
    expect(t('nonexistent.deep.key')).toBe('nonexistent.deep.key');
  });

  it('dynamically registers a 3rd language via registerLocaleDictionary and selects it via setLocale', () => {
    const i18n = useI18n();

    const ok = registerLocaleDictionary({
      _meta: {
        code: 'fr',
        name: 'Français',
        englishName: 'French',
      },
      common: {
        language: 'Langue',
      },
      nav: {
        import: 'Projet et Import',
      },
    });

    expect(ok).toBe(true);
    expect(i18n.availableLocales.value.some((meta) => meta.code === 'fr')).toBe(true);

    expect(setLocale('fr')).toBe(true);
    expect(i18n.locale.value).toBe('fr');
    expect(i18n.t('common.language')).toBe('Langue');
    expect(i18n.t('nav.import')).toBe('Projet et Import');
    // Unregistered locale code returns false
    expect(setLocale('zz')).toBe(false);
  });

  it('translates known German backend strings when locale is not de', () => {
    const sample = 'Übersprungen: visuell sehr ähnlich zum Vorgänger';

    setLocale('de');
    expect(translateBackendText(sample)).toBe(sample);

    setLocale('en');
    expect(translateBackendText(sample)).toBe('Skipped: visually very similar to previous clip');

    expect(translateBackendText('Unmapped custom message')).toBe('Unmapped custom message');
  });
});
