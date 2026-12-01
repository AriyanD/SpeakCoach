import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildGeminiJsonRequestBody,
  buildOpenAiJsonRequestBody,
  generationTruncationError,
  getLightweightTruncationRetryFields,
  generationWasTruncated,
  getLightweightReasoningParams,
  logGenerationRequestMetrics,
  resetLightweightReasoningFallbackCacheForTests,
  withLightweightReasoningFallback,
  withLightweightTruncationRetry
} from '../src/services/lightweightGeneration';

describe('lightweight generation request controls', () => {
  afterEach(() => {
    resetLightweightReasoningFallbackCacheForTests();
    vi.restoreAllMocks();
  });

  it('uses minimal Gemini thinking only for an explicitly supported official model', () => {
    expect(getLightweightReasoningParams({
      wireFormat: 'gemini', providerId: 'gemini_gen',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.5-flash-lite'
    })).toEqual({
      fields: { thinkingConfig: { thinkingLevel: 'MINIMAL' } },
      parameterName: 'thinkingConfig'
    });
  });

  it('does not send Gemini thinking options to unknown or proxy models', () => {
    expect(getLightweightReasoningParams({
      wireFormat: 'gemini', providerId: 'gemini_gen',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash'
    })).toBeNull();
    expect(getLightweightReasoningParams({
      wireFormat: 'gemini', providerId: 'custom_openai_gen',
      baseUrl: 'https://gateway.example/v1',
      model: 'gemini-3.5-flash-lite'
    })).toBeNull();
  });

  it('uses only Groq model-specific reasoning values', () => {
    const baseUrl = 'https://api.groq.com/openai/v1';
    expect(getLightweightReasoningParams({
      wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl, model: 'openai/gpt-oss-120b'
    })?.fields).toEqual({ reasoning_effort: 'low', include_reasoning: false });
    expect(getLightweightReasoningParams({
      wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl, model: 'qwen/qwen3.8-27b'
    })?.fields).toEqual({ reasoning_effort: 'none', reasoning_format: 'hidden' });
  });

  it('never sends reasoning_effort to ordinary or unknown OpenAI-compatible models', () => {
    expect(getLightweightReasoningParams({
      wireFormat: 'openai', providerId: 'openai_compat_gen',
      baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini'
    })).toBeNull();
    expect(getLightweightReasoningParams({
      wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://gateway.example/v1', model: 'openai/gpt-oss-120b'
    })).toBeNull();
    expect(getLightweightReasoningParams({
      wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile'
    })).toBeNull();
  });

  it('preserves the exact DEFAULT Gemini Shadowing request body', () => {
    expect(buildGeminiJsonRequestBody({ prompt: 'sample prompt', temperature: 0.75 })).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'sample prompt' }] }],
      generationConfig: { temperature: 0.75, responseMimeType: 'application/json' }
    });
  });

  it('preserves the exact DEFAULT OpenAI-compatible Shadowing request body', () => {
    expect(buildOpenAiJsonRequestBody({
      model: 'gpt-4o-mini', systemPrompt: 'system prompt',
      prompt: 'sample prompt', temperature: 0.75
    })).toEqual({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'system prompt' },
        { role: 'user', content: 'sample prompt' }
      ],
      temperature: 0.75,
      response_format: { type: 'json_object' }
    });
  });

  it('adds optional reasoning fields only when the Lightweight caller supplies them', () => {
    expect(buildOpenAiJsonRequestBody({
      model: 'openai/gpt-oss-120b', systemPrompt: 'system',
      prompt: 'prompt', temperature: 0.8,
      extraFields: { reasoning_effort: 'low', max_completion_tokens: 4096 }
    })).toHaveProperty('reasoning_effort', 'low');
    expect(buildGeminiJsonRequestBody({
      prompt: 'prompt', temperature: 0.8,
      extraFields: { thinkingConfig: { thinkingLevel: 'MINIMAL' } }
    })).toHaveProperty('generationConfig.thinkingConfig.thinkingLevel', 'MINIMAL');
  });

  it('does not change the request fields when Lightweight is disabled', async () => {
    const send = vi.fn(async (fields: Record<string, unknown>) => fields);
    await withLightweightReasoningFallback({
      enabled: false, wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b'
    }, send);
    expect(send).toHaveBeenCalledExactlyOnceWith({});
  });

  it('retries once without a provider-rejected reasoning parameter', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error("HTTP 400 Unsupported parameter: 'reasoning_effort'"))
      .mockResolvedValueOnce({ ok: true });
    const result = await withLightweightReasoningFallback({
      enabled: true, wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b'
    }, send);
    expect(result).toEqual({ ok: true });
    expect(send).toHaveBeenNthCalledWith(1, { max_completion_tokens: 4096, reasoning_effort: 'low', include_reasoning: false });
    expect(send).toHaveBeenNthCalledWith(2, { max_completion_tokens: 4096 });
  });

  it('retries when Groq rejects an optional reasoning-format field', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error("HTTP 400 Unsupported parameter: 'reasoning_format'"))
      .mockResolvedValueOnce({ ok: true });
    const result = await withLightweightReasoningFallback({
      enabled: true, wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://api.groq.com/openai/v1', model: 'qwen/qwen3.8-27b'
    }, send);
    expect(result).toEqual({ ok: true });
    expect(send).toHaveBeenNthCalledWith(1, {
      max_completion_tokens: 4096, reasoning_effort: 'none', reasoning_format: 'hidden'
    });
    expect(send).toHaveBeenNthCalledWith(2, { max_completion_tokens: 4096 });
  });

  it('remembers an unsupported parameter for the same provider/model during this session', async () => {
    const options = {
      enabled: true, wireFormat: 'gemini' as const, providerId: 'gemini_gen',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.5-flash-lite'
    };
    const send = vi.fn()
      .mockRejectedValueOnce(new Error('HTTP 400 thinkingConfig is not supported'))
      .mockResolvedValueOnce('fallback')
      .mockResolvedValueOnce('cached fallback');
    await withLightweightReasoningFallback(options, send);
    const second = await withLightweightReasoningFallback(options, send);
    expect(second).toBe('cached fallback');
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenLastCalledWith({});
  });

  it('does not retry unrelated HTTP errors or non-400 failures', async () => {
    const send = vi.fn().mockRejectedValue(new Error('HTTP 429 rate limit'));
    await expect(withLightweightReasoningFallback({
      enabled: true, wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b'
    }, send)).rejects.toThrow('HTTP 429');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retries a truncated lightweight response without reasoning fields and with a larger cap', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce({ finishReason: 'MAX_TOKENS' })
      .mockResolvedValueOnce({ finishReason: 'STOP' });
    const result = await withLightweightTruncationRetry<{ finishReason: string }>({
      enabled: true, wireFormat: 'gemini', providerId: 'gemini_gen',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.5-flash-lite'
    }, send, response => response.finishReason === 'MAX_TOKENS');
    expect(result.finishReason).toBe('STOP');
    expect(send).toHaveBeenNthCalledWith(2, { maxOutputTokens: 8192 });
    expect(getLightweightTruncationRetryFields('openai')).toEqual({ max_completion_tokens: 8192 });
  });

  it('does not retry truncated responses in DEFAULT mode', async () => {
    const send = vi.fn().mockResolvedValue({ finishReason: 'length' });
    await expect(withLightweightTruncationRetry<{ finishReason: string }>({
      enabled: false, wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://gateway.example/v1', model: 'gpt-4o-mini'
    }, send, response => response.finishReason === 'length')).resolves.toEqual({ finishReason: 'length' });
    expect(send).toHaveBeenCalledExactlyOnceWith({});
  });

  it('throws after the one larger-cap truncation retry is also truncated', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce({ finishReason: 'length' })
      .mockResolvedValueOnce({ finishReason: 'length' });
    await expect(withLightweightTruncationRetry<{ finishReason: string }>({
      enabled: true, wireFormat: 'openai', providerId: 'custom_openai_gen',
      baseUrl: 'https://gateway.example/v1', model: 'gpt-4o-mini'
    }, send, response => response.finishReason === 'length', response => response.finishReason)).rejects.toThrow(/Finish reason: length/);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('detects token truncation without treating ordinary finish reasons as truncated', () => {
    expect(generationWasTruncated('MAX_TOKENS')).toBe(true);
    expect(generationWasTruncated('length')).toBe(true);
    expect(generationWasTruncated('stop')).toBe(false);
    expect(generationTruncationError().message).toContain('output limit');
  });

  it('logs only usage and timing metadata, not prompt or response text', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    logGenerationRequestMetrics({
      providerId: 'custom_openai_gen', model: 'openai/gpt-oss-120b',
      promptChars: 1200, requestMs: 400, processingMs: 5,
      finishReason: 'stop', promptTokens: 400, completionTokens: 80, reasoningTokens: 12
    });
    const payload = JSON.stringify(info.mock.calls);
    expect(payload).toContain('promptChars');
    expect(payload).toContain('reasoningTokens');
    expect(payload).not.toContain('private prompt');
    expect(payload).not.toContain('API key');
  });
});
