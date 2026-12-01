import { describe, expect, it } from 'vitest';
import { buildIeltsShadowingSlots, buildIeltsShadowingPrompt, splitIeltsShadowingSlotsForLightweight } from '../src/services/ieltsShadowingQuality';

describe('IELTS Shadowing lightweight chunking', () => {
  it('splits 20 slots into 12 Part 1+2 and 8 Part 3 slots without splitting a question group', () => {
    const slots = buildIeltsShadowingSlots('public transport');
    const chunks = splitIeltsShadowingSlotsForLightweight(slots);
    expect(chunks.map(chunk => chunk.length)).toEqual([12, 8]);
    expect(chunks.flat()).toEqual(slots);
    const qChunk = new Map<number, number>();
    chunks.forEach((chunk, chunkIndex) => {
      for (const q of new Set(chunk.map(slot => slot.q))) {
        expect(qChunk.has(q)).toBe(false);
        qChunk.set(q, chunkIndex);
      }
    });
    expect(qChunk.size).toBe(6);
    expect(chunks[0].every(slot => slot.part === 1 || slot.part === 2)).toBe(true);
    expect(chunks[1].every(slot => slot.part === 3)).toBe(true);
  });

  it('uses the number of assigned slots in a chunk prompt', () => {
    const slots = buildIeltsShadowingSlots('public transport');
    const part12 = splitIeltsShadowingSlotsForLightweight(slots)[0];
    expect(buildIeltsShadowingPrompt(part12, false, true)).toContain('exactly 12 assigned');
  });

  it('refuses to split one question group across IELTS parts', () => {
    const slots = buildIeltsShadowingSlots('public transport');
    const broken = [...slots, { ...slots[0], q: slots[0].q, part: 2 as const }];
    expect(() => splitIeltsShadowingSlotsForLightweight(broken)).toThrow(/spans multiple IELTS parts/);
  });
});
