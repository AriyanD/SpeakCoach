import { describe, expect, it } from 'vitest';
import { splitShadowingSlotIndexes, mapShadowingResponseRows } from '../src/services/shadowingAiGenerator';
import { buildShadowingPrompt, getLightweightOpeningConstraint, isLightweightOpeningAllowed } from '../src/services/shadowingPromptBuilder';
import { SHADOWING_LANGUAGE_PROFILES } from '../src/data/shadowingLanguageProfiles';

describe('Lightweight Shadowing chunk indexes', () => {
  it('splits 22 lightweight slots into two ordered, non-overlapping chunks of eleven', () => {
    const chunks = splitShadowingSlotIndexes(22, 11);
    expect(chunks.map(chunk => chunk.length)).toEqual([11, 11]);
    expect(chunks.flat()).toEqual(Array.from({ length: 22 }, (_, index) => index));
    expect(new Set(chunks.flat()).size).toBe(22);
  });

  it('keeps absolute row numbering when parsing a later chunk', () => {
    const rows = [11, 12, 13];
    expect(mapShadowingResponseRows([{ n: 13 }, { n: 11 }], rows)).toEqual([2, 0]);
  });

  it('handles a shorter final chunk without inventing slot indexes', () => {
    expect(splitShadowingSlotIndexes(14, 11)).toEqual([
      Array.from({ length: 11 }, (_, index) => index),
      [11, 12, 13]
    ]);
  });

  it('assigns disjoint deterministic first-word sets to the two English chunks', () => {
    const first = getLightweightOpeningConstraint('en', 0)!;
    const second = getLightweightOpeningConstraint('en', 1)!;
    expect(first.allowedFirstWords.filter(word => second.allowedFirstWords.includes(word))).toEqual([]);
    expect(isLightweightOpeningAllowed('When residents repair a bicycle safely.', 'en', first)).toBe(true);
    expect(isLightweightOpeningAllowed('People repair a bicycle safely.', 'en', first)).toBe(false);
    expect(isLightweightOpeningAllowed('People repair a bicycle safely.', 'en', second)).toBe(true);
    expect(isLightweightOpeningAllowed('When residents repair a bicycle safely.', 'en', second)).toBe(false);
  });

  it('keeps all validator-driven instructions in the compact prompt', () => {
    const profile = SHADOWING_LANGUAGE_PROFILES.en;
    const prompt = buildShadowingPrompt({
      languageCode: 'en', difficulty: 'easy',
      slots: [{ situation: 'daily life', speechAct: 'explain', grammar: 'past', length: 'short', focus: 'th sound' } as any],
      avoidOpenings: [], avoidWords: [], promptVariantId: 'default', lightweight: true,
      rowNumbers: [7], openingConstraint: getLightweightOpeningConstraint('en', 0)
    });
    expect(prompt).toContain('Focus must quote a word/sound present in its sentence');
    expect(prompt).toContain('distinct first two words');
    expect(prompt).toContain('at most 3 first-person subjects');
    expect(prompt).toContain('numbered row exactly');
    expect(prompt).toContain(profile.orthography);
    expect(prompt).toContain('When, After');
    expect(prompt).toContain('7|daily life');
  });
});
