import { loadAppSettings } from '../storage/appSettings';
import { Capacitor, registerPlugin } from '@capacitor/core';

export type OfflineTtsModelId = 'phonon' | 'supertonic' | 'pocket';
export type OfflineTtsDelegate = 'auto' | 'cpu' | 'gpu';

export interface OfflineTtsStatus {
  supported: boolean;
  androidApi: number;
  phononInstalled: boolean;
  supertonicInstalled: boolean;
  pocketInstalled?: boolean;
  phononBytes: number;
  supertonicBytes: number;
  pocketBytes?: number;
  /** Native stage that interrupted the previous app run; automatic Supertonic use is paused until a manual preview succeeds. */
  supertonicCrashStage?: string;
}

interface NativePlugin {
  getStatus(): Promise<OfflineTtsStatus>;
  downloadModel(options: { modelId: OfflineTtsModelId }): Promise<{ installed: boolean; bytes: number; sha256?: string }>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  deleteModel(options: { modelId: OfflineTtsModelId }): Promise<{ deleted: boolean }>;
  synthesize(options: { text: string; modelId: OfflineTtsModelId; voiceId: string; rate: number; delegate: OfflineTtsDelegate; locale?: string; priority?: OfflineSynthesisPriority }): Promise<{ audioDataUrl: string; sampleRateHz: number }>;
  exportModel(options: { modelId: OfflineTtsModelId }): Promise<{ exported: boolean; bytes?: number }>;
  importModel(options: { modelId: OfflineTtsModelId }): Promise<{ imported: boolean; bytes: number; sha256?: string }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(eventName: 'downloadProgress', listener: (event: any) => void): Promise<{ remove: () => Promise<void> }>;
}

const OfflineTts = registerPlugin<NativePlugin>('OfflineTts');
const UNAVAILABLE: OfflineTtsStatus = {
  supported: false, androidApi: 0, phononInstalled: false, supertonicInstalled: false,
  pocketInstalled: false, phononBytes: 0, supertonicBytes: 0, pocketBytes: 0, supertonicCrashStage: ''
};

export type OfflineSynthesisPriority = 'foreground' | 'background';

export class OfflineTtsDownloadCancelledError extends Error {
  constructor() { super('Download cancelled.'); this.name = 'OfflineTtsDownloadCancelledError'; }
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

/** A prior native crash blocks background/automatic Supertonic use until a manual preview succeeds. */
export function isOfflineModelCrashBlocked(status: OfflineTtsStatus, modelId: OfflineTtsModelId): boolean {
  return modelId === 'supertonic' && Boolean(status.supertonicCrashStage);
}

/** True only when the configured built-in model is installed and supports this locale. */
export async function isBuiltInVoiceGeneratorAvailable(locale: string): Promise<boolean> {
  try {
    const [settings, status] = await Promise.all([loadAppSettings(), getOfflineTtsStatus()]);
    if (!status.supported || settings.ttsPriority === 'android-only') return false;
    const model = settings.offlineTtsModel;
    const installed = model === 'supertonic' ? status.supertonicInstalled
      : model === 'pocket' ? Boolean(status.pocketInstalled) : status.phononInstalled;
    if (!installed || isOfflineModelCrashBlocked(status, model)) return false;
    const voiceId = resolveOfflineVoice(model, locale, settings.offlineTtsVoice);
    return isOfflineTtsLocaleSupported(model, locale, voiceId);
  } catch { return false; }
}

export async function downloadOfflineTtsModel(modelId: OfflineTtsModelId = 'supertonic') {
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

export async function deleteOfflineTtsModel(modelId: OfflineTtsModelId = 'supertonic'): Promise<void> {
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
  // Supertonic 3 is language-agnostic across voices: any region of a supported language is accepted.
  return supertonicLanguageForLocale(cleanLocale) !== null;
}

/** The 31 languages published for Supertonic 3. Persian (fa) and Chinese (zh) are NOT among them. */
export const SUPERTONIC_LANGUAGES: ReadonlySet<string> = new Set([
  'en', 'ko', 'ja', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu',
  'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'
]);

export function supertonicLanguageForLocale(locale: string | undefined): string | null {
  const primary = (locale ?? '').toLowerCase().replace('_', '-').split('-')[0];
  const language = primary === 'in' ? 'id' : primary; // legacy Android code for Indonesian
  return SUPERTONIC_LANGUAGES.has(language) ? language : null;
}

export const SUPERTONIC_VOICE_IDS = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'] as const;

export function resolveOfflineVoice(modelId: OfflineTtsModelId, _locale: string | undefined, requestedVoice: string | undefined): string {
  if (modelId === 'phonon') return requestedVoice && ['freya', 'claire', 'lucas', 'lukas', 'sofia'].includes(requestedVoice) ? requestedVoice : 'freya';
  if (modelId === 'pocket') return requestedVoice && /^(alba|marius|javert|jean|fantine|cosette|eponine|azelma)$/.test(requestedVoice) ? requestedVoice : 'alba';
  // Supertonic voices (F1–F5, M1–M5) work for every supported language.
  return requestedVoice && (SUPERTONIC_VOICE_IDS as readonly string[]).includes(requestedVoice) ? requestedVoice : 'F1';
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

export async function synthesizeOfflineNeuralTtsAudio(text: string, options: {
  modelId?: OfflineTtsModelId; voiceId?: string; delegate?: OfflineTtsDelegate; locale?: string;
  rate?: number; priority?: OfflineSynthesisPriority;
  /** Only the explicit Settings preview may retry a model whose previous native run crashed. */
  ignoreCrashGuard?: boolean;
} = {}): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const status = await getOfflineTtsStatus();
  if (!status.supported) return null;
  const modelId = options.modelId ?? 'phonon';
  const installed = modelId === 'phonon' ? status.phononInstalled : modelId === 'supertonic' ? status.supertonicInstalled : Boolean(status.pocketInstalled);
  if (!installed) return null;
  const crashBlocked = isOfflineModelCrashBlocked(status, modelId);
  if (crashBlocked && !options.ignoreCrashGuard) return null;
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
        if (crashBlocked) invalidateOfflineTtsStatus(); // Native clears the persisted flag after successful inference.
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
