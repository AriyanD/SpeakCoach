import { describe, expect, it } from 'vitest';
import { SHADOWING_LANGUAGES } from '../src/data/shadowingLanguages';
import {
  getInitialMultilingualShadowingSets,
  getSupportedMultilingualSentenceLanguages
} from '../src/data/multilingualShadowingSentenceSets';

const LANGUAGES_WITH_PHONETIC_FOCUS = new Set([
  'ar', 'de', 'zh', 'nl', 'fi', 'fr', 'hi', 'it', 'ja', 'ko', 'fa', 'pt', 'ru', 'es', 'sv',
  'bg', 'cs', 'el', 'et', 'hr', 'hu', 'id', 'lv', 'pl', 'ro', 'sk', 'sl', 'tr', 'uk', 'vi', 'da', 'lt'
]);

describe('bundled multilingual Shadowing sentence bank', () => {
  it('provides an offline bank for every selectable language', () => {
    expect(SHADOWING_LANGUAGES).toHaveLength(33);
    const expected = SHADOWING_LANGUAGES
      .filter(language => language.code !== 'en')
      .map(language => language.code)
      .sort();
    expect([...getSupportedMultilingualSentenceLanguages()].sort()).toEqual(expected);
  });

  it('registers every complete bank imported from the quality-gated repository', () => {
    expect(getSupportedMultilingualSentenceLanguages()).toEqual(expect.arrayContaining([
      'bg', 'cs', 'da', 'el', 'fi', 'hi', 'hr', 'hu',
      'id', 'pl', 'ro', 'sk', 'sl', 'uk', 'vi'
    ]));
  });

  it('has pronunciation coaching for every bundled language', () => {
    const languages = getSupportedMultilingualSentenceLanguages();
    expect(languages.filter(code => !LANGUAGES_WITH_PHONETIC_FOCUS.has(code))).toEqual([]);
  });

  it('ships five complete 20-sentence sets at each level for every bundled language', () => {
    const languages = getSupportedMultilingualSentenceLanguages();
    expect(languages.length).toBeGreaterThan(0);

    for (const languageCode of languages) {
      if (languageCode === 'en') continue;
      const allSentences: string[] = [];

      for (const level of ['easy', 'medium', 'hard'] as const) {
        const sets = getInitialMultilingualShadowingSets(languageCode, level);
        expect(sets, `${languageCode}/${level} set count`).toHaveLength(5);

        for (const [index, set] of sets.entries()) {
          expect(set, `${languageCode}/${level}/${index + 1} sentence count`).toHaveLength(20);
          for (const sentence of set) {
            expect(sentence.text.trim(), `${languageCode}/${level}/${index + 1} blank sentence`).not.toBe('');
            if (LANGUAGES_WITH_PHONETIC_FOCUS.has(languageCode)) {
              expect(sentence.phoneticFocus?.trim(), `${languageCode}/${level}/${index + 1} pronunciation note`).toBeTruthy();
            } else {
              expect(sentence.phoneticFocus, `${languageCode}/${level}/${index + 1} unexpected pronunciation note`).toBeUndefined();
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

    }
  });
});
