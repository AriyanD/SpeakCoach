import { describe, expect, it } from 'vitest';
import { splitShadowingSlotIndexes, mapShadowingResponseRows } from '../src/services/shadowingAiGenerator';

describe('Lightweight Shadowing chunk indexes', () => {
  it('splits 20 slots into two ordered, non-overlapping chunks of ten', () => {
    const chunks = splitShadowingSlotIndexes(20, 10);
    expect(chunks.map(chunk => chunk.length)).toEqual([10, 10]);
    expect(chunks.flat()).toEqual(Array.from({ length: 20 }, (_, index) => index));
    expect(new Set(chunks.flat()).size).toBe(20);
  });

  it('keeps absolute row numbering when parsing a later chunk', () => {
    const rows = [11, 12, 13];
    expect(mapShadowingResponseRows([{ n: 13 }, { n: 11 }], rows)).toEqual([2, 0]);
  });

  it('handles a shorter final chunk without inventing slot indexes', () => {
    expect(splitShadowingSlotIndexes(13, 10)).toEqual([
      Array.from({ length: 10 }, (_, index) => index),
      [10, 11, 12]
    ]);
  });
});
