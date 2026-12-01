import { describe, expect, it } from 'vitest';
import {
  handleLightweightIeltsTransientFailure,
  getLightweightIeltsTransientDelay,
  isLightweightIeltsTransientError
} from '../src/services/ieltsGenerationRetry';

describe('IELTS lightweight transient retry policy', () => {
  it('does not burn content attempts for 429, 5xx, or timeouts and steps workers down 3 → 2 → 1', () => {
    let state = { attempts: 1, transientErrors: 0, activeWorkerLimit: 3, maxTransientErrors: 12 };
    const first = handleLightweightIeltsTransientFailure(state, new Error('HTTP 429 rate limit'), 0.5);
    state = first.state;
    expect(state).toMatchObject({ attempts: 0, transientErrors: 1, activeWorkerLimit: 2 });
    expect(first.retry).toBe(true);
    expect(first.delayMs).toBe(750);

    state = { ...state, attempts: 1 };
    const second = handleLightweightIeltsTransientFailure(state, new Error('HTTP 503 overloaded'), 0.5);
    state = second.state;
    expect(state).toMatchObject({ attempts: 0, transientErrors: 2, activeWorkerLimit: 1 });
    expect(second.delayMs).toBe(1500);

    state = { ...state, attempts: 1 };
    const third = handleLightweightIeltsTransientFailure(state, new Error('ETIMEDOUT'), 0.5);
    expect(third.state).toMatchObject({ attempts: 0, transientErrors: 3, activeWorkerLimit: 1 });
    expect(third.delayMs).toBe(3000);
  });

  it('respects Retry-After instead of applying its own exponential delay', () => {
    const error = Object.assign(new Error('HTTP 429 rate limit'), { retryAfterMs: 4200 });
    const result = handleLightweightIeltsTransientFailure({
      attempts: 2, transientErrors: 0, activeWorkerLimit: 3, maxTransientErrors: 10
    }, error, 0);
    expect(result.delayMs).toBe(4200);
    expect(result.state.attempts).toBe(1);
  });

  it('uses exponential jitter when Retry-After is absent and stops at the separate transient cap', () => {
    expect(getLightweightIeltsTransientDelay(1, undefined, 0)).toBe(600);
    expect(getLightweightIeltsTransientDelay(1, undefined, 1)).toBe(900);
    expect(isLightweightIeltsTransientError(new Error('HTTP 502 gateway error'))).toBe(true);
    expect(isLightweightIeltsTransientError(new Error('Invalid JSON response'))).toBe(false);
    const result = handleLightweightIeltsTransientFailure({
      attempts: 1, transientErrors: 2, activeWorkerLimit: 1, maxTransientErrors: 2
    }, new Error('HTTP 429'), 0.5);
    expect(result.retry).toBe(false);
    expect(result.state.attempts).toBe(0);
    expect(result.state.transientErrors).toBe(3);
  });
});
