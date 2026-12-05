import { Capacitor, registerPlugin } from '@capacitor/core';

export type OfflineTtsModelId = 'phonon' | 'kokoro' | 'pocket';
export type OfflineTtsDelegate = 'auto' | 'cpu';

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
  deleteModel(options: { modelId: OfflineTtsModelId }): Promise<{ deleted: boolean }>;
  speak(options: { text: string; modelId: OfflineTtsModelId; voiceId: string; rate: number; delegate: OfflineTtsDelegate; locale?: string }): Promise<{ cancelled?: boolean; modelId?: OfflineTtsModelId; voiceId?: string }>;
  synthesize(options: { text: string; modelId: OfflineTtsModelId; voiceId: string; rate: number; delegate: OfflineTtsDelegate; locale?: string }): Promise<{ audioDataUrl: string; sampleRateHz: number }>;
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

export class OfflineTtsCancelledError extends Error {
  constructor() {
    super('Offline TTS playback was cancelled.');
    this.name = 'OfflineTtsCancelledError';
  }
}

export async function getOfflineTtsStatus(): Promise<OfflineTtsStatus> {
  if (!Capacitor.isNativePlatform()) return UNAVAILABLE;
  try { return await OfflineTts.getStatus(); } catch { return UNAVAILABLE; }
}

export async function downloadOfflineTtsModel(modelId: OfflineTtsModelId = 'kokoro') {
  if (!Capacitor.isNativePlatform()) throw new Error('Offline neural voices can only be installed in the Android app.');
  return OfflineTts.downloadModel({ modelId });
}

export async function deleteOfflineTtsModel(modelId: OfflineTtsModelId = 'kokoro'): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('Offline neural voices can only be managed in the Android app.');
  await OfflineTts.deleteModel({ modelId });
}

export async function addOfflineTtsDownloadListener(listener: (event: { modelId: string; downloadedBytes: number; totalBytes: number; progress: number }) => void) {
  if (!Capacitor.isNativePlatform()) return null;
  return OfflineTts.addListener('downloadProgress', listener);
}

export function isOfflineTtsLocaleSupported(modelId: OfflineTtsModelId, locale: string, voiceId: string): boolean {
  const cleanLocale = locale.toLowerCase();
  if (modelId === 'phonon') return cleanLocale === 'en-us';
  if (modelId === 'pocket') {
    return cleanLocale === 'en-us' && /^(alba|marius|javert|jean|fantine|cosette|eponine|azelma)$/.test(voiceId);
  }
  const normalized = cleanLocale === 'zh-cn' ? 'cmn' : cleanLocale;
  const prefixByLocale: Record<string, string[]> = {
    'en-us': ['af_', 'am_'], 'en-gb': ['bf_', 'bm_'], es: ['ef_', 'em_'],
    'fr-fr': ['ff_'], it: ['if_', 'im_'], 'pt-br': ['pf_', 'pm_'],
    hi: ['hf_', 'hm_'], cmn: ['zf_', 'zm_'], ja: ['jf_', 'jm_']
  };
  const supportedPrefixes = prefixByLocale[normalized] ?? prefixByLocale[normalized.split('-')[0]];
  return Boolean(supportedPrefixes?.some(prefix => voiceId.startsWith(prefix)));
}

export async function speakOfflineNeuralTts(text: string, options: {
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

  const requestedVoice = options.voiceId?.trim();
  const voiceId = modelId === 'phonon'
    ? (requestedVoice && ['freya', 'claire', 'lucas', 'lukas', 'sofia'].includes(requestedVoice) ? requestedVoice : 'freya')
    : modelId === 'pocket'
      ? (requestedVoice && /^(alba|marius|javert|jean|fantine|cosette|eponine|azelma)$/.test(requestedVoice) ? requestedVoice : 'alba')
      : (requestedVoice || 'af_heart');

  if (options.locale && !isOfflineTtsLocaleSupported(modelId, options.locale, voiceId)) return null;

  let listener: { remove: () => Promise<void> } | null = null;
  if (options.onPlaybackStart) listener = await OfflineTts.addListener('playbackStarted', () => options.onPlaybackStart?.());
  try {
    const result = await OfflineTts.speak({
      text, modelId, voiceId, rate: options.rate ?? 1,
      delegate: options.delegate ?? 'auto', locale: options.locale
    });
    if (result.cancelled) throw new OfflineTtsCancelledError();
    return { modelId, voiceId };
  } finally {
    if (listener) await listener.remove().catch(() => {});
  }
}

export async function synthesizeOfflineNeuralTtsAudio(text: string, options: {
  modelId?: OfflineTtsModelId;
  voiceId?: string;
  rate?: number;
  delegate?: OfflineTtsDelegate;
  locale?: string;
} = {}): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const status = await getOfflineTtsStatus();
  if (!status.supported) return null;
  const modelId = options.modelId ?? 'phonon';
  const installed = modelId === 'phonon'
    ? status.phononInstalled
    : modelId === 'kokoro' ? status.kokoroInstalled : Boolean(status.pocketInstalled);
  if (!installed) return null;
  const voiceId = options.voiceId ?? (modelId === 'phonon' ? 'freya' : modelId === 'kokoro' ? 'af_heart' : 'alba');
  if (options.locale && !isOfflineTtsLocaleSupported(modelId, options.locale, voiceId)) return null;
  const result = await OfflineTts.synthesize({
    text, modelId, voiceId, rate: options.rate ?? 1,
    delegate: options.delegate ?? 'auto', locale: options.locale
  });
  return result.audioDataUrl || null;
}

export async function exportOfflineTtsModel(modelId: OfflineTtsModelId): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('Model export is available in the Android app.');
  await OfflineTts.exportModel({ modelId });
}

export async function importOfflineTtsModel(modelId: OfflineTtsModelId): Promise<{ bytes: number }> {
  if (!Capacitor.isNativePlatform()) throw new Error('Model import is available in the Android app.');
  const result = await OfflineTts.importModel({ modelId });
  return { bytes: result.bytes };
}

export async function stopOfflineNeuralTts(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await OfflineTts.stop().catch(() => {});
}
