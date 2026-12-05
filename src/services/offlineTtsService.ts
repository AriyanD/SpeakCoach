import { loadAppSettings } from '../storage/appSettings';
import { Capacitor, registerPlugin } from '@capacitor/core';

export type OfflineTtsModelId = 'phonon' | 'kokoro' | 'pocket';
export type OfflineTtsDelegate = 'auto' | 'cpu' | 'gpu';

export interface OfflineTtsStatus {
  supported: boolean;
  androidApi: number;
  phononInstalled: boolean;
  kokoroInstalled: boolean;
  pocketInstalled?: boolean;
  phononBytes: number;
  kokoroBytes: number;
  pocketBytes?: number;
}

interface NativePlugin {
  getStatus(): Promise<OfflineTtsStatus>;
  downloadModel(options: { modelId: OfflineTtsModelId }): Promise<{ installed: boolean; bytes: number; sha256?: string }>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  deleteModel(options: { modelId: OfflineTtsModelId }): Promise<{ deleted: boolean }>;
  speak(options: { text: string; modelId: OfflineTtsModelId; voiceId: string; rate: number; delegate: OfflineTtsDelegate; locale?: string }): Promise<{ cancelled?: boolean; modelId?: OfflineTtsModelId; voiceId?: string }>;
  synthesize(options: { text: string; modelId: OfflineTtsModelId; voiceId: string; rate: number; delegate: OfflineTtsDelegate; locale?: string; priority?: OfflineSynthesisPriority }): Promise<{ audioDataUrl: string; sampleRateHz: number }>;
  exportModel(options: { modelId: OfflineTtsModelId }): Promise<{ exported: boolean; bytes?: number }>;
  importModel(options: { modelId: OfflineTtsModelId }): Promise<{ imported: boolean; bytes: number; sha256?: string }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(eventName: 'downloadProgress' | 'playbackStarted', listener: (event: any) => void): Promise<{ remove: () => Promise<void> }>;
}

const OfflineTts = registerPlugin<NativePlugin>('OfflineTts');
const UNAVAILABLE: OfflineTtsStatus = {
  supported: false, androidApi: 0, phononInstalled: false, kokoroInstalled: false,
  pocketInstalled: false, phononBytes: 0, kokoroBytes: 0, pocketBytes: 0
};

export type OfflineSynthesisPriority = 'foreground' | 'background';

export class OfflineTtsDownloadCancelledError extends Error {
  constructor() { super('Download cancelled.'); this.name = 'OfflineTtsDownloadCancelledError'; }
}

export class OfflineTtsCancelledError extends Error {
  constructor() {
    super('Offline TTS playback was cancelled.');
    this.name = 'OfflineTtsCancelledError';
  }
}

let statusCache: { value: OfflineTtsStatus; at: number } | null = null;
const STATUS_TTL_MS = 60_000;
export function invalidateOfflineTtsStatus(): void { statusCache = null; }
export async function getOfflineTtsStatus(force = false): Promise<OfflineTtsStatus> {
  if (!Capacitor.isNativePlatform()) return UNAVAILABLE;
  if (!force && statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.value;
  try {
    const value = await OfflineTts.getStatus();
    statusCache = { value, at: Date.now() };
    return value;
  } catch { return UNAVAILABLE; }
}

/** True only when the configured built-in model is installed and supports this locale. */
export async function isBuiltInVoiceGeneratorAvailable(locale: string): Promise<boolean> {
  try {
    const [settings, status] = await Promise.all([loadAppSettings(), getOfflineTtsStatus()]);
    if (!status.supported || settings.ttsPriority === 'android-only') return false;
    const model = settings.offlineTtsModel;
    const installed = model === 'kokoro' ? status.kokoroInstalled
      : model === 'pocket' ? Boolean(status.pocketInstalled) : status.phononInstalled;
    if (!installed) return false;
    const voiceId = resolveOfflineVoice(model, locale, settings.offlineTtsVoice);
    return isOfflineTtsLocaleSupported(model, locale, voiceId);
  } catch { return false; }
}

export async function downloadOfflineTtsModel(modelId: OfflineTtsModelId = 'kokoro') {
  if (!Capacitor.isNativePlatform()) throw new Error('Offline neural voices can only be installed in the Android app.');
  try {
    const result = await OfflineTts.downloadModel({ modelId });
    invalidateOfflineTtsStatus();
    return result;
  } catch (error) {
    if ((error as { code?: string } | null)?.code === 'CANCELLED') throw new OfflineTtsDownloadCancelledError();
    throw error;
  }
}

export async function cancelOfflineTtsModelDownload(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  return (await OfflineTts.cancelDownload().catch(() => ({ cancelled: false }))).cancelled;
}

export async function deleteOfflineTtsModel(modelId: OfflineTtsModelId = 'kokoro'): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('Offline neural voices can only be managed in the Android app.');
  await OfflineTts.deleteModel({ modelId });
  invalidateOfflineTtsStatus();
}

export async function addOfflineTtsDownloadListener(listener: (event: { modelId: string; downloadedBytes: number; totalBytes: number; progress: number }) => void) {
  if (!Capacitor.isNativePlatform()) return null;
  return OfflineTts.addListener('downloadProgress', listener);
}

export function isOfflineTtsLocaleSupported(modelId: OfflineTtsModelId, locale: string, voiceId: string): boolean {
  const cleanLocale = locale.toLowerCase().replace('_', '-');
  if (modelId === 'phonon') return cleanLocale === 'en-us' || cleanLocale === 'en';
  if (modelId === 'pocket') {
    return (cleanLocale === 'en-us' || cleanLocale === 'en') && /^(alba|marius|javert|jean|fantine|cosette|eponine|azelma)$/.test(voiceId);
  }
  const normalized = cleanLocale === 'zh-cn' || cleanLocale === 'zh' ? 'cmn' : cleanLocale;
  const language = normalized.split('-')[0];
  if (language === 'en') return ['en', 'en-us', 'en-gb'].includes(normalized);
  if (language === 'pt') return ['pt', 'pt-br'].includes(normalized);
  return ['es', 'fr', 'hi', 'it', 'cmn', 'ja'].includes(language);
}

export function resolveOfflineVoice(modelId: OfflineTtsModelId, locale: string | undefined, requestedVoice: string | undefined): string {
  const cleanLocale = (locale ?? 'en-US').toLowerCase().replace('_', '-');
  if (modelId === 'phonon') return requestedVoice && ['freya', 'claire', 'lucas', 'lukas', 'sofia'].includes(requestedVoice) ? requestedVoice : 'freya';
  if (modelId === 'pocket') return requestedVoice && /^(alba|marius|javert|jean|fantine|cosette|eponine|azelma)$/.test(requestedVoice) ? requestedVoice : 'alba';
  const normalized = cleanLocale === 'zh-cn' || cleanLocale === 'zh' ? 'cmn' : cleanLocale;
  const language = normalized.split('-')[0];
  const prefixes: Record<string, string[]> = {
    en: normalized === 'en-gb' ? ['bf_', 'bm_'] : ['af_', 'am_'],
    es: ['ef_', 'em_'], fr: ['ff_'], hi: ['hf_', 'hm_'], it: ['if_', 'im_'],
    pt: ['pf_', 'pm_'], cmn: ['zf_', 'zm_'], ja: ['jf_', 'jm_']
  };
  const defaults: Record<string, string> = {
    en: normalized === 'en-gb' ? 'bf_emma' : 'af_heart',
    es: 'ef_dora', fr: 'ff_siwis', hi: 'hf_alpha', it: 'if_sara',
    pt: 'pf_dora', cmn: 'zf_xiaobei', ja: 'jf_alpha'
  };
  const allowed = prefixes[language] ?? prefixes.en;
  return requestedVoice && allowed.some(prefix => requestedVoice.startsWith(prefix))
    ? requestedVoice
    : defaults[language] ?? 'af_heart';
}

let foregroundPlaybackCount = 0;
const foregroundIdleWaiters: Array<() => void> = [];
function releaseForegroundPlayback(): void {
  foregroundPlaybackCount = Math.max(0, foregroundPlaybackCount - 1);
  if (foregroundPlaybackCount === 0) foregroundIdleWaiters.splice(0).forEach(resolve => resolve());
}
export function waitForOfflineForegroundIdle(): Promise<void> {
  return foregroundPlaybackCount === 0 ? Promise.resolve() : new Promise(resolve => foregroundIdleWaiters.push(resolve));
}
function isSynthesisPreempted(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'PREEMPTED' ||
    /paused so playback can start/i.test(error instanceof Error ? error.message : String(error));
}

async function speakOfflineNeuralTtsInner(text: string, options: {
  modelId?: OfflineTtsModelId;
  voiceId?: string;
  rate?: number;
  delegate?: OfflineTtsDelegate;
  locale?: string;
  onPlaybackStart?: () => void;
} = {}): Promise<{ modelId: OfflineTtsModelId; voiceId: string } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const status = await getOfflineTtsStatus();
  if (!status.supported) return null;
  const modelId = options.modelId ?? 'phonon';
  const installed = modelId === 'phonon'
    ? status.phononInstalled
    : modelId === 'kokoro' ? status.kokoroInstalled : Boolean(status.pocketInstalled);
  if (!installed) return null;

  const voiceId = resolveOfflineVoice(modelId, options.locale, options.voiceId);

  if (options.locale && !isOfflineTtsLocaleSupported(modelId, options.locale, voiceId)) return null;

  let listener: { remove: () => Promise<void> } | null = null;
  let playbackStarted = false;
  const notifyPlaybackStart = (): void => {
    if (playbackStarted) return;
    playbackStarted = true;
    options.onPlaybackStart?.();
  };
  if (options.onPlaybackStart) listener = await OfflineTts.addListener('playbackStarted', notifyPlaybackStart);
  try {
    let result: Awaited<ReturnType<typeof OfflineTts.speak>> | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        result = await OfflineTts.speak({
          text, modelId, voiceId, rate: options.rate ?? 1,
          delegate: options.delegate ?? 'auto', locale: options.locale
        });
        break;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const deterministicFailure = /not installed|unknown offline|not included|requires Android|unsupported|text is empty/i.test(message);
        if (attempt > 0 || playbackStarted || deterministicFailure) throw error;
        console.warn('[offlineTtsService] Offline voice failed before playback began; retrying once with a fresh native engine.', message);
        await new Promise(resolve => setTimeout(resolve, 120));
      }
    }
    if (!result) throw new Error('Offline TTS did not return a playback result.');
    if (result.cancelled) throw new OfflineTtsCancelledError();
    // Some runtime versions omit playbackStarted; successful native completion means it played.
    notifyPlaybackStart();
    return { modelId, voiceId };
  } finally {
    if (listener) await listener.remove().catch(() => {});
  }
}

export async function speakOfflineNeuralTts(text: string, options?: Parameters<typeof speakOfflineNeuralTtsInner>[1]): Promise<{ modelId: OfflineTtsModelId; voiceId: string } | null> {
  foregroundPlaybackCount++;
  try { return await speakOfflineNeuralTtsInner(text, options); }
  finally { releaseForegroundPlayback(); }
}

export async function synthesizeOfflineNeuralTtsAudio(text: string, options: {
  modelId?: OfflineTtsModelId; voiceId?: string; delegate?: OfflineTtsDelegate; locale?: string;
  rate?: number; priority?: OfflineSynthesisPriority;
} = {}): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const status = await getOfflineTtsStatus();
  if (!status.supported) return null;
  const modelId = options.modelId ?? 'phonon';
  const installed = modelId === 'phonon' ? status.phononInstalled : modelId === 'kokoro' ? status.kokoroInstalled : Boolean(status.pocketInstalled);
  if (!installed) return null;
  const voiceId = resolveOfflineVoice(modelId, options.locale, options.voiceId);
  if (options.locale && !isOfflineTtsLocaleSupported(modelId, options.locale, voiceId)) return null;
  const priority = options.priority ?? 'background';
  if (priority === 'foreground') foregroundPlaybackCount++;
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      if (priority === 'background') await waitForOfflineForegroundIdle();
      try {
        const result = await OfflineTts.synthesize({
          text, modelId, voiceId, rate: 1, delegate: options.delegate ?? 'auto', locale: options.locale, priority
        });
        return result.audioDataUrl || null;
      } catch (error) {
        if (priority === 'foreground' || !isSynthesisPreempted(error)) throw error;
      }
    }
    return null;
  } finally {
    if (priority === 'foreground') releaseForegroundPlayback();
  }
}

export async function exportOfflineTtsModel(modelId: OfflineTtsModelId): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('Model export is available in the Android app.');
  await OfflineTts.exportModel({ modelId });
}

export async function importOfflineTtsModel(modelId: OfflineTtsModelId): Promise<{ bytes: number }> {
  if (!Capacitor.isNativePlatform()) throw new Error('Model import is available in the Android app.');
  const result = await OfflineTts.importModel({ modelId });
  invalidateOfflineTtsStatus();
  return { bytes: result.bytes };
}

export async function stopOfflineNeuralTts(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await OfflineTts.stop().catch(() => {});
}
