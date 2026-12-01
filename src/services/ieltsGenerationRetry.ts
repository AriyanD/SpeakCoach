export interface LightweightIeltsRetryState {
  attempts: number;
  transientErrors: number;
  activeWorkerLimit: number;
  maxTransientErrors: number;
}

function errorChain(error: unknown): unknown[] {
  const chain: unknown[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && !seen.has(current)) {
    chain.push(current);
    seen.add(current);
    current = typeof current === 'object' && 'cause' in current
      ? (current as { cause?: unknown }).cause
      : undefined;
  }
  return chain;
}

export function isLightweightIeltsTransientError(error: unknown): boolean {
  return errorChain(error).some(item => {
    const message = item instanceof Error ? item.message : String(item);
    return /HTTP\\s*(?:408|429|5\\d\\d)|rate limit|overloaded|temporarily unavailable|timed?\\s*out|ETIMEDOUT|ECONNRESET|ECONNABORTED|cooldown/i.test(message);
  });
}

export function getLightweightIeltsRetryAfterMs(error: unknown): number | undefined {
  for (const item of errorChain(error)) {
    if (item && typeof item === 'object' && 'retryAfterMs' in item) {
      const value = Number((item as { retryAfterMs?: unknown }).retryAfterMs);
      if (Number.isFinite(value) && value >= 0) return Math.min(value, 30000);
    }
  }
  return undefined;
}

export function reduceLightweightIeltsWorkerLimit(current: number): number {
  return current > 2 ? 2 : current > 1 ? 1 : 1;
}

export function getLightweightIeltsTransientDelay(
  transientCount: number, retryAfterMs?: number, random = Math.random()
): number {
  if (retryAfterMs !== undefined) return Math.min(30000, Math.max(0, retryAfterMs));
  const base = Math.min(12000, 750 * Math.pow(2, Math.max(0, transientCount - 1)));
  return Math.max(100, Math.round(base * (0.8 + Math.max(0, Math.min(1, random)) * 0.4)));
}

export function handleLightweightIeltsTransientFailure(
  state: LightweightIeltsRetryState, error: unknown, random = Math.random()
): { state: LightweightIeltsRetryState; retry: boolean; delayMs: number } {
  if (!isLightweightIeltsTransientError(error)) {
    return { state, retry: false, delayMs: 0 };
  }
  const transientErrors = state.transientErrors + 1;
  const nextState: LightweightIeltsRetryState = {
    attempts: Math.max(0, state.attempts - 1),
    transientErrors,
    activeWorkerLimit: reduceLightweightIeltsWorkerLimit(state.activeWorkerLimit),
    maxTransientErrors: state.maxTransientErrors
  };
  return {
    state: nextState,
    retry: transientErrors <= state.maxTransientErrors,
    delayMs: getLightweightIeltsTransientDelay(transientErrors, getLightweightIeltsRetryAfterMs(error), random)
  };
}
