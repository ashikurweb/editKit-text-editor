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
    'color.text': 'Text',
    'color.background': 'Background',
    'color.colours': 'Colours',
    'color.saturationBrightness': 'Color saturation and brightness',
    'color.hue': 'Color hue',
    'toolbar.fontFamily': 'Font family',
    'toolbar.increaseFontSize': 'Increase font size',
    'toolbar.decreaseFontSize': 'Decrease font size',
    'modal.close': 'Close',
    'table.tableAlignment': 'Table Alignment',
    'table.cellAlignment': 'Cell Alignment',
    'table.horizontalAlignment': 'Horizontal Alignment',
    'table.verticalAlignment': 'Vertical Alignment',
    'table.left': 'Left',
    'table.center': 'Center',
    'table.right': 'Right',
    'table.top': 'Top',
    'table.middle': 'Middle',
    'table.bottom': 'Bottom',
    'table.border': 'Table Border',
    'table.borderSize': 'Border Size',
    'table.borderColor': 'Border Color',
    'table.none': 'None',
    'table.thin': 'Thin',
    'table.medium': 'Medium',
    'table.thick': 'Thick',
    'table.hex': 'Hex',
  },
  bn: {
    'editor.label': 'রিচ টেক্সট এডিটর',
    'editor.close': 'বন্ধ করুন',
    'editor.find': 'খুঁজুন',
    'editor.replace': 'প্রতিস্থাপন করুন',
    'editor.words': 'শব্দ',
    'editor.characters': 'অক্ষর',
    'color.text': 'টেক্সট',
    'color.background': 'ব্যাকগ্রাউন্ড',
    'color.colours': 'রঙ',
    'color.saturationBrightness': 'রঙের স্যাচুরেশন ও উজ্জ্বলতা',
    'color.hue': 'রঙের হিউ',
    'toolbar.fontFamily': 'ফন্ট পরিবার',
    'toolbar.increaseFontSize': 'ফন্টের আকার বাড়ান',
    'toolbar.decreaseFontSize': 'ফন্টের আকার কমান',
    'modal.close': 'বন্ধ করুন',
    'table.tableAlignment': 'টেবিল অ্যালাইনমেন্ট',
    'table.cellAlignment': 'সেল অ্যালাইনমেন্ট',
    'table.horizontalAlignment': 'অনুভূমিক অ্যালাইনমেন্ট',
    'table.verticalAlignment': 'উল্লম্ব অ্যালাইনমেন্ট',
    'table.left': 'বামে',
    'table.center': 'মাঝখানে',
    'table.right': 'ডানে',
    'table.top': 'উপরে',
    'table.middle': 'মাঝে',
    'table.bottom': 'নিচে',
    'table.border': 'টেবিল বর্ডার',
    'table.borderSize': 'বর্ডারের আকার',
    'table.borderColor': 'বর্ডারের রঙ',
    'table.none': 'নেই',
    'table.thin': 'পাতলা',
    'table.medium': 'মাঝারি',
    'table.thick': 'মোটা',
    'table.hex': 'হেক্স',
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
