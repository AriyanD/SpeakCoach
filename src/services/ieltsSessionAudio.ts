import { Capacitor, registerPlugin } from '@capacitor/core';
import { base64ToUint8Array, uint8ArrayToBase64, wrapPcm16LeToWavBytes } from './pcmWavHelper';

import { getIeltsTestHistory, loadIeltsDraft } from '../storage/ieltsHistoryStore';

/** Recordings of this many of the newest saved tests are kept on the device. */
export const MAX_TESTS_WITH_AUDIO = 5;
const SAMPLE_RATE = 16000;
const DB_NAME = 'speakcoach_ielts_audio';
type StoreName = 'answers' | 'questions';

interface RecordedAnswer { questionId: string; transcript: string; durationSec: number }

const answerKey = (id: string, transcript: string, seconds: number) => JSON.stringify([id, seconds, transcript.trim()]);
const keyOf = (a: RecordedAnswer) => answerKey(a.questionId, a.transcript, a.durationSec);

// Used only when IndexedDB is unavailable or a write fails (for example, the device is full).
const fallback: Record<StoreName, Map<string, Uint8Array | string>> = { answers: new Map(), questions: new Map() };

let database: Promise<IDBDatabase> | null = null;
function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('answers');
      request.result.createObjectStore('questions');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { database = null; throw error; });
  return database;
}

async function run<T>(name: StoreName, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    const request = action(transaction.objectStore(name));
    transaction.oncomplete = () => resolve(request.result as T);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

// Writes and clean-ups run one after another, so a read or prune never overtakes a save.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

function save(name: StoreName, key: string, value: Uint8Array | string): Promise<void> {
  return enqueue(async () => {
    try {
      await run(name, 'readwrite', store => store.put(value, key));
    } catch (error) {
      console.warn('[SpeakCoach] IELTS audio is kept in memory only; it could not be stored.', error);
      fallback[name].set(key, value);
    }
  });
}

async function read<T extends Uint8Array | string>(name: StoreName, key: string): Promise<T | undefined> {
  await queue;
  const stored = await run<T | undefined>(name, 'readonly', store => store.get(key)).catch(() => undefined);
  return stored ?? (fallback[name].get(key) as T | undefined);
}

async function listKeys(name: StoreName): Promise<string[]> {
  const stored = await run<IDBValidKey[]>(name, 'readonly', store => store.getAllKeys()).catch(() => []);
  return [...new Set([...stored.map(String), ...fallback[name].keys()])];
}

export function rememberAnswerAudio(id: string, transcript: string, durationMs: number, wavBase64?: string): Promise<void> {
  if (!wavBase64) return Promise.resolve();
  return save('answers', answerKey(id, transcript, Math.round(durationMs / 1000)), base64ToUint8Array(wavBase64));
}
export function rememberQuestionAudio(id: string, dataUrl: string): Promise<void> { return save('questions', id, dataUrl); }

export async function countRecordedAnswers(list: RecordedAnswer[]): Promise<number> {
  await queue;
  const keys = new Set(await listKeys('answers'));
  return list.filter(a => keys.has(keyOf(a))).length;
}

/**
 * Keeps audio for the newest MAX_TESTS_WITH_AUDIO saved tests that have recordings, plus any unfinished test.
 * Everything else (older tests, deleted records, abandoned attempts) is removed.
 */
export function pruneIeltsAudio(): Promise<void> {
  return enqueue(async () => {
    const stored = new Set(await listKeys('answers'));
    const newest = (await getIeltsTestHistory())
      .filter(record => record.answers.some(a => stored.has(keyOf(a))))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_TESTS_WITH_AUDIO)
      .flatMap(record => record.answers);
    const unfinished = (await loadIeltsDraft())?.completedAnswers ?? [];
    const keep: Record<StoreName, Set<string>> = {
      answers: new Set([...newest.map(keyOf), ...unfinished.map(a => answerKey(a.questionId, a.transcript, Math.round(a.durationMs / 1000)))]),
      questions: new Set([...newest, ...unfinished].map(a => a.questionId))
    };
    for (const name of ['answers', 'questions'] as const) {
      for (const key of await listKeys(name)) {
        if (keep[name].has(key)) continue;
        fallback[name].delete(key);
        await run(name, 'readwrite', store => store.delete(key)).catch(() => {});
      }
    }
  });
}

async function decode(bytes: Uint8Array): Promise<Int16Array> {
  // decodeAudioData resamples to the context rate, so all parts can be joined directly.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await context.decodeAudioData(bytes.slice().buffer as ArrayBuffer);
  return Int16Array.from(buffer.getChannelData(0), v => Math.max(-1, Math.min(1, v)) * 32767);
}

async function questionPart(id: string, number: number): Promise<Int16Array> {
  const spoken = await read<string>('questions', id);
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
    const answer = await read<Uint8Array>('answers', keyOf(item));
    if (!answer) continue;
    parts.push(await questionPart(item.questionId, index + 1), new Int16Array(SAMPLE_RATE / 2));
    parts.push(await decode(answer), new Int16Array(SAMPLE_RATE));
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
