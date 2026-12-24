import { Capacitor, registerPlugin } from '@capacitor/core';
import { base64ToUint8Array, uint8ArrayToBase64, wrapPcm16LeToWavBytes } from './pcmWavHelper';

// In memory only: audio lasts until a new test starts or the app is closed.
const answers = new Map<string, string>();
const questions = new Map<string, string>();
const SAMPLE_RATE = 16000;

interface RecordedAnswer { questionId: string; transcript: string; durationSec: number }

const answerKey = (id: string, transcript: string, seconds: number) => JSON.stringify([id, seconds, transcript.trim()]);

export function rememberAnswerAudio(id: string, transcript: string, durationMs: number, wavBase64?: string): void {
  if (wavBase64) answers.set(answerKey(id, transcript, Math.round(durationMs / 1000)), wavBase64);
}
export function rememberQuestionAudio(id: string, dataUrl: string): void { questions.set(id, dataUrl); }
export function clearIeltsSessionAudio(): void { answers.clear(); questions.clear(); }

const findAnswer = (a: RecordedAnswer) => answers.get(answerKey(a.questionId, a.transcript, a.durationSec));
export function countRecordedAnswers(list: RecordedAnswer[]): number { return list.filter(findAnswer).length; }

async function decode(bytes: Uint8Array): Promise<Int16Array> {
  // decodeAudioData resamples to the context rate, so all parts can be joined directly.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await context.decodeAudioData(bytes.slice().buffer as ArrayBuffer);
  return Int16Array.from(buffer.getChannelData(0), v => Math.max(-1, Math.min(1, v)) * 32767);
}

async function questionPart(id: string, number: number): Promise<Int16Array> {
  const spoken = questions.get(id);
  try {
    if (spoken) return await decode(base64ToUint8Array(spoken.slice(spoken.indexOf(',') + 1)));
  } catch (error) {
    console.warn('[SpeakCoach] Question audio could not be decoded; using the announcement clip.', error);
  }
  // Bundled "Answer to question N" clips (1-20).
  const response = await fetch(new URL(`audio/answer-${number}.mp3`, document.baseURI).href).catch(() => null);
  if (!response?.ok) return new Int16Array(0);
  return decode(new Uint8Array(await response.arrayBuffer()));
}

export async function buildIeltsRecordingWav(list: RecordedAnswer[]): Promise<Uint8Array> {
  const parts: Int16Array[] = [];
  for (const [index, item] of list.entries()) {
    const answer = findAnswer(item);
    if (!answer) continue;
    parts.push(await questionPart(item.questionId, index + 1), new Int16Array(SAMPLE_RATE / 2));
    parts.push(await decode(base64ToUint8Array(answer)), new Int16Array(SAMPLE_RATE));
  }
  const pcm = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { pcm.set(part, offset); offset += part.length; }
  return wrapPcm16LeToWavBytes(new Uint8Array(pcm.buffer), SAMPLE_RATE, 1);
}

interface AudioExportPlugin {
  appendAudio(options: { chunk: string; first: boolean }): Promise<void>;
  saveAudio(options: { fileName: string }): Promise<unknown>;
}
const NativeExport = registerPlugin<AudioExportPlugin>('BackupExport');

export async function saveIeltsRecording(wav: Uint8Array, fileName: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    // Sent in chunks: one huge plugin call can crash Android while the file picker is open.
    const size = 384 * 1024;
    for (let at = 0; at < wav.length; at += size) {
      await NativeExport.appendAudio({ chunk: uint8ArrayToBase64(wav.subarray(at, at + size)), first: at === 0 });
    }
    await NativeExport.saveAudio({ fileName });
    return;
  }
  const url = URL.createObjectURL(new Blob([wav.slice().buffer as ArrayBuffer], { type: 'audio/wav' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
