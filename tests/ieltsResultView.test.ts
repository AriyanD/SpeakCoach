import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderIeltsResultView } from '../src/ui/IeltsResultView';
import { formatEvaluationTime } from '../src/ui/ieltsResultHelpers';
import type { IeltsEvaluationHistoryEntry, IeltsTestRecord } from '../src/storage/ieltsHistoryStore';
import type { IeltsAnswerMetrics } from '../src/services/ieltsSpeechMetrics';
import { getLastIeltsEvaluation, clearIeltsTelemetry } from '../src/services/ieltsTelemetry';

const mockTestRecord: IeltsTestRecord = {
  id: 'test_rec_123',
  timestamp: 1773000000000,
  mode: 'full',
  overallBand: 7.5,
  evaluation: {
    overallBand: 7.5,
    fluencyCoherenceBand: 7.5,
    lexicalResourceBand: 8.0,
    grammaticalRangeBand: 7.0,
    pronunciationBand: null,
    pronunciationNotice: 'Not assessed. The available speech-recognition output cannot validly measure IELTS pronunciation.',
    perCriterionComments: {
      fluency: 'Speaks at length effortlessly with rare hesitation.',
      lexical: 'Uses a wide vocabulary readily and flexibly.',
      grammar: 'Uses a range of complex structures with good control.',
      pronunciation: 'Not assessed. Speech-recognition confidence is not an IELTS pronunciation measure.'
    },
    corrections: [
      {
        original: 'She do not know',
        corrected: 'She does not know',
        explanation: 'Third person singular requires "does not".'
      }
    ],
    vocabularyUpgrades: [
      {
        original: 'big',
        upgraded: 'substantial',
        context: 'There was a substantial increase in public transit usage.'
      }
    ],
    modelAnswers: [
      {
        question: 'Describe a captivating journey',
        band7ModelAnswer: 'I would like to speak about a captivating journey across the mountains...'
      }
    ],
    perAnswerFeedback: [],
    topPriorities: ['Complex compound structures', 'Idiomatic phrases', 'Pacing'],
    sessionMetrics: {
      totalAnswers: 1,
      totalWords: 15,
      totalDurationSeconds: 10,
      overallWpm: 125,
      totalPauses: 1,
      totalLongPauses: 0,
      averagePauseDurationMs: 400,
      totalFillers: 0,
      topFillers: [],
      averageLexicalDiversity: 0.9,
      totalLinkers: 1,
      topLinkers: [{ linker: 'furthermore', count: 1 }],
      totalRepetitions: 0
    },
    answerMetrics: [],
    activeTier: {
      slotId: 'llm_evaluator',
      providerId: 'openai_chat',
      providerName: 'OpenAI (GPT-4o-mini)',
      tier: 1,
      label: 'Online AI',
      detailLabel: 'OpenAI GPT-4o-mini',
      isFallback: false
    },
    confidenceLabel: 'AI practice estimate — not an official IELTS score'
  },
  answers: [
    {
      questionId: 'p1_1',
      part: 'part1',
      questionText: 'Do you prefer morning or evening?',
      transcript: 'I definitely prefer morning because I feel most energetic.',
      durationSec: 18,
      wpm: 125
    }
  ]
};

function metric(wordsPerMinute: number): IeltsAnswerMetrics {
  return {
    totalWords: 20, durationSeconds: 10, wordsPerMinute, speechDurationMs: 9000, pauseCount: 0, longPauseCount: 0,
    totalPauseDurationMs: 0, fillerCount: 0, fillers: [], lexicalDiversity: 0.9, uniqueWordsCount: 18,
    linkersCount: 0, linkers: [], repetitionCount: 0
  };
}

const noop = { onRetake: () => {}, onBackToHistory: () => {} };

describe('IeltsResultView Component (Stage 4.3)', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    clearIeltsTelemetry();
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  it('keeps Automatic available and disables API-only choices that are not verified', async () => {
    renderIeltsResultView(container, mockTestRecord, noop);
    await new Promise(resolve => setTimeout(resolve, 0));
    const choice = container.querySelector<HTMLElement>('#result-api-choice');
    expect(choice?.getAttribute('role')).toBe('radiogroup');
    expect(choice?.querySelector<HTMLButtonElement>('[data-source="auto"]')?.disabled).toBe(false);
    const primary = choice?.querySelector<HTMLButtonElement>('[data-source="primary"]');
    const secondary = choice?.querySelector<HTMLButtonElement>('[data-source="secondary"]');
    expect(primary?.disabled).toBe(true);
    expect(secondary?.disabled).toBe(true);
    expect(primary?.title).toMatch(/connection test|offline|key/i);
    expect(secondary?.title).toMatch(/API 2|offline|key/i);
    // The reason is also visible as text, because tooltips do not exist on touch screens.
    const hint = container.querySelector<HTMLElement>('#result-source-hint');
    expect(hint?.hidden).toBe(false);
    expect(hint?.textContent).toMatch(/API 1:/);
    expect(hint?.textContent).toMatch(/API 2:/);
    expect(hint?.textContent).toContain('Settings');
  });

  it('keeps Automatic selected when a disabled API-only choice is clicked', async () => {
    renderIeltsResultView(container, mockTestRecord, noop);
    await new Promise(resolve => setTimeout(resolve, 0));
    container.querySelector<HTMLButtonElement>('[data-source="primary"]')?.click();
    expect(container.querySelector('[data-source="auto"]')?.getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[data-source="primary"]')?.getAttribute('aria-checked')).toBe('false');
  });

  it('shows a valid stored score even if an older failed retry left stale error metadata', () => {
    const staleRecord = { ...mockTestRecord, evaluationError: 'Old API 2 retry failed' };
    renderIeltsResultView(container, staleRecord, noop);
    expect(container.querySelector('#result-overall-band')?.textContent).toContain('7.5');
    expect(container.querySelector('#result-failure-reason')).toBeNull();
    expect(container.querySelector('#result-reevaluation-status')).not.toBeNull();
  });

  it('shows re-evaluation failures inline without hiding an existing band score', async () => {
    renderIeltsResultView(container, mockTestRecord, {
      ...noop,
      onRetryEvaluation: async () => { throw new Error('API 2 is not ready: verification expired.'); }
    });
    const status = container.querySelector<HTMLElement>('#result-reevaluation-status');
    expect(status).not.toBeNull();
    expect(status?.getAttribute('aria-live')).toBe('polite');
    const button = container.querySelector<HTMLButtonElement>('#result-retry-eval-btn');
    button?.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(status?.textContent).toContain('API 2 is not ready');
    expect(status?.hidden).toBe(false);
    expect(button?.disabled).toBe(false);
    expect(button?.textContent).toBe('Re-evaluate');
    expect(container.querySelector('#result-overall-band')?.textContent).toContain('7.5');
  });

  it('renders a three-criterion practice estimate and marks pronunciation as not assessed', () => {
    renderIeltsResultView(container, mockTestRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    const bandBadge = container.querySelector('#result-overall-band');
    expect(bandBadge?.textContent?.trim()).toBe('7.5');
    expect(container.innerHTML).toContain('Fluency &amp; Coherence');
    expect(container.innerHTML).toContain('Speaks at length effortlessly');
    expect(container.innerHTML).toContain('Lexical Resource');
    expect(container.innerHTML).toContain('Grammatical Range &amp; Accuracy');
    expect(container.innerHTML).toContain('Pronunciation');
    expect(container.querySelector('#result-pronunciation-band')?.textContent?.trim()).toBe('Not assessed');
    expect(container.textContent).toContain('Practice estimate - not an official IELTS score');
    expect(container.querySelector('.irv-ring')?.getAttribute('aria-label')).toContain('three criteria');
    expect(container.querySelectorAll('.irv-criterion')).toHaveLength(4);
    expect(container.querySelector('.irv-focus')?.textContent).toContain('Grammatical Range & Accuracy');
  });

  it('draws the band as nine segments with a half segment for a .5 band', () => {
    renderIeltsResultView(container, mockTestRecord, noop);
    expect(container.querySelectorAll('.irv-ring-track')).toHaveLength(9);
    const fills = container.querySelectorAll('.irv-ring-fill');
    expect(fills).toHaveLength(8);
    expect(fills[7].getAttribute('stroke-dasharray')).toMatch(/^15\.00 /);
    expect(container.querySelector('.irv-band-max')?.textContent).toBe('of 9.0');
  });

  it('uses one h1 and no leftover legacy-layout elements', () => {
    renderIeltsResultView(container, mockTestRecord, noop);
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(container.querySelector('#result-retake-btn')).toBeNull();
    expect(container.querySelector('#ielts-export-text')).toBeNull();
    expect(container.querySelector('textarea')).toBeNull();
    expect(container.querySelector('.tier-badge')).toBeNull();
  });

  it('hides a legacy overall score that included an unvalidated pronunciation estimate', () => {
    const legacyRecord: IeltsTestRecord = {
      ...mockTestRecord,
      overallBand: 7.5,
      evaluation: {
        ...mockTestRecord.evaluation!,
        pronunciationBand: 7.5,
        pronunciationNotice: 'Legacy ASR confidence estimate'
      }
    };
    renderIeltsResultView(container, legacyRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    expect(container.querySelector('#result-overall-band')?.textContent?.trim()).toBe('—');
    expect(container.querySelectorAll('.irv-ring-fill')).toHaveLength(0);
    expect(container.textContent).toContain('Legacy score hidden');
    expect(container.textContent).toContain('not a valid pronunciation assessment');
    expect(container.querySelector('#result-retry-eval-btn')).not.toBeNull();
    expect(container.querySelector('.irv-subtle')).toBeNull();
  });

  it('offers three re-evaluation sources and one Re-evaluate button', () => {
    renderIeltsResultView(container, mockTestRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });
    const choices = Array.from(container.querySelectorAll<HTMLButtonElement>('#result-api-choice [data-source]'));
    expect(choices.map(button => button.dataset.source)).toEqual(['auto', 'primary', 'secondary']);
    expect(choices.map(button => button.textContent)).toEqual(['Automatic', 'API 1 only', 'API 2 only']);
    expect(choices.every(button => button.getAttribute('role') === 'radio')).toBe(true);
    expect(container.querySelector('#result-retry-eval-btn')?.textContent).toBe('Re-evaluate');
    expect(container.querySelector('#result-offline-eval-btn')).toBeNull();
    expect(container.textContent).toContain('A failed re-evaluation never overwrites your existing score.');
    expect(container.textContent).toContain('The first API evaluation runs automatically after the test');
    expect(container.textContent).toContain('API 1 or API 2');
    expect(container.textContent).not.toContain('Offline evaluation');
    // Native <details>, never aria-expanded: the system Back handler treats those as popups.
    expect(container.querySelector('details.irv-help')).not.toBeNull();
    expect(container.querySelector('[aria-expanded="true"]')).toBeNull();
  });

  it('copies every question and answer with one Copy all button', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderIeltsResultView(container, mockTestRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    const button = container.querySelector<HTMLButtonElement>('#ielts-copy-export-btn');
    expect(button?.textContent).toContain('Copy all');
    button?.click();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain('Do you prefer morning or evening?');
    expect(copied).toContain('I definitely prefer morning because I feel most energetic.');
    expect(copied).toContain('Test: Full Mock Test (Parts 1, 2, 3)');
    expect(container.querySelector('#ielts-copy-export-label')?.textContent).toBe('Copied');
    expect(container.querySelector('#ielts-copy-export-status')?.textContent).toContain('Copied');
  });

  it('reports a failed copy instead of claiming success', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });
    renderIeltsResultView(container, mockTestRecord, noop);
    container.querySelector<HTMLButtonElement>('#ielts-copy-export-btn')?.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(container.querySelector('#ielts-copy-export-label')?.textContent).toBe('Copy failed');
    expect(container.querySelector('#ielts-copy-export-status')?.textContent).toContain('Could not copy');
    expect(container.querySelector('textarea')).toBeNull();
  });

  it('renders educational feedback: corrections, vocabulary upgrades, and model answers', () => {
    renderIeltsResultView(container, mockTestRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    expect(container.innerHTML).toContain('Corrections');
    expect(container.innerHTML).toContain('She do not know');
    expect(container.innerHTML).toContain('She does not know');
    expect(container.innerHTML).toContain('Third person singular requires');

    expect(container.innerHTML).toContain('Vocabulary upgrades');
    expect(container.innerHTML).toContain('substantial');
    expect(container.innerHTML).toContain('public transit usage');

    expect(container.innerHTML).toContain('Band 7–9 Model Answers');
    expect(container.innerHTML).toContain('captivating journey across the mountains');

    expect(container.innerHTML).toContain('Saved answer transcripts');
    expect(container.innerHTML).toContain('I definitely prefer morning');
  });

  it('follows the Stitch section order', () => {
    renderIeltsResultView(container, mockTestRecord, noop);
    const order = ['.irv-hero', '.irv-criteria', '#result-next-focus', '.irv-card[aria-labelledby="irv-corrections-title"]',
      '.irv-card[aria-labelledby="irv-vocab-title"]', '#result-objective-stats', '.irv-card[aria-labelledby="irv-model-title"]',
      '#result-transcripts', '#result-reevaluate', '.irv-actions'];
    const nodes = order.map(selector => container.querySelector(selector));
    expect(nodes.every(node => node !== null)).toBe(true);
    for (let index = 1; index < nodes.length; index += 1) {
      expect(nodes[index - 1]!.compareDocumentPosition(nodes[index]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('opens the IELTS library from Return to menu and offers no separate Start New Test button', async () => {
    const onRetake = vi.fn();
    const onBackToHistory = vi.fn();
    const onReturnToMenu = vi.fn();

    renderIeltsResultView(container, mockTestRecord, { onRetake, onBackToHistory, onReturnToMenu });

    expect(container.querySelector('#result-retake-btn')).toBeNull();
    expect(container.textContent).not.toContain('Start New Test');
    expect(container.querySelectorAll('.irv-actions .btn')).toHaveLength(2);

    const menuBtn = container.querySelector<HTMLButtonElement>('#result-menu-btn');
    expect(menuBtn?.textContent).toBe('Return to menu');
    menuBtn?.click();
    expect(onRetake).toHaveBeenCalledTimes(1);
    expect(onReturnToMenu).not.toHaveBeenCalled();

    const historyBtn = container.querySelector<HTMLButtonElement>('#result-history-btn');
    expect(historyBtn?.textContent).toBe('Back to history');
    historyBtn?.click();
    expect(onBackToHistory).toHaveBeenCalledTimes(1);

    const telemetry = await getLastIeltsEvaluation();
    expect(telemetry).not.toBeNull();
    expect(telemetry?.overallBand).toBe(7.5);
    expect(telemetry?.id).toBe('test_rec_123');
  });

  describe('failed evaluation state', () => {
    const failedEvalRecord: IeltsTestRecord = {
      ...mockTestRecord,
      id: 'test_rec_failed',
      overallBand: null,
      evaluation: null,
      evaluationError: 'AI Evaluator connection timed out.'
    };

    it('shows the failed card with the real reason, a primary Try again button, the saved transcripts and the two navigation buttons', () => {
      const onRetake = vi.fn();
      const onBackToHistory = vi.fn();
      renderIeltsResultView(container, failedEvalRecord, { onRetake, onBackToHistory });

      expect(container.querySelector('#result-evaluation-failed h1')?.textContent).toContain('Evaluation failed');
      expect(container.textContent).toContain('your answers and transcript are saved');
      expect(container.querySelector('#result-failure-reason')?.textContent).toContain('AI Evaluator connection timed out.');
      const retryBtn = container.querySelector<HTMLButtonElement>('#result-retry-eval-btn');
      expect(retryBtn?.classList.contains('btn-primary')).toBe(true);
      expect(retryBtn?.textContent).toContain('Try again');
      expect(container.querySelectorAll('h1')).toHaveLength(1);
      expect(container.querySelector('#result-transcripts')).not.toBeNull();
      expect(container.querySelector('#result-retake-btn')).toBeNull();
      // No band score and no statistics made of zeros when nothing was evaluated.
      expect(container.querySelector('#result-overall-band')).toBeNull();
      expect(container.querySelector('#result-objective-stats')).toBeNull();

      container.querySelector<HTMLButtonElement>('#result-menu-btn')?.click();
      expect(onRetake).toHaveBeenCalledTimes(1);
      container.querySelector<HTMLButtonElement>('#result-history-btn')?.click();
      expect(onBackToHistory).toHaveBeenCalledTimes(1);
    });

    it('keeps the choice of a specific API available inside the failed card', () => {
      renderIeltsResultView(container, failedEvalRecord, noop);
      const details = container.querySelector('#result-evaluation-failed details.irv-help');
      expect(details).not.toBeNull();
      expect(details?.querySelector('#result-api-choice')).not.toBeNull();
      expect(container.querySelectorAll('#result-api-choice')).toHaveLength(1);
    });

    it('retries through the existing callback and keeps inline progress and error feedback', async () => {
      let attempts = 0;
      renderIeltsResultView(container, failedEvalRecord, {
        ...noop,
        onRetryEvaluation: async () => { attempts += 1; throw new Error('Provider rejected the key.'); }
      });
      const button = container.querySelector<HTMLButtonElement>('#result-retry-eval-btn');
      button?.click();
      expect(button?.textContent).toBe('Re-evaluating…');
      expect(container.querySelector('#result-reevaluation-status')?.textContent).toContain('in progress');
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(attempts).toBe(1);
      expect(container.querySelector('#result-reevaluation-status')?.textContent).toContain('Provider rejected the key.');
      expect(button?.disabled).toBe(false);
      expect(button?.textContent).toContain('Try again');
    });

    it('still shows measured statistics when an evaluation with session metrics exists', () => {
      renderIeltsResultView(container, { ...failedEvalRecord, evaluation: mockTestRecord.evaluation }, noop);
      expect(container.querySelector('#result-objective-stats')).not.toBeNull();
      expect(container.querySelector('#stat-pauses')?.textContent?.trim()).toBe('1');
    });
  });

  it('renders offline evaluation with objective stats (WPM, pauses, fillers, word count, answer count) and no band score without AI evaluation', () => {
    const offlineRecord: IeltsTestRecord = {
      id: 'test_rec_offline',
      timestamp: 1773000000000,
      mode: 'part1',
      overallBand: null,
      evaluation: {
        overallBand: null,
        fluencyCoherenceBand: null,
        lexicalResourceBand: null,
        grammaticalRangeBand: null,
        pronunciationBand: null,
        pronunciationNotice: 'No acoustic band score without AI evaluation.',
        perCriterionComments: {
          fluency: 'Objective metrics captured.',
          lexical: 'Objective metrics captured.',
          grammar: 'Objective metrics captured.',
          pronunciation: 'Objective metrics captured.'
        },
        corrections: [],
        vocabularyUpgrades: [],
        modelAnswers: [],
        perAnswerFeedback: [],
        topPriorities: ['Practice regularly', 'Use connectives', 'Maintain pace'],
        sessionMetrics: {
          totalAnswers: 2,
          totalWords: 35,
          totalDurationSeconds: 20,
          overallWpm: 105,
          totalPauses: 4,
          totalLongPauses: 1,
          averagePauseDurationMs: 500,
          totalFillers: 2,
          topFillers: [{ word: 'um', count: 2 }],
          averageLexicalDiversity: 0.8,
          totalLinkers: 2,
          topLinkers: [],
          totalRepetitions: 0
        },
        answerMetrics: [],
        activeTier: {
          slotId: 'llm_evaluator',
          providerId: 'offline_rule_eval',
          providerName: 'Rule-Based Offline Evaluator',
          tier: 3,
          label: 'Basic offline',
          detailLabel: 'Basic offline',
          isFallback: false
        },
        confidenceLabel: 'no band score without AI evaluation',
        noScoreNotice: 'no band score without AI evaluation'
      },
      answers: [
        {
          questionId: 'q1',
          part: 'part1',
          questionText: 'Do you work or study?',
          transcript: 'I currently work as a graphic designer for a local advertising studio in town.',
          durationSec: 10,
          wpm: 105
        },
        {
          questionId: 'q2',
          part: 'part1',
          questionText: 'Do you enjoy it?',
          transcript: 'Yes, because it allows me to express my artistic creativity every single day.',
          durationSec: 10,
          wpm: 105
        }
      ]
    };

    renderIeltsResultView(container, offlineRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    // Overall band must be "—"
    expect(container.querySelector('#result-overall-band')?.textContent?.trim()).toBe('—');

    // Must be clearly labeled "no band score without AI evaluation"
    expect(container.innerHTML).toContain('An AI evaluator was not available for this attempt');

    // Must show objective stats: WPM, pauses, fillers, word count, answer count
    expect(container.querySelector('#stat-wpm')?.textContent?.trim()).toBe('105');
    expect(container.querySelector('#stat-pauses')?.textContent?.trim()).toBe('4');
    expect(container.querySelector('#stat-fillers')?.textContent?.trim()).toBe('2');
    expect(container.querySelector('#stat-words')?.textContent?.trim()).toBe('35');
    expect(container.querySelector('#stat-answers')?.textContent?.trim()).toBe('2');

    // The way to try again stays available, but no score is promised.
    expect(container.querySelector('#result-retry-eval-btn')).not.toBeNull();
    expect(container.querySelector('.irv-subtle')).toBeNull();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });

  it('renders short-answer notice when candidate gave very short answers and gives no score', () => {
    const shortRecord: IeltsTestRecord = {
      id: 'test_rec_short',
      timestamp: 1773000000000,
      mode: 'part1',
      overallBand: null,
      evaluation: {
        overallBand: null,
        pronunciationNotice: 'Answers were too short for evaluation.',
        perCriterionComments: { fluency: '', lexical: '', grammar: '', pronunciation: '' },
        corrections: [],
        vocabularyUpgrades: [],
        modelAnswers: [],
        perAnswerFeedback: [],
        topPriorities: ['Elaborate on answers', 'Speak longer', 'Give examples'],
        sessionMetrics: {
          totalAnswers: 1,
          totalWords: 3,
          totalDurationSeconds: 2,
          overallWpm: 45,
          totalPauses: 0,
          totalLongPauses: 0,
          averagePauseDurationMs: 0,
          totalFillers: 0,
          topFillers: [],
          averageLexicalDiversity: 1.0,
          totalLinkers: 0,
          topLinkers: [],
          totalRepetitions: 0
        },
        answerMetrics: [],
        activeTier: {
          slotId: 'llm_evaluator',
          providerId: 'offline_rule_eval',
          providerName: 'Rule-Based Offline Evaluator',
          tier: 3,
          label: 'Basic offline',
          detailLabel: 'Basic offline',
          isFallback: false
        },
        confidenceLabel: 'no band score without AI evaluation',
        noScoreNotice: 'Candidate gave very short answers (3 words total). Insufficient speech to evaluate; no scores produced.'
      },
      answers: [
        {
          questionId: 'q1',
          part: 'part1',
          questionText: 'Do you work or study?',
          transcript: 'I just study.',
          durationSec: 2,
          wpm: 45
        }
      ]
    };

    renderIeltsResultView(container, shortRecord, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    expect(container.querySelector('#result-overall-band')?.textContent?.trim()).toBe('—');
    expect(container.innerHTML).toContain('Candidate gave very short answers');
    expect(container.innerHTML).toContain('No band score this time');
    expect(container.querySelector('#result-short-answers-notice')).not.toBeNull();
  });

  it('renders "Not assessed" for pronunciation when pronunciationBand is null (A1-3)', () => {
    const recordWithoutPronConfidence: IeltsTestRecord = {
      ...mockTestRecord,
      id: 'test_rec_no_pron',
      overallBand: 7.5,
      evaluation: {
        ...mockTestRecord.evaluation!,
        overallBand: 7.5,
        pronunciationBand: null,
        pronunciationNotice: 'Not assessed (no acoustic confidence data returned by speech recognition)',
        perCriterionComments: {
          ...mockTestRecord.evaluation!.perCriterionComments!,
          pronunciation: 'Not assessed — speech recognition did not provide acoustic confidence scores.'
        }
      }
    };

    renderIeltsResultView(container, recordWithoutPronConfidence, { onRetake: vi.fn(), onBackToHistory: vi.fn() });

    expect(container.querySelector('#result-overall-band')?.textContent?.trim()).toBe('7.5');
    expect(container.querySelector('#result-pronunciation-band')?.textContent?.trim()).toBe('Not assessed');
    expect(container.querySelector('#result-pronunciation-desc')?.textContent).toContain(
      'Pronunciation scoring requires audio-capable evaluation; transcript-only review was used for this attempt.'
    );
  });

  describe('next focus', () => {
    it('shows the AI advice of the displayed evaluation, with the lowest criterion as context', () => {
      renderIeltsResultView(container, mockTestRecord, noop);
      expect(container.querySelector('#result-next-focus-advice')?.textContent).toBe('Complex compound structures');
      expect(container.querySelector('.irv-focus-meta')?.textContent).toContain('Grammatical Range & Accuracy (7.0)');
    });

    it.each([
      ['an empty list', []],
      ['an empty string', ['']],
      ['whitespace', ['   ']],
      ['a non-string value', [42]],
      ['the evaluator placeholder', ['Expand answers with relevant examples and explanations.']]
    ])('falls back to the lowest-criterion sentence for %s', (_name, priorities) => {
      const record: IeltsTestRecord = {
        ...mockTestRecord,
        evaluation: { ...mockTestRecord.evaluation!, topPriorities: priorities as unknown as [string, string, string] }
      };
      renderIeltsResultView(container, record, noop);
      expect(container.querySelector('#result-next-focus-advice')).toBeNull();
      const focus = container.querySelector('.irv-focus')?.textContent ?? '';
      expect(focus).toContain('Grammatical Range & Accuracy');
      expect(focus).toContain('This was the lowest of the three assessed criteria in this attempt (7.0).');
    });

    it('escapes advice text', () => {
      const record: IeltsTestRecord = {
        ...mockTestRecord,
        evaluation: { ...mockTestRecord.evaluation!, topPriorities: ['Avoid <b>bold</b> claims in Part 3', '', ''] }
      };
      renderIeltsResultView(container, record, noop);
      expect(container.querySelector('#result-next-focus-advice b')).toBeNull();
      expect(container.querySelector('#result-next-focus-advice')?.textContent).toContain('<b>bold</b>');
    });
  });

  describe('transcripts', () => {
    const answers: IeltsTestRecord['answers'] = [
      { questionId: 'a', part: 'part1', questionText: 'Do you work or study?', transcript: 'I work.', durationSec: 18, wpm: 125 },
      { questionId: 'b', part: 'part1', questionText: 'Do you like your job?', transcript: 'Yes I do.', durationSec: 75 },
      { questionId: 'c', part: 'part2', questionText: 'Describe a place you visited.', transcript: '[Question skipped by candidate]', durationSec: 0, wasSkipped: true },
      { questionId: 'd', part: 'part3', questionText: 'Why do people travel?', transcript: 'To relax.', durationSec: 0 }
    ];
    const record: IeltsTestRecord = {
      ...mockTestRecord,
      answers,
      evaluation: {
        ...mockTestRecord.evaluation!,
        answerMetrics: [metric(100), metric(110), metric(0), metric(0)],
        modelAnswers: [{ question: 'Do you like your job', band7ModelAnswer: 'I genuinely enjoy my job.' }]
      }
    };

    it('labels each answer by part and number, like the design', () => {
      renderIeltsResultView(container, record, noop);
      const labels = Array.from(container.querySelectorAll('.irv-transcript .irv-tile-label')).map(node => node.textContent);
      expect(labels).toEqual([
        'Part 1 · Q1: Do you work or study?',
        'Part 1 · Q2: Do you like your job?',
        'Part 2 · Cue Card: Describe a place you visited.',
        'Part 3 · Q1: Why do people travel?'
      ]);
    });

    it('shows per-answer duration and WPM only where available', () => {
      renderIeltsResultView(container, record, noop);
      const meta = Array.from(container.querySelectorAll('.irv-transcript')).map(node => node.querySelector('.irv-answer-meta')?.textContent ?? null);
      // own WPM; duration plus WPM from the matching metrics; skipped; nothing available
      expect(meta).toEqual(['18s · 125 WPM', '1m 15s · 110 WPM', null, null]);
    });

    it('does not borrow per-answer metrics that do not line up with the answers', () => {
      const misaligned: IeltsTestRecord = { ...record, evaluation: { ...record.evaluation!, answerMetrics: [metric(100), metric(110), metric(90)] } };
      renderIeltsResultView(container, misaligned, noop);
      expect(container.querySelectorAll('.irv-transcript')[1].querySelector('.irv-answer-meta')?.textContent).toBe('1m 15s');
    });

    it('marks skipped questions as skipped, distinct from an answer with no speech', () => {
      const withEmpty: IeltsTestRecord = { ...record, answers: [...answers.slice(0, 3), { ...answers[3], transcript: '' }] };
      renderIeltsResultView(container, withEmpty, noop);
      const tiles = container.querySelectorAll('.irv-transcript');
      expect(tiles[2].classList.contains('is-skipped')).toBe(true);
      expect(tiles[2].textContent).toContain('Skipped');
      expect(tiles[2].textContent).not.toContain('No speech detected');
      expect(tiles[3].classList.contains('is-skipped')).toBe(false);
      expect(tiles[3].textContent).toContain('(No speech detected)');
    });

    it('adds the part label to a model answer whose question matches an answer, and leaves others plain', () => {
      renderIeltsResultView(container, record, noop);
      const model = container.querySelector('.irv-card[aria-labelledby="irv-model-title"] .irv-tile-label')?.textContent;
      expect(model).toBe('Part 1 · Q2: Do you like your job');

      const unmatched: IeltsTestRecord = { ...record, evaluation: { ...record.evaluation!, modelAnswers: [{ question: 'Unrelated question', band7ModelAnswer: 'Text.' }] } };
      renderIeltsResultView(container, unmatched, noop);
      expect(container.querySelector('.irv-card[aria-labelledby="irv-model-title"] .irv-tile-label')?.textContent).toBe('Unrelated question');
    });
  });

  describe('evaluation history', () => {
    const entry = (id: string, providerName: string, detailLabel: string, band: number, priority: string, evaluatedAt: number, isFallback = false): IeltsEvaluationHistoryEntry => ({
      id,
      evaluatedAt,
      mode: 'api',
      providerChoice: 'auto',
      providerName,
      result: {
        ...mockTestRecord.evaluation!,
        overallBand: band,
        topPriorities: [priority, 'Second priority text', 'Third priority text'],
        activeTier: { ...mockTestRecord.evaluation!.activeTier, providerName, detailLabel, isFallback }
      }
    });
    const first = entry('h1', 'Gemini 2.5 Flash', 'Online AI (API 1 · Gemini 2.5 Flash)', 6.5, 'Use more precise collocations in Part 3.', Date.now() - 60_000);
    const second = entry('h2', 'GPT-4o mini', 'Online AI (API 2 · GPT-4o mini)', 7, 'Link ideas with fewer simple connectors.', Date.now() - 2 * 86_400_000, true);
    const withHistory: IeltsTestRecord = { ...mockTestRecord, evaluationHistory: [first, second] };

    it('lists previous evaluations with provider, API slot, band and time inside the Re-evaluate card', () => {
      renderIeltsResultView(container, withHistory, noop);
      const rows = container.querySelectorAll('#result-reevaluate .result-view-evaluation-btn');
      expect(rows).toHaveLength(2);
      expect(rows[0].querySelector('.irv-history-name')?.textContent).toBe('Gemini 2.5 Flash (API 1)');
      expect(rows[0].querySelector('.irv-history-meta')?.textContent).toContain('Band 6.5');
      expect(rows[0].querySelector('.irv-history-meta')?.textContent).toContain(formatEvaluationTime(first.evaluatedAt));
      expect(rows[1].querySelector('.irv-history-name')?.textContent).toBe('GPT-4o mini (API 2)');
      expect(container.querySelector('.irv-history-title')?.textContent).toBe('Evaluation history');
    });

    it('reopens an earlier evaluation with its own score and its own advice', () => {
      renderIeltsResultView(container, withHistory, noop);
      container.querySelectorAll<HTMLButtonElement>('.result-view-evaluation-btn')[0].click();
      expect(container.querySelector('#result-overall-band')?.textContent?.trim()).toBe('6.5');
      expect(container.querySelector('#result-next-focus-advice')?.textContent).toBe('Use more precise collocations in Part 3.');
      // The saved history stays available, so another evaluation can be reopened.
      expect(container.querySelectorAll('.result-view-evaluation-btn')).toHaveLength(2);
      container.querySelectorAll<HTMLButtonElement>('.result-view-evaluation-btn')[1].click();
      expect(container.querySelector('#result-overall-band')?.textContent?.trim()).toBe('7.0');
      expect(container.querySelector('#result-next-focus-advice')?.textContent).toBe('Link ideas with fewer simple connectors.');
    });

    it('shows no history block when there is none', () => {
      renderIeltsResultView(container, mockTestRecord, noop);
      expect(container.querySelector('#result-evaluation-history')).toBeNull();
    });
  });

  describe('backup evaluator note and progress comparison', () => {
    it('explains when the backup evaluator was used', () => {
      const record: IeltsTestRecord = {
        ...mockTestRecord,
        evaluation: { ...mockTestRecord.evaluation!, fallbackReason: 'API 1 returned HTTP 429.' }
      };
      renderIeltsResultView(container, record, noop);
      expect(container.querySelector('#ielts-fallback-reason')?.textContent).toContain('Backup evaluator');
      expect(container.querySelector('#ielts-fallback-reason')?.textContent).toContain('API 1 returned HTTP 429.');
      renderIeltsResultView(container, mockTestRecord, noop);
      expect(container.querySelector('#ielts-fallback-reason')).toBeNull();
    });

    it('keeps the progress comparison, without a permanently empty pronunciation row', () => {
      const record: IeltsTestRecord = {
        ...mockTestRecord,
        comparison: {
          summary: 'Fluency improved since your last attempt.',
          overallBandPrevious: 7, overallBandCurrent: 7.5, overallBandChange: 0.5,
          criteria: {
            fluencyCoherence: { previous: 7, current: 7.5, change: 0.5, analysis: 'Fewer hesitations.' },
            lexicalResource: { previous: 8, current: 8, change: 0, analysis: 'Stable.' },
            grammar: { previous: 7.5, current: 7, change: -0.5, analysis: 'More slips.' },
            pronunciation: { previous: null, current: null, change: null, analysis: 'Not assessed.' }
          },
          answerComparisons: [{ question: 'Q?', previousAnswer: 'Old', currentAnswer: 'New', analysis: 'Longer.' }],
          strengths: ['Better pacing'],
          priorities: ['Tenses']
        }
      };
      renderIeltsResultView(container, record, noop);
      const card = container.querySelector('#result-comparison');
      expect(card?.textContent).toContain('Progress compared with your previous attempt');
      expect(card?.textContent).toContain('Fluency improved since your last attempt.');
      expect(card?.textContent).toContain('7 → 7.5');
      expect(card?.querySelectorAll('.irv-compare-grid .irv-tile')).toHaveLength(3);
      expect(card?.textContent).toContain('Changes in actual answers (1)');
      expect(card?.textContent).toContain('Better pacing');
      expect(card?.textContent).toContain('Tenses');
    });

    it('keeps the comparison-unavailable notice', () => {
      renderIeltsResultView(container, { ...mockTestRecord, comparisonError: 'No earlier attempt found.' }, noop);
      expect(container.querySelector('#result-comparison')?.textContent).toContain('Attempt comparison unavailable');
      expect(container.querySelector('#result-comparison')?.textContent).toContain('No earlier attempt found.');
    });
  });
});
