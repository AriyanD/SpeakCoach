export type GenerationWireFormat = 'gemini' | 'openai';

export function buildGeminiJsonRequestBody(options: {
  prompt: string;
  temperature: number;
  extraFields?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    contents: [{ role: 'user', parts: [{ text: options.prompt }] }],
    generationConfig: {
      temperature: options.temperature,
      responseMimeType: 'application/json',
      ...(options.extraFields ?? {})
    }
  };
}

export function buildOpenAiJsonRequestBody(options: {
  model: string;
  systemPrompt: string;
  prompt: string;
  temperature: number;
  extraFields?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    model: options.model,
    messages: [
      { role: 'system', content: options.systemPrompt },
      { role: 'user', content: options.prompt }
    ],
    temperature: options.temperature,
    response_format: { type: 'json_object' },
    ...(options.extraFields ?? {})
  };
}

export interface LightweightReasoningRequest {
  fields: Record<string, unknown>;
  parameterName: 'reasoning_effort' | 'thinkingConfig';
}

function normalizedModel(model: string): string {
  return model.trim().replace(/^models\//i, '').toLowerCase();
}

function normalizedHost(baseUrl: string): string {
  try { return new URL(baseUrl).hostname.toLowerCase(); } catch { return ''; }
}

/**
 * Returns only provider/model combinations whose reasoning controls are
 * documented. Unknown OpenAI-compatible gateways deliberately receive no
 * extra fields: compatibility with the wire format does not prove support.
 */
export function getLightweightReasoningParams(options: {
  wireFormat: GenerationWireFormat;
  providerId: string;
  baseUrl: string;
  model: string;
}): LightweightReasoningRequest | null {
  const model = normalizedModel(options.model);
  const host = normalizedHost(options.baseUrl);

  if (options.wireFormat === 'gemini' && host === 'generativelanguage.googleapis.com') {
    const minimalModels = new Set([
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.6-flash',
      'gemini-3-flash-preview'
    ]);
    if (minimalModels.has(model)) {
      return { fields: { thinkingConfig: { thinkingLevel: 'MINIMAL' } }, parameterName: 'thinkingConfig' };
    }
    if (model === 'gemini-3.8-flash' || model === 'gemini-3.1-pro-preview') {
      return { fields: { thinkingConfig: { thinkingLevel: 'LOW' } }, parameterName: 'thinkingConfig' };
    }
    return null;
  }

  if (options.wireFormat !== 'openai') return null;
  if (host === 'api.groq.com') {
    if (model === 'openai/gpt-oss-20b' || model === 'openai/gpt-oss-120b') {
      return { fields: { reasoning_effort: 'low', include_reasoning: false }, parameterName: 'reasoning_effort' };
    }
    if (model === 'qwen/qwen3.8-27b') {
      return { fields: { reasoning_effort: 'none', reasoning_format: 'hidden' }, parameterName: 'reasoning_effort' };
    }
    return null;
  }

  if (host === 'api.openai.com' && (/^gpt-5(?:[.-]|$)/.test(model) || /^o(?:1|3|4)(?:-|$)/.test(model))) {
    return { fields: { reasoning_effort: 'low' }, parameterName: 'reasoning_effort' };
  }
  return null;
}

function getLightweightBaseFields(options: { wireFormat: GenerationWireFormat; baseUrl: string }): Record<string, unknown> {
  if (options.wireFormat === 'openai' && normalizedHost(options.baseUrl) === 'api.groq.com') {
    // Groq's default completion limit is 1024 tokens; larger structured batches need room to finish.
    return { max_completion_tokens: 4096 };
  }
  return {};
}

const unsupportedReasoningParams = new Set<string>();

function unsupportedKey(options: {
  providerId: string; baseUrl: string; model: string; parameterName: string;
}): string {
  return [options.providerId, options.baseUrl.replace(/\/+$/, '').toLowerCase(),
    normalizedModel(options.model), options.parameterName].join('|');
}

function rejectedReasoningParameter(error: unknown, parameterName: string): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (!/\bHTTP\s*400\b/i.test(message)) return false;
  if (parameterName === 'thinkingConfig') {
    return /thinking[_ ]?config|thinking[_ ]?level|thinking[_ ]?budget/i.test(message);
  }
  return /reasoning[_ ]?(?:effort|format)|include[_ ]?reasoning/i.test(message);
}

/**
 * Retries once without an optional reasoning control only when the server
 * explicitly rejects that parameter with HTTP 400. The rejection is cached
 * for this app session and exact provider/base URL/model tuple.
 */
export async function withLightweightReasoningFallback<T>(
  options: {
    enabled: boolean;
    wireFormat: GenerationWireFormat;
    providerId: string;
    baseUrl: string;
    model: string;
  },
  send: (extraFields: Record<string, unknown>) => Promise<T>
): Promise<T> {
  if (!options.enabled) return send({});
  const baseFields = getLightweightBaseFields(options);
  const profile = getLightweightReasoningParams(options);
  if (!profile) return send(baseFields);
  const key = unsupportedKey({ ...options, parameterName: profile.parameterName });
  if (unsupportedReasoningParams.has(key)) return send(baseFields);

  try {
    return await send({ ...baseFields, ...profile.fields });
  } catch (error) {
    if (!rejectedReasoningParameter(error, profile.parameterName)) throw error;
    unsupportedReasoningParams.add(key);
    return send(baseFields);
  }
}

export function resetLightweightReasoningFallbackCacheForTests(): void {
  unsupportedReasoningParams.clear();
}

export function logGenerationRequestMetrics(metrics: {
  providerId: string;
  model: string;
  promptChars: number;
  requestMs: number;
  processingMs: number;
  finishReason?: string;
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
}): void {
  // Never include prompts, responses, API keys, or full request URLs in logs.
  console.info('[generation-metrics]', {
    providerId: metrics.providerId,
    model: metrics.model,
    promptChars: metrics.promptChars,
    requestMs: metrics.requestMs,
    processingMs: metrics.processingMs,
    finishReason: metrics.finishReason ?? 'unknown',
    ...(Number.isFinite(metrics.promptTokens) ? { promptTokens: metrics.promptTokens } : {}),
    ...(Number.isFinite(metrics.completionTokens) ? { completionTokens: metrics.completionTokens } : {}),
    ...(Number.isFinite(metrics.reasoningTokens) ? { reasoningTokens: metrics.reasoningTokens } : {})
  });
}

export function generationWasTruncated(finishReason: unknown): boolean {
  return typeof finishReason === 'string' &&
    /^(?:MAX_TOKENS|length)$/i.test(finishReason.trim());
}

export function generationTruncationError(finishReason?: string): Error {
  const detail = finishReason ? ` Finish reason: ${finishReason}.` : '';
  return new Error('The AI provider stopped before completing its JSON response because the output limit was reached. Please try again. Your saved question sets and sentence history have not been replaced.' + detail);
}

export function getLightweightTruncationRetryFields(wireFormat: GenerationWireFormat): Record<string, unknown> {
  return wireFormat === 'gemini'
    ? { maxOutputTokens: 8192 }
    : { max_completion_tokens: 8192 };
}

export async function withLightweightTruncationRetry<T>(
  options: {
    enabled: boolean;
    wireFormat: GenerationWireFormat;
    providerId: string;
    baseUrl: string;
    model: string;
  },
  send: (extraFields: Record<string, unknown>) => Promise<T>,
  isTruncated: (result: T) => boolean,
  getFinishReason?: (result: T) => string | undefined
): Promise<T> {
  const first = await withLightweightReasoningFallback(options, send);
  if (!options.enabled || !isTruncated(first)) return first;
  const retry = await send(getLightweightTruncationRetryFields(options.wireFormat));
  if (isTruncated(retry)) throw generationTruncationError(getFinishReason?.(retry));
  return retry;
}

/** Retry one explicit provider rejection; never replay ambiguous transport failures. */
export const TRANSIENT_RETRY_MAX_WAIT_MS = 10_000;
export const TRANSIENT_RETRY_DEFAULT_WAIT_MS = 2_500;
export function isReplayableProviderRejection(error: unknown): boolean {
  const status = error && typeof error === 'object' ? (error as { status?: unknown }).status : undefined;
  return status === 429 || status === 503;
}
export async function retryTransientProviderRejection<T>(send: () => Promise<T>, options: { maxRetries?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<T> {
  const maxRetries = options.maxRetries ?? 1;
  const sleep = options.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt++) {
    try { return await send(); }
    catch (error) {
      if (attempt >= maxRetries || !isReplayableProviderRejection(error)) throw error;
      const retryAfterMs = (error as { retryAfterMs?: unknown }).retryAfterMs;
      if (typeof retryAfterMs === 'number' && retryAfterMs > TRANSIENT_RETRY_MAX_WAIT_MS) throw error;
      const wait = typeof retryAfterMs === 'number' && retryAfterMs > 0 ? Math.max(500, retryAfterMs) : TRANSIENT_RETRY_DEFAULT_WAIT_MS * (attempt + 1);
      await sleep(wait);
    }
  }
}
export function logGenerationRunMetrics(metrics: {
  feature: 'shadowing' | 'ielts-question-sets';
  mode: 'default' | 'lightweight';
  wallTimeMs: number;
  requests: number;
}): void {
  console.info('[generation-run-metrics]', {
    feature: metrics.feature,
    mode: metrics.mode,
    wallTimeMs: metrics.wallTimeMs,
    requests: metrics.requests
  });
}
