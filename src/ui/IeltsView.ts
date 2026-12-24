import {
  ieltsSessionEngine,
  type IeltsTestMode,
  type IeltsSessionStateSnapshot
} from '../services/ieltsSessionEngine';
import type { IeltsSessionDraft, IeltsTestRecord } from '../storage/ieltsHistoryStore';
import {
  loadIeltsDraft,
  clearIeltsDraft,
  saveIeltsTestResult,
  getIeltsTestResult
} from '../storage/ieltsHistoryStore';
import { loadAllSlotsConfig } from '../storage/localStore';
import { testSlotConnection } from '../services/connectionTester';
import type { GlobalTierSummary } from '../services/tierManager';
import { stopAllTts } from '../services/ttsService';
import { generateIeltsQuestionSets } from '../services/ieltsQuestionGenerator';
import { pruneIeltsAudio } from '../services/ieltsSessionAudio';
import { compareIeltsAttempts } from '../services/ieltsLlmEvaluator';
import { willReplaceOldestIeltsGeneration, ensureOfflineIeltsStarterSets, getIeltsQuestionSets, getIeltsQuestionGenerations, getSelectedIeltsQuestionGeneration, selectIeltsQuestionGeneration, markIeltsQuestionSetPartCompleted } from '../services/ieltsQuestionSetStore';
import { confirmInApp } from './confirmDialog';
import { stitchIcon } from './shared/stitchIcons';
import { bindApiHealthLamps, renderApiHealthLamp, setApiHealthLampFallbackAvailability } from './shared/apiHealthLamp';
import { isBuiltInVoiceGeneratorAvailable } from '../services/offlineTtsService';
import { isSlotConnected, renderApiSetupPanel, slotStatusDetail, type ApiSetupNotice } from './shared/apiSetupNotices';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
}

const IELTS_RANDOM_TOPICS = [
  'Technology and everyday life', 'Education and lifelong learning', 'The environment and sustainability',
  'Work and changing careers', 'Cities and public spaces', 'Culture and traditions',
  'Health and wellbeing', 'Art and creativity', 'Communication and relationships',
  'Travel and cultural exchange', 'Food and consumer habits', 'Science and innovation',
  'Community life', 'Transport and mobility', 'Media and entertainment',
  'Nature and wildlife', 'Money and personal choices', 'History and heritage',
  'Sports and leisure', 'Social change and future generations'
];

export interface IeltsViewCallbacks {
  onComplete: (record: IeltsTestRecord) => void;
  onViewHistory: () => void;
  onOpenSettings?: (slotId?: string) => void;
}

let capacityNoticeVisible = false;
let capacityNoticeTimer: ReturnType<typeof setTimeout> | null = null;

export function renderIeltsView(
  container: HTMLElement,
  summary: GlobalTierSummary,
  callbacks: IeltsViewCallbacks
): () => void {
  let draftChecked = false;
  let activeDraft: IeltsSessionDraft | null = null;
  let handledCompletedSessionId: string | null = null;
  let isRegeneratingQuestions = false;
  let generationNavigationNotice: string | null = null;
  let requestedTopicInput = '';
  let preTestCheckDone = false;
  let evaluatorWarningText: string | null = null;
  let lastRenderedViewKey: string | null = null;
  let generatePanelOpen = false;

  function buildIeltsSetupNotices(): ApiSetupNotice[] {
    const notices: ApiSetupNotice[] = [];
    if (!isSlotConnected(summary, 'llm_generator')) {
      notices.push({
        id: 'generator',
        slotId: 'llm_generator',
        title: 'Question generation',
        body: ['New question sets need an AI text API. Connect and test one in Settings → Question & Sentence Generator. Your saved and built-in sets stay available.', slotStatusDetail(summary, 'llm_generator')].filter(Boolean).join(' ')
      });
    }
    if (!isSlotConnected(summary, 'voice_tts')) {
      notices.push({
        id: 'tts',
        slotId: 'voice_tts',
        title: 'Examiner voice (text-to-speech)',
        body: ['The examiner can be read with the Built-in Voice Generator when its model is downloaded. Audio generation requires a usable API or a downloaded offline model; configure an API in Settings → Voice for natural online audio.', slotStatusDetail(summary, 'voice_tts')].filter(Boolean).join(' ')
      });
    }
    if (!isSlotConnected(summary, 'ielts_stt')) {
      notices.push({
        id: 'stt',
        slotId: 'ielts_stt',
        title: 'Answer transcription (speech-to-text)',
        body: ['Answers are transcribed with your device\'s speech recognizer. Depending on your Android speech service it may use online services, and accuracy can vary with accents and background noise. A tested AI speech-to-text API usually gives more consistent results (Settings → Speech-to-Text for IELTS Answers).', slotStatusDetail(summary, 'ielts_stt')].filter(Boolean).join(' ')
      });
    }
    if (!isSlotConnected(summary, 'llm_evaluator')) {
      notices.push({
        id: 'evaluator',
        slotId: 'llm_evaluator',
        title: 'AI evaluation',
        body: ['IELTS scoring and feedback need an AI text API. Connect and test one in Settings → LLM Evaluator. If evaluation cannot be completed, your answers are saved and you can retry from Test History.', slotStatusDetail(summary, 'llm_evaluator')].filter(Boolean).join(' ')
      });
    } else if (evaluatorWarningText) {
      notices.push({ id: 'evaluator', slotId: 'llm_evaluator', title: 'AI evaluation', body: evaluatorWarningText });
    }
    return notices;
  }

  function renderIeltsSetupPanel(open = false): string {
    return renderApiSetupPanel({ panelId: 'ielts-guidance-panel', panelClass: 'ielts-guidance-panel', hintClass: 'ielts-guidance-hint', contentClass: 'ielts-guidance-content', actionsClass: 'ielts-guidance-actions', openSettingsId: 'ielts-open-settings-btn', moveBottomId: 'ielts-guidance-move-bottom-btn', notices: buildIeltsSetupNotices(), open });
  }

  function bindIeltsSetupPanel(): void {
    container.querySelector<HTMLButtonElement>('#ielts-open-settings-btn')?.addEventListener('click', () => callbacks.onOpenSettings?.());
    container.querySelectorAll<HTMLButtonElement>('[data-open-settings-slot]').forEach(button => {
      button.addEventListener('click', () => callbacks.onOpenSettings?.(button.dataset.openSettingsSlot));
    });
    container.querySelector<HTMLButtonElement>('#ielts-guidance-move-bottom-btn')?.addEventListener('click', () => {
      const panel = container.querySelector<HTMLDetailsElement>('#ielts-guidance-panel');
      const page = container.querySelector<HTMLElement>('.ielts-library-page');
      if (panel && page) { panel.open = false; page.append(panel); }
    });
  }

  function refreshIeltsSetupPanel(): void {
    const existing = container.querySelector<HTMLDetailsElement>('#ielts-guidance-panel');
    const html = renderIeltsSetupPanel(existing?.open ?? false);
    if (existing) {
      if (html) existing.outerHTML = html; else existing.remove();
    } else if (html) {
      container.querySelector<HTMLElement>('.ielts-library-page .page-heading')?.insertAdjacentHTML('afterend', html);
    }
    bindIeltsSetupPanel();
  }

  function formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  function render(state: IeltsSessionStateSnapshot): void {
    const currentViewKey = `${state.sessionId}:${state.status}:${state.currentStepIndex}:${state.currentStep?.questionId ?? ''}`;

    // In-place timer update during countdowns so we never destroy DOM, focus, or cursor position (A2-13)
    if (lastRenderedViewKey === currentViewKey) {
      if (state.status === 'prep_countdown') {
        const clockEl = container.querySelector<HTMLElement>('.ielts-timer-clock');
        const notesEl = container.querySelector<HTMLTextAreaElement>('#ielts-prep-notes');
        if (clockEl && notesEl) {
          clockEl.textContent = formatTime(state.prepSecondsRemaining);
          return;
        }
      } else if (state.status === 'recording') {
        if (state.currentStep?.part !== 2) {
          const countdownEl = container.querySelector<HTMLElement>('.ielts-final-countdown');
          if (countdownEl) {
            countdownEl.textContent = String(Math.max(0, state.talkSecondsRemaining));
            countdownEl.hidden = state.talkSecondsRemaining > 10;
            return;
          }
        } else {
          const clockEl = container.querySelector<HTMLElement>('.ielts-timer-clock');
          if (clockEl) {
            clockEl.textContent = formatTime(state.talkSecondsRemaining);
            return;
          }
        }
      }
    }
    lastRenderedViewKey = currentViewKey;

    if (state.status === 'completed') {
      if (handledCompletedSessionId === state.sessionId) {
        return;
      }
      handledCompletedSessionId = state.sessionId;

      // Completed - save record (with evaluation if successful, or null if failed)
      container.innerHTML = `<section class="card ielts-saving-state" role="status" aria-live="polite"><div class="ielts-state-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div><h2 class="card-title ielts-state-title">Saving your IELTS result...</h2><p class="card-subtitle ielts-state-copy">If this is a repeated test, the app will also compare your new answers and scores with the previous attempt.</p></section>`;
      const answerSummaries = state.completedAnswers.map((ans) => ({
        questionId: ans.questionId,
        part: (ans.part === 1 ? 'part1' : ans.part === 2 ? 'part2' : 'part3') as 'part1' | 'part2' | 'part3',
        questionText: ans.question,
        transcript: ans.transcript,
        durationSec: Math.round(ans.durationMs / 1000),
        wasSkipped: ans.wasSkipped
      }));

      try {
        markIeltsQuestionSetPartCompleted(state.plan.id, state.mode);
      } catch (error) {
        // A question-set status write must never prevent the actual test result
        // from being saved to history.
        console.warn('[SpeakCoach] Could not update generated question-set completion status.', error);
      }

      const completedRecordData = {
        id: `${state.sessionId}_attempt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        mode: state.mode,
        plan: state.plan,
        questionSetId: state.plan.id,
        overallBand: state.evaluationResult ? state.evaluationResult.overallBand : null,
        evaluation: state.evaluationResult ?? null,
        evaluationError: state.evaluationError ?? null,
        answers: answerSummaries,
        questionSource: state.questionSource,
        questionSourceDetails: state.questionSourceDetails
      };
      const persistCompletedResult = async (): Promise<void> => {
        try {
          const record = await saveIeltsTestResult(completedRecordData);
          void pruneIeltsAudio().catch(error => console.warn('[SpeakCoach] Old IELTS audio could not be removed.', error));
          // The primary result must never wait for the optional comparison API.
          ieltsSessionEngine.reset();
          callbacks.onComplete(record);

          if (record.previousAttemptId) {
            void (async () => {
              try {
                const previous = await getIeltsTestResult(record.previousAttemptId!);
                if (!previous) return;
                const comparison = await compareIeltsAttempts(previous, record);
                // Merge into the latest stored record so a concurrent re-evaluation
                // cannot be overwritten by this delayed background response.
                const latestRecord = await getIeltsTestResult(record.id);
                if (!latestRecord) return;
                await saveIeltsTestResult(
                  { ...latestRecord, comparison, comparisonError: null },
                  { clearDraft: false }
                );
              } catch (error) {
                console.warn('[SpeakCoach] IELTS attempt comparison could not be saved.', error);
              }
            })();
          }
        } catch (error) {
          container.innerHTML = `<section class="card ielts-saving-state" role="alert" aria-live="assertive">
            <h2 class="card-title ielts-state-title">Your result could not be saved yet</h2>
            <p class="card-subtitle" id="ielts-save-error"></p>
            <p class="card-subtitle">Your answers are still held in the current session. Check available storage and try again.</p>
            <button type="button" class="btn btn-primary" id="ielts-retry-save-btn">Retry saving result</button>
          </section>`;
          const errorEl = container.querySelector<HTMLElement>('#ielts-save-error');
          if (errorEl) errorEl.textContent = error instanceof Error ? error.message : String(error);
          container.querySelector<HTMLButtonElement>('#ielts-retry-save-btn')?.addEventListener('click', (event) => {
            const button = event.currentTarget as HTMLButtonElement;
            button.disabled = true;
            button.textContent = 'Saving…';
            void persistCompletedResult();
          });
        }
      };
      void persistCompletedResult();
      return;
    }

    if (state.status === 'preparing') {
      container.innerHTML = `
        <section class="card sc-ui sc-ielts sc-session">
          <div class="card-header">
            <div class="ielts-session-heading">${escapeHtml(state.mode.toUpperCase())} TEST SESSION</div>
            <button type="button" class="btn btn-secondary ielts-quit-button" id="ielts-cancel-test-btn">Cancel</button>
          </div>
          <div class="ielts-preparing-state" role="status" aria-live="polite">
            <div class="ielts-preparing-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></svg></div>
            <h2 class="ielts-preparing-title">Preparing your session…</h2>
            <p class="ielts-preparing-copy">Getting your questions ready. This may take a moment; please keep this screen open.</p>
          </div>
        </section>
      `;
      container.querySelector<HTMLButtonElement>('#ielts-cancel-test-btn')?.addEventListener('click', () => {
        void confirmInApp({
          title: 'Cancel this test?',
          message: 'No answers have been recorded yet. You can return to the question library.',
          confirmLabel: 'Cancel test',
          cancelLabel: 'Keep practising',
          tone: 'danger'
        }).then((confirmed) => {
          if (confirmed) ieltsSessionEngine.cancelSession();
        });
      });
      return;
    }

    if (state.status === 'idle') {
      ensureOfflineIeltsStarterSets();
      const generations = getIeltsQuestionGenerations();
      const allSets = getIeltsQuestionSets();
      const selectedGeneration = getSelectedIeltsQuestionGeneration();
      const selectedGenerationIndex = generations.findIndex(item => item.id === selectedGeneration?.id);
      const generationIndex = Math.max(0, selectedGenerationIndex);
      const generationPosition = generations.length ? generationIndex + 1 : 0;
      const generationTotal = generations.length;
      const sets = (selectedGeneration?.sets ?? []).filter(set => set.plan.id.includes('llm') || set.id.startsWith('offline-starter-'));
      // Generating is the secondary task: fold it away unless there is nothing to practise yet.
      const generateOpen = generatePanelOpen || sets.length === 0 || isRegeneratingQuestions;
      const setRows = sets.map((set) => {
        const parts = set.partStatus ?? { part1: set.status === 'completed' ? 'completed' : 'not_started', part2: set.status === 'completed' ? 'completed' : 'not_started', part3: set.status === 'completed' ? 'completed' : 'not_started' };
        const completedParts = (['part1', 'part2', 'part3'] as const).filter(part => parts[part] === 'completed');
        const statusLabel = completedParts.length === 3 ? 'Fully completed' : completedParts.length ? completedParts.map(part => part.replace('part', 'Part ')).join(' + ') + ' completed' : '';
        const previewPart1 = set.plan.part1Questions[0]?.question ?? set.title;
        const previewPart2 = set.plan.part2CueCard.prompt || set.plan.part2CueCard.title;
        const previewPart3 = set.plan.part3Questions[0]?.question ?? previewPart1;
        return `
        <article class="ielts-set-row">
          <div class="ielts-set-copy" data-preview-part1="${escapeHtml(previewPart1)}" data-preview-part2="${escapeHtml(previewPart2)}" data-preview-part3="${escapeHtml(previewPart3)}">
            <div class="ielts-set-title">${escapeHtml(set.plan.part1Topics[0] || set.title)}</div>
            <p class="ielts-set-preview">${escapeHtml(previewPart1)}</p>
            ${statusLabel ? `<span class="ielts-set-status ${completedParts.length === 3 ? 'completed' : 'partial'}">${escapeHtml(statusLabel)}</span>` : ''}
          </div>
          <button type="button" class="btn btn-primary ielts-set-start" data-start-set="${escapeHtml(set.id)}" aria-label="Start practice: ${escapeHtml(set.title)}">Start</button>
        </article>
      `;
      }).join('');

      container.innerHTML = `
        <div class="ielts-library-page ielts-library-card sc-ui sc-ielts sc-home">
          <div class="page-heading">
            <div class="page-heading-title">
              <h1 class="card-title">IELTS Speaking</h1>
            </div>
          </div>

          ${renderIeltsSetupPanel()}

          <div id="ielts-draft-banner" class="ielts-draft-banner" style="${activeDraft ? 'display:block;' : 'display:none;'}">
            <strong class="ielts-draft-title">A saved session is waiting</strong>
            <p class="card-subtitle" id="ielts-draft-text">${activeDraft ? `Saved ${activeDraft.mode.toUpperCase()} session with ${(activeDraft.completedAnswers || []).length} answered question(s).` : ''}</p>
            <div class="btn-row">
              <button type="button" class="btn btn-primary" id="ielts-resume-btn">Resume</button>
              <button type="button" class="btn btn-secondary" id="ielts-discard-draft-btn">Discard</button>
            </div>
          </div>

          <section class="ielts-list-section" aria-labelledby="ielts-sets-title">
          <div class="ielts-library-heading">
            <div>
              <h2 class="card-title" id="ielts-sets-title">${renderApiHealthLamp('IELTS test', [{ name: 'Voice / TTS', connected: summary.slots.voice_tts.label === 'Online AI', fallbackAvailable: false }, { name: 'IELTS Speech Recognition / STT', connected: summary.slots.ielts_stt.label === 'Online AI' }, { name: 'IELTS Evaluator', connected: summary.slots.llm_evaluator.label === 'Online AI' }], stitchIcon('sparkle'))}<span>Your question sets</span></h2>
              <p class="card-subtitle">Set ${generationPosition} of ${generationTotal} · ${sets.length}/5 question sets · ${allSets.filter((set) => set.status === 'completed').length} fully completed</p>
            </div>
          </div>
          <div class="ielts-set-mode-row">
            <span class="form-label" id="ielts-mode-label">Test mode</span>
            <div class="ielts-mode-control">
              <div class="ielts-mode-segmented" role="radiogroup" aria-labelledby="ielts-mode-label">
                <button type="button" class="active" role="radio" aria-checked="true" tabindex="0" data-mode-choice="full">Full test</button>
                <button type="button" role="radio" aria-checked="false" tabindex="-1" data-mode-choice="part1">Part 1</button>
                <button type="button" role="radio" aria-checked="false" tabindex="-1" data-mode-choice="part2">Part 2</button>
                <button type="button" role="radio" aria-checked="false" tabindex="-1" data-mode-choice="part3">Part 3</button>
              </div>
              <select id="ielts-set-mode" class="ielts-mode-select-hidden" aria-hidden="true" tabindex="-1">
                <option value="full">Full test · Parts 1, 2, 3</option>
                <option value="part1">Part 1 only</option>
                <option value="part2">Part 2 only</option>
                <option value="part3">Part 3 only</option>
              </select>
            </div>
          </div>
          <div id="ielts-set-list" class="ielts-set-list">
            ${setRows || '<div class="ielts-library-empty" id="ielts-library-empty" aria-live="polite"><strong>No saved question sets yet</strong><p>Connect and successfully test an AI Question &amp; Sentence Generator in Settings, then tap “Get new question sets” to create your first IELTS practice sets.</p><button type="button" class="btn btn-secondary ielts-empty-settings-btn" id="ielts-empty-settings-btn">Open AI settings</button></div>'}
          </div>
          </section>
          <section class="sc-sets-card ielts-generate-card" aria-label="Create new question sets">
          <div class="form-field ielts-topic-field">
            <button type="button" class="ielts-generate-toggle" id="ielts-generate-toggle" aria-expanded="${generateOpen}" aria-controls="ielts-generate-body"><span>New sets</span><svg class="ielts-generate-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
            <div class="ielts-library-actions ielts-generation-nav">
              <button type="button" class="btn btn-secondary" id="ielts-generation-prev-btn" aria-label="Previous set" ${generationIndex <= 0 || isRegeneratingQuestions ? 'disabled' : ''}>${stitchIcon('chevronLeft')}</button>
              <span class="ielts-generation-position"><span class="sc-sr">Set </span>${generationPosition}/${generationTotal}</span>
              <button type="button" class="btn btn-secondary" id="ielts-generation-next-btn" aria-label="Next set" ${generations.length === 0 || isRegeneratingQuestions ? 'disabled' : ''}>${stitchIcon('chevronRight')}</button>
            </div>
            <div class="ielts-generate-body" id="ielts-generate-body" ${generateOpen ? '' : 'hidden'}>
            <label for="ielts-topic-input" class="form-label">Optional topic for Parts 2 &amp; 3</label>
            <div class="btn-row ielts-topic-input-row">
              <input type="text" class="form-input ielts-topic-input" id="ielts-topic-input" maxlength="100" placeholder="Leave blank for fully random topics." value="${escapeHtml(requestedTopicInput)}" />
              <button type="button" class="btn btn-secondary" id="ielts-random-topic-btn">Random topic</button>
            </div>
            <div class="ielts-topic-generate-action">
              <button type="button" class="btn btn-primary ielts-refresh-btn ${generationNavigationNotice ? 'settings-test-attention' : ''}" id="ielts-refresh-sets-btn" ${isRegeneratingQuestions ? 'disabled aria-busy="true"' : 'aria-busy="false"'}>${isRegeneratingQuestions ? '<span class="ielts-loading-spinner" aria-hidden="true"></span><span class="ielts-loading-copy"><span>0 of 5 ready</span></span>' : 'Get new question sets'}</button>
            </div>
              <div id="ielts-set-notice" class="ielts-library-notice" role="status" aria-live="polite" ${generationNavigationNotice ? '' : 'hidden'}>${escapeHtml(generationNavigationNotice || '')}</div>
            </div>
          </div>
          <p class="ielts-capacity-notice" role="status" ${capacityNoticeVisible ? '' : 'hidden'}>Storage holds up to 15 question batches. It is full, so the counter stays at 15: each new batch replaces the oldest one.</p>
          </section>
          <button type="button" class="btn btn-secondary ielts-history-link" id="ielts-history-btn">${stitchIcon('trendingUp')}<span>View past results &amp; trends</span></button>
        </div>
      `;

      bindApiHealthLamps(container);
    void isBuiltInVoiceGeneratorAvailable('en-US').then(available => {
      if (container.isConnected) setApiHealthLampFallbackAvailability(container, 'IELTS test', available);
    });
      container.querySelector<HTMLButtonElement>('#ielts-generate-toggle')?.addEventListener('click', () => {
        generatePanelOpen = !generateOpen;
        render(ieltsSessionEngine.getState());
      });
      if (!preTestCheckDone && summary.slots.llm_evaluator.label === 'Online AI') {
        preTestCheckDone = true;
        loadAllSlotsConfig().then(async (allConfigs) => {
          const testRes = await testSlotConnection(allConfigs.llm_evaluator, { recordRuntimeFailure: false });
          if (!testRes.ok) {
            evaluatorWarningText = `The evaluator failed a connection check (${testRes.message}). Your answers are still saved if evaluation fails.`;
            refreshIeltsSetupPanel();
          }
        }).catch(() => {});
      }

      if (!draftChecked) {
        draftChecked = true;
        loadIeltsDraft().then((draft) => {
          if (draft?.plan) {
            activeDraft = draft;
            const banner = container.querySelector<HTMLElement>('#ielts-draft-banner');
            const desc = container.querySelector<HTMLElement>('#ielts-draft-text');
            if (banner && desc) {
              banner.style.display = 'block';
              desc.textContent = `Saved ${draft.mode.toUpperCase()} session with ${(draft.completedAnswers || []).length} answered question(s).`;
            }
          }
        });
      }

      bindIeltsSetupPanel();
      container.querySelector<HTMLButtonElement>('#ielts-empty-settings-btn')?.addEventListener('click', () => callbacks.onOpenSettings?.());

      const modeSelect = container.querySelector<HTMLSelectElement>('#ielts-set-mode');
      const modeButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-mode-choice]'));
      const syncModeButtons = (selectedMode: string): void => {
        modeButtons.forEach((button) => {
          const active = button.dataset.modeChoice === selectedMode;
          button.classList.toggle('active', active);
          button.setAttribute('aria-checked', String(active));
          button.tabIndex = active ? 0 : -1;
        });
      };
      const syncSetPreviews = (selectedMode: string): void => {
        const part = selectedMode === 'part2' ? 'part2' : selectedMode === 'part3' ? 'part3' : 'part1';
        container.querySelectorAll<HTMLElement>('.ielts-set-copy').forEach(copy => {
          const preview = copy.querySelector<HTMLElement>('.ielts-set-preview');
          const text = copy.getAttribute(`data-preview-${part}`);
          if (preview && text) preview.textContent = text;
        });
      };
      modeButtons.forEach((button, index) => {
        button.addEventListener('click', () => {
          if (modeSelect && button.dataset.modeChoice) modeSelect.value = button.dataset.modeChoice;
          const selectedMode = button.dataset.modeChoice || 'full';
          syncModeButtons(selectedMode);
          syncSetPreviews(selectedMode);
        });
        button.addEventListener('keydown', (event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const direction = event.key === 'ArrowRight' ? 1 : -1;
          const next = modeButtons[(index + direction + modeButtons.length) % modeButtons.length];
          next?.click();
          next?.focus();
        });
      });
      if (modeSelect) { syncModeButtons(modeSelect.value); syncSetPreviews(modeSelect.value); }

      container.querySelectorAll<HTMLButtonElement>('[data-start-set]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const set = getIeltsQuestionSets().find((item) => item.id === btn.dataset.startSet);
          if (!set) return;
          const mode = (container.querySelector<HTMLSelectElement>('#ielts-set-mode')?.value || 'full') as IeltsTestMode;
          btn.disabled = true;
          ieltsSessionEngine.startSession(mode, { plan: set.plan }).catch((err: any) => {
            const notice = container.querySelector<HTMLElement>('#ielts-set-notice');
            if (notice) notice.textContent = err?.message || 'Could not start this test set.';
          });
        });
      });

      container.querySelector<HTMLInputElement>('#ielts-topic-input')?.addEventListener('input', event => {
        requestedTopicInput = (event.target as HTMLInputElement).value;
      });

      container.querySelector<HTMLButtonElement>('#ielts-random-topic-btn')?.addEventListener('click', () => {
        const choices = IELTS_RANDOM_TOPICS.filter(topic => topic.toLocaleLowerCase() !== requestedTopicInput.trim().toLocaleLowerCase());
        requestedTopicInput = choices[Math.floor(Math.random() * choices.length)] ?? IELTS_RANDOM_TOPICS[0];
        const input = container.querySelector<HTMLInputElement>('#ielts-topic-input');
        if (input) input.value = requestedTopicInput;
      });

      const moveGeneration = (direction: -1 | 1): void => {
        const currentGenerations = getIeltsQuestionGenerations();
        const current = getSelectedIeltsQuestionGeneration();
        const index = currentGenerations.findIndex(item => item.id === current?.id);
        const target = currentGenerations[index + direction];
        if (target && selectIeltsQuestionGeneration(target.id)) {
          generationNavigationNotice = null;
          render(ieltsSessionEngine.getState());
          return;
        }
        if (direction === 1 && currentGenerations.length > 0 && index >= currentGenerations.length - 1) {
          generationNavigationNotice = "You've reached the end of your saved question sets. Generate a new set to continue.";
          generatePanelOpen = true;
          render(ieltsSessionEngine.getState());
          const generate = container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn');
          generate?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        }
      };
      container.querySelector<HTMLButtonElement>('#ielts-generation-prev-btn')?.addEventListener('click', () => moveGeneration(-1));
      container.querySelector<HTMLButtonElement>('#ielts-generation-next-btn')?.addEventListener('click', () => moveGeneration(1));

      container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn')?.addEventListener('click', async () => {
        if (isRegeneratingQuestions) return;
        generationNavigationNotice = null;
        container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn')?.classList.remove('ielts-attention');
        const notice = container.querySelector<HTMLElement>('#ielts-set-notice');
        if (notice) { notice.hidden = true; notice.textContent = ''; }
        const emptyState = container.querySelector<HTMLElement>('#ielts-library-empty');
        if (summary.slots.llm_generator.label !== 'Online AI') {
          const message = 'AI is not connected. Open AI Settings, configure a provider for “Question & Sentence Generator”, then tap Test API 1.';
          if (notice) {
            notice.hidden = false;
            notice.textContent = message;
            notice.classList.add('error', 'is-visible');
            notice.setAttribute('role', 'alert');
          }
          emptyState?.classList.add('needs-ai-connection');
          emptyState?.setAttribute('aria-label', 'No saved question sets. AI connection required.');
          const emptyTitle = emptyState?.querySelector<HTMLElement>('strong');
          if (emptyTitle) emptyTitle.textContent = 'AI connection required';
          const emptyCopy = emptyState?.querySelector<HTMLElement>('p');
          if (emptyCopy) emptyCopy.textContent = 'Question sets are generated by AI. Connect and successfully test the Question & Sentence Generator in Settings, then try again.';
          return;
        }
        isRegeneratingQuestions = true;
        if (capacityNoticeTimer) clearTimeout(capacityNoticeTimer);
        capacityNoticeVisible = willReplaceOldestIeltsGeneration();
        container.querySelector<HTMLElement>('.ielts-capacity-notice')?.toggleAttribute('hidden', !capacityNoticeVisible);
        let addedAny = false;
        const button = container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn');
        if (button) {
          button.disabled = true;
          button.setAttribute('aria-busy', 'true');
          button.innerHTML = '<span class="ielts-loading-spinner" aria-hidden="true"></span><span class="ielts-loading-copy"><span>0 of 5 ready</span></span>';
        }
        if (notice) { notice.hidden = false; notice.textContent = 'Filling the current generation to five sets. Successfully generated sets are saved immediately; tap Generate again to fill any remaining spaces.'; notice.classList.remove('error', 'is-visible'); }
        try {
          const requestedTopic = requestedTopicInput.trim();
          const added = await generateIeltsQuestionSets(5, {
            requestedTopic,
            onProgress: ({ completed, total }) => {
              const progressText = completed + ' of ' + total + ' sets ready';
              if (notice) {
                notice.hidden = false;
                notice.textContent = progressText + '. Generated sets are saved immediately; the next click will resume any remaining spaces.';
              }
              if (button) {
                const copy = button.querySelector<HTMLElement>('.ielts-loading-copy > span');
                if (copy) copy.textContent = progressText;
              }
            }
          });
          addedAny = added.length > 0;
          if (notice) notice.textContent = `${added.length} set(s) generated. The current generation now contains ${getSelectedIeltsQuestionGeneration()?.sets.length ?? 0} of 5 sets.`;
          generatePanelOpen = false;
        } catch (err: any) {
          if (notice) { notice.textContent = err?.message || 'Question generation failed.'; notice.classList.add('error'); }
        } finally {
          const noticeMessage = notice?.textContent ?? '';
          const noticeHasError = notice?.classList.contains('error') ?? false;
          isRegeneratingQuestions = false;
          if (!addedAny) capacityNoticeVisible = false;
          else if (capacityNoticeVisible) capacityNoticeTimer = setTimeout(() => {
            capacityNoticeVisible = false;
            container.querySelector('.ielts-capacity-notice')?.setAttribute('hidden', '');
          }, 8000);
          render(ieltsSessionEngine.getState());
          const refreshedNotice = container.querySelector<HTMLElement>('#ielts-set-notice');
          if (refreshedNotice && noticeMessage) {
            refreshedNotice.hidden = false;
            refreshedNotice.textContent = noticeMessage;
            refreshedNotice.classList.toggle('error', noticeHasError);
            refreshedNotice.classList.toggle('is-visible', noticeHasError);
            const refreshedEmptyState = container.querySelector<HTMLElement>('#ielts-library-empty');
            refreshedEmptyState?.classList.toggle('needs-ai-connection', noticeHasError);
            if (noticeHasError) {
              refreshedEmptyState?.setAttribute('aria-label', 'No saved question sets. AI connection required.');
              const title = refreshedEmptyState?.querySelector<HTMLElement>('strong');
              if (title) title.textContent = 'AI connection required';
              const copy = refreshedEmptyState?.querySelector<HTMLElement>('p');
              if (copy) copy.textContent = 'Question sets are generated by AI. Connect and successfully test the Question & Sentence Generator in Settings, then try again.';
            }
          }
        }
      });

      container.querySelector<HTMLButtonElement>('#ielts-resume-btn')?.addEventListener('click', () => {
        if (activeDraft) {
          ieltsSessionEngine.restoreSession({
            mode: activeDraft.mode, plan: activeDraft.plan,
            currentStepIndex: activeDraft.currentStepIndex,
            completedAnswers: activeDraft.completedAnswers || [],
            candidateNotes: activeDraft.candidateNotes || '',
            autoStartPrompt: true,
            questionSource: activeDraft.questionSource,
            questionSourceDetails: activeDraft.questionSourceDetails
          });
        }
      });
      container.querySelector<HTMLButtonElement>('#ielts-discard-draft-btn')?.addEventListener('click', async () => {
        await clearIeltsDraft(); activeDraft = null;
        const banner = container.querySelector<HTMLElement>('#ielts-draft-banner');
        if (banner) banner.style.display = 'none';
      });
      container.querySelector<HTMLButtonElement>('#ielts-history-btn')?.addEventListener('click', () => callbacks.onViewHistory());
      return;
    }

    // Active session UI
    const totalQ = state.totalSteps || 1;
    const currentQNum = state.currentStepIndex + 1;
    const currentStep = state.currentStep;
    const partNumber = currentStep?.part;
    const partName = partNumber === 1
      ? 'Part 1 · Interview'
      : partNumber === 2
        ? 'Part 2 · Long turn'
        : partNumber === 3
          ? 'Part 3 · Discussion'
          : 'IELTS';
    const modeName = state.mode === 'full' ? 'Full test' : `Part ${state.mode.slice(-1)}`;
    // The badge reflects the real engine state; the "paused" label is shown for the
    // existing error/retry state because the session is waiting for the user.
    const badge: { label: string; tone: 'accent' | 'success' | 'warning'; live: boolean } =
      state.status === 'error'
        ? { label: 'Session paused', tone: 'warning', live: false }
        : state.status === 'evaluating'
          ? { label: `${modeName} · Complete`, tone: 'accent', live: false }
          : state.status === 'prep_countdown'
            ? { label: 'Part 2 · Preparation', tone: 'warning', live: false }
            : state.status === 'cue_tone' || state.status === 'recording'
              ? { label: `${partNumber ? `Part ${partNumber}` : 'IELTS'} · Speaking`, tone: 'success', live: true }
              : { label: partName, tone: 'accent', live: false };
    const progressPercent = Math.min(100, Math.max(0, Math.round((currentQNum / totalQ) * 100)));
    const progressLabel = partNumber === 2 ? 'Part 2 · Long turn' : `Question ${currentQNum} of ${totalQ}`;
    const progressHtml = `
      <div class="sc-session-progress">
        <div class="ielts-progress-track" role="progressbar" aria-label="Test progress" aria-valuemin="0" aria-valuemax="${totalQ}" aria-valuenow="${currentQNum}" aria-valuetext="${progressLabel}">
          <span class="ielts-progress-fill" style="width: ${progressPercent}%"></span>
        </div>
        <span class="ielts-question-count">${progressLabel}</span>
      </div>
    `;

    let contentHtml = '';

    if (state.status === 'error') {
      contentHtml = `
        <div class="ielts-error-state" role="alert">
          <div class="ielts-error-title"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/></svg> Test session paused</div>
          <p class="ielts-error-copy" id="ielts-error-message">
            ${escapeHtml(state.errorMessage || 'An error occurred during this step.')}
          </p>
          <div class="btn-row">
            <button type="button" class="btn btn-primary" id="ielts-retry-step-btn">
              <svg class="ielts-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.2 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 11.8-3"/></svg> Retry this step
            </button>
            <button type="button" class="btn btn-secondary" id="ielts-error-quit-btn">
              Quit test
            </button>
          </div>
        </div>
      `;
    } else if (state.status === 'evaluating') {
      contentHtml = `
        <div class="sc-session-center">
        <div class="ielts-processing-state sc-state-card" role="status" aria-live="polite">
          <span class="sc-spinner" aria-hidden="true"></span>
          <h2 class="ielts-state-title">Evaluating your test…</h2>
          <p class="ielts-state-copy">
            Analyzing fluency, pauses, grammar accuracy, and vocabulary complexity against IELTS speaking criteria. Pronunciation is reported separately when a supported pronunciation assessment is available.
          </p>
        </div>
        <div class="sc-callout sc-callout-warning" role="note">${stitchIcon('info')}<span>Back is ignored while your test is being evaluated.</span></div>
        </div>
        <p class="sc-session-footnote">Practice estimates, not official IELTS scores.</p>
      `;
    } else if (state.status === 'transcribing') {
      contentHtml = `
        <div class="ielts-processing-state is-compact" role="status" aria-live="polite">
          <div class="ielts-state-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>
          <h3 class="ielts-state-title">Transcribing your answer…</h3>
          <p class="ielts-state-copy">Processing audio through speech recognizer</p>
        </div>
      `;
    } else if (state.status === 'unrecognized_prompt') {
      contentHtml = `
        <div class="ielts-unrecognized-state" role="status" aria-live="polite">
          <div class="ielts-state-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4Zm13-1 4 6m0-6-4 6"/></svg></div>
          <h3 class="ielts-unrecognized-title">
            Nothing was recognized
          </h3>
          <p class="ielts-unrecognized-copy">
            No clear speech was detected. You can record your answer again, or continue without answering this question.
          </p>
          <div class="btn-row ielts-unrecognized-actions">
            <button type="button" class="btn btn-primary" id="ielts-rerecord-btn">
              <svg class="ielts-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v3m-4 0h8"/></svg> Re-record answer
            </button>
            <button type="button" class="btn btn-danger" id="ielts-skip-question-btn">
              <svg class="ielts-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg> Continue without an answer
            </button>
          </div>
        </div>
      `;
    } else {
      // Questions / Recording / Prep UI
      const isPart2 = currentStep?.part === 2;
      let cueCardHtml = '';
      if (isPart2 && (currentStep?.cueCard || currentStep?.canonicalQuestion?.cueCard)) {
        const cueCard = currentStep?.canonicalQuestion?.cueCard || currentStep?.cueCard;
        cueCardHtml = `
          <div class="ielts-cue-card">
            <div class="ielts-cue-card-title">${escapeHtml(String(cueCard?.title || ''))}</div>
            <div class="ielts-cue-card-sub">You should say:</div>
            <ul class="ielts-cue-card-bullets">
              ${(cueCard?.bullets || []).map((b) => `<li>${escapeHtml(String(b))}</li>`).join('')}
            </ul>
          </div>
        `;
      }

      const waveBars = '<span class="sc-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';
      const dangerWaveBars = '<span class="sc-wave sc-wave-danger" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';
      const questionDisclosureHtml = !isPart2
        ? `<details class="ielts-question-text-disclosure">
            <summary><span class="sc-disclosure-label">${stitchIcon('eye')}<span>Show question text</span></span>${stitchIcon('chevronDown', 'sc-chevron')}</summary>
            <div class="ielts-question-text">
              ${escapeHtml(String(currentStep?.canonicalQuestion?.text || currentStep?.questionText || ''))}
            </div>
          </details>`
        : '';

      let examinerStatusHtml = '';
      if (state.status === 'examiner_speaking') {
        examinerStatusHtml = `
          <div class="ielts-live-wave sc-status-block" role="status" aria-live="polite">
            ${waveBars}
            <span class="sc-status-text">${state.examinerAudioStarted ? 'Examiner speaking. Please listen carefully.' : 'Please wait for the examiner’s question. Audio will start shortly.'}</span>
          </div>
        `;
      } else if (state.status === 'cue_tone') {
        examinerStatusHtml = `
          <div class="ielts-live-wave is-candidate-turn sc-status-block" role="status" aria-live="polite">
            <span class="sc-turn-icon" aria-hidden="true">${stitchIcon('mic')}</span>
            <span class="sc-status-text">Your turn. Speak clearly into the microphone.</span>
          </div>
        `;
      }

      const examinerVoiceNoticeHtml = state.activeVoiceTier && state.activeVoiceTier.tier >= 3
        ? `<div class="status-box info ielts-voice-tier-notice" role="status">Examiner voice: ${escapeHtml(state.activeVoiceTier.providerName || 'offline voice')}.${state.activeVoiceTier.isFallback ? ' The preferred TTS source was unavailable.' : ''}${state.activeVoiceTier.reason ? `<p class="card-subtitle">Reason: ${escapeHtml(state.activeVoiceTier.reason)}</p>` : ''}</div>`
        : '';

      let mainHtml = examinerStatusHtml + examinerVoiceNoticeHtml + questionDisclosureHtml + cueCardHtml;
      let primaryActionHtml = '';
      if (state.status === 'prep_countdown') {
        mainHtml = `
          <div class="sc-prep-timer">
            <div class="ielts-timer-label">Preparation time</div>
            <div class="ielts-timer-clock">${formatTime(state.prepSecondsRemaining)}</div>
          </div>
          ${cueCardHtml}
          <div class="sc-notes">
            <label class="ielts-notes-label" for="ielts-prep-notes">
              Notes (optional):
            </label>
            <textarea class="ielts-notes-area" id="ielts-prep-notes" placeholder="Jot down keywords, bullet points, or ideas for your 2-minute talk...">${escapeHtml(state.candidateNotes)}</textarea>
          </div>
          ${examinerVoiceNoticeHtml}
        `;
        primaryActionHtml = `<button type="button" class="btn btn-primary sc-primary-action" id="ielts-skip-prep-btn">${stitchIcon('mic')}<span>Start speaking now</span></button>`;
      } else if (state.status === 'recording') {
        const isTimedGuidancePart = currentStep?.part === 1 || currentStep?.part === 3;
        const speakingGuidance = currentStep?.part === 1
          ? 'Aim to speak for around 10–20 seconds. Recording stops automatically after 45 seconds, or you can tap Stop whenever you\'re ready.'
          : 'Aim to speak for around 30–60 seconds. Recording stops automatically after 70 seconds, or you can tap Stop whenever you\'re ready.';
        mainHtml = `
          <div class="sc-status-block sc-recording-block">
            ${dangerWaveBars}
            <div class="ielts-recording-label">
              <span class="recording-led"></span> Recording in progress
            </div>
            ${isTimedGuidancePart
              ? `<div class="ielts-speaking-guidance-wrap"><p class="ielts-speaking-guidance">${speakingGuidance}</p><div class="ielts-final-countdown" role="timer" aria-live="off" hidden>${Math.max(0, state.talkSecondsRemaining)}</div></div>`
              : `<div class="ielts-timer-clock recording">${formatTime(state.talkSecondsRemaining)}</div>`}
          </div>
          ${isPart2 && state.candidateNotes ? `
            <div class="ielts-candidate-notes">
              <strong>Your Notes:</strong>
              <p class="ielts-candidate-notes-copy">${escapeHtml(state.candidateNotes)}</p>
            </div>
          ` : ''}
          ${questionDisclosureHtml}
          ${cueCardHtml}
        `;
        primaryActionHtml = `<button type="button" class="btn btn-primary sc-primary-action sc-danger-action" id="ielts-done-speaking-btn">${stitchIcon('stop')}<span>Stop</span></button>`;
      }

      contentHtml = `
        <div class="sc-session-main">
          ${mainHtml}
        </div>
        <div class="sc-session-footer">
          ${primaryActionHtml}
          ${state.status === 'recording' ? `<button type="button" class="btn btn-secondary ielts-skip-active-question sc-skip-action" id="ielts-skip-active-question-btn"><span>Skip question</span>${stitchIcon('skipNext')}</button>` : ''}
        </div>
      `;
    }

    container.innerHTML = `
      <section class="card ielts-session-card sc-ui sc-ielts sc-session">
        <div class="ielts-session-topbar">
          <span class="ielts-badge-part sc-badge sc-badge-${escapeHtml(badge.tone)}">${badge.live ? '<span class="sc-live-dot" aria-hidden="true"></span>' : ''}<span>${escapeHtml(badge.label)}</span></span>
          <span class="ielts-session-health-indicator">${renderApiHealthLamp('IELTS test', [{ name: 'Voice / TTS', connected: summary.slots.voice_tts.label === 'Online AI', fallbackAvailable: false }, { name: 'IELTS Speech Recognition / STT', connected: summary.slots.ielts_stt.label === 'Online AI' }, { name: 'IELTS Evaluator', connected: summary.slots.llm_evaluator.label === 'Online AI' }], '<span class="ielts-api-status-dot" aria-hidden="true"></span>')}</span>
          ${state.status !== 'evaluating' ? `<button type="button" class="ielts-session-close" id="ielts-cancel-test-btn" aria-label="Quit test" title="Quit test">${stitchIcon('close')}</button>` : '<span class="ielts-session-close-placeholder"></span>'}
        </div>
        ${state.status === 'evaluating' ? '' : progressHtml}
        ${contentHtml}
      </section>
    `;

    bindApiHealthLamps(container);
    void isBuiltInVoiceGeneratorAvailable('en-US').then(available => {
      if (container.isConnected) setApiHealthLampFallbackAvailability(container, 'IELTS test', available);
    });
    // Bind event handlers
    container.querySelector<HTMLButtonElement>('#ielts-cancel-test-btn')?.addEventListener('click', () => {
      void confirmInApp({
        title: 'Quit this test?',
        message: 'Your answers saved so far will remain in the session history. You can return to the question library.',
        confirmLabel: 'Quit test',
        cancelLabel: 'Keep practising',
        tone: 'danger'
      }).then((confirmed) => {
        if (confirmed) ieltsSessionEngine.cancelSession();
      });
    });

    container.querySelector<HTMLButtonElement>('#ielts-skip-prep-btn')?.addEventListener('click', () => {
      ieltsSessionEngine.skipPart2Prep();
    });

    const notesArea = container.querySelector<HTMLTextAreaElement>('#ielts-prep-notes');
    if (notesArea) {
      notesArea.addEventListener('input', () => {
        ieltsSessionEngine.setCandidateNotes(notesArea.value);
      });
    }

    container.querySelector<HTMLButtonElement>('#ielts-retry-step-btn')?.addEventListener('click', () => {
      ieltsSessionEngine.retryCurrentStep().catch(() => {});
    });

    container.querySelector<HTMLButtonElement>('#ielts-error-quit-btn')?.addEventListener('click', () => {
      ieltsSessionEngine.cancelSession();
    });

    container.querySelector<HTMLButtonElement>('#ielts-rerecord-btn')?.addEventListener('click', () => {
      ieltsSessionEngine.reRecordCurrentStep().catch(() => {});
    });

    container.querySelector<HTMLButtonElement>('#ielts-skip-question-btn')?.addEventListener('click', () => {
      ieltsSessionEngine.skipCurrentStep().catch(() => {});
    });

    container.querySelector<HTMLButtonElement>('#ielts-skip-active-question-btn')?.addEventListener('click', () => {
      const btn = container.querySelector<HTMLButtonElement>('#ielts-skip-active-question-btn');
      if (btn) btn.disabled = true;
      ieltsSessionEngine.skipCurrentStep().catch(() => {
        if (btn) btn.disabled = false;
      });
    });

    container.querySelector<HTMLButtonElement>('#ielts-done-speaking-btn')?.addEventListener('click', () => {
      const btn = container.querySelector<HTMLButtonElement>('#ielts-done-speaking-btn');
      if (btn) btn.disabled = true;
      ieltsSessionEngine.stopRecordingEarly().catch(() => {});
    });
  }

  // Subscribe to engine state changes
  const unsubscribe = ieltsSessionEngine.subscribe((newState) => {
    render(newState);
  });
  // Cleanup: stop any in-progress TTS and pending async operations when user leaves the IELTS view
  return () => {
    unsubscribe();
    stopAllTts();
    const currentStatus = ieltsSessionEngine.getState().status;
    if (currentStatus !== 'idle' && currentStatus !== 'completed') {
      ieltsSessionEngine.cancelSession();
    }
  };
}
