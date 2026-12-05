import { Capacitor, registerPlugin } from '@capacitor/core';
export type OfflineTtsModelId = 'phonon' | 'kokoro';
export type OfflineTtsDelegate = 'auto' | 'cpu';
export interface OfflineTtsStatus { supported: boolean; androidApi: number; phononInstalled: boolean; kokoroInstalled: boolean; phononBytes: number; kokoroBytes: number; }
interface NativePlugin {
  getStatus(): Promise<OfflineTtsStatus>;
  downloadModel(options: { modelId: OfflineTtsModelId }): Promise<{ installed: boolean; bytes: number }>;
  deleteModel(options: { modelId: OfflineTtsModelId }): Promise<{ deleted: boolean }>;
  speak(options: { text: string; modelId: OfflineTtsModelId; voiceId: string; rate: number; delegate: OfflineTtsDelegate }): Promise<{ cancelled?: boolean; modelId?: OfflineTtsModelId; voiceId?: string }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(eventName: 'downloadProgress' | 'playbackStarted', listener: (event: any) => void): Promise<{ remove: () => Promise<void> }>;
}
const OfflineTts = registerPlugin<NativePlugin>('OfflineTts');

export class OfflineTtsCancelledError extends Error {
  constructor() { super('Offline TTS playback was cancelled.'); this.name = 'OfflineTtsCancelledError'; }
}
const UNAVAILABLE: OfflineTtsStatus = { supported: false, androidApi: 0, phononInstalled: false, kokoroInstalled: false, phononBytes: 0, kokoroBytes: 0 };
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
export async function speakOfflineNeuralTts(text: string, options: {
  modelId?: OfflineTtsModelId; voiceId?: string; rate?: number; delegate?: OfflineTtsDelegate; onPlaybackStart?: () => void;
} = {}): Promise<{ modelId: OfflineTtsModelId; voiceId: string } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const status = await getOfflineTtsStatus();
  if (!status.supported) return null;
  const requestedModel = options.modelId ?? 'phonon';
  const modelId: OfflineTtsModelId = requestedModel === 'kokoro' && status.kokoroInstalled ? 'kokoro' : 'phonon';
  if (modelId === 'phonon' && !status.phononInstalled) return null;
  const requestedVoice = options.voiceId?.trim();
  const voiceId = modelId === 'phonon'
    ? (requestedModel === 'phonon' && requestedVoice && ['freya', 'claire', 'lucas', 'lukas', 'sofia'].includes(requestedVoice) ? requestedVoice : 'freya')
    : (requestedVoice || 'af_heart');
  let listener: { remove: () => Promise<void> } | null = null;
  if (options.onPlaybackStart) listener = await OfflineTts.addListener('playbackStarted', () => options.onPlaybackStart?.());
  try {
    const result = await OfflineTts.speak({ text, modelId, voiceId, rate: options.rate ?? 1, delegate: options.delegate ?? 'auto' });
    if (result.cancelled) throw new OfflineTtsCancelledError();
    return { modelId, voiceId };
  } finally { if (listener) await listener.remove().catch(() => {}); }
}
export async function stopOfflineNeuralTts(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await OfflineTts.stop().catch(() => {});
}
