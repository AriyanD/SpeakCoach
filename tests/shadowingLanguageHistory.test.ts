import { describe, expect, it } from 'vitest';
import { createEmptyShadowingSetHistory, makeSeedHistory } from '../src/services/shadowingSetHistory';
import { getSupportedMultilingualSentenceLanguages } from '../src/data/multilingualShadowingSentenceSets';
import { SHADOWING_LANGUAGES } from '../src/data/shadowingLanguages';
import {
  getShadowingHistoryForLanguage,
  setShadowingHistoryForLanguage,
  type ShadowingLanguageHistories
} from '../src/services/shadowingLanguageHistory';

describe('language-specific Shadowing history', () => {
  it('provides five complete offline starter sets at each difficulty for every non-English app language', () => {
    // Languages added for Supertonic 3 intentionally ship without pre-generated sentences.
    const generatedOnly = new Set(['bg', 'cs', 'da', 'el', 'et', 'fi', 'hi', 'hr', 'hu', 'id', 'lt', 'lv', 'pl', 'ro', 'sk', 'sl', 'uk', 'vi']);
    const nonEnglishCodes = SHADOWING_LANGUAGES.map(language => language.code).filter(code => code !== 'en' && !generatedOnly.has(code));
    expect(getSupportedMultilingualSentenceLanguages().sort()).toEqual([...nonEnglishCodes].sort());

    for (const languageCode of nonEnglishCodes) {
      const history = makeSeedHistory(languageCode);
      for (const difficulty of ['easy', 'medium', 'hard'] as const) {
        expect(history[difficulty].sets).toHaveLength(5);
        const allSentences = history[difficulty].sets.flatMap(set => set.sentences);
        expect(allSentences).toHaveLength(100);
        expect(new Set(allSentences.map(sentence => sentence.text.normalize('NFKC').toLocaleLowerCase())).size).toBe(100);
        for (const [index, set] of history[difficulty].sets.entries()) {
          expect(set.source).toBe('builtin');
          expect(set.sentences).toHaveLength(20);
          expect(set.sentences.every(sentence => sentence.text.trim().length > 0)).toBe(true);
          expect(set.sentences.every(sentence => sentence.difficulty === difficulty)).toBe(true);
          expect(set.id).toBe(`builtin-${languageCode}-${difficulty}-${index + 1}`);
        }
      }
    }
  });

  it('keeps the English seed bank separate and unchanged at twenty sentences per difficulty', () => {
    const english = makeSeedHistory('en');
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      expect(english[difficulty].sets[0].sentences).toHaveLength(20);
      expect(english[difficulty].sets[0].sentences.every(sentence => sentence.difficulty === difficulty)).toBe(true);
    }
  });
  it('creates an empty history without copying English starter sentences', () => {
    const empty = createEmptyShadowingSetHistory();
    expect(empty.easy.sets).toEqual([]);
    expect(empty.medium.sets).toEqual([]);
    expect(empty.hard.sets).toEqual([]);
    expect(empty.easy.activeSetId).toBe('');
  });

  it('keeps language histories isolated when switching languages', () => {
    const english = createEmptyShadowingSetHistory();
    const swedish = createEmptyShadowingSetHistory();
    const histories: ShadowingLanguageHistories = { en: english };
    const next = setShadowingHistoryForLanguage(histories, 'sv', swedish);
    expect(getShadowingHistoryForLanguage(next, 'en')).toBe(english);
    expect(getShadowingHistoryForLanguage(next, 'sv')).toBe(swedish);
    expect(histories.sv).toBeUndefined();
  });
});
