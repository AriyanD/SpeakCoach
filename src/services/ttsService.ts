import { Capacitor, type HttpOptions, type HttpResponse } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { getPreset, normalizeBaseUrl } from '../config/providers';
import type { ResolvedSlotTier, SlotConfig } from '../config/types';
import { loadAllSlotsConfig } from '../storage/localStore';
import { loadApiKey } from '../storage/keyStore';
import { loadAppSettings } from '../storage/appSettings';
import { createAudioCacheAccountFingerprint, computeAudioCacheHash, getCachedTtsAudio, setCachedTtsAudio, setMemoryOnlyTtsAudio, removeMemoryOnlyTtsAudio } from './audioCache';
import { nativeHttpRequest, redactUrlForLog } from './httpClient';
import { executeWithTierFallback, resolveSlotTier } from './tierManager';
import { buildCustomEndpointRequest, buildGeminiEndpointRequest } from './customEndpointHelper';
import { runWithSlotApiFallback } from './apiFallback';
import { convertPcmBase64ToWavDataUrl } from './pcmWavHelper';
import { countShadowingLanguageUnits } from '../data/shadowingLanguages';
import { getActiveShadowingAudioSet, readActiveShadowingAudio, persistActiveShadowingAudio, markActiveSetAudioPlaying, releaseActiveSetAudioPlaying } from './shadowingAudioStore';
import { getElevenLabsLanguageCode, normalizeSpeechLocale } from './shadowingSpeechLanguage';
import { getOfflineTtsStatus, stopOfflineNeuralTts, synthesizeOfflineNeuralTtsAudio, isOfflineTtsLocaleSupported, resolveOfflineVoice, type OfflineTtsModelId, type OfflineTtsDelegate } from './offlineTtsService';

export class TtsLanguageRequiresApiError extends Error {
  readonly code = 'TTS_LANGUAGE_REQUIRES_API';
  readonly locale: string;
  constructor(locale: string) {
    super(`No compatible offline voice is available for ${locale}. An online TTS API is required.`);
    this.name = 'TtsLanguageRequiresApiError';
    this.locale = locale;
    // Preserve instanceof across older Android WebView / ES5-style Error subclass transforms.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isTtsLanguageRequiresApiError(error: unknown): error is TtsLanguageRequiresApiError {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; code?: unknown; locale?: unknown };
  return (candidate.code === 'TTS_LANGUAGE_REQUIRES_API' || candidate.name === 'TtsLanguageRequiresApiError') &&
    typeof candidate.locale === 'string' && candidate.locale.length > 0;
}

export interface SpeakResult {
  activeTier: ResolvedSlotTier;
  fromCache: boolean;
  durationEstimateMs: number;
  storageWarning?: string;
  cancelled?: boolean;
}

type TransportFn = (opts: HttpOptions) => Promise<HttpResponse>;

let activeHtmlAudio: HTMLAudioElement | null = null;
let activeHtmlAudioFinish: (() => void) | null = null;
let activePlaybackGeneration = 0;
let pendingTtsStopPromise: Promise<void> = Promise.resolve();
let temporaryCacheGeneration = 0;
const temporaryCacheHashes = new Set<string>();
const prefetchTasks = new Map<string, Promise<boolean>>();
type SynthesizedAudioResult = { dataUrl: string; fromCache: boolean; cacheHash: string; persistedToActiveSet?: boolean };
const inFlightAudioRequests = new Map<string, Promise<SynthesizedAudioResult>>();
let userInitiatedSynthesisInFlight = 0;
const GEMINI_LANGUAGE_FAILURE_TTL_MS = 5 * 60 * 1000;
const geminiLanguageFailures = new Map<string, { message: string; expiresAt: number }>();

function markProviderLanguageUnsupported(error: unknown, providerName: string): never {
  const candidate = error && typeof error === 'object'
    ? error as { message?: unknown; responseDetail?: unknown; humanMessage?: unknown }
    : null;
  const detail = [candidate?.responseDetail, candidate?.message, candidate?.humanMessage]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');
  // Only classify explicit provider language/model-language validation errors.
  if (/language.{0,80}(unsupported|not supported|does not support|not available|invalid)|(?:unsupported|not supported|does not support).{0,80}language/i.test(detail)) {
    const message = providerName + ' rejected this language/model combination: ' + detail.slice(0, 300);
    throw Object.assign(new Error(message), { code: 'TTS_PROVIDER_LANGUAGE_UNSUPPORTED' });
  }
  throw error;
}
export function clearGeminiLanguageFailures(providerId?: string): void {
  if (!providerId || providerId === 'gemini_tts') geminiLanguageFailures.clear();
}

async function storeGeneratedAudio(
  hash: string,
  dataUrl: string,
  memoryOnly: boolean,
  cacheGeneration: number,
  cacheEnabled: boolean,
  setAudio?: { setId: string; generation: number; kind: 'sentence' | 'extra' }
): Promise<boolean> {
  if (memoryOnly && cacheGeneration !== temporaryCacheGeneration) return false;
  let persistedToActiveSet = !setAudio;
  if (setAudio) {
    if (!cacheEnabled) return false;
    try {
      persistedToActiveSet = await persistActiveShadowingAudio({ ...setAudio, hash, dataUrl });
      // A set switch invalidates this request completely: do not leak its
      // result into the generic LRU where the new set could accidentally reuse it.
      if (!persistedToActiveSet) return false;
    } catch (error) {
      persistedToActiveSet = false;
      console.warn('[ttsService] Could not persist active-set audio; continuing playback with the generated result.', error);
    }
  }
  if (!cacheEnabled) return persistedToActiveSet;
  if (memoryOnly) {
    if (cacheGeneration === temporaryCacheGeneration) {
      setMemoryOnlyTtsAudio(hash, dataUrl);
      temporaryCacheHashes.add(hash);
    }
    return persistedToActiveSet;
  }
  await setCachedTtsAudio(hash, dataUrl);
  return persistedToActiveSet;
}

export function stopAllTts(): Promise<void> {
  activePlaybackGeneration++;
  const offlineStop = stopOfflineNeuralTts();
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {
      // Ignore
    }
    activeHtmlAudio = null;
  }
  if (activeHtmlAudioFinish) {
    const finish = activeHtmlAudioFinish;
    activeHtmlAudioFinish = null;
    finish();
  }
  let nativeStop: Promise<unknown> = Promise.resolve();
  try {
    nativeStop = TextToSpeech.stop().catch(() => undefined);
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
  // Serialize all stop barriers. A delayed native stop must never arrive after
  // a new OfflineTts.speak() and invalidate that newer playback generation.
  pendingTtsStopPromise = Promise.all([pendingTtsStopPromise, offlineStop, nativeStop]).then(() => undefined);
  return pendingTtsStopPromise;
}

export function normalizeAudioDataUrl(payload: unknown, mimeType = 'audio/mpeg'): string {
  if (typeof payload === 'string') {
    if (payload.startsWith('data:audio/')) return payload;
    return `data:${mimeType};base64,${payload}`;
  }
  return '';
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function findCachedActiveSetAudio(
  text: string,
  rate: number,
  locale: string,
  setAudio: { setId: string; generation: number; kind: 'sentence' | 'extra' },
  voiceSlot: SlotConfig
): Promise<{ dataUrl: string; hash: string; config: SlotConfig; preset: ReturnType<typeof getPreset>; persistedToActiveSet: boolean } | null> {
  const accounts: Array<{ config: SlotConfig; account: 'primary' | 'secondary' }> = [
    { config: voiceSlot, account: 'primary' },
    ...(voiceSlot.secondary ? [{ config: { slotId: 'voice_tts' as const, ...voiceSlot.secondary }, account: 'secondary' as const }] : [])
  ];
  for (const account of accounts) {
    const preset = getPreset('voice_tts', account.config.providerId);
    if (preset.tier === 3) continue;
    const key = await loadApiKey('voice_tts', account.config.providerId, account.account);
    const fingerprint = await createAudioCacheAccountFingerprint(key);
    if (!fingerprint) continue;
    const hash = computeAudioCacheHash({
      providerId: account.config.providerId,
      endpoint: account.config.baseUrl?.trim() ?? '',
      accountFingerprintHash: fingerprint,
      voiceOrModel: `${account.config.modelOrVoice}|${account.config.customTtsVoice?.trim() ?? ''}|${locale}`,
      rate,
      text
    });
    const fromSet = await readActiveShadowingAudio(hash, setAudio.setId);
    const dataUrl = fromSet ?? await getCachedTtsAudio(hash);
    if (!dataUrl) continue;
    let persistedToActiveSet = !!fromSet;
    if (!fromSet) {
      try { persistedToActiveSet = await persistActiveShadowingAudio({ ...setAudio, hash, dataUrl }); }
      catch (error) { console.warn('[ttsService] Could not copy an existing TTS cache entry into the active set store.', error); }
    }
    return { dataUrl, hash, config: account.config, preset, persistedToActiveSet };
  }
  return null;
}

async function findCachedOfflineActiveSetAudio(
  text: string,
  rate: number,
  locale: string,
  setAudio: { setId: string; generation: number; kind: 'sentence' | 'extra' },
  preferences: Awaited<ReturnType<typeof loadAppSettings>>
): Promise<{ dataUrl: string; hash: string } | null> {
  const voiceId = resolveOfflineVoice(preferences.offlineTtsModel, locale, preferences.offlineTtsVoice);
  if (!isOfflineTtsLocaleSupported(preferences.offlineTtsModel, locale, voiceId)) return null;
  const hash = computeAudioCacheHash({
    providerId: `offline_${preferences.offlineTtsModel}_tts`,
    voiceOrModel: `${voiceId}|${locale}`,
    rate,
    text
  });
  const dataUrl = await readActiveShadowingAudio(hash, setAudio.setId);
  return dataUrl ? { dataUrl, hash } : null;
}

async function ensureAndroidTtsLanguageAvailable(locale: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  // Ask Android's TTS engine directly whether it can synthesize this BCP-47
  // locale. getSupportedVoices() is only a catalogue and can become empty/stale
  // on some devices (notably after a cancelled utterance); conversely, a voice
  // entry alone does not prove that the engine has the language data installed.
  // The plugin's isLanguageSupported() delegates to Android
  // TextToSpeech.isLanguageAvailable(), which checks the engine's actual locale
  // resources before we call speak().
  try {
    const result = await TextToSpeech.isLanguageSupported({ lang: locale });
    if (result?.supported === true) return;
  } catch (error) {
    console.warn('[ttsService] Android TTS language capability check failed.', error);
  }

  throw new TtsLanguageRequiresApiError(locale);
}

function offlineModelName(model: string): string {
  return model === 'supertonic' ? 'Supertonic 3' : model === 'pocket' ? 'PocketTTS 100M' : 'Phonon 31M';
}

/**
 * Why "automatic sentence-audio preparation" cannot work right now, or null when it can.
 * That feature only uses the offline neural model (never an online API), so the answer
 * depends on: platform, priority setting, device support, model installed, language.
 */
export async function getOfflineAudioPrepBlockReason(locale: string): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return 'Offline neural voices run only in the Android app.';
  const prefs = await loadAppSettings();
  if (prefs.ttsPriority === 'android-only') {
    return 'Speech source priority is set to "Android system voice only". Choose an option that includes the offline voice in Settings → Offline voice setting.';
  }
  if (prefs.ttsPriority === 'api-first') {
    return 'Unavailable with API priority: this button only generates offline audio in the background. Change Speech source priority to Built-in Voice Generator first to use it.';
  }
  const status = await getOfflineTtsStatus();
  if (!status.supported) {
    return 'Offline neural voices are not supported on this device (they need Android 9+ and a supported 64-bit ARM64 or x86_64 processor).';
  }
  const model = prefs.offlineTtsModel;
  const name = offlineModelName(model);
  const installed = model === 'supertonic' ? status.supertonicInstalled
    : model === 'pocket' ? Boolean(status.pocketInstalled) : status.phononInstalled;
  if (!installed) return `${name} is not downloaded. Download it in Settings → Offline voice setting first.`;
  const voiceId = resolveOfflineVoice(model, locale, prefs.offlineTtsVoice);
  if (!isOfflineTtsLocaleSupported(model, locale, voiceId)) {
    return `${name} does not support this practice language (${locale}). Pick another offline model or practise in a supported language.`;
  }
  return null;
}

async function getOrSynthesizeOfflineAudio(params: {
  text: string; locale: string; voiceId: string;
  preferences: Awaited<ReturnType<typeof loadAppSettings>>;
  setAudio?: { setId: string; generation: number; kind: 'sentence' | 'extra' };
  priority: 'foreground' | 'background';
  onSynthesisStart?: () => void;
}): Promise<{ dataUrl: string; hash: string; fromCache: boolean; persistedToActiveSet?: boolean } | null> {
  const { text, locale, voiceId, preferences, setAudio, priority } = params;
  // Always normal speed: slow playback is a local playbackRate transform of this same audio.
  const hash = computeAudioCacheHash({
    providerId: `offline_${preferences.offlineTtsModel}_tts`, voiceOrModel: `${voiceId}|${locale}`, rate: 1, text
  });
  const fromSet = setAudio ? await readActiveShadowingAudio(hash, setAudio.setId) : null;
  const cached = fromSet ?? await getCachedTtsAudio(hash);
  if (cached) {
    let persisted = Boolean(fromSet);
    if (!fromSet && setAudio) persisted = await persistActiveShadowingAudio({ ...setAudio, hash, dataUrl: cached }).catch(() => false);
    return { dataUrl: cached, hash, fromCache: true, persistedToActiveSet: setAudio ? persisted : undefined };
  }
  params.onSynthesisStart?.();
  const dataUrl = await synthesizeOfflineNeuralTtsAudio(text, {
    modelId: preferences.offlineTtsModel, voiceId, delegate: preferences.offlineTtsDelegate, locale, rate: 1, priority
  });
  if (!dataUrl) return null;
  let persisted: boolean | undefined;
  if (setAudio) {
    persisted = await persistActiveShadowingAudio({ ...setAudio, hash, dataUrl }).catch(error => {
      console.warn('[ttsService] Could not persist offline set audio.', error);
      return false;
    });
  }
  await setCachedTtsAudio(hash, dataUrl).catch(() => undefined);
  return { dataUrl, hash, fromCache: false, persistedToActiveSet: persisted };
}

export async function previewOfflineNeuralVoice(text: string, options: {
  modelId: OfflineTtsModelId; voiceId: string; locale: string; delegate: OfflineTtsDelegate;
}): Promise<void> {
  const dataUrl = await synthesizeOfflineNeuralTtsAudio(text, {
    ...options, rate: 1, priority: 'foreground', ignoreCrashGuard: true
  });
  if (!dataUrl) throw new Error('The selected offline model is not installed or is not supported on this device.');
  await playAudioDataUrl(dataUrl);
}

export async function synthesizeOnlineNeuralAudio(
  text: string,
  slotCfg: SlotConfig,
  apiKey: string,
  rate = 1.0,
  transport?: TransportFn,
  locale = 'en-US',
  memoryOnly = false,
  cacheGeneration = temporaryCacheGeneration,
  bypassCache = false,
  requestTimeoutMs = 15000,
  setAudio?: { setId: string; generation: number; kind: 'sentence' | 'extra' }
): Promise<SynthesizedAudioResult> {
  // Explicit probes/previews must always issue their own live request. Normal
  // playback and prefetch share one promise so overlapping callers cannot
  // spend quota twice for the same account/model/voice/language/text/rate.
  const fingerprint = await createAudioCacheAccountFingerprint(apiKey);
  const languageFailureKey = `${slotCfg.providerId}|${slotCfg.baseUrl.trim()}|${slotCfg.modelOrVoice}|${slotCfg.customTtsVoice?.trim() ?? ''}|${fingerprint ?? ''}|${locale}`;
  const languageFailure = geminiLanguageFailures.get(languageFailureKey);
  if (!bypassCache && slotCfg.providerId === 'gemini_tts' && languageFailure) {
    if (languageFailure.expiresAt > Date.now()) throw new Error(languageFailure.message);
    geminiLanguageFailures.delete(languageFailureKey);
  }
  if (!fingerprint || bypassCache) {
    try {
      const result = await synthesizeOnlineNeuralAudioUnshared(
        text, slotCfg, apiKey, rate, transport, locale, memoryOnly, cacheGeneration, bypassCache, requestTimeoutMs, setAudio
      );
      if (slotCfg.providerId === 'gemini_tts') geminiLanguageFailures.delete(languageFailureKey);
      return result;
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? Number((error as { status?: unknown }).status) : undefined;
      if (slotCfg.providerId === 'gemini_tts' && (status === 400 || status === 404)) {
        geminiLanguageFailures.set(languageFailureKey, { message: error instanceof Error ? error.message : String(error), expiresAt: Date.now() + GEMINI_LANGUAGE_FAILURE_TTL_MS });
      }
      throw error;
    }
  }
  const hash = computeAudioCacheHash({
    providerId: slotCfg.providerId,
    voiceOrModel: `${slotCfg.modelOrVoice}|${slotCfg.customTtsVoice?.trim() ?? ''}|${locale}`,
    rate,
    text,
    endpoint: slotCfg.baseUrl?.trim() ?? '',
    accountFingerprintHash: fingerprint
  });
  const inFlightKey = `${hash}|generation:${cacheGeneration}|set:${setAudio?.setId ?? ''}:${setAudio?.generation ?? ''}`;
  const existing = inFlightAudioRequests.get(inFlightKey);
  if (existing) return existing;
  const request = synthesizeOnlineNeuralAudioUnshared(
    text, slotCfg, apiKey, rate, transport, locale, memoryOnly, cacheGeneration, false, requestTimeoutMs, setAudio
  );
  inFlightAudioRequests.set(inFlightKey, request);
  try {
    const result = await request;
    if (slotCfg.providerId === 'gemini_tts') geminiLanguageFailures.delete(languageFailureKey);
    return result;
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? Number((error as { status?: unknown }).status) : undefined;
    if (slotCfg.providerId === 'gemini_tts' && (status === 400 || status === 404)) {
      geminiLanguageFailures.set(languageFailureKey, { message: error instanceof Error ? error.message : String(error), expiresAt: Date.now() + GEMINI_LANGUAGE_FAILURE_TTL_MS });
    }
    throw error;
  } finally {
    if (inFlightAudioRequests.get(inFlightKey) === request) inFlightAudioRequests.delete(inFlightKey);
  }
}

async function synthesizeOnlineNeuralAudioUnshared(
  text: string,
  slotCfg: SlotConfig,
  apiKey: string,
  rate = 1.0,
  transport?: TransportFn,
  locale = 'en-US',
  memoryOnly = false,
  cacheGeneration = temporaryCacheGeneration,
  bypassCache = false,
  requestTimeoutMs = 15000,
  setAudio?: { setId: string; generation: number; kind: 'sentence' | 'extra' }
): Promise<SynthesizedAudioResult> {
  const accountFingerprint = await createAudioCacheAccountFingerprint(apiKey);
  // If Web Crypto is unavailable, synthesize normally but bypass cache so
  // audio from separate provider accounts can never share a cache namespace.
  const cacheEnabled = accountFingerprint !== null && !bypassCache;
  const hash = computeAudioCacheHash({
    providerId: slotCfg.providerId,
    voiceOrModel: `${slotCfg.modelOrVoice}|${slotCfg.customTtsVoice?.trim() ?? ''}|${locale}`,
    rate,
    text,
    endpoint: slotCfg.baseUrl?.trim() ?? '',
    accountFingerprintHash: accountFingerprint ?? undefined
  });

  const safeSetAudio = cacheEnabled ? setAudio : undefined;
  if (safeSetAudio) {
    const activeSetAudio = await readActiveShadowingAudio(hash, safeSetAudio.setId);
    if (activeSetAudio) return { dataUrl: activeSetAudio, fromCache: true, cacheHash: hash, persistedToActiveSet: true };
  }
  if (cacheEnabled) {
    const cached = await getCachedTtsAudio(hash);
    if (cached) {
      const persistedToActiveSet = safeSetAudio
        ? await persistActiveShadowingAudio({ ...safeSetAudio, hash, dataUrl: cached }).catch(() => false)
        : undefined;
      return { dataUrl: cached, fromCache: true, cacheHash: hash, persistedToActiveSet };
    }
  }

  const normalizedBaseUrl = normalizeBaseUrl(slotCfg.baseUrl);
  // Accept the host root and documented /api or /api/v1 base URL variants.
  const baseUrl = slotCfg.providerId === 'freetts_tts'
    ? normalizedBaseUrl.replace(/\/api(?:\/v1)?$/i, '')
    : normalizedBaseUrl;

  if (slotCfg.providerId === 'speechify_tts') {
    const model = slotCfg.modelOrVoice.trim() || 'simba-3.5';
    const voiceId = slotCfg.customTtsVoice?.trim() || 'sabrina';
    const response = await nativeHttpRequest<{ audio_data?: string; audio_format?: string } | string>(
      {
        url: `${baseUrl}/audio/speech`,
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey.trim()}`, 'Content-Type': 'application/json' },
        data: { input: text, model, voice_id: voiceId, audio_format: 'mp3', language: locale },
        responseType: 'json',
        timeoutMs: requestTimeoutMs
      },
      transport
    );
    const payload = typeof response.data === 'string' ? JSON.parse(response.data) as { audio_data?: string; audio_format?: string } : response.data;
    if (!payload?.audio_data) throw new Error('The JSON/Base64 TTS provider returned no audio_data. Check the API key, voice ID and model.');
    const mime = payload.audio_format === 'wav' ? 'audio/wav' : payload.audio_format === 'ogg' ? 'audio/ogg' : payload.audio_format === 'aac' ? 'audio/aac' : 'audio/mpeg';
    const dataUrl = normalizeAudioDataUrl(payload.audio_data, mime);
    const persistedToActiveSet = await storeGeneratedAudio(hash, dataUrl, memoryOnly, cacheGeneration, cacheEnabled, setAudio);
    return { dataUrl, fromCache: false, cacheHash: hash, persistedToActiveSet: setAudio ? persistedToActiveSet : undefined };
  }

  if (slotCfg.providerId === 'freetts_tts') {
    const voice = slotCfg.customTtsVoice?.trim() || 'en-US-JennyNeural';
    const ratePercent = Math.max(-50, Math.min(100, Math.round((rate - 1) * 100)));
    const create = await nativeHttpRequest<{ file_id?: string; audio_url?: string } | string>(
      {
        url: `${baseUrl}/api/v1/tts`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
        data: { text, voice, rate: `${ratePercent >= 0 ? '+' : ''}${ratePercent}%`, pitch: '+0Hz', output_format: 'mp3' },
        responseType: 'json',
        timeoutMs: requestTimeoutMs
      },
      transport
    );
    const payload = typeof create.data === 'string' ? JSON.parse(create.data) as { file_id?: string; audio_url?: string } : create.data;
    const fileId = typeof payload?.file_id === 'string' ? payload.file_id.trim() : '';
    const suppliedAudioUrl = typeof payload?.audio_url === 'string' ? payload.audio_url.trim() : '';
    if (!fileId && !suppliedAudioUrl) throw new Error('FreeTTS returned neither file_id nor audio_url. Check the API key and REST response.');
    const downloadUrl = suppliedAudioUrl
      ? new URL(suppliedAudioUrl, baseUrl).toString()
      : `${baseUrl}/api/audio/${encodeURIComponent(fileId)}`;
    if (new URL(downloadUrl).origin !== new URL(baseUrl).origin) {
      throw new Error('FreeTTS returned an audio URL on a different host. The download was blocked for security.');
    }
    const audio = await nativeHttpRequest<string>(
      {
        url: downloadUrl,
        method: 'GET',
        headers: { Accept: 'audio/mpeg' },
        responseType: 'blob',
        timeoutMs: requestTimeoutMs
      },
      transport
    );
    const dataUrl = normalizeAudioDataUrl(audio.data, 'audio/mpeg');
    const encodedAudio = dataUrl.split(',')[1] ?? '';
    let mp3Header = '';
    try { mp3Header = typeof atob === 'function' ? atob(encodedAudio).slice(0, 3) : ''; } catch { mp3Header = ''; }
    const isMp3 = mp3Header === 'ID3' || (() => {
      try {
        const bytes = atob(encodedAudio);
        return bytes.length > 2 && bytes.charCodeAt(0) === 0xff && (bytes.charCodeAt(1) & 0xe0) === 0xe0;
      } catch { return false; }
    })();
    if (!dataUrl || encodedAudio.length < 160 || !isMp3) {
      throw new Error('FreeTTS did not return a playable MP3 file. The API may have returned an error page or a non-audio response.');
    }
    const persistedToActiveSet = await storeGeneratedAudio(hash, dataUrl, memoryOnly, cacheGeneration, cacheEnabled, setAudio);
    return { dataUrl, fromCache: false, cacheHash: hash, persistedToActiveSet: setAudio ? persistedToActiveSet : undefined };
  }

  if (slotCfg.providerId === 'openai_tts' || slotCfg.providerId === 'custom_openai_tts' || slotCfg.providerId === 'groq_tts') {
    const isGroqOrpheus = slotCfg.providerId === 'groq_tts' || /api\.groq\.com/i.test(baseUrl);
    let model = isGroqOrpheus ? 'canopylabs/orpheus-v1-english' : 'tts-1';
    let voice = slotCfg.customTtsVoice?.trim() || (isGroqOrpheus ? 'troy' : 'alloy');

    if (slotCfg.modelOrVoice.includes(':')) {
      const [modelPart, voicePart] = slotCfg.modelOrVoice.split(':');
      model = modelPart?.trim() || (isGroqOrpheus ? 'canopylabs/orpheus-v1-english' : 'tts-1');
      voice = slotCfg.customTtsVoice?.trim() || voicePart?.trim() || (isGroqOrpheus ? 'troy' : 'alloy');
    } else if (slotCfg.modelOrVoice.trim()) {
      model = slotCfg.modelOrVoice.trim();
    }

    if (isGroqOrpheus) {
      if (text.length > 200) {
        throw new Error('Groq Orpheus accepts up to 200 characters per request. Use another TTS provider for longer text.');
      }
      if (!slotCfg.customTtsVoice?.trim()) voice = model.includes('arabic') ? 'fahad' : 'troy';
    }

    const prepared = buildCustomEndpointRequest({
      baseUrl,
      defaultPath: '/audio/speech',
      apiKey,
      slotConfig: slotCfg,
      defaultHeaders: {
        'Content-Type': 'application/json'
      }
    });

    let res: Awaited<ReturnType<typeof nativeHttpRequest<string>>>;
    try {
      res = await nativeHttpRequest<string>(
        {
          url: prepared.url,
          method: 'POST',
          headers: prepared.headers,
          data: {
            model,
            voice,
            input: text,
            ...(isGroqOrpheus ? {} : { speed: rate }),
            response_format: isGroqOrpheus ? 'wav' : 'mp3'
          },
          responseType: 'blob',
          timeoutMs: 15000
        },
        transport
      );
    } catch (error) {
      if (isGroqOrpheus) markProviderLanguageUnsupported(error, 'Groq Orpheus');
      throw error;
    }
    const dataUrl = normalizeAudioDataUrl(res.data, isGroqOrpheus ? 'audio/wav' : 'audio/mpeg');
    if (!dataUrl) throw new Error(`Empty audio payload from ${isGroqOrpheus ? 'Groq Orpheus' : slotCfg.providerId === 'custom_openai_tts' ? 'Custom OpenAI' : 'OpenAI'} TTS`);
    const persistedToActiveSet = await storeGeneratedAudio(hash, dataUrl, memoryOnly, cacheGeneration, cacheEnabled, setAudio);
    return { dataUrl, fromCache: false, cacheHash: hash, persistedToActiveSet: setAudio ? persistedToActiveSet : undefined };
  }

  if (slotCfg.providerId === 'gemini_tts') {
    const rawModel = (slotCfg.modelOrVoice || 'gemini-3.8-flash-lite-tts').trim();
    const model = rawModel.startsWith('models/') ? rawModel.slice('models/'.length) : rawModel;
    const voice = slotCfg.customTtsVoice?.trim() || 'Puck';

    // Gemini TTS model IDs evolve frequently. Do not maintain a closed
    // allow-list here: the provider's live model catalogue is the source of
    // truth. Keep a lightweight guard so a text-only model is not sent to the
    // audio-generation endpoint by mistake.
    if (!/(?:^|-)tts(?:-|$)/i.test(model)) {
      throw new Error(
        `Model "${model}" does not look like a Gemini TTS model. Use Fetch models and choose a model whose ID contains "tts".`
      );
    }

    const modelPath = model.startsWith('models/') ? model : `models/${model}`;
    const prepared = buildGeminiEndpointRequest({
      baseUrl,
      defaultPath: `/${modelPath}:generateContent`,
      apiKey,
      slotConfig: slotCfg
    });
    const url = prepared.url;

    console.debug(`[geminiTts] model=${model} voice=${voice} url=${redactUrlForLog(url)}`);

    const res = await nativeHttpRequest<{
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { data?: string; mimeType?: string };
            text?: string;
          }>;
        };
      }>;
    }>(
      {
        url,
        method: 'POST',
        headers: prepared.headers,
        data: {
          contents: [{
            role: 'user',
            parts: rate < 0.999
              ? [
                  { text: `Speak the following text slowly and clearly, at approximately ${Math.round(rate * 100)}% of normal speaking speed. Do not speak these instructions. Read the following text exactly, without adding, omitting, or paraphrasing words:` },
                  { text }
                ]
              : [{ text }]
          }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { languageCode: locale.split('-')[0].toLowerCase(), voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } }
          }
        },
        timeoutMs: requestTimeoutMs,
        maxRetries: 0 // No automatic retries for TTS — 429 retries waste quota
      },
      transport
    );

    // Log safe diagnostics (never log API key or audio data)
    const candidateCount = res.data?.candidates?.length ?? 0;
    const parts = res.data?.candidates?.[0]?.content?.parts ?? [];
    const partCount = parts.length;
    const audioPartIdx = parts.findIndex((p) => p.inlineData?.data);
    const hasMimeType = audioPartIdx >= 0 ? (parts[audioPartIdx].inlineData?.mimeType ?? 'none') : 'none';
    console.debug(
      `[geminiTts] HTTP ${res.status} model=${model} candidates=${candidateCount} parts=${partCount} audioPartIdx=${audioPartIdx} mimeType=${hasMimeType}`
    );

    // Find the audio part — it may be at any index, not necessarily parts[0]
    const inlineData = parts[audioPartIdx]?.inlineData;
    if (!inlineData?.data) {
      const responseKeys = Object.keys(res.data ?? {}).join(', ');
      throw new Error(
        `Gemini TTS returned no audio data. HTTP ${res.status} · model=${model} · candidateCount=${candidateCount} · partCount=${partCount} · responseKeys=[${responseKeys}]. Confirm model access and API key quota.`
      );
    }

    const mimeType = (inlineData.mimeType || 'audio/pcm').toLowerCase();
    const rawData = inlineData.data.trim();
    const cleanB64 = rawData.startsWith('data:') ? (rawData.split(',')[1] ?? rawData) : rawData;
    // If mimeType is audio/wav or data already has RIFF header, use as-is; otherwise wrap PCM in WAV
    const dataUrl = mimeType.includes('wav')
      ? `data:audio/wav;base64,${cleanB64}`
      : convertPcmBase64ToWavDataUrl(cleanB64, 24000);
    const persistedToActiveSet = await storeGeneratedAudio(hash, dataUrl, memoryOnly, cacheGeneration, cacheEnabled, setAudio);
    return { dataUrl, fromCache: false, cacheHash: hash, persistedToActiveSet: setAudio ? persistedToActiveSet : undefined };
  }

  if (slotCfg.providerId === 'azure_tts') {
    const voiceName = (slotCfg.customTtsVoice?.trim() || slotCfg.modelOrVoice || 'en-US-JennyNeural').trim();
    const langMatch = voiceName.match(/^([a-z]{2}-[A-Z]{2})/);
    if (langMatch && langMatch[1].toLowerCase() !== locale.toLowerCase()) {
      throw new Error(`The configured Azure voice ${voiceName} is for ${langMatch[1]}, not ${locale}. Select a matching voice in Azure or use the device voice.`);
    }
    const xmlLang = locale;
    const prosodyRatePct = `${Math.round((rate - 1) * 100)}%`;
    const ssml = `<speak version='1.0' xml:lang='${xmlLang}'><voice name='${escapeXml(
      voiceName
    )}'><prosody rate='${prosodyRatePct}'>${escapeXml(text)}</prosody></voice></speak>`;

    const res = await nativeHttpRequest<string>(
      {
        url: `${baseUrl}/cognitiveservices/v1`,
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': apiKey,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-16khz-64kbitrate-mono-mp3'
        },
        data: ssml,
        responseType: 'blob',
        timeoutMs: 15000
      },
      transport
    );
    const dataUrl = normalizeAudioDataUrl(res.data);
    if (!dataUrl) throw new Error('Empty audio payload from Azure Neural TTS');
    const persistedToActiveSet = await storeGeneratedAudio(hash, dataUrl, memoryOnly, cacheGeneration, cacheEnabled, setAudio);
    return { dataUrl, fromCache: false, cacheHash: hash, persistedToActiveSet: setAudio ? persistedToActiveSet : undefined };
  }

  if (slotCfg.providerId === 'elevenlabs_tts') {
    const [voiceIdPart, modelIdPart] = (slotCfg.modelOrVoice || '21m00Tcm4TlvDq8ikWAM').split(':');
    const voiceId = slotCfg.customTtsVoice?.trim() || voiceIdPart?.trim() || '21m00Tcm4TlvDq8ikWAM';
    const modelId = modelIdPart?.trim() || 'eleven_multilingual_v2';
    const languageCode = getElevenLabsLanguageCode(locale, modelId);

    let res: Awaited<ReturnType<typeof nativeHttpRequest<string>>>;
    try {
      res = await nativeHttpRequest<string>(
        {
          url: `${baseUrl}/text-to-speech/${encodeURIComponent(voiceId)}`,
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg'
          },
          data: {
            text,
            model_id: modelId,
            // ElevenLabs multilingual_v2 does not accept language_code.
            // Other/future models get the ISO-639-1 hint without a local allow-list.
            ...(modelId === 'eleven_multilingual_v2' ? {} : { language_code: languageCode }),
            ...(rate < 0.999 ? { voice_settings: { speed: Math.max(0.7, Math.min(1.2, rate)) } } : {})
          },
          responseType: 'blob',
          timeoutMs: 15000
        },
        transport
      );
    } catch (error) {
      markProviderLanguageUnsupported(error, 'ElevenLabs');
    }
    const dataUrl = normalizeAudioDataUrl(res.data);
    if (!dataUrl) throw new Error('Empty audio payload from ElevenLabs TTS');
    const persistedToActiveSet = await storeGeneratedAudio(hash, dataUrl, memoryOnly, cacheGeneration, cacheEnabled, setAudio);
    return { dataUrl, fromCache: false, cacheHash: hash, persistedToActiveSet: setAudio ? persistedToActiveSet : undefined };
  }

  throw new Error(`Unsupported online TTS provider: ${slotCfg.providerId}`);
}

export async function playAudioDataUrl(
  dataUrl: string,
  playbackRate = 1.0,
  safetyTimeoutMs = 30000,
  onPlaybackStart?: () => void,
  stopPreviousPlayback = true,
  /** Generation the caller captured before any await; a Stop that happened since cancels this playback. */
  expectedGeneration?: number
): Promise<void> {
  if (typeof Audio === 'undefined') throw new Error('Audio playback is not available on this device.');
  if (stopPreviousPlayback) await stopAllTts();
  else await pendingTtsStopPromise;
  const currentGen = expectedGeneration ?? activePlaybackGeneration;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let playbackStarted = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let audio: HTMLAudioElement | null = null;
    const notifyPlaybackStart = () => {
      if (playbackStarted) return;
      playbackStarted = true;
      onPlaybackStart?.();
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (activeHtmlAudioFinish === finish) activeHtmlAudioFinish = null;
      if (activeHtmlAudio === audio) activeHtmlAudio = null;
      if (error) reject(error); else resolve();
    };
    if (activePlaybackGeneration !== currentGen) { resolve(); return; }
    try { audio = new Audio(dataUrl); }
    catch (error) { finish(new Error(error instanceof Error ? error.message : 'Could not open the generated audio.')); return; }
    activeHtmlAudio = audio;
    activeHtmlAudioFinish = finish;
    audio.playbackRate = playbackRate;
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    const onEnded = () => { notifyPlaybackStart(); finish(); };
    const onError = () => finish(new Error('The audio player could not play the generated voice file.'));
    const onPlaying = () => notifyPlaybackStart();
    audio.onended = onEnded;
    audio.onerror = onError;
    if (typeof audio.addEventListener === 'function') {
      audio.addEventListener('ended', onEnded, { once: true });
      audio.addEventListener('error', onError, { once: true });
      audio.addEventListener('playing', onPlaying, { once: true });
    }
    timer = setTimeout(() => finish(new Error('Audio playback timed out before the utterance finished.')), safetyTimeoutMs);
    try {
      const playRes = audio.play();
      if (playRes && typeof playRes.then === 'function') {
        playRes.then(notifyPlaybackStart).catch(error => finish(new Error(error instanceof Error ? error.message : 'Audio playback could not start.')));
      }
    } catch (error) {
      finish(new Error(error instanceof Error ? error.message : 'Audio playback could not start.'));
    }
  });
}

/**
 * Android TTS engines can accept a locale they cannot actually speak and resolve
 * the plugin call almost immediately without producing audio. Ignore very short
 * words, but treat an implausibly fast completion of a sentence as a missing voice.
 */
function nativeSpeechFinishedImplausiblyFast(text: string, elapsedMs: number): boolean {
  const characters = text.trim().length;
  if (characters < 12) return false;
  return elapsedMs < Math.min(1200, characters * 15);
}

export async function speakOfflineNativeTts(
  text: string,
  locale = 'en-US',
  rate = 1.0,
  safetyTimeoutMs = 30000,
  onPlaybackStart?: () => void,
  stopPrevious = true
): Promise<void> {
  const cleanLang = normalizeSpeechLocale(locale);
  if (stopPrevious) await stopAllTts();
  else await pendingTtsStopPromise;

  // In browser preview, use SpeechSynthesis directly so its real onstart event
  // can dismiss the waiting-for-audio message.
  if (!Capacitor.isNativePlatform() && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    await new Promise<void>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve();
      };
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = cleanLang;
        utter.rate = rate;
        utter.onstart = () => onPlaybackStart?.();
        utter.onend = finish;
        utter.onerror = finish;
        timer = setTimeout(finish, safetyTimeoutMs);
        window.speechSynthesis.speak(utter);
      } catch {
        finish();
      }
    });
    return;
  }

  let started = false;
  let startListener: { remove: () => Promise<void> } | null = null;
  try {
    try {
      startListener = await TextToSpeech.addListener('onRangeStart', () => {
        if (!started) { started = true; onPlaybackStart?.(); }
      });
    } catch {
      // Some plugin versions do not expose range-start events.
    }
    const generation = activePlaybackGeneration;
    const speakStartedAt = Date.now();
    await TextToSpeech.speak({
      text,
      lang: cleanLang,
      rate,
      pitch: 1.0,
      volume: 1.0,
      category: 'ambient'
    });
    // Stop/navigation increments the generation, so a cancelled utterance is
    // never misclassified as a silent, unsupported language.
    if (Capacitor.isNativePlatform() && !started && generation === activePlaybackGeneration &&
      nativeSpeechFinishedImplausiblyFast(text, Date.now() - speakStartedAt)) {
      throw new TtsLanguageRequiresApiError(cleanLang);
    }
    if (!started) onPlaybackStart?.();
    return;
  } catch (error) {
    if (Capacitor.isNativePlatform()) throw error;
    // Browser preview may fall back to Web Speech below.
  } finally {
    if (startListener) await startListener.remove().catch(() => {});
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    await new Promise<void>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve();
      };

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = cleanLang;
        utter.rate = rate;
        utter.onstart = () => onPlaybackStart?.();
        utter.onend = () => finish();
        utter.onerror = () => finish();
        if (typeof utter.addEventListener === 'function') {
          utter.addEventListener('end', () => finish(), { once: true });
          utter.addEventListener('error', () => finish(), { once: true });
        }
        timer = setTimeout(finish, safetyTimeoutMs);
        window.speechSynthesis.speak(utter);
      } catch {
        finish();
      }
    });
  }
}

export async function speakSentenceWithTierFallback(
  text: string,
  options?: {
    rate?: number;
    transport?: TransportFn;
    onPlaybackStart?: () => void;
    locale?: string;
    shadowingSetAudio?: { setId: string; generation: number; kind: 'sentence' | 'extra' };
    onSynthesisStart?: () => void;
    /** Receives the generated audio (not called for the Android system voice). */
    onAudio?: (dataUrl: string) => void;
  }
): Promise<SpeakResult> {
  // Stop the previous utterance once, before taking this request's generation token.
  // The internal player must not increment it again or this utterance looks cancelled.
  await stopAllTts();
  const playbackGeneration = activePlaybackGeneration;
  const playbackRate = options?.rate ?? 1.0;
  const synthesisRate = 1.0;
  const locale = normalizeSpeechLocale(options?.locale);
  const languageCode = locale.split('-')[0].toLowerCase();
  const wordCount = Math.max(1, countShadowingLanguageUnits(text, languageCode));
  const durationEstimateMs = Math.round(((wordCount * 380) / Math.max(0.5, playbackRate)));

  const ttsPreferences = await loadAppSettings();
  const configs = await loadAllSlotsConfig();
  const voiceSlot = configs.voice_tts;
  const androidTier: ResolvedSlotTier = {
    slotId: 'voice_tts', providerId: 'android_native_tts',
    providerName: 'Android Native Text-to-Speech', tier: 3,
    label: 'Basic offline', detailLabel: 'Android Native TTS', isFallback: true
  };
  if (ttsPreferences.ttsPriority === 'android-only') {
    await ensureAndroidTtsLanguageAvailable(locale);
    await speakOfflineNativeTts(text, locale, playbackRate, 30000, options?.onPlaybackStart, false);
    return { activeTier: androidTier, fromCache: false, durationEstimateMs };
  }

  // Durable active-set audio is checked before tier resolution so it remains
  // playable offline and in Tier 3 without contacting a provider.
  if (options?.shadowingSetAudio) {
    const offlineCached = await findCachedOfflineActiveSetAudio(text, synthesisRate, locale, options.shadowingSetAudio, ttsPreferences);
    if (offlineCached) {
      const activeSet = await getActiveShadowingAudioSet();
      if (activeSet.setId === options.shadowingSetAudio.setId && activeSet.generation === options.shadowingSetAudio.generation) {
        markActiveSetAudioPlaying(options.shadowingSetAudio.setId, offlineCached.hash);
        try {
          await playAudioDataUrl(offlineCached.dataUrl, playbackRate, 30000, options.onPlaybackStart, false, playbackGeneration);
        } finally {
          await releaseActiveSetAudioPlaying(options.shadowingSetAudio.setId, offlineCached.hash);
        }
        if (playbackGeneration !== activePlaybackGeneration) {
          return { activeTier: { ...androidTier, reason: 'Playback was cancelled.' }, fromCache: true, durationEstimateMs, cancelled: true };
        }
        const modelName = ttsPreferences.offlineTtsModel === 'supertonic' ? 'Supertonic 3' : ttsPreferences.offlineTtsModel === 'pocket' ? 'PocketTTS 100M' : 'Phonon 31M';
        return {
          activeTier: { slotId:'voice_tts', providerId:`offline_${ttsPreferences.offlineTtsModel}_tts`, providerName:modelName, tier:3, label:'Basic offline', detailLabel:`Offline neural · ${modelName} · saved sentence audio`, isFallback:false },
          fromCache:true,
          durationEstimateMs
        };
      }
    }
    const cachedSetAudio = await findCachedActiveSetAudio(text, synthesisRate, locale, options.shadowingSetAudio, voiceSlot);
    if (cachedSetAudio) {
      const activeSet = await getActiveShadowingAudioSet();
      if (activeSet.setId !== options.shadowingSetAudio.setId || activeSet.generation !== options.shadowingSetAudio.generation) {
        return { activeTier: await resolveSlotTier(voiceSlot), fromCache: false, durationEstimateMs };
      }
      const resolved = await resolveSlotTier(voiceSlot);
      const cachedTier: ResolvedSlotTier = {
        ...resolved,
        providerId: cachedSetAudio.config.providerId,
        providerName: cachedSetAudio.preset.name,
        tier: cachedSetAudio.preset.tier,
        label: 'Online AI',
        detailLabel: `Cached audio · ${cachedSetAudio.preset.name}`,
        isFallback: false,
        reason: resolved.tier === 3 ? 'Playing saved generated audio while offline; no provider request was needed.' : undefined
      };
      markActiveSetAudioPlaying(options.shadowingSetAudio.setId, cachedSetAudio.hash);
      try {
        await playAudioDataUrl(cachedSetAudio.dataUrl, playbackRate, 30000, options.onPlaybackStart, false, playbackGeneration);
      } finally {
        await releaseActiveSetAudioPlaying(options.shadowingSetAudio.setId, cachedSetAudio.hash);
      }
      if (playbackGeneration !== activePlaybackGeneration) {
        return { activeTier: { ...androidTier, reason: 'Playback was cancelled.' }, fromCache: true, durationEstimateMs, cancelled: true };
      }
      return {
        activeTier: cachedTier,
        fromCache: true,
        durationEstimateMs,
        storageWarning: cachedSetAudio.persistedToActiveSet ? undefined : 'This generated audio could not be copied into durable active-set storage; replay may require an internet connection.'
      };
    }
  }

  const usedOfflineTier: { current: ResolvedSlotTier | null } = { current: null };
  let offlinePlaybackCancelled = false;
  let offlineFailureReason: string | undefined;
  const offlineVoiceId = resolveOfflineVoice(ttsPreferences.offlineTtsModel, locale, ttsPreferences.offlineTtsVoice);
  const tryOfflineNeural = async (): Promise<ResolvedSlotTier | null> => {
    if (!isOfflineTtsLocaleSupported(ttsPreferences.offlineTtsModel, locale, offlineVoiceId)) {
      offlineFailureReason = `Offline model "${ttsPreferences.offlineTtsModel}" does not support ${locale}.`;
      return null;
    }
    try {
      const status = await getOfflineTtsStatus();
      const installed = ttsPreferences.offlineTtsModel === 'supertonic' ? status.supertonicInstalled
        : ttsPreferences.offlineTtsModel === 'pocket' ? Boolean(status.pocketInstalled) : status.phononInstalled;
      if (!status.supported || !installed) {
        offlineFailureReason = 'The selected offline model is not installed or not supported on this device.';
        return null;
      }
      const audio = await getOrSynthesizeOfflineAudio({
        text, locale, voiceId: offlineVoiceId, preferences: ttsPreferences,
        setAudio: options?.shadowingSetAudio, priority: 'foreground', onSynthesisStart: options?.onSynthesisStart
      });
      if (!audio) { offlineFailureReason = 'The offline model returned no audio.'; return null; }
      if (playbackGeneration !== activePlaybackGeneration) { offlinePlaybackCancelled = true; return null; }
      const setAudio = options?.shadowingSetAudio;
      if (setAudio && audio.persistedToActiveSet) markActiveSetAudioPlaying(setAudio.setId, audio.hash);
      options?.onAudio?.(audio.dataUrl);
      try { await playAudioDataUrl(audio.dataUrl, playbackRate, 60000, options?.onPlaybackStart, false, playbackGeneration); }
      finally { if (setAudio && audio.persistedToActiveSet) await releaseActiveSetAudioPlaying(setAudio.setId, audio.hash); }
      if (playbackGeneration !== activePlaybackGeneration) { offlinePlaybackCancelled = true; return null; }
      const modelName = offlineModelName(ttsPreferences.offlineTtsModel);
      const tier: ResolvedSlotTier = {
        slotId: 'voice_tts', providerId: `offline_${ttsPreferences.offlineTtsModel}_tts`, providerName: modelName,
        tier: 3, label: 'Basic offline',
        detailLabel: `Offline neural · ${modelName} · ${offlineVoiceId}${audio.fromCache ? ' · cached' : ''}`,
        isFallback: ttsPreferences.ttsPriority === 'api-first'
      };
      usedOfflineTier.current = tier;
      return tier;
    } catch (error) {
      offlineFailureReason = error instanceof Error ? error.message : String(error);
      console.warn('[ttsService] Offline neural TTS failed; trying the next configured source.', error);
      return null;
    }
  };

  if (ttsPreferences.ttsPriority === 'offline-first' || ttsPreferences.ttsPriority === 'offline-only') {
    const offlineTier = await tryOfflineNeural();
    if (offlineTier) return { activeTier: offlineTier, fromCache: false, durationEstimateMs };
    if (offlinePlaybackCancelled || playbackGeneration !== activePlaybackGeneration) {
      return { activeTier: { ...androidTier, reason: 'Offline playback was cancelled.' }, fromCache: false, durationEstimateMs, cancelled: true };
    }
    if (ttsPreferences.ttsPriority === 'offline-only') {
      await ensureAndroidTtsLanguageAvailable(locale);
      await speakOfflineNativeTts(text, locale, playbackRate, 30000, options?.onPlaybackStart, false);
      return { activeTier: { ...androidTier, reason: offlineFailureReason ?? 'No compatible installed neural model was available.' }, fromCache: false, durationEstimateMs };
    }
  }

  let usedCache = false;
  let storageWarning: string | undefined;
  let activeSetAudioHash: string | null = null;
  const usedProviderConfig: { current: { config: SlotConfig; account: 'primary' | 'secondary' } | null } = { current: null };

  const outcome = await executeWithTierFallback(
    'voice_tts',
    async () => {
      const attempt = await runWithSlotApiFallback('voice_tts', voiceSlot, async (apiConfig, apiKey) => {
        userInitiatedSynthesisInFlight++;
        try {
          options?.onSynthesisStart?.();
          return await synthesizeOnlineNeuralAudio(text, apiConfig, apiKey, synthesisRate, options?.transport, locale, false, temporaryCacheGeneration, false, 15000, options?.shadowingSetAudio);
        } finally {
          userInitiatedSynthesisInFlight = Math.max(0, userInitiatedSynthesisInFlight - 1);
        }
      });
      usedProviderConfig.current = { config: attempt.config, account: attempt.account };
      const { dataUrl, fromCache, cacheHash, persistedToActiveSet } = attempt.result;
      activeSetAudioHash = cacheHash;
      options?.onAudio?.(dataUrl);
      if (options?.shadowingSetAudio) {
        const activeSet = await getActiveShadowingAudioSet();
        if (activeSet.setId !== options.shadowingSetAudio.setId || activeSet.generation !== options.shadowingSetAudio.generation) return true;
        if (persistedToActiveSet === false) { storageWarning = 'This generated audio could not be saved for offline replay. Check available device storage and try again.'; console.warn('[ttsService] Audio playback succeeded, but durable Shadowing storage was unavailable.', storageWarning); }
      }
      if (activePlaybackGeneration !== playbackGeneration) {
        // Playback was cancelled while network request was pending
        return true;
      }
      usedCache = fromCache;
      if (options?.shadowingSetAudio) markActiveSetAudioPlaying(options.shadowingSetAudio.setId, cacheHash);
      // Online providers always generate/cache normal audio. Slow mode is a
      // local playback transform, so the same cached file serves both modes.
      try {
        await playAudioDataUrl(dataUrl, playbackRate, 30000, options?.onPlaybackStart, false, playbackGeneration);
      } finally {
        if (options?.shadowingSetAudio && activeSetAudioHash) {
          await releaseActiveSetAudioPlaying(options.shadowingSetAudio.setId, activeSetAudioHash);
        }
      }
      return true;
    },
    async (fallbackTier) => {
      // Log quota / rate-limit errors prominently so they appear in diagnostics
      if (fallbackTier.reason && (fallbackTier.reason.includes('429') || fallbackTier.reason.toLowerCase().includes('quota') || fallbackTier.reason.toLowerCase().includes('rate limit'))) {
        console.warn(`[ttsService] Gemini TTS rate-limited (HTTP 429) — falling back to native TTS. ${fallbackTier.reason}`);
      }
      if (activePlaybackGeneration !== playbackGeneration) {
        // Playback was cancelled
        return true;
      }
      usedCache = false;
      if (ttsPreferences.ttsPriority !== 'android-only') {
        const offlineTier = await tryOfflineNeural();
        if (offlineTier) return true;
        if (offlinePlaybackCancelled || playbackGeneration !== activePlaybackGeneration) return true;
      }
      await ensureAndroidTtsLanguageAvailable(locale);
      await speakOfflineNativeTts(text, locale, playbackRate, 30000, options?.onPlaybackStart, false);
      return true;
    }
  );

  if (offlinePlaybackCancelled || playbackGeneration !== activePlaybackGeneration) {
    return { activeTier: { ...androidTier, reason: 'Offline playback was cancelled.' }, fromCache: false, durationEstimateMs, cancelled: true };
  }

  const resolvedTier = usedProviderConfig.current && outcome.activeTier.tier !== 3
    ? {
        ...outcome.activeTier,
        providerId: usedProviderConfig.current.config.providerId,
        providerName: getPreset('voice_tts', usedProviderConfig.current.config.providerId).name,
        detailLabel: `Online AI (${usedProviderConfig.current.account === 'secondary' ? 'API 2 · ' : 'API 1 · '}Tier ${getPreset('voice_tts', usedProviderConfig.current.config.providerId).tier} · ${getPreset('voice_tts', usedProviderConfig.current.config.providerId).name})`,
        isFallback: usedProviderConfig.current.account === 'secondary'
      }
    : usedOfflineTier.current ?? outcome.activeTier;
  const missingApiKey = /no api key configured/i.test(resolvedTier.reason ?? '');
  const activeTier = !usedOfflineTier.current && offlineFailureReason && resolvedTier.tier >= 3
    ? {
        ...resolvedTier,
        reason: missingApiKey
          ? 'No TTS API is configured, and the selected offline voice model is not downloaded or supported. Add an API in Settings → Voice/TTS or download an offline model in Settings → Offline voice.'
          : [resolvedTier.reason, `Offline neural voice failed: ${offlineFailureReason}`].filter(Boolean).join(' ')
      }
    : resolvedTier;
  return { activeTier, fromCache: usedCache, durationEstimateMs, storageWarning };
}


/** Play a short voice sample using the unsaved TTS slot configuration currently shown in Settings. */
export async function previewTtsVoice(
  slotConfig: SlotConfig,
  apiKey: string,
  text = 'Hello! This is a short preview of the selected text-to-speech voice.',
  locale = 'en-US'
): Promise<void> {
  const preset = getPreset('voice_tts', slotConfig.providerId);
  if (preset.tier >= 3) {
    await speakOfflineNativeTts(text, locale, 1);
    return;
  }
  if (preset.requiresKey && !apiKey.trim()) {
    throw new Error('Enter an API key before previewing this online voice.');
  }
  // Voice previews are user-initiated synthesis too; keep prefetch paused until
  // the provider request completes. The disposable preview bypasses the cache.
  const result = await (async () => {
    userInitiatedSynthesisInFlight++;
    try {
      return await synthesizeOnlineNeuralAudio(text, slotConfig, apiKey, 1, undefined, locale, true, temporaryCacheGeneration, true);
    } finally {
      userInitiatedSynthesisInFlight = Math.max(0, userInitiatedSynthesisInFlight - 1);
    }
  })();
  await playAudioDataUrl(result.dataUrl);
}

/**
 * Pre-synthesize one sentence into the bounded RAM layer and, when it belongs
 * to the active Shadowing set, the durable set-specific audio store.
 */
export async function preloadSentenceAudio(text: string, options?: {
  locale?: string;
  transport?: TransportFn;
  preferOfflineModel?: boolean;
  offlineOnly?: boolean;
  onError?: (error: unknown) => void;
  shadowingSetAudio?: { setId: string; generation: number; kind: 'sentence' | 'extra' };
}): Promise<boolean> {
  const normalizedText = text.trim();
  if (!normalizedText) return false;
  const locale = normalizeSpeechLocale(options?.locale);
  const taskKey = `${options?.shadowingSetAudio?.setId ?? ''}:${options?.shadowingSetAudio?.generation ?? ''}|${locale}|${normalizedText}`;
  const existing = prefetchTasks.get(taskKey);
  if (existing) return existing;

  const generation = temporaryCacheGeneration;
  const task = Promise.resolve().then(async (): Promise<boolean> => {
    try {
      if (!options?.preferOfflineModel && (generation !== temporaryCacheGeneration || userInitiatedSynthesisInFlight > 0)) return false;
      const appPreferences = await loadAppSettings();
      // Avoid API quota use when a compatible local model is installed. In browser previews
      // or on unsupported Android versions, retain the existing API prefetch behavior.
      if (appPreferences.ttsPriority === 'android-only') return false;
      const offlineStrict = options?.offlineOnly === true || appPreferences.ttsPriority === 'offline-only';
      if (appPreferences.ttsPriority === 'offline-first' || appPreferences.ttsPriority === 'offline-only' || options?.preferOfflineModel || options?.offlineOnly) {
        let localStatus: Awaited<ReturnType<typeof getOfflineTtsStatus>> | null = null;
        try { localStatus = await getOfflineTtsStatus(); } catch (error) { if (offlineStrict) throw error; }
        const modelReady = localStatus
          ? appPreferences.offlineTtsModel === 'supertonic' ? localStatus.supertonicInstalled
            : appPreferences.offlineTtsModel === 'pocket' ? Boolean(localStatus.pocketInstalled) : localStatus.phononInstalled
          : false;
        const offlineVoiceId = resolveOfflineVoice(appPreferences.offlineTtsModel, locale, appPreferences.offlineTtsVoice);
        const localeReady = isOfflineTtsLocaleSupported(appPreferences.offlineTtsModel, locale, offlineVoiceId);
        if (localStatus?.supported && modelReady && localeReady) {
          try {
            const audio = await getOrSynthesizeOfflineAudio({
              text: normalizedText, locale, voiceId: offlineVoiceId, preferences: appPreferences,
              setAudio: options?.shadowingSetAudio, priority: 'background'
            });
            if (audio) return options?.shadowingSetAudio ? audio.persistedToActiveSet !== false : true;
          } catch (error) {
            if (offlineStrict) throw error;
            console.warn('[ttsService] Offline prefetch failed; checking the online fallback.', error);
          }
        } else if (options?.offlineOnly) {
          throw new Error(!localStatus?.supported ? 'Offline neural TTS is not supported on this device.'
            : !modelReady ? `The selected offline model (${appPreferences.offlineTtsModel}) is not installed.`
            : `The selected offline model does not support ${locale}.`);
        }
      }
      if (offlineStrict) return false;
      const configs = await loadAllSlotsConfig();
      if (options?.shadowingSetAudio) {
        const cached = await findCachedActiveSetAudio(normalizedText, 1, locale, options.shadowingSetAudio, configs.voice_tts);
        if (cached) return cached.persistedToActiveSet;
      }
      const resolved = await resolveSlotTier(configs.voice_tts);
      // Prefetch is opportunistic: never probe an offline/unverified provider.
      if (resolved.tier === 3 || userInitiatedSynthesisInFlight > 0) return false;
      const attempt = await runWithSlotApiFallback('voice_tts', configs.voice_tts, (apiConfig, apiKey) => {
        if (userInitiatedSynthesisInFlight > 0) {
          throw new Error('Shadowing prefetch deferred while user-initiated playback is in flight.');
        }
        return synthesizeOnlineNeuralAudio(normalizedText, apiConfig, apiKey, 1, options?.transport, locale, true, generation, false, 15000, options?.shadowingSetAudio);
      });
      return attempt.result.persistedToActiveSet !== false;
    } catch (error) {
      options?.onError?.(error);
      // The caller stops the current batch on failure; playback can retry online.
      return false;
    } finally {
      prefetchTasks.delete(taskKey);
    }
  });
  prefetchTasks.set(taskKey, task);
  return task;
}

/** Drop only temporary prefetch entries; regular reusable TTS cache is untouched. */
export function clearPreloadedSentenceAudio(): void {
  temporaryCacheGeneration++;
  for (const hash of temporaryCacheHashes) removeMemoryOnlyTtsAudio(hash);
  temporaryCacheHashes.clear();
  prefetchTasks.clear();
}
