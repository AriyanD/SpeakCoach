import { describe, expect, it } from 'vitest';
import {
  getElevenLabsLanguageCode,
  isAzurePronunciationLocaleSupported,
  normalizeSpeechLocale,
  toWhisperLanguageCode
} from '../src/services/shadowingSpeechLanguage';

describe('Shadowing speech language routing', () => {
  it('preserves supported BCP-47 locales instead of collapsing them to English', () => {
    expect(normalizeSpeechLocale('sv-SE')).toBe('sv-SE');
    expect(normalizeSpeechLocale('fa-IR')).toBe('fa-IR');
    expect(normalizeSpeechLocale('ja-JP')).toBe('ja-JP');
  });

  it('uses English only for an invalid or missing locale', () => {
    expect(normalizeSpeechLocale('')).toBe('en-US');
    expect(normalizeSpeechLocale('not-a-locale')).toBe('en-US');
  });

  it('maps Whisper locale values to ISO-639-1 language hints', () => {
    expect(toWhisperLanguageCode('sv-SE')).toBe('sv');
    expect(toWhisperLanguageCode('fa-IR')).toBe('fa');
    expect(toWhisperLanguageCode('zh-CN')).toBe('zh');
  });

  it('matches Azure pronunciation assessment documented locale coverage', () => {
    expect(isAzurePronunciationLocaleSupported('sv-SE')).toBe(true);
    expect(isAzurePronunciationLocaleSupported('fa-IR')).toBe(false);
    expect(isAzurePronunciationLocaleSupported('tr-TR')).toBe(false);
  });

  it('passes valid language hints without a stale model-specific allow-list', () => {
    expect(getElevenLabsLanguageCode('sv-SE')).toBe('sv');
    expect(getElevenLabsLanguageCode('fa-IR')).toBe('fa');
    expect(getElevenLabsLanguageCode('ja-JP')).toBe('ja');
    expect(getElevenLabsLanguageCode('fa-IR', 'eleven_multilingual_v2')).toBe('fa');
    expect(getElevenLabsLanguageCode('fa-IR', 'eleven_v3')).toBe('fa');
    expect(getElevenLabsLanguageCode('fa-IR', 'eleven_v4')).toBe('fa');
    expect(getElevenLabsLanguageCode('fa-IR', 'future_model_id')).toBe('fa');
    expect(getElevenLabsLanguageCode('not-a-locale')).toBeNull();
  });
});
