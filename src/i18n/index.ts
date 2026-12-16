import { computed, reactive, ref, type ComputedRef } from 'vue';
import { listCustomLocalesIpc } from '@/services/tauri';

export interface LocaleMeta {
  code: string;
  name: string;
  englishName: string;
}

export type LocaleNode = string | { [key: string]: LocaleNode };

export interface LocaleDictionary {
  _meta: LocaleMeta;
  [key: string]: LocaleMeta | LocaleNode;
}

export type TranslationParams = Record<string, string | number>;

export interface I18nInstance {
  locale: ComputedRef<string>;
  availableLocales: ComputedRef<LocaleMeta[]>;
  t: (key: string, params?: TranslationParams) => string;
  setLocale: (code: string) => boolean;
  translateBackendText: (text: string) => string;
}

const STORAGE_KEY = 'leonardo-precut-locale';
const DEFAULT_LOCALE = 'en';

interface BackendTranslationEntry {
  key: string;
  enFallback: string;
}

const BACKEND_TEXT_MAP: Readonly<Record<string, BackendTranslationEntry>> = {
  'Serienaufnahme ausgedünnt (ähnlicher besserer Clip gewählt)': {
    key: 'backend.reasonBurstThinned',
    enFallback: 'Burst thinned (similar higher-scoring clip selected)',
  },
  'Drohne/Weitwinkel als Orts-Einstieg vorgezogen': {
    key: 'backend.reasonWideOpener',
    enFallback: 'Drone/wide shot promoted as location opener',
  },
  'Übersprungen: visuell sehr ähnlich zum Vorgänger': {
    key: 'backend.reasonSimilarSkipped',
    enFallback: 'Skipped: visually very similar to previous clip',
  },
  'Umgestellt: Kamera-/Perspektivwechsel': {
    key: 'backend.reasonCameraSwitch',
    enFallback: 'Reordered: camera/perspective switch',
  },
  'Umgestellt: Wechsel von Ruhe und Bewegung': {
    key: 'backend.reasonMotionContrast',
    enFallback: 'Reordered: static/motion contrast',
  },
  'Umgestellt: Visuelle Abwechslung': {
    key: 'backend.reasonVisualVariety',
    enFallback: 'Reordered: visual variety',
  },
  'Cutdown: für Ziel-Gesamtlänge gekürzt': {
    key: 'backend.reasonCutdownRemoved',
    enFallback: 'Cutdown: trimmed to meet target duration',
  },
  'Unbekannte Kamera': {
    key: 'backend.unknownCamera',
    enFallback: 'Unknown Camera',
  },
  'Es ist derzeit kein Projekt geöffnet.': {
    key: 'backend.noProjectOpen',
    enFallback: 'No project is currently open.',
  },
  'Ein unbekannter Fehler ist aufgetreten.': {
    key: 'backend.unknownError',
    enFallback: 'An unknown error occurred.',
  },
  'Diese Aktion benötigt die Desktop-App (Tauri). Im reinen Browser-Vorschaumodus steht das lokale Rust-Backend nicht zur Verfügung.':
    {
      key: 'backend.tauriRequired',
      enFallback:
        'This action requires the desktop app (Tauri). The local Rust backend is not available in browser preview mode.',
    },
  'Leonardo PreCut verwendet FFmpeg und FFprobe (https://ffmpeg.org), lizenziert unter der GNU Lesser General Public License (LGPL) Version 2.1 oder neuer (ohne GPL-Komponenten). FFmpeg und FFprobe werden als eigenständige externe Programme aufgerufen und nicht statisch mit der Anwendung verknüpft. Der zugehörige FFmpeg-Quellcode sowie Lizenzinformationen sind unter https://ffmpeg.org/download.html verfügbar.':
    {
      key: 'backend.ffmpegLgplNotice',
      enFallback:
        'Leonardo PreCut uses FFmpeg and FFprobe (https://ffmpeg.org), licensed under the GNU Lesser General Public License (LGPL) version 2.1 or later (without GPL components). FFmpeg and FFprobe are invoked as standalone external programs and are not statically linked into the application. The corresponding FFmpeg source code and license information are available at https://ffmpeg.org/download.html.',
    },
  'Diese Anwendung nutzt FFmpeg und FFprobe (kompiliert unter der GNU Lesser General Public License v2.1 oder neuer, LGPL). FFmpeg ist eine Marke von Fabrice Bellard. Der vollständige Lizenztext sowie Hinweise zum Austausch der dynamisch/extern gebundenen Binaries sind im Projekt hinterlegt.':
    {
      key: 'backend.ffmpegLgplNotice',
      enFallback:
        'This application uses FFmpeg and FFprobe (compiled under the GNU Lesser General Public License v2.1 or later, LGPL). FFmpeg is a trademark of Fabrice Bellard. The full license text and instructions for replacing the external binaries are included in the project.',
    },
};

const dictionaries = reactive<Record<string, Record<string, string>>>({});
const localeMetas = reactive<Record<string, LocaleMeta>>({});
const currentLocale = ref<string>(DEFAULT_LOCALE);

const availableLocales = computed<LocaleMeta[]>(() =>
  Object.values(localeMetas).sort((a, b) => a.code.localeCompare(b.code)),
);

const readonlyLocale = computed<string>(() => currentLocale.value);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function flattenMessages(
  source: Record<string, unknown>,
  prefix = '',
  target: Record<string, string> = {},
): Record<string, string> {
  for (const [key, value] of Object.entries(source)) {
    if (prefix.length === 0 && key === '_meta') {
      continue;
    }
    const fullKey = prefix.length > 0 ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      target[fullKey] = value;
    } else if (isPlainRecord(value)) {
      flattenMessages(value, fullKey, target);
    }
  }
  return target;
}

function extractLocaleMeta(value: unknown): LocaleMeta | null {
  if (!isPlainRecord(value) || !isPlainRecord(value._meta)) {
    return null;
  }
  const rawCode = value._meta.code;
  const rawName = value._meta.name;
  const rawEnglishName = value._meta.englishName;

  if (typeof rawCode !== 'string' || typeof rawName !== 'string') {
    return null;
  }

  const code = rawCode.trim().toLowerCase();
  const name = rawName.trim();
  if (code.length === 0 || name.length === 0) {
    return null;
  }

  const englishName =
    typeof rawEnglishName === 'string' && rawEnglishName.trim().length > 0
      ? rawEnglishName.trim()
      : name;

  return { code, name, englishName };
}

function readStoredLocale(): string | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return null;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? stored.trim().toLowerCase() : null;
  } catch (err) {
    console.warn('[i18n] Failed to read stored locale from localStorage:', err);
    return null;
  }
}

function writeStoredLocale(code: string): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch (err) {
    console.warn('[i18n] Failed to persist locale to localStorage:', err);
  }
}

function syncDocumentLang(code: string): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = code;
  }
}

function detectSystemLocale(): string {
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    if (navigator.language.trim().toLowerCase().startsWith('de')) {
      return 'de';
    }
  }
  return DEFAULT_LOCALE;
}

/**
 * Registers or merges a locale dictionary into the reactive i18n store.
 * Returns `true` when `_meta.code` and `_meta.name` are valid and the dictionary was applied.
 */
export function registerLocaleDictionary(dict: LocaleDictionary): boolean {
  const meta = extractLocaleMeta(dict);
  if (!meta) {
    return false;
  }

  const flattened = flattenMessages(dict);
  dictionaries[meta.code] = {
    ...(dictionaries[meta.code] ?? {}),
    ...flattened,
  };
  localeMetas[meta.code] = meta;
  return true;
}

const bundledModules = import.meta.glob('../locales/*.json', {
  eager: true,
  import: 'default',
});

for (const [modulePath, moduleValue] of Object.entries(bundledModules)) {
  if (extractLocaleMeta(moduleValue)) {
    registerLocaleDictionary(moduleValue as LocaleDictionary);
  } else {
    console.warn(`[i18n] Skipping invalid bundled locale file: ${modulePath}`);
  }
}

/**
 * Initializes the active locale from `localStorage`, falling back to `navigator.language`
 * (`de*` -> `'de'`, otherwise `'en'`), and synchronizes `<html lang="...">`.
 */
export function initI18n(): void {
  const stored = readStoredLocale();
  let resolved: string;

  if (stored && stored in dictionaries) {
    resolved = stored;
  } else {
    const detected = detectSystemLocale();
    if (detected in dictionaries) {
      resolved = detected;
    } else if (DEFAULT_LOCALE in dictionaries) {
      resolved = DEFAULT_LOCALE;
    } else {
      resolved = Object.keys(dictionaries)[0] ?? DEFAULT_LOCALE;
    }
  }

  currentLocale.value = resolved;
  syncDocumentLang(resolved);
}

/**
 * Switches the active UI locale, persists the selection, and updates `<html lang="...">`.
 * Returns `false` if the requested locale code is not registered.
 */
export function setLocale(code: string): boolean {
  const normalized = code.trim().toLowerCase();
  if (normalized.length === 0 || !(normalized in dictionaries)) {
    return false;
  }

  currentLocale.value = normalized;
  writeStoredLocale(normalized);
  syncDocumentLang(normalized);
  return true;
}

/**
 * Translates a dot-separated key using the fallback chain:
 * `selectedLocale -> 'en' -> 'de' -> key`, interpolating `{param}` placeholders.
 */
export function t(key: string, params?: TranslationParams): string {
  const template =
    dictionaries[currentLocale.value]?.[key] ??
    dictionaries.en?.[key] ??
    dictionaries.de?.[key] ??
    key;

  if (!params) {
    return template;
  }

  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    const value = params[name];
    return value !== undefined ? String(value) : match;
  });
}

/**
 * Maps known German backend progress/status/variety-skip strings to translated equivalents
 * when the active locale is not `'de'`. Returns `text` unchanged otherwise.
 */
export function translateBackendText(text: string): string {
  if (currentLocale.value === 'de' || text.trim().length === 0) {
    return text;
  }

  const mapped = BACKEND_TEXT_MAP[text.trim()];
  if (!mapped) {
    return text;
  }

  return (
    dictionaries[currentLocale.value]?.[mapped.key] ??
    dictionaries.en?.[mapped.key] ??
    mapped.enFallback
  );
}

/**
 * Loads user-supplied `*.json` locale files from `<app_data_dir>/locales/` via Tauri IPC
 * and merges them into the reactive locale store. Returns the list of loaded locale codes.
 */
export async function loadCustomLocales(): Promise<string[]> {
  let files;
  try {
    files = await listCustomLocalesIpc();
  } catch (err) {
    console.warn('[i18n] Failed to list custom locales via IPC:', err);
    return [];
  }

  const loadedCodes: string[] = [];
  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.content);
    } catch (err) {
      console.warn(`[i18n] Skipping malformed JSON locale file "${file.fileName}":`, err);
      continue;
    }

    const meta = extractLocaleMeta(parsed);
    if (!meta) {
      console.warn(
        `[i18n] Skipping custom locale file "${file.fileName}": missing _meta.code or _meta.name`,
      );
      continue;
    }

    if (registerLocaleDictionary(parsed as LocaleDictionary)) {
      loadedCodes.push(meta.code);
    }
  }

  const stored = readStoredLocale();
  if (stored && stored in dictionaries && currentLocale.value !== stored) {
    currentLocale.value = stored;
    syncDocumentLang(stored);
  }

  return loadedCodes;
}

/**
 * Composable returning reactive locale state and translation helpers for Vue components.
 */
export function useI18n(): I18nInstance {
  return {
    locale: readonlyLocale,
    availableLocales,
    t,
    setLocale,
    translateBackendText,
  };
}
