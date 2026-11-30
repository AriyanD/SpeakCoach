import type {
  IeltsAnswerSummary,
  IeltsEvaluationHistoryEntry,
  IeltsTestRecord
} from '../storage/ieltsHistoryStore';
import type { IeltsAnswerMetrics } from '../services/ieltsSpeechMetrics';
import type { IeltsEvaluationResult } from '../services/ieltsOfflineEvaluator';

/** Pure, DOM-free helpers for the IELTS result screen (kept separate so they can be unit-tested). */

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getModeTitle(mode: IeltsTestRecord['mode']): string {
  return mode === 'full'
    ? 'Full Mock Test (Parts 1, 2, 3)'
    : mode === 'part1'
      ? 'Part 1: Interview'
      : mode === 'part2'
        ? 'Part 2: Long Turn'
        : 'Part 3: Discussion';
}

export function isSkippedAnswer(answer: IeltsAnswerSummary): boolean {
  return Boolean(answer.wasSkipped) || answer.transcript === '[Question skipped by candidate]';
}

/* ------------------------------------------------------------------ */
/* Question labels ("Part 1 · Q2", "Part 2 · Cue Card")                */
/* ------------------------------------------------------------------ */

/** One label per answer, numbered within its own part. */
export function buildAnswerLabels(answers: readonly IeltsAnswerSummary[]): string[] {
  const part2Total = answers.filter((answer) => answer.part === 'part2').length;
  const counters = { part1: 0, part2: 0, part3: 0 };
  return answers.map((answer, index) => {
    switch (answer.part) {
      case 'part1':
        counters.part1 += 1;
        return `Part 1 · Q${counters.part1}`;
      case 'part2':
        counters.part2 += 1;
        return part2Total > 1 ? `Part 2 · Cue Card ${counters.part2}` : 'Part 2 · Cue Card';
      case 'part3':
        counters.part3 += 1;
        return `Part 3 · Q${counters.part3}`;
      default:
        // Defensive: stored data from an older or damaged backup.
        return `Q${index + 1}`;
    }
  });
}

function normalizeQuestion(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Finds the label of the answer whose question text matches a model-answer question, or null. */
export function findAnswerLabelForQuestion(
  question: string,
  answers: readonly IeltsAnswerSummary[],
  labels: readonly string[]
): string | null {
  const key = normalizeQuestion(question);
  if (!key) return null;
  const index = answers.findIndex((answer) => normalizeQuestion(answer.questionText) === key);
  return index >= 0 ? labels[index] ?? null : null;
}

/* ------------------------------------------------------------------ */
/* "A useful next focus"                                               */
/* ------------------------------------------------------------------ */

/**
 * Generic placeholders that the evaluator inserts when the AI did not return
 * its own priorities. They mirror the fallback strings in
 * `ieltsLlmEvaluator.ts`; showing them as AI advice would be misleading, so
 * they are treated as "no advice available". Update this list if those
 * fallback strings change.
 */
export const PLACEHOLDER_PRIORITIES: readonly string[] = [
  'Expand answers with relevant examples and explanations.',
  'Expand on key points with concrete personal details.'
];

const PLACEHOLDER_KEYS = new Set(PLACEHOLDER_PRIORITIES.map(normalizeQuestion));

/**
 * Returns the first AI priority of the evaluation being displayed, or null when
 * it is missing, not a string, too short to be advice, or a known placeholder.
 */
export function getAiNextFocus(evaluation: IeltsEvaluationResult | null | undefined): string | null {
  const raw: unknown = evaluation?.topPriorities?.[0];
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (text.length < 12 || text.split(' ').length < 2) return null;
  if (!/\p{L}/u.test(text)) return null;
  if (PLACEHOLDER_KEYS.has(normalizeQuestion(text))) return null;
  return text;
}

/* ------------------------------------------------------------------ */
/* Band ring                                                           */
/* ------------------------------------------------------------------ */

export const RING_SEGMENTS = 9;

/** Fill fraction (0–1) for each of the nine band segments. 6.5 → six full, one half. */
export function getRingSegmentFills(value: number | null): number[] {
  const band = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(RING_SEGMENTS, value)) : 0;
  return Array.from({ length: RING_SEGMENTS }, (_, index) => Math.max(0, Math.min(1, band - index)));
}

/* ------------------------------------------------------------------ */
/* Evaluation history                                                  */
/* ------------------------------------------------------------------ */

/** "Today, 14:04", "Yesterday, 18:18", or "3 Oct, 09:30". */
export function formatEvaluationTime(timestamp: number, now: number = Date.now()): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const startOfDay = (value: Date): number => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayDifference = Math.round((startOfDay(new Date(now)) - startOfDay(date)) / 86_400_000);
  if (dayDifference === 0) return `Today, ${time}`;
  if (dayDifference === 1) return `Yesterday, ${time}`;
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  const day = date.toLocaleDateString([], sameYear
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
  return `${day}, ${time}`;
}

function resolveApiSlot(entry: IeltsEvaluationHistoryEntry): 1 | 2 | null {
  const detail = entry.result?.activeTier?.detailLabel ?? '';
  const match = /\bAPI\s*([12])\b/i.exec(detail);
  if (match) return match[1] === '2' ? 2 : 1;
  if (entry.providerChoice === 'primary') return 1;
  if (entry.providerChoice === 'secondary') return 2;
  return null;
}

/** "OpenAI (GPT-4o-mini) (API 1)", "Legacy evaluation", or "Online API". */
export function getEvaluationSourceLabel(entry: IeltsEvaluationHistoryEntry): string {
  if (entry.mode === 'offline') return 'Legacy evaluation';
  const name = (entry.providerName || entry.result?.activeTier?.providerName || '').trim() || 'Online API';
  const slot = resolveApiSlot(entry);
  return slot ? `${name} (API ${slot})` : name;
}

/* ------------------------------------------------------------------ */
/* Per-answer details                                                  */
/* ------------------------------------------------------------------ */

export function formatAnswerDuration(seconds: number | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole}s`;
  return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, '0')}s`;
}

/**
 * Compact "18s · 125 WPM" text for one answer, using only data that is
 * actually available. WPM comes from the answer itself or, failing that,
 * from the matching per-answer metrics of the displayed evaluation.
 */
export function buildAnswerMetaText(answer: IeltsAnswerSummary, metrics?: IeltsAnswerMetrics): string {
  const parts: string[] = [];
  const duration = formatAnswerDuration(answer.durationSec);
  if (duration) parts.push(duration);
  const rawWpm = typeof answer.wpm === 'number' && answer.wpm > 0 ? answer.wpm : metrics?.wordsPerMinute;
  if (typeof rawWpm === 'number' && Number.isFinite(rawWpm) && rawWpm > 0) parts.push(`${Math.round(rawWpm)} WPM`);
  return parts.join(' · ');
}

/* ------------------------------------------------------------------ */
/* Copy-all export                                                     */
/* ------------------------------------------------------------------ */

export function buildExportText(record: IeltsTestRecord, modeTitle: string, dateText: string): string {
  return [
    'SpeakCoach — IELTS Speaking Test',
    `Date: ${dateText}`,
    `Test: ${modeTitle}`,
    '',
    ...record.answers.flatMap((answer, index) => [
      `Q${index + 1} (${answer.part.toUpperCase()}): ${answer.questionText}`,
      `Answer: ${isSkippedAnswer(answer) ? '[Skipped]' : (answer.transcript || '[No transcript]')}`,
      ''
    ])
  ].join('\n');
}
