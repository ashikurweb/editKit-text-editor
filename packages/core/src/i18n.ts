/** Locale and translation primitives shared by the editor and integrations. */
export type LocaleCode = 'en' | 'bn' | (string & {});

export type TranslationDictionary = Record<string, string>;

export const DEFAULT_TRANSLATIONS: Record<string, TranslationDictionary> = {
  en: {
    'editor.label': 'Rich text editor',
    'editor.close': 'Close',
    'editor.find': 'Find',
    'editor.replace': 'Replace',
    'editor.words': 'words',
    'editor.characters': 'characters',
  },
  bn: {
    'editor.label': 'রিচ টেক্সট এডিটর',
    'editor.close': 'বন্ধ করুন',
    'editor.find': 'খুঁজুন',
    'editor.replace': 'প্রতিস্থাপন করুন',
    'editor.words': 'শব্দ',
    'editor.characters': 'অক্ষর',
  },
};

/** Resolve English defaults, a locale fallback, and instance overrides. */
export function resolveTranslations(
  locale = 'en',
  overrides?: TranslationDictionary,
): TranslationDictionary {
  const normalized = locale.toLowerCase();
  const language = normalized.split('-')[0];
  return {
    ...DEFAULT_TRANSLATIONS.en,
    ...(DEFAULT_TRANSLATIONS[normalized] ?? DEFAULT_TRANSLATIONS[language] ?? {}),
    ...overrides,
  };
}
