export type ShadowingLanguageCode =
  | 'en' | 'sv' | 'de' | 'fr' | 'es' | 'it' | 'nl' | 'pt'
  | 'ru' | 'tr' | 'fa' | 'ar' | 'zh' | 'ja' | 'ko'
  // Added so every Supertonic 3 language can be practised in Shadowing.
  | 'pl' | 'uk' | 'cs' | 'sk' | 'sl' | 'hr' | 'bg' | 'ro' | 'hu'
  | 'el' | 'da' | 'fi' | 'et' | 'lv' | 'lt' | 'hi' | 'id' | 'vi';

export interface ShadowingLanguage {
  code: ShadowingLanguageCode;
  locale: string;
  label: string;
  nativeName: string;
  promptName: string;
  usesWordSegmentation: boolean;
}

// First 12 follow the 2026 Instituto Cervantes / Duolingo learner-registration ranking.
// Remaining languages are ordered approximately by learner popularity where comparable global data is limited.
export const SHADOWING_LANGUAGES: readonly ShadowingLanguage[] = [
  { code: 'en', locale: 'en-US', label: 'English', nativeName: 'English', promptName: 'English', usesWordSegmentation: true },
  { code: 'es', locale: 'es-ES', label: 'Spanish', nativeName: 'Español', promptName: 'Spanish', usesWordSegmentation: true },
  { code: 'fr', locale: 'fr-FR', label: 'French', nativeName: 'Français', promptName: 'French', usesWordSegmentation: true },
  { code: 'ja', locale: 'ja-JP', label: 'Japanese', nativeName: '日本語', promptName: 'Japanese', usesWordSegmentation: false },
  { code: 'de', locale: 'de-DE', label: 'German', nativeName: 'Deutsch', promptName: 'German', usesWordSegmentation: true },
  { code: 'ko', locale: 'ko-KR', label: 'Korean', nativeName: '한국어', promptName: 'Korean', usesWordSegmentation: true },
  { code: 'it', locale: 'it-IT', label: 'Italian', nativeName: 'Italiano', promptName: 'Italian', usesWordSegmentation: true },
  { code: 'zh', locale: 'zh-CN', label: 'Chinese', nativeName: '简体中文', promptName: 'Simplified Chinese', usesWordSegmentation: false },
  { code: 'pt', locale: 'pt-PT', label: 'Portuguese', nativeName: 'Português', promptName: 'Portuguese', usesWordSegmentation: true },
  { code: 'ru', locale: 'ru-RU', label: 'Russian', nativeName: 'Русский', promptName: 'Russian', usesWordSegmentation: true },
  { code: 'hi', locale: 'hi-IN', label: 'Hindi', nativeName: 'हिन्दी', promptName: 'Hindi', usesWordSegmentation: true },
  { code: 'ar', locale: 'ar-SA', label: 'Arabic', nativeName: 'العربية', promptName: 'Arabic', usesWordSegmentation: true },
  { code: 'tr', locale: 'tr-TR', label: 'Turkish', nativeName: 'Türkçe', promptName: 'Turkish', usesWordSegmentation: true },
  { code: 'nl', locale: 'nl-NL', label: 'Dutch', nativeName: 'Nederlands', promptName: 'Dutch', usesWordSegmentation: true },
  { code: 'sv', locale: 'sv-SE', label: 'Swedish', nativeName: 'Svenska', promptName: 'Swedish', usesWordSegmentation: true },
  { code: 'id', locale: 'id-ID', label: 'Indonesian', nativeName: 'Bahasa Indonesia', promptName: 'Indonesian', usesWordSegmentation: true },
  { code: 'vi', locale: 'vi-VN', label: 'Vietnamese', nativeName: 'Tiếng Việt', promptName: 'Vietnamese', usesWordSegmentation: true },
  { code: 'pl', locale: 'pl-PL', label: 'Polish', nativeName: 'Polski', promptName: 'Polish', usesWordSegmentation: true },
  { code: 'uk', locale: 'uk-UA', label: 'Ukrainian', nativeName: 'Українська', promptName: 'Ukrainian', usesWordSegmentation: true },
  { code: 'el', locale: 'el-GR', label: 'Greek', nativeName: 'Ελληνικά', promptName: 'Greek', usesWordSegmentation: true },
  { code: 'ro', locale: 'ro-RO', label: 'Romanian', nativeName: 'Română', promptName: 'Romanian', usesWordSegmentation: true },
  { code: 'da', locale: 'da-DK', label: 'Danish', nativeName: 'Dansk', promptName: 'Danish', usesWordSegmentation: true },
  { code: 'fi', locale: 'fi-FI', label: 'Finnish', nativeName: 'Suomi', promptName: 'Finnish', usesWordSegmentation: true },
  { code: 'cs', locale: 'cs-CZ', label: 'Czech', nativeName: 'Čeština', promptName: 'Czech', usesWordSegmentation: true },
  { code: 'hu', locale: 'hu-HU', label: 'Hungarian', nativeName: 'Magyar', promptName: 'Hungarian', usesWordSegmentation: true },
  { code: 'hr', locale: 'hr-HR', label: 'Croatian', nativeName: 'Hrvatski', promptName: 'Croatian', usesWordSegmentation: true },
  { code: 'bg', locale: 'bg-BG', label: 'Bulgarian', nativeName: 'Български', promptName: 'Bulgarian', usesWordSegmentation: true },
  { code: 'sk', locale: 'sk-SK', label: 'Slovak', nativeName: 'Slovenčina', promptName: 'Slovak', usesWordSegmentation: true },
  { code: 'sl', locale: 'sl-SI', label: 'Slovenian', nativeName: 'Slovenščina', promptName: 'Slovenian', usesWordSegmentation: true },
  { code: 'lt', locale: 'lt-LT', label: 'Lithuanian', nativeName: 'Lietuvių', promptName: 'Lithuanian', usesWordSegmentation: true },
  { code: 'lv', locale: 'lv-LV', label: 'Latvian', nativeName: 'Latviešu', promptName: 'Latvian', usesWordSegmentation: true },
  { code: 'et', locale: 'et-EE', label: 'Estonian', nativeName: 'Eesti', promptName: 'Estonian', usesWordSegmentation: true },
  { code: 'fa', locale: 'fa-IR', label: 'Persian', nativeName: 'فارسی', promptName: 'Persian', usesWordSegmentation: true },
] as const;

export const DEFAULT_SHADOWING_LANGUAGE: ShadowingLanguageCode = 'en';

export function getShadowingLanguage(code: string | null | undefined): ShadowingLanguage {
  return SHADOWING_LANGUAGES.find(language => language.code === code) ??
    SHADOWING_LANGUAGES[0];
}

export function countShadowingLanguageUnits(text: string, languageCode: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const language = getShadowingLanguage(languageCode);
  if (language.usesWordSegmentation) return clean.split(/\s+/u).filter(Boolean).length;

  // Intl.Segmenter performs language-aware word segmentation for scripts that
  // do not consistently separate words with spaces (for example Chinese and Japanese).
  try {
    const Segmenter = (Intl as unknown as {
      Segmenter?: new (locale?: string, options?: { granularity: string }) => {
        segment(value: string): Iterable<{ isWordLike?: boolean }>;
      };
    }).Segmenter;
    if (Segmenter) {
      const segments = new Segmenter(language.locale, { granularity: 'word' }).segment(clean);
      return Array.from(segments).filter(segment => segment.isWordLike).length;
    }
  } catch { /* Older WebViews may not implement Intl.Segmenter. */ }

  // A conservative character-based fallback avoids treating an unspaced
  // sentence as a single word when native segmentation is unavailable.
  const characters = Array.from(clean.replace(/[\s\p{P}\p{S}]/gu, '')).length;
  return Math.max(1, Math.ceil(characters / (language.code === 'ja' ? 2.5 : 2)));
}
