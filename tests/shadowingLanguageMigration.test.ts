import { beforeEach, describe, expect, it, vi } from 'vitest';

const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: memory.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => { memory.set(key, value); }
  }
}));

import { makeSeedHistory } from '../src/services/shadowingSetHistory';
import {
  loadShadowingLanguageHistories,
  SHADOWING_LANGUAGE_HISTORY_KEY
} from '../src/services/shadowingLanguageHistory';

describe('multilingual starter-bank migration', () => {
  beforeEach(() => memory.clear());

  it('replaces old one-sentence starters, adds the new groups, and preserves AI sets, translations and active position', async () => {
    const english = makeSeedHistory('en');
    const swedish = makeSeedHistory('sv');

    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const firstSeed = swedish[difficulty].sets[0];
      const legacySentence = {
        ...firstSeed.sentences[0],
        id: `builtin-sv-${difficulty}-set-1-1`,
        text: 'Legacy Swedish starter sentence.',
        translations: { fa: 'ترجمهٔ ذخیره‌شده' }
      };
      swedish[difficulty].sets = [{
        id: `builtin-sv-${difficulty}-1`,
        source: 'builtin',
        createdAt: 0,
        sentences: [legacySentence]
      }];
      swedish[difficulty].activeSetId = `builtin-sv-${difficulty}-1`;
      swedish[difficulty].activeSentenceIndex = 0;
    }

    const aiSentences = english.easy.sets[0].sentences.map((sentence, index) => ({
      ...sentence,
      id: `saved-ai-${index + 1}`,
      text: `A saved AI sentence number ${index + 1}.`
    }));
    swedish.easy.sets.push({
      id: 'saved-ai-set',
      source: 'ai',
      createdAt: 123,
      sentences: aiSentences
    });
    swedish.easy.activeSetId = 'saved-ai-set';
    swedish.easy.activeSentenceIndex = 7;

    memory.set(SHADOWING_LANGUAGE_HISTORY_KEY, JSON.stringify({ en: english, sv: swedish }));
    const migrated = await loadShadowingLanguageHistories();
    const result = migrated.sv!;
    const expectedSeed = makeSeedHistory('sv');

    expect(result.easy.sets).toHaveLength(6);
    expect(result.easy.sets.slice(0, 5).every(set => set.source === 'builtin' && set.sentences.length === 20)).toBe(true);
    expect(result.easy.sets[0].sentences[0].text).toBe(expectedSeed.easy.sets[0].sentences[0].text);
    expect(result.easy.sets[0].sentences[0].translations).toEqual({ fa: 'ترجمهٔ ذخیره‌شده' });
    expect(result.easy.sets[5].id).toBe('saved-ai-set');
    expect(result.easy.sets[5].sentences[0].text).toContain('saved AI sentence');
    expect(result.easy.activeSetId).toBe('saved-ai-set');
    expect(result.easy.activeSentenceIndex).toBe(7);

    for (const difficulty of ['medium', 'hard'] as const) {
      expect(result[difficulty].sets).toHaveLength(5);
      expect(result[difficulty].sets.every(set => set.sentences.length === 20)).toBe(true);
    }
    expect(memory.has(SHADOWING_LANGUAGE_HISTORY_KEY)).toBe(true);
  });
});
