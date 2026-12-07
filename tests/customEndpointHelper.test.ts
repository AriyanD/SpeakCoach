import { describe, expect, it } from 'vitest';
import { buildGeminiEndpointRequest, resolveWireFormat } from '../src/services/customEndpointHelper';
import type { SlotConfig } from '../src/config/types';

function makeGeminiConfig(overrides: Partial<SlotConfig> = {}): SlotConfig {
  return {
    slotId: 'llm_generator',
    providerId: 'gemini_gen',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelOrVoice: 'gemini-2.5-flash',
    authStyle: 'query_param',
    ...overrides
  } as SlotConfig;
}

describe('Gemini API-key authentication', () => {
  it('always uses x-goog-api-key on official Google endpoints, including when an old config selected query auth', () => {
    const request = buildGeminiEndpointRequest({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultPath: '/models/gemini-2.5-flash:generateContent',
      apiKey: 'secret-test-key',
      slotConfig: makeGeminiConfig()
    });

    expect(request.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(request.url).not.toContain('key=');
    expect(request.headers['x-goog-api-key']).toBe('secret-test-key');
  });

  it('does not treat lookalike Google hostnames as the official Gemini API', () => {
    const lookalikeUrls = [
      'https://generativelanguage.googleapis.com.attacker.example/v1beta',
      'https://attacker.example/generativelanguage.googleapis.com/v1beta'
    ];

    for (const baseUrl of lookalikeUrls) {
      expect(resolveWireFormat(makeGeminiConfig({ baseUrl }))).toBe('openai');
      const request = buildGeminiEndpointRequest({
        baseUrl,
        defaultPath: '/models/gemini-2.5-flash:generateContent',
        apiKey: 'secret-test-key',
        slotConfig: makeGeminiConfig({ baseUrl })
      });
      expect(request.headers['x-goog-api-key']).toBeUndefined();
    }
  });

  it('checks the final request URL before using Google API-key authentication', () => {
    const request = buildGeminiEndpointRequest({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultPath: '/models/gemini-2.5-flash:generateContent',
      apiKey: 'secret-test-key',
      slotConfig: makeGeminiConfig({
        endpointPathOverride: 'https://gateway.example/custom-gemini'
      })
    });

    expect(request.url).toBe('https://gateway.example/custom-gemini?key=secret-test-key');
    expect(request.headers['x-goog-api-key']).toBeUndefined();
  });

  it('preserves configured query authentication for third-party gateways that require it', () => {
    const request = buildGeminiEndpointRequest({
      baseUrl: 'https://gateway.example/v1beta',
      defaultPath: '/models/gemini-2.5-flash:generateContent',
      apiKey: 'secret-test-key',
      slotConfig: makeGeminiConfig({
        baseUrl: 'https://gateway.example/v1beta',
        customQueryParamName: 'api_key'
      })
    });

    expect(request.url).toBe('https://gateway.example/v1beta/models/gemini-2.5-flash:generateContent?api_key=secret-test-key');
    expect(request.headers['x-goog-api-key']).toBeUndefined();
  });
});
