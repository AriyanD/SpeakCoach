import { describe, expect, it } from 'vitest';
import { SHADOWING_LANGUAGES } from '../src/data/shadowingLanguages';
import { SHADOWING_LANGUAGE_PROFILES } from '../src/data/shadowingLanguageProfiles';
import { getInitialMultilingualShadowingSets } from '../src/data/multilingualShadowingSentenceSets';
import { makeSeedHistory } from '../src/services/shadowingSetHistory';
import { SUPERTONIC_LANGUAGES, supertonicLanguageForLocale } from '../src/services/offlineTtsService';

describe('Shadowing languages for Supertonic 3', () => {
  const codes = SHADOWING_LANGUAGES.map(language => language.code as string);

  it('offers every Supertonic 3 language plus Persian and Chinese', () => {
    for (const code of SUPERTONIC_LANGUAGES) expect(codes).toContain(code);
    expect(codes).toContain('fa');
    expect(codes).toContain('zh');
    expect(codes).toHaveLength(33);
  });

  it('maps each new language locale back to its Supertonic language code', () => {
    for (const language of SHADOWING_LANGUAGES) {
      if (language.code === 'fa' || language.code === 'zh') continue;
      expect(supertonicLanguageForLocale(language.locale)).toBe(language.code);
    }
  });

  it('has a prompt profile with ten pronunciation foci for every language', () => {
    for (const language of SHADOWING_LANGUAGES) {
      const profile = SHADOWING_LANGUAGE_PROFILES[language.code];
      expect(profile.register.length).toBeGreaterThan(0);
      expect(profile.foci).toHaveLength(10);
    }
  });

  it('starts new languages with an empty history so the learner generates the first set', () => {
    for (const code of ['pl', 'hi', 'vi', 'uk'] as const) {
      const history = makeSeedHistory(code);
      for (const difficulty of ['easy', 'medium', 'hard', 'ielts'] as const) {
        expect(history[difficulty]).toEqual({ sets: [], activeSetId: '', activeSentenceIndex: 0 });
      }
      expect(getInitialMultilingualShadowingSets(code, 'easy')).toEqual([]);
    }
  });
});
