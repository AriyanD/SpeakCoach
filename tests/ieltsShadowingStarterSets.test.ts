import { describe, expect, it } from 'vitest';
import { getInitialIeltsShadowingSets } from '../src/data/ieltsShadowingStarterSets';
import { IELTS_BANNED_CLICHES } from '../src/services/ieltsGenerationQuality';
import { countShadowingLanguageUnits } from '../src/data/shadowingLanguages';

describe('Offline IELTS Shadowing starter sets', () => {
  const sets = getInitialIeltsShadowingSets();

  it('provides five complete, unique sets of twenty sentences', () => {
    expect(sets).toHaveLength(5);
    const all = sets.flat();
    expect(all).toHaveLength(100);
    expect(new Set(all.map(sentence => sentence.text.toLocaleLowerCase())).size).toBe(100);
    expect(new Set(all.map(sentence => sentence.id)).size).toBe(100);
  });

  it('follows the same Part 1 / Part 2 / Part 3 layout as an AI-generated IELTS set', () => {
    for (const set of sets) {
      expect(set.map(sentence => sentence.part)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3]);
      expect(set.map(sentence => sentence.answerFunction).join('')).toBe('ARARAR' + 'AREEEW' + 'AREW'.repeat(2));
      expect(set.every(sentence => sentence.difficulty === 'ielts')).toBe(true);
    }
  });

  it('keeps every sentence within the IELTS length band with a valid verbatim chunk', () => {
    for (const sentence of sets.flat()) {
      const words = countShadowingLanguageUnits(sentence.text, 'en');
      expect(words).toBeGreaterThanOrEqual(18);
      expect(words).toBeLessThanOrEqual(30);
      const chunkWords = (sentence.chunk ?? '').split(/\s+/u).filter(Boolean).length;
      expect(chunkWords).toBeGreaterThanOrEqual(2);
      expect(chunkWords).toBeLessThanOrEqual(8);
      expect(sentence.text).toContain(sentence.chunk!);
      expect(sentence.question && sentence.seedId).toBeTruthy();
      expect(IELTS_BANNED_CLICHES.some(phrase => sentence.text.toLocaleLowerCase().includes(phrase))).toBe(false);
    }
  });
});
