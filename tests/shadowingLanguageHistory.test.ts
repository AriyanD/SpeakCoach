import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyShadowingSetHistory, makeSeedHistory, SHADOWING_HISTORY_KEY } from '../src/services/shadowingSetHistory';
import { getSupportedMultilingualSentenceLanguages } from '../src/data/multilingualShadowingSentenceSets';
import { SHADOWING_LANGUAGES } from '../src/data/shadowingLanguages';
import {
  getShadowingHistoryForLanguage,
  loadShadowingLanguageHistories,
  SHADOWING_LANGUAGE_HISTORY_KEY,
  setShadowingHistoryForLanguage,
  type ShadowingLanguageHistories
} from '../src/services/shadowingLanguageHistory';

const preferencesMemory = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: preferencesMemory.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => { preferencesMemory.set(key, value); }
  }
}));

describe('language-specific Shadowing history', () => {
  beforeEach(() => { preferencesMemory.clear(); localStorage.clear(); });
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

  it('adds English IELTS starters without losing saved AI sets, translations or the active position', async () => {
    const english = makeSeedHistory('en');
    const legacySentences = english.easy.sets[0].sentences.map((sentence, index) => ({
      ...sentence,
      id: `legacy-ielts-${index + 1}`,
      difficulty: 'ielts' as const,
      text: `A saved IELTS answer sentence number ${index + 1} remains available for practice.`,
      ...(index === 3 ? { translations: { fa: 'ترجمهٔ ذخیره‌شده' } } : {})
    }));
    english.ielts = {
      sets: [{ id: 'legacy-ai-ielts', source: 'ai', createdAt: 123, sentences: legacySentences }],
      activeSetId: 'legacy-ai-ielts',
      activeSentenceIndex: 7
    };
    preferencesMemory.set(SHADOWING_LANGUAGE_HISTORY_KEY, JSON.stringify({ en: english }));

    const loaded = await loadShadowingLanguageHistories();
    const ielts = loaded.en!.ielts;

    expect(ielts.sets).toHaveLength(6);
    expect(ielts.sets.slice(0, 5).every(set => set.source === 'builtin')).toBe(true);
    expect(ielts.sets[5].id).toBe('legacy-ai-ielts');
    expect(ielts.sets[5].sentences[3].translations?.fa).toBe('ترجمهٔ ذخیره‌شده');
    expect(ielts.activeSetId).toBe('legacy-ai-ielts');
    expect(ielts.activeSentenceIndex).toBe(7);
    const persisted = JSON.parse(preferencesMemory.get(SHADOWING_LANGUAGE_HISTORY_KEY)!);
    expect(persisted.en.ielts.sets).toHaveLength(6);
  });

  it('adds IELTS starter sets only to English when upgrading language histories without an IELTS bucket', async () => {
    const english = makeSeedHistory('en');
    const swedish = makeSeedHistory('sv');
    const legacy = {
      en: { easy: english.easy, medium: english.medium, hard: english.hard },
      sv: { easy: swedish.easy, medium: swedish.medium, hard: swedish.hard }
    };
    preferencesMemory.set(SHADOWING_LANGUAGE_HISTORY_KEY, JSON.stringify(legacy));

    const loaded = await loadShadowingLanguageHistories();

    expect(loaded.en!.ielts.sets).toHaveLength(5);
    expect(loaded.en!.ielts.sets.every(set => set.source === 'builtin')).toBe(true);
    expect(loaded.sv!.ielts.sets).toHaveLength(0);
    expect(loaded.en!.easy.sets).toHaveLength(5);
    expect(loaded.sv!.easy.sets).toHaveLength(5);
  });

  it('migrates the legacy English v2 history and adds IELTS starters without discarding its sets', async () => {
    const legacyEnglish = makeSeedHistory('en');
    const legacyAi = legacyEnglish.easy.sets[0].sentences.map((sentence, index) => ({
      ...sentence,
      id: `legacy-easy-ai-${index + 1}`,
      text: `A previous English AI sentence number ${index + 1} remains saved.`
    }));
    legacyEnglish.easy.sets.push({
      id: 'legacy-easy-ai-set',
      source: 'ai',
      createdAt: 456,
      sentences: legacyAi
    });
    legacyEnglish.easy.activeSetId = 'legacy-easy-ai-set';
    legacyEnglish.easy.activeSentenceIndex = 5;
    const legacyWithoutIelts = {
      easy: legacyEnglish.easy,
      medium: legacyEnglish.medium,
      hard: legacyEnglish.hard
    };
    preferencesMemory.set(SHADOWING_HISTORY_KEY, JSON.stringify(legacyWithoutIelts));

    const loaded = await loadShadowingLanguageHistories();

    expect(loaded.en!.easy.sets.at(-1)?.id).toBe('legacy-easy-ai-set');
    expect(loaded.en!.easy.activeSetId).toBe('legacy-easy-ai-set');
    expect(loaded.en!.easy.activeSentenceIndex).toBe(5);
    expect(loaded.en!.ielts.sets).toHaveLength(5);
  });

  it('removes legacy focus notes from non-curated offline sets but preserves API-generated notes', async () => {
    const english = makeSeedHistory('en');
    const swedish = makeSeedHistory('sv');
    swedish.easy.sets[0].sentences[0].phoneticFocus = 'Legacy offline pronunciation note';
    const generated = swedish.easy.sets[0].sentences.map((sentence, index) => ({
      ...sentence,
      id: `api-generated-${index + 1}`,
      phoneticFocus: `API-generated pronunciation guidance ${index + 1}`
    }));
    swedish.easy.sets.push({
      id: 'api-generated-set',
      source: 'ai',
      createdAt: 999,
      sentences: generated
    });
    swedish.easy.activeSetId = 'api-generated-set';

    preferencesMemory.set(SHADOWING_LANGUAGE_HISTORY_KEY, JSON.stringify({ en: english, sv: swedish }));
    const loaded = await loadShadowingLanguageHistories();

    expect(loaded.sv!.easy.sets[0].sentences[0]).not.toHaveProperty('phoneticFocus');
    expect(loaded.sv!.easy.sets.find(set => set.id === 'api-generated-set')!.sentences[0].phoneticFocus)
      .toBe('API-generated pronunciation guidance 1');
    const persisted = JSON.parse(preferencesMemory.get(SHADOWING_LANGUAGE_HISTORY_KEY)!);
    expect(persisted.sv.easy.sets[0].sentences[0]).not.toHaveProperty('phoneticFocus');
    expect(persisted.sv.easy.sets.find((set: { id: string }) => set.id === 'api-generated-set').sentences[0].phoneticFocus)
      .toBe('API-generated pronunciation guidance 1');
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
