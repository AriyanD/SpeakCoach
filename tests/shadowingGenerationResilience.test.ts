import { describe, expect, it } from 'vitest';
import { parseShadowingResponseItems } from '../src/services/shadowingAiGenerator';
import { isReplayableProviderRejection, retryTransientProviderRejection } from '../src/services/lightweightGeneration';

describe('Shadowing response parsing resilience', () => {
  const row = { n: 1, topic: 'Daily life', text: 'Maya repaired a bicycle yesterday.', phoneticFocus: 'repaired' };
  it('accepts wrappers, bare arrays and nested wrapper keys', () => {
    expect(parseShadowingResponseItems(JSON.stringify({ sentences: [row] }), 20)).toEqual([row]);
    expect(parseShadowingResponseItems(JSON.stringify([row]), 20)).toEqual([row]);
    expect(parseShadowingResponseItems(JSON.stringify({ result: { items: [row] } }), 20)).toEqual([row]);
  });
  it('accepts a bare object only for a single expected item', () => {
    expect(parseShadowingResponseItems(JSON.stringify(row), 1)).toEqual([row]);
    expect(parseShadowingResponseItems(JSON.stringify(row), 20)).toEqual([]);
  });
  it('rejects non-JSON output', () => { expect(() => parseShadowingResponseItems('not JSON', 20)).toThrow(); });
});

describe('transient provider retry policy', () => {
  it('replays 429 and 503 once, honoring a short Retry-After', async () => {
    let calls = 0; const waits: number[] = [];
    const result = await retryTransientProviderRejection(async () => {
      if (++calls === 1) throw Object.assign(new Error('HTTP 429'), { status: 429, retryAfterMs: 3000 });
      return 'ok';
    }, { sleep: async ms => { waits.push(ms); } });
    expect(result).toBe('ok'); expect(calls).toBe(2); expect(waits).toEqual([3000]);
  });
  it('does not replay timeouts, network errors, server errors or long Retry-After responses', async () => {
    const errors = [Object.assign(new Error('timeout'), { status: 0 }), Object.assign(new Error('500'), { status: 500 }), Object.assign(new Error('502'), { status: 502 }), Object.assign(new Error('504'), { status: 504 }), Object.assign(new Error('429'), { status: 429, retryAfterMs: 30000 })];
    for (const error of errors) { let calls = 0; await expect(retryTransientProviderRejection(async () => { calls++; throw error; }, { sleep: async () => {} })).rejects.toBe(error); expect(calls).toBe(1); }
  });
  it('classifies only explicit 429 and 503 responses as replayable', () => {
    expect(isReplayableProviderRejection({ status: 429 })).toBe(true); expect(isReplayableProviderRejection({ status: 503 })).toBe(true); expect(isReplayableProviderRejection({ status: 502 })).toBe(false);
  });
});
