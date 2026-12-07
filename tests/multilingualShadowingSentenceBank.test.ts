import { describe, expect, it } from 'vitest';
import {
  getInitialMultilingualShadowingSets,
  getSupportedMultilingualSentenceLanguages
} from '../src/data/multilingualShadowingSentenceSets';

describe('bundled multilingual Shadowing sentence bank', () => {
  it('ships five complete 20-sentence sets at each level for every bundled language', () => {
    const languages = getSupportedMultilingualSentenceLanguages();
    expect(languages.length).toBeGreaterThan(0);

    for (const languageCode of languages) {
      if (languageCode === 'en') continue;
      const allSentences: string[] = [];
      const allFocuses: string[] = [];

      for (const level of ['easy', 'medium', 'hard'] as const) {
        const sets = getInitialMultilingualShadowingSets(languageCode, level);
        expect(sets, `${languageCode}/${level} set count`).toHaveLength(5);

        for (const [index, set] of sets.entries()) {
          expect(set, `${languageCode}/${level}/${index + 1} sentence count`).toHaveLength(20);
          for (const sentence of set) {
            expect(sentence.text.trim(), `${languageCode}/${level}/${index + 1} blank sentence`).not.toBe('');
            expect(sentence.phoneticFocus.trim(), `${languageCode}/${level}/${index + 1} missing phonetic focus`).not.toBe('');
            expect(sentence.phoneticFocus.length, `${languageCode}/${level}/${index + 1} focus is too generic or short`).toBeGreaterThan(55);
            expect(sentence.phoneticFocus, `${languageCode}/${level}/${index + 1} generic phonetic focus`).not.toContain('Practice natural');
            const focusTargetMatch = sentence.phoneticFocus.match(/“([^”]+)”|«([^»]+)»/u);
            const focusTarget = focusTargetMatch?.[1] ?? focusTargetMatch?.[2];
            expect(focusTarget, `${languageCode}/${level}/${index + 1} missing sentence-specific target`).toBeTruthy();
            const normalizeFocusTarget = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '');
            expect(
              normalizeFocusTarget(sentence.text),
              `${languageCode}/${level}/${index + 1} target is not in sentence`
            ).toContain(normalizeFocusTarget(focusTarget ?? ''));
            allSentences.push(sentence.text);
            allFocuses.push(sentence.phoneticFocus);
          }
        }
      }

      const normalize = (value: string): string => value
        .normalize('NFD')
        .toLocaleLowerCase()
        .replace(/\p{M}/gu, '')
        .replace(/[^\p{L}\p{N}]/gu, '');

      const normalizedSentences = allSentences.map(normalize);
      expect(
        new Set(normalizedSentences).size,
        `${languageCode} duplicate sentences (ignoring punctuation and diacritics)`
      ).toBe(300);

      const normalizedFocuses = allFocuses.map(normalize);
      expect(
        new Set(normalizedFocuses).size,
        `${languageCode} focus diversity across the 300 bundled sentences`
      ).toBeGreaterThan(120);
      if (languageCode === 'ar' || languageCode === 'de') {
        expect(new Set(allFocuses).size, `${languageCode} notes must be individually curated for all 300 sentences`).toBe(300);
      }
    }
  });
});
