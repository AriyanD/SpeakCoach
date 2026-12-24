import type { IeltsTestRecord } from '../storage/ieltsHistoryStore';
import { recordLastIeltsEvaluation } from '../services/ieltsTelemetry';
import { retryIeltsEvaluation } from '../services/ieltsLlmEvaluator';
import { getSlotAccountReadiness } from '../services/apiFallback';
import {
  RING_SEGMENTS,
  buildAnswerLabels,
  buildAnswerMetaText,
  buildExportText,
  escapeHtml,
  findAnswerLabelForQuestion,
  formatEvaluationTime,
  getAiNextFocus,
  getEvaluationSourceLabel,
  getModeTitle,
  getRingSegmentFills,
  isSkippedAnswer
} from './ieltsResultHelpers';
import { buildIeltsRecordingWav, countRecordedAnswers, saveIeltsRecording } from '../services/ieltsSessionAudio';

export interface IeltsResultViewCallbacks {
  /** Opens the IELTS question library so the learner can start another test ("Return to menu"). */
  onRetake: () => void;
  onBackToHistory: () => void;
  /**
   * @deprecated Ignored. "Return to menu" now opens the IELTS question library
   * through `onRetake`; Shadowing stays reachable from the bottom navigation.
   */
  onReturnToMenu?: () => void;
  onRetryEvaluation?: (record: IeltsTestRecord) => Promise<void> | void;
}

type ReevaluationSource = 'auto' | 'primary' | 'secondary';
type IconName = 'info' | 'warning' | 'refresh' | 'copy' | 'check' | 'arrow' | 'help' | 'chevron';

const ICON_PATHS: Record<IconName, string> = {
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  warning: '<path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 9.5v4.5M12 17h.01"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.2 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 11.8-3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  check: '<path d="m5 12.5 5 5L19 7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.2 1-1.2 1.8M12 17h.01"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>'
};

function svgIcon(name: IconName, extraClass = ''): string {
  return `<svg class="irv-icon${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name]}</svg>`;
}

/* Band ring: nine segments, one per band, matching the Stitch geometry. */
const RING_RADIUS = 56;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_STEP = RING_CIRCUMFERENCE / RING_SEGMENTS;
const RING_SEGMENT_LENGTH = 30;

function ringSegment(index: number, length: number, className: string): string {
  return `<circle class="${className}" cx="70" cy="70" r="${RING_RADIUS}" stroke-dasharray="${length.toFixed(2)} ${(RING_CIRCUMFERENCE - length).toFixed(2)}" stroke-dashoffset="${(-index * RING_STEP).toFixed(2)}"></circle>`;
}

function bandRingHtml(value: number | null): string {
  const fills = getRingSegmentFills(value);
  const track = fills.map((_, index) => ringSegment(index, RING_SEGMENT_LENGTH, 'irv-ring-track')).join('');
  const progress = fills
    .map((fill, index) => fill > 0 ? ringSegment(index, RING_SEGMENT_LENGTH * fill, 'irv-ring-fill') : '')
    .join('');
  const label = value === null
    ? 'No valid three-criterion practice estimate was produced'
    : `Overall practice band ${value.toFixed(1)} out of 9.0, based on three criteria`;
  return `
    <div class="irv-ring" role="img" aria-label="${label}">
      <svg viewBox="0 0 140 140" aria-hidden="true" focusable="false">
        <g transform="rotate(-90 70 70)" fill="none" stroke-width="10" stroke-linecap="round">${track}${progress}</g>
      </svg>
      <div class="irv-ring-center">
        <span class="irv-band-number" id="result-overall-band">${value === null ? '—' : value.toFixed(1)}</span>
        ${value === null ? '' : '<span class="irv-band-max">of 9.0</span>'}
      </div>
    </div>
  `;
}

async function copyTextToClipboard(text: string, host: HTMLElement): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection-based fallback below.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
  host.appendChild(area);
  area.focus();
  area.select();
  let copied = false;
  try {
    copied = typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

const toSource = (value: string | undefined): ReevaluationSource =>
  value === 'primary' || value === 'secondary' ? value : 'auto';

export function renderIeltsResultView(
  container: HTMLElement,
  record: IeltsTestRecord,
  callbacks: IeltsResultViewCallbacks
): void {
  // Record telemetry for Diagnostics view
  recordLastIeltsEvaluation(record).catch(() => {});

  const modeTitle = getModeTitle(record.mode);
  const dateStr = new Date(record.timestamp).toLocaleString();
  const evalRes = record.evaluation;
  const answerLabels = buildAnswerLabels(record.answers);
  const exportText = buildExportText(record, modeTitle, dateStr);
  const alignedAnswerMetrics =
    evalRes?.answerMetrics && evalRes.answerMetrics.length === record.answers.length ? evalRes.answerMetrics : undefined;

  /* ---------------- Progress comparison ---------------- */
  const comparison = record.comparison;
  const comparisonHasLegacyPronunciation = Boolean(comparison && (
    typeof comparison.criteria.pronunciation.previous === 'number' ||
    typeof comparison.criteria.pronunciation.current === 'number'
  ));
  const changeClass = (change: number): string => change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral';
  const changeText = (change: number): string => `${change > 0 ? '+' : ''}${change.toFixed(1)}`;
  const comparisonHtml = comparison ? `
    <section class="irv-card" id="result-comparison" aria-labelledby="irv-comparison-title">
      <h2 class="irv-title irv-title-rule" id="irv-comparison-title">Progress compared with your previous attempt</h2>
      <p class="irv-body">${escapeHtml(comparison.summary)}</p>
      ${comparisonHasLegacyPronunciation
        ? '<p class="status-box info irv-status">Score comparison is hidden because an older attempt included an unvalidated pronunciation estimate. Re-evaluate both attempts for comparable three-criterion practice estimates.</p>'
        : `<p class="irv-body"><strong>3-criterion practice estimate:</strong> ${comparison.overallBandPrevious ?? '—'} → ${comparison.overallBandCurrent ?? '—'}${comparison.overallBandChange === null ? '' : ` <span class="irv-change ${changeClass(comparison.overallBandChange)}">(${changeText(comparison.overallBandChange)})</span>`}</p>`}
      <div class="irv-compare-grid">
        ${([
          ['Fluency & Coherence', comparison.criteria.fluencyCoherence],
          ['Lexical Resource', comparison.criteria.lexicalResource],
          ['Grammatical Range & Accuracy', comparison.criteria.grammar]
        ] as Array<[string, { previous: number | null; current: number | null; change: number | null; analysis: string }]>)
          .map(([label, item]) => `
            <div class="irv-tile">
              <span class="irv-tile-label">${label}</span>
              <span class="irv-compare-values">${item.previous ?? '—'} → ${item.current ?? '—'}${item.change === null ? '' : `<span class="irv-change ${changeClass(item.change)}">${changeText(item.change)}</span>`}</span>
              <p class="irv-note">${escapeHtml(item.analysis)}</p>
            </div>
          `).join('')}
      </div>
      ${comparison.answerComparisons.length ? `
        <details class="irv-details" open>
          <summary>Changes in actual answers (${comparison.answerComparisons.length})</summary>
          <div class="irv-stack">
            ${comparison.answerComparisons.map(item => `
              <div class="irv-tile">
                <strong class="irv-body">${escapeHtml(item.question)}</strong>
                <p class="irv-note">Previous: ${escapeHtml(item.previousAnswer)}</p>
                <p class="irv-note">Current: ${escapeHtml(item.currentAnswer)}</p>
                <p class="irv-note">${escapeHtml(item.analysis)}</p>
              </div>
            `).join('')}
          </div>
        </details>
      ` : ''}
      ${comparison.strengths.length ? `<p class="irv-body"><strong>Improvements:</strong> ${comparison.strengths.map(escapeHtml).join(' · ')}</p>` : ''}
      ${comparison.priorities.length ? `<p class="irv-body"><strong>Next priorities:</strong> ${comparison.priorities.map(escapeHtml).join(' · ')}</p>` : ''}
    </section>
  ` : record.comparisonError ? `
    <section class="irv-card" id="result-comparison">
      <h2 class="irv-title">Attempt comparison unavailable</h2>
      <p class="irv-note">${escapeHtml(record.comparisonError)} Your new test result is saved normally.</p>
    </section>
  ` : '';

  /* ---------------- Transcripts ---------------- */
  const transcriptsHtml = record.answers.length > 0 ? `
    <section class="irv-card" id="result-transcripts" aria-labelledby="irv-transcripts-title">
      <div class="irv-card-head">
        <h2 class="irv-title" id="irv-transcripts-title">Saved answer transcripts</h2>
        <button type="button" class="btn btn-secondary irv-copy-btn" id="ielts-copy-export-btn" aria-describedby="ielts-copy-export-status">
          <span class="irv-copy-icon" id="ielts-copy-export-icon">${svgIcon('copy', 'irv-icon-sm')}</span>
          <span id="ielts-copy-export-label">Copy all</span>
        </button>
      </div>
      <p class="irv-chatbot-tip">You may not have set up, or have access to, a suitable API. Copying all your answers into a common chatbot such as ChatGPT or Claude can give you a better evaluation: copy the answers and ask the chatbot to evaluate them.</p>
      <p class="irv-copy-status" id="ielts-copy-export-status" role="status" aria-live="polite"></p>
      <div class="irv-stack">
        ${record.answers.map((answer, index) => {
          const skipped = isSkippedAnswer(answer);
          const meta = skipped ? '' : buildAnswerMetaText(answer, alignedAnswerMetrics?.[index]);
          return `
            <div class="irv-tile irv-transcript${skipped ? ' is-skipped' : ''}">
              <span class="irv-tile-label">${answerLabels[index]}: ${escapeHtml(answer.questionText)}</span>
              <p class="irv-quote">${skipped
                ? 'Skipped — no speech was recorded for this question.'
                : `“${escapeHtml(answer.transcript || '(No speech detected)')}”`}</p>
              ${meta ? `<p class="irv-answer-meta">${escapeHtml(meta)}</p>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </section>
  ` : '';

  const audioHtml = record.answers.length > 0 ? `
    <section class="irv-card" id="result-recordings" aria-labelledby="irv-recordings-title">
      <h2 class="irv-title" id="irv-recordings-title">Recorded answers</h2>
      <p class="irv-audio-note">The recorded audio of your last 5 tests is saved on this device and stays after you close the app. When a 6th test is saved, the oldest recording is deleted. Download any file you want to keep longer.</p>
      <p class="irv-chatbot-tip">You may not have set up, or have access to, a suitable API. A common chatbot such as ChatGPT or Claude may give you a better evaluation. Some chatbots can assess an audio file more accurately, so you can upload this audio file instead of copying the text.</p>
      <button type="button" class="btn btn-primary irv-wide" id="ielts-download-audio-btn" disabled>Download full audio file</button>
      <p class="irv-copy-status" id="ielts-download-audio-status" role="status"></p>
    </section>
  ` : '';

  const attachAudioHandler = (): void => {
    const button = container.querySelector<HTMLButtonElement>('#ielts-download-audio-btn');
    const status = container.querySelector<HTMLElement>('#ielts-download-audio-status');
    if (button) void countRecordedAnswers(record.answers).then(recorded => {
      button.disabled = recorded === 0;
      if (status) status.textContent = recorded === 0
        ? 'No audio is available for this test. Audio is saved for the last 5 tests, and only when online speech-to-text is used.'
        : recorded < record.answers.length ? 'Some answers have no recorded audio and will be left out.' : '';
    });
    button?.addEventListener('click', async () => {
      button.disabled = true;
      if (status) status.textContent = 'Preparing the audio file…';
      try {
        const wav = await buildIeltsRecordingWav(record.answers);
        await saveIeltsRecording(wav, `speakcoach-ielts-${new Date(record.timestamp).toISOString().slice(0, 10)}.wav`);
        if (status) status.textContent = 'Audio file saved.';
      } catch (error) {
        console.warn('[SpeakCoach] Could not save the IELTS recording.', error);
        if (status) status.textContent = 'The audio file was not saved. Please try again.';
      } finally {
        button.disabled = false;
      }
    });
  };

  const attachCopyHandler = (): void => {
    const button = container.querySelector<HTMLButtonElement>('#ielts-copy-export-btn');
    const label = container.querySelector<HTMLElement>('#ielts-copy-export-label');
    const iconSlot = container.querySelector<HTMLElement>('#ielts-copy-export-icon');
    const status = container.querySelector<HTMLElement>('#ielts-copy-export-status');
    if (!button) return;
    let resetTimer: number | undefined;
    button.addEventListener('click', async () => {
      const copied = await copyTextToClipboard(exportText, container);
      if (label) label.textContent = copied ? 'Copied' : 'Copy failed';
      if (iconSlot) iconSlot.innerHTML = svgIcon(copied ? 'check' : 'copy', 'irv-icon-sm');
      if (status) {
        status.textContent = copied
          ? 'Copied all questions and answers.'
          : 'Could not copy automatically. Select the transcripts above and copy them manually.';
      }
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (label) label.textContent = 'Copy all';
        if (iconSlot) iconSlot.innerHTML = svgIcon('copy', 'irv-icon-sm');
        if (status && copied) status.textContent = '';
      }, copied ? 1800 : 3500);
    });
  };

  /* ---------------- Re-evaluation ---------------- */
  const sourceControlHtml = `
    <div class="irv-source" id="result-api-choice" role="radiogroup" aria-label="Re-evaluation source">
      <button type="button" role="radio" aria-checked="true" tabindex="0" class="irv-source-btn is-active" data-source="auto">Automatic</button>
      <button type="button" role="radio" aria-checked="false" tabindex="-1" class="irv-source-btn" data-source="primary">API 1 only</button>
      <button type="button" role="radio" aria-checked="false" tabindex="-1" class="irv-source-btn" data-source="secondary">API 2 only</button>
    </div>
    <p class="irv-source-hint" id="result-source-hint" hidden></p>
  `;

  const evaluationHistoryHtml = record.evaluationHistory?.length ? `
    <div class="irv-history" id="result-evaluation-history">
      <h3 class="irv-history-title">Evaluation history</h3>
      ${record.evaluationHistory.map((entry, index) => {
        const source = getEvaluationSourceLabel(entry);
        const band = typeof entry.result.overallBand === 'number' ? `Band ${entry.result.overallBand.toFixed(1)}` : 'No band score';
        const time = formatEvaluationTime(entry.evaluatedAt);
        return `
          <button type="button" class="irv-history-row result-view-evaluation-btn" data-index="${index}" aria-label="View evaluation: ${escapeHtml(source)}, ${band}, ${escapeHtml(time)}">
            <span class="irv-history-name">${escapeHtml(source)}</span>
            <span class="irv-history-meta">${band}<br>${escapeHtml(time)}</span>
          </button>
        `;
      }).join('')}
    </div>
  ` : '';

  const helpHtml = `
    <details class="irv-help">
      <summary>${svgIcon('help', 'irv-icon-sm')}<span>When should you re-evaluate?</span>${svgIcon('chevron', 'irv-icon-sm irv-chevron')}</summary>
      <div class="irv-help-body">
        <p>The first API evaluation runs automatically after the test. You normally do not need to run it again.</p>
        <p>If the API connection fails, your answers remain saved in History. Re-evaluate after restoring the connection. Choose API 1 or API 2 separately only when comparing models; Automatic tries API 1 and falls back to API 2.</p>
      </div>
    </details>
  `;

  const statusHtml = '<div class="status-box info irv-status" id="result-reevaluation-status" role="status" aria-live="polite" hidden></div>';

  const reevaluateCardHtml = (hasExistingScore: boolean): string => `
    <section class="irv-card" id="result-reevaluate" aria-labelledby="irv-reevaluate-title">
      <div class="irv-stack">
        <h2 class="irv-title" id="irv-reevaluate-title">Re-evaluate</h2>
        ${hasExistingScore ? '<p class="irv-subtle">A failed re-evaluation never overwrites your existing score.</p>' : ''}
      </div>
      ${sourceControlHtml}
      <button type="button" class="btn btn-primary irv-wide" id="result-retry-eval-btn">Re-evaluate</button>
      ${statusHtml}
      ${evaluationHistoryHtml}
      ${helpHtml}
    </section>
  `;

  const attachReevaluationHandlers = (): void => {
    const choiceButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('#result-api-choice [data-source]'));
    const hint = container.querySelector<HTMLElement>('#result-source-hint');
    const apiButton = container.querySelector<HTMLButtonElement>('#result-retry-eval-btn');
    const status = container.querySelector<HTMLElement>('#result-reevaluation-status');
    let selected: ReevaluationSource = 'auto';
    let running = false;

    const syncChoice = (): void => {
      for (const button of choiceButtons) {
        const active = toSource(button.dataset.source) === selected;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-checked', String(active));
        button.tabIndex = active ? 0 : -1;
      }
    };
    choiceButtons.forEach((button, index) => {
      button.addEventListener('click', () => {
        if (button.disabled || running) return;
        selected = toSource(button.dataset.source);
        syncChoice();
      });
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        const step = event.key === 'ArrowRight' ? 1 : -1;
        for (let offset = 1; offset <= choiceButtons.length; offset += 1) {
          const next = choiceButtons[(index + step * offset + choiceButtons.length * offset) % choiceButtons.length];
          if (!next.disabled) {
            event.preventDefault();
            next.click();
            next.focus();
            return;
          }
        }
      });
    });
    syncChoice();

    const updateChoices = async (): Promise<void> => {
      const notes: string[] = [];
      for (const account of ['primary', 'secondary'] as const) {
        const button = choiceButtons.find((item) => item.dataset.source === account);
        if (!button) continue;
        const readiness = await getSlotAccountReadiness('llm_evaluator', account);
        button.disabled = !readiness.usable;
        button.title = readiness.usable ? '' : readiness.reason;
        if (!readiness.usable) notes.push(`${account === 'primary' ? 'API 1' : 'API 2'}: ${readiness.reason}`);
      }
      if (hint) {
        hint.hidden = notes.length === 0;
        hint.textContent = notes.length ? `${notes.join('\n')}\nTest the connection in Settings to enable it.` : '';
      }
    };
    void updateChoices();

    const setStatus = (element: HTMLElement | null, kind: 'info' | 'pass' | 'fail', message: string): void => {
      if (!element) return;
      element.hidden = false;
      element.className = `status-box ${kind} irv-status`;
      element.textContent = message;
    };

    const run = async (providerChoice: ReevaluationSource, button: HTMLButtonElement | null): Promise<void> => {
      if (!button || running) return;
      running = true;
      button.disabled = true;
      const originalHtml = button.innerHTML;
      button.textContent = 'Re-evaluating…';
      setStatus(status, 'info', 'Re-evaluation in progress…');
      try {
        if (providerChoice === 'auto' && callbacks.onRetryEvaluation) {
          await callbacks.onRetryEvaluation(record);
          setStatus(status, 'pass', 'Re-evaluation completed.');
          return;
        }
        const updated = await retryIeltsEvaluation(record, undefined, { providerChoice });
        renderIeltsResultView(container, updated, callbacks);
        setStatus(
          container.querySelector<HTMLElement>('#result-reevaluation-status'),
          'pass',
          `Re-evaluated successfully with ${providerChoice === 'secondary' ? 'API 2' : providerChoice === 'primary' ? 'API 1' : (updated.evaluation?.activeTier?.detailLabel || 'the selected provider')}.`
        );
      } catch (error) {
        button.disabled = false;
        button.innerHTML = originalHtml;
        setStatus(status, 'fail', error instanceof Error ? error.message : String(error));
      } finally {
        running = false;
      }
    };

    apiButton?.addEventListener('click', async () => {
      await run(selected, apiButton);
    });

    container.querySelectorAll<HTMLButtonElement>('.result-view-evaluation-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.index);
        const entry = record.evaluationHistory?.[index];
        if (!entry) return;
        renderIeltsResultView(container, {
          ...record,
          evaluation: entry.result,
          overallBand: entry.result.overallBand,
          evaluationError: null
        }, callbacks);
      });
    });
  };

  /* ---------------- Evaluation flags (unchanged logic) ---------------- */
  const hasLegacyPronunciationScore = typeof evalRes?.pronunciationBand === 'number';
  const hasLegacyOfflineBand = Boolean(typeof record.overallBand === 'number' && (!evalRes?.activeTier || evalRes.activeTier.tier >= 3));
  const hasUnverifiedLegacyScore = hasLegacyPronunciationScore || hasLegacyOfflineBand;

  /* ---------------- Criteria ---------------- */
  const criterionItems = evalRes ? [
    { key: 'fluency', label: 'Fluency & Coherence', score: evalRes.fluencyCoherenceBand, comment: evalRes.perCriterionComments?.fluency || '' },
    { key: 'lexical', label: 'Lexical Resource', score: evalRes.lexicalResourceBand, comment: evalRes.perCriterionComments?.lexical || '' },
    { key: 'grammar', label: 'Grammatical Range & Accuracy', score: evalRes.grammaticalRangeBand, comment: evalRes.perCriterionComments?.grammar || '' },
    { key: 'pronunciation', label: 'Pronunciation', score: null, comment: 'Pronunciation scoring requires audio-capable evaluation; transcript-only review was used for this attempt.' }
  ] : [];

  const scoredCriteria = criterionItems.filter(
    (item) => typeof item.score === 'number' && Number.isFinite(item.score)
  ) as Array<{ key: string; label: string; score: number; comment: string }>;
  const lowestCriterion = scoredCriteria.length
    ? scoredCriteria.reduce((lowest, current) => current.score < lowest.score ? current : lowest)
    : null;

  const criteriaHtml = criterionItems.length ? `
    <section class="irv-criteria" aria-labelledby="irv-criteria-title">
      <h2 class="irv-title irv-title-rule" id="irv-criteria-title">Feedback by criterion</h2>
      ${criterionItems.map((item) => {
        const score = typeof item.score === 'number' && Number.isFinite(item.score) ? item.score : null;
        const progress = score === null ? 0 : Math.max(0, Math.min(9, score)) / 9 * 100;
        const isPronunciation = item.key === 'pronunciation';
        const scoreText = score === null ? (isPronunciation ? 'Not assessed' : '—') : score.toFixed(1);
        return `
          <article class="irv-criterion" data-criterion="${item.key}"${isPronunciation ? ' id="result-pronunciation-card"' : ''}>
            <div class="irv-criterion-head">
              <span class="irv-criterion-name">${item.label}${isPronunciation ? svgIcon('info', 'irv-icon-sm') : ''}</span>
              <strong class="irv-criterion-score${score === null ? ' is-muted' : ''}"${isPronunciation ? ' id="result-pronunciation-band"' : ''}>${scoreText}</strong>
            </div>
            <div class="irv-track" aria-hidden="true"><span style="width:${progress.toFixed(1)}%"></span></div>
            ${item.comment ? `<p class="irv-criterion-comment"${isPronunciation ? ' id="result-pronunciation-desc"' : ''}>${escapeHtml(item.comment)}</p>` : ''}
          </article>
        `;
      }).join('')}
    </section>
  ` : '';

  /* ---------------- Next focus: AI advice first, lowest-criterion sentence as fallback ---------------- */
  const aiNextFocus = getAiNextFocus(evalRes);
  const nextFocusHtml = aiNextFocus || lowestCriterion ? `
    <section class="irv-card irv-focus" id="result-next-focus" aria-labelledby="irv-focus-title">
      <h2 class="irv-title" id="irv-focus-title">A useful next focus</h2>
      ${aiNextFocus ? `
        <p class="irv-focus-advice" id="result-next-focus-advice">${escapeHtml(aiNextFocus)}</p>
        ${lowestCriterion ? `<p class="irv-focus-meta">Lowest-scored criterion this attempt: ${lowestCriterion.label} (${lowestCriterion.score.toFixed(1)})</p>` : ''}
      ` : lowestCriterion ? `
        <p class="irv-focus-criterion">${lowestCriterion.label}</p>
        <p class="irv-focus-advice">This was the lowest of the three assessed criteria in this attempt (${lowestCriterion.score.toFixed(1)}).</p>
      ` : ''}
    </section>
  ` : '';

  /* ---------------- Objective statistics ---------------- */
  const stats = evalRes?.sessionMetrics;
  const wordCount =
    stats?.totalWords ??
    record.answers.reduce(
      (sum, a) => sum + (a.transcript ? a.transcript.trim().split(/\s+/).filter(Boolean).length : 0),
      0
    );
  const wpm =
    stats?.overallWpm ??
    (record.answers.length > 0
      ? Math.round(record.answers.reduce((sum, a) => sum + (a.wpm || 0), 0) / record.answers.length)
      : 0);
  const pauses = stats ? String(stats.totalPauses) : '—';
  const fillers = stats ? String(stats.totalFillers) : '—';

  const objectiveStatsHtml = `
    <section class="irv-card" id="result-objective-stats" aria-labelledby="irv-stats-title">
      <h2 class="irv-title irv-title-rule" id="irv-stats-title">Speech Statistics</h2>
      <div class="irv-stats">
        <div class="irv-stat"><span class="irv-stat-label">WPM</span><span class="irv-stat-value" id="stat-wpm">${wpm}</span></div>
        <div class="irv-stat"><span class="irv-stat-label">Pauses</span><span class="irv-stat-value" id="stat-pauses">${pauses}</span></div>
        <div class="irv-stat"><span class="irv-stat-label">Fillers</span><span class="irv-stat-value" id="stat-fillers">${fillers}</span></div>
        <div class="irv-stat"><span class="irv-stat-label">Word Count</span><span class="irv-stat-value" id="stat-words">${wordCount}</span></div>
        <div class="irv-stat"><span class="irv-stat-label">Answer Count</span><span class="irv-stat-value" id="stat-answers">${record.answers.length}</span></div>
      </div>
    </section>
  `;

  /* ---------------- Corrections, vocabulary, model answers ---------------- */
  const correctionsHtml = evalRes?.corrections && evalRes.corrections.length > 0 ? `
    <section class="irv-card" aria-labelledby="irv-corrections-title">
      <h2 class="irv-title irv-title-rule" id="irv-corrections-title">Corrections</h2>
      <div class="irv-stack">
        ${evalRes.corrections.map((c) => `
          <div class="irv-tile">
            <p class="irv-wrong"><span class="irv-sr-only">Original: </span>${escapeHtml(c.original)}</p>
            <p class="irv-right"><span class="irv-sr-only">Corrected: </span>${escapeHtml(c.corrected)}</p>
            ${c.explanation ? `<p class="irv-note">${escapeHtml(c.explanation)}</p>` : ''}
          </div>
        `).join('')}
      </div>
    </section>
  ` : '';

  const vocabHtml = evalRes?.vocabularyUpgrades && evalRes.vocabularyUpgrades.length > 0 ? `
    <section class="irv-card" aria-labelledby="irv-vocab-title">
      <h2 class="irv-title irv-title-rule" id="irv-vocab-title">Vocabulary upgrades</h2>
      <div class="irv-stack">
        ${evalRes.vocabularyUpgrades.map((v) => `
          <div class="irv-vocab-item">
            <div class="irv-vocab-row">
              <span class="irv-chip">${escapeHtml(v.original)}</span>
              ${svgIcon('arrow', 'irv-icon-sm')}
              <span class="irv-chip irv-chip-accent">${escapeHtml(v.upgraded)}</span>
            </div>
            ${v.context ? `<p class="irv-note">${escapeHtml(v.context)}</p>` : ''}
          </div>
        `).join('')}
      </div>
    </section>
  ` : '';

  const modelAnswersHtml = evalRes?.modelAnswers && evalRes.modelAnswers.length > 0 ? `
    <section class="irv-card" aria-labelledby="irv-model-title">
      <h2 class="irv-title irv-title-rule" id="irv-model-title">Band 7–9 Model Answers</h2>
      <div class="irv-stack">
        ${evalRes.modelAnswers.map((m) => {
          const label = findAnswerLabelForQuestion(m.question, record.answers, answerLabels);
          return `
            <div class="irv-tile">
              <span class="irv-tile-label">${label ? `${label}: ` : ''}${escapeHtml(m.question)}</span>
              <p class="irv-quote">“${escapeHtml(m.band7ModelAnswer)}”</p>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  ` : '';

  const actionsHtml = `
    <nav class="irv-actions" aria-label="Result navigation">
      <button type="button" class="btn btn-secondary" id="result-history-btn">Back to history</button>
      <button type="button" class="btn btn-secondary" id="result-menu-btn">Return to menu</button>
    </nav>
  `;

  const attachCommonHandlers = (): void => {
    attachCopyHandler();
    attachAudioHandler();
    attachReevaluationHandlers();
    // "Return to menu" opens the IELTS question library, where another test can be started.
    container.querySelector<HTMLButtonElement>('#result-menu-btn')?.addEventListener('click', () => {
      callbacks.onRetake();
    });
    container.querySelector<HTMLButtonElement>('#result-history-btn')?.addEventListener('click', () => {
      callbacks.onBackToHistory();
    });
  };

  /* ================= CASE 1: no valid band score ================= */
  // No evaluation / failed evaluation / legacy score / very short answers.
  // Ignore stale retry errors on records that already contain a valid online evaluation.
  const hasValidStoredBand = Boolean(evalRes && typeof record.overallBand === 'number' && Number.isFinite(record.overallBand) && (evalRes.activeTier?.tier ?? 3) < 3);
  if (!evalRes || record.overallBand === null || (record.evaluationError && !hasValidStoredBand) || hasUnverifiedLegacyScore || (evalRes.activeTier?.tier ?? 3) >= 3) {
    const errorReason = hasValidStoredBand ? null : record.evaluationError;
    const noScoreNotice = evalRes?.noScoreNotice || (wordCount < 15 ? 'Candidate gave no or very short answers: no scores produced.' : 'An AI evaluator was not available for this attempt.');
    const badgeLabel = errorReason ? 'Evaluation pending' : hasUnverifiedLegacyScore ? 'Legacy score hidden' : 'No band score';
    const friendlyNoScoreMessage = hasLegacyPronunciationScore
      ? 'This older result used speech-recognition confidence as an IELTS pronunciation score. That is not a valid pronunciation assessment, so the overall score is hidden. Retry evaluation to create a new three-criterion practice estimate.'
      : hasLegacyOfflineBand
        ? 'This older result used rule-based heuristics to create an IELTS band number. Those heuristics cannot validly assign IELTS bands, so the score is hidden. Retry with an Online AI provider for a practice estimate.'
        : errorReason
          ? 'The evaluator could not complete this assessment. You can retry it or start a new test.'
          : /very short|no or very short/i.test(noScoreNotice)
            ? 'Your answers were too brief to produce a reliable band estimate.'
            : /no band score without ai evaluation|ai evaluator was not available/i.test(noScoreNotice)
              ? 'An AI evaluator was not available for this attempt, so this report shows your objective speech statistics instead.'
              : noScoreNotice;
    const showDetailedShortAnswerNotice = Boolean(evalRes?.noScoreNotice && !errorReason && /very short|insufficient speech/i.test(noScoreNotice));

    // Measured statistics only: without an evaluation they would be misleading zeros.
    const statsHtml = errorReason && !evalRes?.sessionMetrics ? '' : objectiveStatsHtml;

    const leadHtml = errorReason ? `
      <article class="irv-alert irv-alert-warning" id="result-evaluation-failed">
        <div class="irv-alert-head">
          ${svgIcon('warning')}
          <div class="irv-alert-text">
            <h1 class="irv-alert-title">Evaluation failed - your answers and transcript are saved</h1>
            <p class="irv-alert-copy">No practice band could be generated yet. Check your AI provider key or connection, then retry below.</p>
          </div>
        </div>
        <p class="irv-alert-detail" id="result-failure-reason"><span class="irv-sr-only">Reason: </span>${escapeHtml(errorReason)}</p>
        <button type="button" class="btn btn-primary irv-wide" id="result-retry-eval-btn">${svgIcon('refresh', 'irv-icon-sm')}<span>Try again</span></button>
        ${statusHtml}
        <details class="irv-help">
          <summary>${svgIcon('help', 'irv-icon-sm')}<span>Choose which API to use</span>${svgIcon('chevron', 'irv-icon-sm irv-chevron')}</summary>
          <div class="irv-help-body">
            <p>Automatic tries API 1 and falls back to API 2. Pick one only to test that API on its own.</p>
            ${sourceControlHtml}
          </div>
        </details>
        ${evaluationHistoryHtml}
      </article>
    ` : `
      <section class="irv-hero" aria-label="Overall practice band">
        <p class="irv-meta">${modeTitle} · ${dateStr}</p>
        <span class="irv-hero-label">Overall practice band</span>
        ${bandRingHtml(null)}
      </section>
      <article class="irv-alert irv-alert-info" id="result-no-score-card">
        <div class="irv-alert-head">
          ${svgIcon('info')}
          <div class="irv-alert-text">
            <span class="irv-pill">${badgeLabel}</span>
            <h2 class="irv-alert-title ielts-no-score-title">${hasUnverifiedLegacyScore ? 'No valid score available' : 'No band score this time'}</h2>
            <p class="irv-alert-copy">${escapeHtml(friendlyNoScoreMessage)}</p>
          </div>
        </div>
        ${showDetailedShortAnswerNotice ? `<p class="irv-alert-detail" id="result-short-answers-notice">${escapeHtml(evalRes?.noScoreNotice || noScoreNotice)}</p>` : ''}
      </article>
    `;

    container.innerHTML = `
      <div class="irv">
        ${errorReason ? '' : '<h1 class="irv-sr-only">IELTS Speaking Test Report</h1>'}
        ${leadHtml}
        ${comparisonHtml}
        ${correctionsHtml}
        ${vocabHtml}
        ${statsHtml}
        ${modelAnswersHtml}
        ${audioHtml}
        ${transcriptsHtml}
        ${errorReason ? '' : reevaluateCardHtml(false)}
        ${actionsHtml}
      </div>
    `;
    attachCommonHandlers();
    return;
  }

  /* ================= CASE 2: valid practice estimate ================= */
  const fallbackText = evalRes.fallbackReason || (evalRes.activeTier?.isFallback && evalRes.activeTier?.reason) || '';
  container.innerHTML = `
    <div class="irv">
      <h1 class="irv-sr-only">IELTS Speaking Test Report</h1>
      <section class="irv-hero" aria-label="Overall practice band">
        <p class="irv-meta">${modeTitle} · ${dateStr}</p>
        <span class="irv-hero-label">Overall practice band</span>
        ${bandRingHtml(typeof record.overallBand === 'number' ? record.overallBand : null)}
        <div class="irv-notice" id="result-estimate-note" role="note">${svgIcon('info', 'irv-icon-sm')}<span>Practice estimate - not an official IELTS score</span></div>
        ${fallbackText ? `<div class="irv-fallback" id="ielts-fallback-reason"><span><strong>Backup evaluator:</strong> ${escapeHtml(fallbackText)}</span></div>` : ''}
      </section>
      ${criteriaHtml}
      ${nextFocusHtml}
      ${comparisonHtml}
      ${correctionsHtml}
      ${vocabHtml}
      ${objectiveStatsHtml}
      ${modelAnswersHtml}
      ${audioHtml}
      ${transcriptsHtml}
      ${reevaluateCardHtml(true)}
      ${actionsHtml}
    </div>
  `;
  attachCommonHandlers();
}
