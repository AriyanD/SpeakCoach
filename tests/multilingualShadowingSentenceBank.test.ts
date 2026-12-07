import { describe, expect, it } from 'vitest';
import {
  getInitialMultilingualShadowingSets,
  getSupportedMultilingualSentenceLanguages
} from '../src/data/multilingualShadowingSentenceSets';

describe('bundled multilingual Shadowing sentence bank', () => {
  it('registers every complete bank imported from the quality-gated repository', () => {
    expect(getSupportedMultilingualSentenceLanguages()).toEqual(expect.arrayContaining([
      'bg', 'cs', 'da', 'el', 'fi', 'hi', 'hr', 'hu',
      'id', 'pl', 'ro', 'sk', 'sl', 'uk', 'vi'
    ]));
  });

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
            if (languageCode === 'ar' || languageCode === 'de') {
              expect(sentence.phoneticFocus?.trim(), `${languageCode}/${level}/${index + 1} missing curated focus`).not.toBe('');
              expect(sentence.phoneticFocus?.length, `${languageCode}/${level}/${index + 1} focus too short`).toBeGreaterThan(55);
              const focusTargetMatch = sentence.phoneticFocus?.match(/“([^”]+)”|«([^»]+)»/u);
              const focusTarget = focusTargetMatch?.[1] ?? focusTargetMatch?.[2];
              expect(focusTarget).toBeTruthy();
              const normalizeFocusTarget = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '');
              expect(normalizeFocusTarget(sentence.text)).toContain(normalizeFocusTarget(focusTarget ?? ''));
              allFocuses.push(sentence.phoneticFocus ?? '');
            } else {
              expect(sentence.phoneticFocus, `${languageCode}/${level}/${index + 1} should not expose unreviewed focus`).toBeUndefined();
            }
            allSentences.push(sentence.text);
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

      if (languageCode === 'ar' || languageCode === 'de') {
        const normalizedFocuses = allFocuses.map(normalize);
        expect(
          new Set(normalizedFocuses).size,
          `${languageCode} focus notes must be individually curated for all 300 sentences`
        ).toBe(300);
        expect(new Set(allFocuses).size).toBe(300);
      }
    }
  });
});
