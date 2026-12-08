import type { ShadowingDifficulty, ShadowingSentence } from './shadowingBank';
import { countShadowingLanguageUnits, type ShadowingLanguageCode } from './shadowingLanguages';
import { MULTILINGUAL_SHADOWING_SENTENCE_BANKS } from './multilingualShadowingSentenceBankData';
import { ARABIC_PHONETIC_FOCUS_NOTES } from './arabicPhoneticFocusNotes';
import { GERMAN_PHONETIC_FOCUS_NOTES } from './germanPhoneticFocusNotes';
import { CHINESE_PHONETIC_FOCUS_NOTES } from './chinesePhoneticFocusNotes';
import { DUTCH_PHONETIC_FOCUS_NOTES } from './dutchPhoneticFocusNotes';
import { FINNISH_PHONETIC_FOCUS_NOTES } from './finnishPhoneticFocusNotes';
import { FRENCH_PHONETIC_FOCUS_NOTES } from './frenchPhoneticFocusNotes';
import { HINDI_PHONETIC_FOCUS_NOTES } from './hindiPhoneticFocusNotes';
import { ITALIAN_PHONETIC_FOCUS_NOTES } from './italianPhoneticFocusNotes';
import { JAPANESE_PHONETIC_FOCUS_NOTES } from './japanesePhoneticFocusNotes';
import { KOREAN_PHONETIC_FOCUS_NOTES } from './koreanPhoneticFocusNotes';
import { PERSIAN_PHONETIC_FOCUS_NOTES } from './persianPhoneticFocusNotes';
import { PORTUGUESE_PHONETIC_FOCUS_NOTES } from './portuguesePhoneticFocusNotes';
import { RUSSIAN_PHONETIC_FOCUS_NOTES } from './russianPhoneticFocusNotes';
import { SPANISH_PHONETIC_FOCUS_NOTES } from './spanishPhoneticFocusNotes';
import { SWEDISH_PHONETIC_FOCUS_NOTES } from './swedishPhoneticFocusNotes';
import { INDONESIAN_PHONETIC_FOCUS_NOTES } from './indonesianPhoneticFocusNotes';
import { BULGARIAN_PHONETIC_FOCUS_NOTES } from './bulgarianPhoneticFocusNotes';
import { CROATIAN_PHONETIC_FOCUS_NOTES } from './croatianPhoneticFocusNotes';
import { CZECH_PHONETIC_FOCUS_NOTES } from './czechPhoneticFocusNotes';
import { ESTONIAN_PHONETIC_FOCUS_NOTES } from './estonianPhoneticFocusNotes';
import { GREEK_PHONETIC_FOCUS_NOTES } from './greekPhoneticFocusNotes';
import { HUNGARIAN_PHONETIC_FOCUS_NOTES } from './hungarianPhoneticFocusNotes';
import { LATVIAN_PHONETIC_FOCUS_NOTES } from './latvianPhoneticFocusNotes';
import { POLISH_PHONETIC_FOCUS_NOTES } from './polishPhoneticFocusNotes';
import { ROMANIAN_PHONETIC_FOCUS_NOTES } from './romanianPhoneticFocusNotes';
import { SLOVAK_PHONETIC_FOCUS_NOTES } from './slovakPhoneticFocusNotes';
import { SLOVENIAN_PHONETIC_FOCUS_NOTES } from './slovenianPhoneticFocusNotes';
import { TURKISH_PHONETIC_FOCUS_NOTES } from './turkishPhoneticFocusNotes';
import { UKRAINIAN_PHONETIC_FOCUS_NOTES } from './ukrainianPhoneticFocusNotes';
import { VIETNAMESE_PHONETIC_FOCUS_NOTES } from './vietnamesePhoneticFocusNotes';
import { DANISH_PHONETIC_FOCUS_NOTES } from './danishPhoneticFocusNotes';
import { LITHUANIAN_PHONETIC_FOCUS_NOTES } from './lithuanianPhoneticFocusNotes';

const PHONETIC_FOCUS_NOTES: Partial<Record<ShadowingLanguageCode, readonly string[]>> = {
  ar: ARABIC_PHONETIC_FOCUS_NOTES,
  de: GERMAN_PHONETIC_FOCUS_NOTES,
  zh: CHINESE_PHONETIC_FOCUS_NOTES,
  nl: DUTCH_PHONETIC_FOCUS_NOTES,
  fi: FINNISH_PHONETIC_FOCUS_NOTES,
  fr: FRENCH_PHONETIC_FOCUS_NOTES,
  hi: HINDI_PHONETIC_FOCUS_NOTES,
  it: ITALIAN_PHONETIC_FOCUS_NOTES,
  ja: JAPANESE_PHONETIC_FOCUS_NOTES,
  ko: KOREAN_PHONETIC_FOCUS_NOTES,
  fa: PERSIAN_PHONETIC_FOCUS_NOTES,
  pt: PORTUGUESE_PHONETIC_FOCUS_NOTES,
  ru: RUSSIAN_PHONETIC_FOCUS_NOTES,
  es: SPANISH_PHONETIC_FOCUS_NOTES,
  sv: SWEDISH_PHONETIC_FOCUS_NOTES,
  bg: BULGARIAN_PHONETIC_FOCUS_NOTES,
  cs: CZECH_PHONETIC_FOCUS_NOTES,
  el: GREEK_PHONETIC_FOCUS_NOTES,
  et: ESTONIAN_PHONETIC_FOCUS_NOTES,
  hr: CROATIAN_PHONETIC_FOCUS_NOTES,
  hu: HUNGARIAN_PHONETIC_FOCUS_NOTES,
  id: INDONESIAN_PHONETIC_FOCUS_NOTES,
  lv: LATVIAN_PHONETIC_FOCUS_NOTES,
  pl: POLISH_PHONETIC_FOCUS_NOTES,
  ro: ROMANIAN_PHONETIC_FOCUS_NOTES,
  sk: SLOVAK_PHONETIC_FOCUS_NOTES,
  sl: SLOVENIAN_PHONETIC_FOCUS_NOTES,
  tr: TURKISH_PHONETIC_FOCUS_NOTES,
  uk: UKRAINIAN_PHONETIC_FOCUS_NOTES,
  vi: VIETNAMESE_PHONETIC_FOCUS_NOTES,
  da: DANISH_PHONETIC_FOCUS_NOTES,
  lt: LITHUANIAN_PHONETIC_FOCUS_NOTES,
};

// English has its own existing 300-sentence bank. Other languages use five complete
// 20-sentence offline sets at each level, mapped from A1-A2 / B1-B2 / C1-C2.
const TOPICS: Record<Exclude<ShadowingDifficulty, 'ielts'>, string> = {
  easy: 'Everyday situations',
  medium: 'Everyday and social topics',
  hard: 'Complex and abstract topics'
};

export function getInitialMultilingualShadowingSets(
  languageCode: Exclude<ShadowingLanguageCode, 'en'>,
  difficulty: ShadowingDifficulty
): ShadowingSentence[][] {
  if (difficulty === 'ielts') return [];
  // A language without a complete bundled bank starts with an empty offline set.
  const bank = MULTILINGUAL_SHADOWING_SENTENCE_BANKS[languageCode];
  if (!bank) return [];
  const sourceLevel = difficulty === 'medium' ? 'normal' : difficulty;
  const groups = bank[sourceLevel];
  const phoneticFocusNotes = PHONETIC_FOCUS_NOTES[languageCode];
  const noteLevelOffset = difficulty === 'easy' ? 0 : difficulty === 'medium' ? 100 : 200;
  return groups.map((sentences, groupIndex) => sentences.map((text, sentenceIndex) => ({
    id: `builtin-${languageCode}-${difficulty}-set-${groupIndex + 1}-${sentenceIndex + 1}`,
    difficulty,
    topic: `${TOPICS[difficulty]} · Set ${groupIndex + 1}`,
    text,
    ...(phoneticFocusNotes ? {
      phoneticFocus: phoneticFocusNotes[noteLevelOffset + groupIndex * 20 + sentenceIndex]
    } : {}),
    expectedTotalDurationMs: Math.max(
      1800,
      Math.round(countShadowingLanguageUnits(text, languageCode) * 320 + 450)
    )
  })));
}

export function getSupportedMultilingualSentenceLanguages(): ShadowingLanguageCode[] {
  return Object.keys(MULTILINGUAL_SHADOWING_SENTENCE_BANKS) as ShadowingLanguageCode[];
}
