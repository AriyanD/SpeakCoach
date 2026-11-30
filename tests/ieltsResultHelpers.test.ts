import { describe, expect, it } from 'vitest';
import {
  PLACEHOLDER_PRIORITIES,
  buildAnswerLabels,
  buildAnswerMetaText,
  buildExportText,
  findAnswerLabelForQuestion,
  formatAnswerDuration,
  formatEvaluationTime,
  getAiNextFocus,
  getEvaluationSourceLabel,
  getRingSegmentFills,
  isSkippedAnswer
} from '../src/ui/ieltsResultHelpers';
import type { IeltsAnswerSummary, IeltsEvaluationHistoryEntry, IeltsTestRecord } from '../src/storage/ieltsHistoryStore';
import type { IeltsEvaluationResult } from '../src/services/ieltsOfflineEvaluator';

function answer(part: IeltsAnswerSummary['part'], questionText: string, extra: Partial<IeltsAnswerSummary> = {}): IeltsAnswerSummary {
  return { questionId: `${part}_${questionText}`, part, questionText, transcript: 'Some answer', durationSec: 10, ...extra };
}

function evaluationWithPriorities(topPriorities: unknown): IeltsEvaluationResult {
  return { topPriorities } as unknown as IeltsEvaluationResult;
}

describe('answer labels', () => {
  const answers = [
    answer('part1', 'Do you work or study?'),
    answer('part1', 'Do you like your hometown?'),
    answer('part2', 'Describe a place you visited.'),
    answer('part3', 'Why do people travel?'),
    answer('part3', 'Will tourism grow?')
  ];

  it('numbers questions within each part and calls the single Part 2 prompt the cue card', () => {
    expect(buildAnswerLabels(answers)).toEqual([
      'Part 1 · Q1', 'Part 1 · Q2', 'Part 2 · Cue Card', 'Part 3 · Q1', 'Part 3 · Q2'
    ]);
  });

  it('numbers several Part 2 cue cards and keeps part-only sessions starting at Q1', () => {
    expect(buildAnswerLabels([answer('part2', 'A'), answer('part2', 'B')])).toEqual(['Part 2 · Cue Card 1', 'Part 2 · Cue Card 2']);
    expect(buildAnswerLabels([answer('part3', 'A')])).toEqual(['Part 3 · Q1']);
  });

  it('falls back to a plain number for an unknown stored part', () => {
    const odd = { ...answer('part1', 'A'), part: 'mystery' } as unknown as IeltsAnswerSummary;
    expect(buildAnswerLabels([odd])).toEqual(['Q1']);
  });

  it('matches a model-answer question to its answer ignoring case, spacing and punctuation', () => {
    const labels = buildAnswerLabels(answers);
    expect(findAnswerLabelForQuestion('  why DO people travel ', answers, labels)).toBe('Part 3 · Q1');
    expect(findAnswerLabelForQuestion('Describe a place you visited', answers, labels)).toBe('Part 2 · Cue Card');
  });

  it('returns null when no answer matches or the question is blank', () => {
    const labels = buildAnswerLabels(answers);
    expect(findAnswerLabelForQuestion('Something else entirely', answers, labels)).toBeNull();
    expect(findAnswerLabelForQuestion('   ', answers, labels)).toBeNull();
  });
});

describe('AI next focus', () => {
  it('returns the first priority of the evaluation, trimmed and whitespace-normalized', () => {
    expect(getAiNextFocus(evaluationWithPriorities(['  Keep past   tenses consistent in Part 2. ', 'B', 'C'])))
      .toBe('Keep past tenses consistent in Part 2.');
  });

  it.each([
    ['missing evaluation', null],
    ['no priorities field', {} as IeltsEvaluationResult],
    ['empty list', evaluationWithPriorities([])],
    ['empty string', evaluationWithPriorities([''])],
    ['whitespace only', evaluationWithPriorities(['   '])],
    ['non-string value', evaluationWithPriorities([42])],
    ['single short word', evaluationWithPriorities(['Pacing'])],
    ['punctuation only', evaluationWithPriorities(['... --- ...'])]
  ])('returns null for %s', (_name, evaluation) => {
    expect(getAiNextFocus(evaluation)).toBeNull();
  });

  it('ignores the generic placeholders the evaluator inserts when the AI returned no advice', () => {
    expect(PLACEHOLDER_PRIORITIES.length).toBeGreaterThan(0);
    for (const placeholder of PLACEHOLDER_PRIORITIES) {
      expect(getAiNextFocus(evaluationWithPriorities([placeholder, 'x', 'y']))).toBeNull();
      expect(getAiNextFocus(evaluationWithPriorities([placeholder.toUpperCase()]))).toBeNull();
    }
  });
});

describe('band ring segments', () => {
  it('fills whole segments and a half segment for .5 bands', () => {
    expect(getRingSegmentFills(6.5)).toEqual([1, 1, 1, 1, 1, 1, 0.5, 0, 0]);
    expect(getRingSegmentFills(9)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('is empty for no score and clamps out-of-range or invalid values', () => {
    expect(getRingSegmentFills(null)).toEqual(Array(9).fill(0));
    expect(getRingSegmentFills(Number.NaN)).toEqual(Array(9).fill(0));
    expect(getRingSegmentFills(-3)).toEqual(Array(9).fill(0));
    expect(getRingSegmentFills(12)).toEqual(Array(9).fill(1));
  });
});

describe('evaluation history labels', () => {
  const base = {
    id: 'e1', evaluatedAt: 0, mode: 'api', providerChoice: 'auto',
    result: { overallBand: 6.5, activeTier: { providerName: 'Gemini 2.5 Flash', detailLabel: 'Online AI (API 1 · Gemini 2.5 Flash)', isFallback: false } }
  } as unknown as IeltsEvaluationHistoryEntry;

  it('names the provider with its API slot', () => {
    expect(getEvaluationSourceLabel({ ...base, providerName: 'Gemini 2.5 Flash' })).toBe('Gemini 2.5 Flash (API 1)');
  });

  it('reads API 2 from the tier label even for an automatic run', () => {
    const entry = { ...base, providerName: 'GPT-4o mini', result: { ...base.result, activeTier: { providerName: 'GPT-4o mini', detailLabel: 'Online AI (API 2 · GPT-4o mini)', isFallback: true } } } as unknown as IeltsEvaluationHistoryEntry;
    expect(getEvaluationSourceLabel(entry)).toBe('GPT-4o mini (API 2)');
  });

  it('uses the explicit provider choice when the tier label has no slot', () => {
    const entry = { ...base, providerChoice: 'secondary', providerName: 'Custom', result: { overallBand: 6, activeTier: { providerName: 'Custom', detailLabel: 'Online AI', isFallback: false } } } as unknown as IeltsEvaluationHistoryEntry;
    expect(getEvaluationSourceLabel(entry)).toBe('Custom (API 2)');
  });

  it('omits the slot when it cannot be determined and labels legacy entries', () => {
    const noSlot = { ...base, providerName: 'Custom', result: { overallBand: 6, activeTier: { providerName: 'Custom', detailLabel: 'Online AI', isFallback: false } } } as unknown as IeltsEvaluationHistoryEntry;
    expect(getEvaluationSourceLabel(noSlot)).toBe('Custom');
    expect(getEvaluationSourceLabel({ ...base, mode: 'offline' })).toBe('Legacy evaluation');
    expect(getEvaluationSourceLabel({ ...noSlot, providerName: undefined, result: { overallBand: 6 } as IeltsEvaluationResult })).toBe('Online API');
  });
});

describe('evaluation time', () => {
  const now = new Date(2026, 10, 29, 15, 30).getTime();

  it('labels today and yesterday', () => {
    expect(formatEvaluationTime(new Date(2026, 10, 29, 9, 5).getTime(), now)).toMatch(/^Today, /);
    expect(formatEvaluationTime(new Date(2026, 10, 28, 23, 50).getTime(), now)).toMatch(/^Yesterday, /);
  });

  it('shows a date for older evaluations and adds the year when it differs', () => {
    const sameYear = formatEvaluationTime(new Date(2026, 9, 3, 8, 0).getTime(), now);
    expect(sameYear).not.toMatch(/Today|Yesterday|2026/);
    expect(formatEvaluationTime(new Date(2025, 9, 3, 8, 0).getTime(), now)).toContain('2025');
  });

  it('returns an empty string for an invalid timestamp', () => {
    expect(formatEvaluationTime(Number.NaN, now)).toBe('');
  });
});

describe('per-answer details', () => {
  it('formats durations compactly', () => {
    expect(formatAnswerDuration(18)).toBe('18s');
    expect(formatAnswerDuration(75)).toBe('1m 15s');
    expect(formatAnswerDuration(120)).toBe('2m 00s');
    expect(formatAnswerDuration(0)).toBeNull();
    expect(formatAnswerDuration(undefined)).toBeNull();
    expect(formatAnswerDuration(Number.NaN)).toBeNull();
  });

  it('combines duration and WPM, preferring the answer WPM over evaluation metrics', () => {
    const metrics = { wordsPerMinute: 99 } as Parameters<typeof buildAnswerMetaText>[1];
    expect(buildAnswerMetaText(answer('part1', 'Q', { durationSec: 18, wpm: 125 }), metrics)).toBe('18s · 125 WPM');
    expect(buildAnswerMetaText(answer('part1', 'Q', { durationSec: 18 }), metrics)).toBe('18s · 99 WPM');
  });

  it('omits whatever is unavailable', () => {
    expect(buildAnswerMetaText(answer('part1', 'Q', { durationSec: 18 }))).toBe('18s');
    expect(buildAnswerMetaText(answer('part1', 'Q', { durationSec: 0, wpm: 120 }))).toBe('120 WPM');
    expect(buildAnswerMetaText(answer('part1', 'Q', { durationSec: 0 }))).toBe('');
    expect(buildAnswerMetaText(answer('part1', 'Q', { durationSec: 5 }), { wordsPerMinute: 0 } as Parameters<typeof buildAnswerMetaText>[1])).toBe('5s');
  });

  it('detects skipped answers from the flag or the legacy marker transcript', () => {
    expect(isSkippedAnswer(answer('part1', 'Q', { wasSkipped: true }))).toBe(true);
    expect(isSkippedAnswer(answer('part1', 'Q', { transcript: '[Question skipped by candidate]' }))).toBe(true);
    expect(isSkippedAnswer(answer('part1', 'Q'))).toBe(false);
  });
});

describe('copy-all export text', () => {
  it('lists every question with its answer and marks skipped or empty answers', () => {
    const record = {
      id: 'r', timestamp: 0, mode: 'part1', overallBand: null,
      answers: [
        answer('part1', 'First question?', { transcript: 'First answer.' }),
        answer('part1', 'Second question?', { wasSkipped: true, transcript: '' }),
        answer('part1', 'Third question?', { transcript: '' })
      ]
    } as IeltsTestRecord;
    const text = buildExportText(record, 'Part 1: Interview', '29/11/2026');
    expect(text).toContain('SpeakCoach — IELTS Speaking Test');
    expect(text).toContain('Date: 29/11/2026');
    expect(text).toContain('Test: Part 1: Interview');
    expect(text).toContain('Q1 (PART1): First question?\nAnswer: First answer.');
    expect(text).toContain('Q2 (PART1): Second question?\nAnswer: [Skipped]');
    expect(text).toContain('Q3 (PART1): Third question?\nAnswer: [No transcript]');
  });
});
