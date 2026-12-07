import type { ShadowingDifficulty, ShadowingSentence } from './shadowingBank';
import { countShadowingLanguageUnits, type ShadowingLanguageCode } from './shadowingLanguages';
import { MULTILINGUAL_SHADOWING_SENTENCE_BANKS } from './multilingualShadowingSentenceBankData';
import { buildMultilingualPhoneticFocus } from './multilingualPhoneticFocus';
import { ARABIC_PHONETIC_FOCUS_NOTES } from './arabicPhoneticFocusNotes';
import { GERMAN_PHONETIC_FOCUS_NOTES } from './germanPhoneticFocusNotes';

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
  // Languages added for Supertonic 3 (for example Polish or Hindi) ship without
  // pre-generated sentences; the learner creates the first set with an API.
  const bank = MULTILINGUAL_SHADOWING_SENTENCE_BANKS[languageCode];
  if (!bank) return [];
  const sourceLevel = difficulty === 'medium' ? 'normal' : difficulty;
  const groups = bank[sourceLevel];
  return groups.map((sentences, groupIndex) => sentences.map((text, sentenceIndex) => ({
    id: `builtin-${languageCode}-${difficulty}-set-${groupIndex + 1}-${sentenceIndex + 1}`,
    difficulty,
    topic: `${TOPICS[difficulty]} · Set ${groupIndex + 1}`,
    text,
    // Arabic and German have individually curated notes for all 300 offline sentences.
    // Other languages retain the language-aware rule builder until their editorial pass.
    phoneticFocus: languageCode === 'ar'
      ? ARABIC_PHONETIC_FOCUS_NOTES[(difficulty === 'easy' ? 0 : difficulty === 'medium' ? 100 : 200) + groupIndex * 20 + sentenceIndex]
        ?? buildMultilingualPhoneticFocus(text, languageCode)
      : languageCode === 'de'
        ? GERMAN_PHONETIC_FOCUS_NOTES[(difficulty === 'easy' ? 0 : difficulty === 'medium' ? 100 : 200) + groupIndex * 20 + sentenceIndex]
          ?? buildMultilingualPhoneticFocus(text, languageCode)
        : buildMultilingualPhoneticFocus(text, languageCode),
    expectedTotalDurationMs: Math.max(
      1800,
      Math.round(countShadowingLanguageUnits(text, languageCode) * 320 + 450)
    )
  })));
}

export function getSupportedMultilingualSentenceLanguages(): ShadowingLanguageCode[] {
  return Object.keys(MULTILINGUAL_SHADOWING_SENTENCE_BANKS) as ShadowingLanguageCode[];
}
