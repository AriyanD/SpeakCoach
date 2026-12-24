import type { ShadowingDifficulty, ShadowingSentence } from '../data/shadowingBank';
import { isSlotConnected, renderApiSetupPanel, slotStatusDetail, type ApiSetupNotice } from './shared/apiSetupNotices';
import { getTranslationLanguageLabel, renderTranslationLanguageOptions } from './shadowing/translationOptions';
import { escapeHtml } from './shared/html';
import { bindApiHealthLamps, renderApiHealthLamp, setApiHealthLampFallbackAvailability } from './shared/apiHealthLamp';
import { isBuiltInVoiceGeneratorAvailable } from '../services/offlineTtsService';
import { maxShadowingSets,
  appendShadowingSet,
  getActiveShadowingSet,
  moveShadowingSet,
  selectShadowingSentence,
  type ShadowingSetHistory
} from '../services/shadowingSetHistory';
import {
  audioRecorder,
  type RecognizerAlternative,
  type RecordedUtterance
} from '../services/audioRecorder';
import {
  scoreShadowingOfflineTier3,
  scoreShadowingTier2,
  type ShadowingScoreReport
} from '../services/shadowingScorer';
import { recordLastShadowingAttempt } from '../services/shadowingTelemetry';
import { loadAppSettings, saveAppSettings, type AppSettings } from '../storage/appSettings';
import type { GlobalTierSummary } from '../services/tierManager';
import { clearPreloadedSentenceAudio, getOfflineAudioPrepBlockReason, playAudioDataUrl, preloadSentenceAudio, speakSentenceWithTierFallback, stopAllTts, isTtsLanguageRequiresApiError } from '../services/ttsService';
import { activateShadowingAudioSet, getActiveShadowingAudioSet } from '../services/shadowingAudioStore';
import type { WordMatchStatus } from '../services/wordAlignment';
import { translateShadowingText, translateShadowingSentenceBatch, askGrammarFollowUp } from '../services/translationService';
import { analyzeWavBase64Vad, type WavVadAnalysisResult } from '../services/wavVadAnalyzer';
import { transcribeWithTier2WhisperOrFallback } from '../services/whisperSttService';
import { getCachedModelWordTimings } from '../services/modelTimingService';
import { generateAiShadowingSentenceBatch } from '../services/shadowingAiGenerator';
import { ShadowingPrefetchScheduler, runShadowingPrefetchBatch } from '../services/shadowingPrefetch';
import { attachScrollRail } from './scrollRail';
import { bindResizableScrollField } from './shadowing/resizableScrollField';
import { parseGrammarExplanation, stripGrammarMarkdown } from './shadowing/grammarFormatting';
import { stitchIcon } from './shared/stitchIcons';
import { SHADOWING_LANGUAGES, getShadowingLanguage, countShadowingLanguageUnits, type ShadowingLanguageCode } from '../data/shadowingLanguages';
import { loadShadowingLanguageHistories, saveShadowingLanguageHistories, getShadowingHistoryForLanguage, createShadowingHistoryForLanguage, setShadowingHistoryForLanguage, loadSelectedShadowingLanguage, saveSelectedShadowingLanguage, type ShadowingLanguageHistories } from '../services/shadowingLanguageHistory';

interface ShadowingState {
  difficulty: ShadowingDifficulty;
  languageCode: ShadowingLanguageCode;
  topicInput: string;
  isGeneratingAi: boolean;
  aiGenerationError: string | null;
  index: number;
  customDrillText: string | null;
  drillWords: string[];
  drillPreviousStatuses: Record<string, { status: WordMatchStatus; accuracyScore: number }>;
  recognizedTranscript: string;
  recognizedConfidence: number;
  recognizedAlternatives: RecognizerAlternative[];
  recognizerError?: string;
  emptyAttemptError: string | null;
  lastRecording: RecordedUtterance | null;
  lastReport: ShadowingScoreReport | null;
  statusMessage: string;
  playbackPopupError: string | null;
  recognizerOutputNotice: string | null;
  navigationNotice: string | null;
  activeModelPlayback: 'normal' | 'slow' | null;
  audioActivity: 'idle' | 'playingModel(normal)' | 'playingModel(slow)' | 'playingWord' | 'playingMine(normal)' | 'playingMine(slow)' | 'recording' | 'stopping/scoring';
  translationText: string;
  translationSourceText: string | null;
  translationTargetLanguage: string;
  autoPlayNextShadowing: boolean;
  autoTranslateSentenceSets: boolean;
  autoDownloadShadowingAudio: boolean;
  ttsPriority: AppSettings['ttsPriority'];
  explainGrammarInTranslationLanguage: boolean;
  wordPlayback: { index: number; phase: 'loading' | 'playing' } | null;
  translationResult: string;
  grammarResult: string;
  grammarChatMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  grammarChatDraft: string;
  grammarChatBusy: boolean;
  grammarChatError: string | null;
  grammarChatToken: number;
  grammarScrollTop: number;
  grammarChatScrollTop: number;
  autoTranslationError: string | null;
  translationMode: 'translate' | 'grammar';
  translationStatus: string | null;
  translationStatusType: 'info' | 'pass' | 'fail';
  isTranslating: boolean;
  forceSpeechApiNotice: boolean;
  reportDetailsOpen: boolean;
  setPanelOpen: boolean;
  translationPanelOpen: boolean;
}

const state: ShadowingState = {
  difficulty: 'easy',
  languageCode: 'en',
  topicInput: '',
  isGeneratingAi: false,
  aiGenerationError: null,
  index: 0,
  customDrillText: null,
  drillWords: [],
  drillPreviousStatuses: {},
  recognizedTranscript: '',
  recognizedConfidence: 0,
  recognizedAlternatives: [],
  recognizerError: undefined,
  emptyAttemptError: null,
  lastRecording: null,
  lastReport: null,
  statusMessage: 'Play the model audio, then record your repetition.',
  playbackPopupError: null,
  recognizerOutputNotice: null,
  navigationNotice: null,
  activeModelPlayback: null,
  audioActivity: 'idle',
  translationText: '',
  translationSourceText: null,
  translationTargetLanguage: 'fa',
  autoPlayNextShadowing: false,
  autoTranslateSentenceSets: false,
  autoDownloadShadowingAudio: false,
  ttsPriority: 'offline-first',
  explainGrammarInTranslationLanguage: false,
  wordPlayback: null,
  translationResult: '',
  grammarResult: '',
  grammarChatMessages: [],
  grammarChatDraft: '',
  grammarChatBusy: false,
  grammarChatError: null,
  grammarChatToken: 0,
  grammarScrollTop: 0,
  grammarChatScrollTop: 0,
  autoTranslationError: null,
  translationMode: 'translate',
  translationStatus: null,
  translationStatusType: 'info',
  isTranslating: false,
  forceSpeechApiNotice: false,
  reportDetailsOpen: false,
  setPanelOpen: false,
  translationPanelOpen: false
};

let sentenceSetHistory: ShadowingSetHistory | null = null;
let sentenceSetHistoryPromise: Promise<ShadowingSetHistory> | null = null;
let sentenceLanguageHistories: ShadowingLanguageHistories = {};
let capacityNotice: number | null = null;
let capacityNoticeTimer: ReturnType<typeof setTimeout> | null = null;
// One-hand button: the next action it performs.
let quickStep: 'play' | 'record' | 'next' = 'play';

const AUTOPLAY_NOTICE_DISMISSED_KEY = 'speakcoach_shadowing_autoplay_notice_dismissed_v1';
let autoPlayNoticeDismissedInSession = false;
function isAutoPlayNoticeDismissed(): boolean {
  if (autoPlayNoticeDismissedInSession) return true;
  try { return localStorage.getItem(AUTOPLAY_NOTICE_DISMISSED_KEY) === 'true'; }
  catch { return false; }
}
function dismissAutoPlayNotice(): void {
  autoPlayNoticeDismissedInSession = true;
  try { localStorage.setItem(AUTOPLAY_NOTICE_DISMISSED_KEY, 'true'); } catch { /* Keep it dismissed for this session if storage is unavailable. */ }
}
function isSpeechApiRelatedError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error ?? '')).replace(/[_-]+/g, ' ');
  return /\b(api|http|status|401|403|404|408|409|429|5\d\d|network|fetch|timeout|endpoint|provider|model|unsupported|not supported|quota|rate.?limit|connection|service unavailable|cors|recognition service)\b/i.test(message);
}
function reopenSpeechApiNoticeForError(error: unknown): void {
  if (isSpeechApiRelatedError(error)) state.forceSpeechApiNotice = true;
}

function getPlaybackFailureMessage(error: unknown): string {
  const detail = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim();
  return detail
    ? `Audio playback failed: ${detail.slice(0, 360)}`
    : 'Audio playback failed. Check Voice / TTS settings and open Troubleshooting for help.';
}

/**
 * Displays the API-required warning beside the player without shifting the layout.
 * A newer playback attempt or leaving Shadowing invalidates the pending dismissal.
 */
function showApiRequiredPlaybackPopup(
  container: HTMLElement,
  summary: GlobalTierSummary,
  error: { locale: string },
  token: number
): void {
  const language = getShadowingLanguage(error.locale.split('-')[0]).label;
  const message = `No compatible offline voice is available or could be verified for ${language}. Connect and test a TTS API in Settings → Voice/TTS, and choose a priority that allows API playback.`;
  state.playbackPopupError = message;
  window.setTimeout(() => {
    if (token === shadowingModelPlaybackToken && state.playbackPopupError === message && container.isConnected) {
      state.playbackPopupError = null;
      renderShadowingView(container, summary);
    }
  }, 6500);
}
async function persistCurrentShadowingHistory(): Promise<void> {
  if (!sentenceSetHistory) return;
  sentenceLanguageHistories = setShadowingHistoryForLanguage(sentenceLanguageHistories, state.languageCode, sentenceSetHistory);
  await saveShadowingLanguageHistories(sentenceLanguageHistories);
}
function ensureSentenceSetHistory(): Promise<ShadowingSetHistory> {
  if (!sentenceSetHistoryPromise) sentenceSetHistoryPromise = (async () => {
    sentenceLanguageHistories = await loadShadowingLanguageHistories();
    const appSettings = await loadAppSettings();
    state.difficulty = appSettings.shadowingDifficulty;
    state.translationTargetLanguage = appSettings.translationTargetLanguage;
    state.autoPlayNextShadowing = appSettings.autoPlayNextShadowing;
    state.autoTranslateSentenceSets = appSettings.autoTranslateSentenceSets;
    state.autoDownloadShadowingAudio = appSettings.autoDownloadShadowingAudio;
    state.ttsPriority = appSettings.ttsPriority;
    state.explainGrammarInTranslationLanguage = appSettings.explainGrammarInTranslationLanguage;
    state.languageCode = await loadSelectedShadowingLanguage();
    const existing = getShadowingHistoryForLanguage(sentenceLanguageHistories, state.languageCode);
    sentenceSetHistory = existing ?? createShadowingHistoryForLanguage(state.languageCode);
    if (!existing) await persistCurrentShadowingHistory();
    return sentenceSetHistory;
  })();
  return sentenceSetHistoryPromise;
}

let shadowingRecordingTimeout: ReturnType<typeof setTimeout> | null = null;
let shadowingModelPlaybackToken = 0;
let shadowingIsStopping = false;
let shadowingPrefetchWindowKey = '';
let shadowingActiveAudioSetId: string | null = null;
let shadowingPrefetchEpoch = 0;
let shadowingTier3FallbackNoticeShown = false;
const shadowingPrefetchScheduler = new ShadowingPrefetchScheduler();
let shadowingPrefetchQueue: Promise<void> = Promise.resolve();
let shadowingViewGeneration = 0;
let shadowingViewMounted = false;
const shadowingScrollRailCleanups = new WeakMap<HTMLElement, Array<() => void>>();
function clearShadowingScrollRails(container: HTMLElement): void {
  shadowingScrollRailCleanups.get(container)?.forEach(cleanup => cleanup());
  shadowingScrollRailCleanups.delete(container);
}
function registerShadowingScrollRail(container: HTMLElement, cleanup: (() => void) | null): void {
  if (!cleanup) return;
  const cleanups = shadowingScrollRailCleanups.get(container) ?? [];
  cleanups.push(cleanup);
  shadowingScrollRailCleanups.set(container, cleanups);
}
const shadowingTranslationRequests = new Set<string>();
const shadowingTranslationFailures = new Set<string>();
let shadowingSettingsSaveQueue: Promise<void> = Promise.resolve();

interface ShadowingAudioGenerationProgress {
  setId: string;
  completed: number;
  total: number;
  failed: number;
  errorMessage: string;
  active: boolean;
}
let shadowingAudioGenerationProgress: ShadowingAudioGenerationProgress | null = null;
let shadowingAudioGenerationToken = 0;
let shadowingAutoplayPrefetchKey = '';
const shadowingAudioSetStatus = new Map<string, 'running' | 'done' | 'failed' | 'interrupted'>();
const shadowingAudioSetRunToken = new Map<string, number>();

function updateShadowingAudioGenerationProgress(container: HTMLElement, progress: ShadowingAudioGenerationProgress): void {
  if (!container.isConnected) return;
  const button = container.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
  if (!button) return;
  const failed = progress.failed > 0;
  const ratio = progress.total > 0 ? Math.max(0, Math.min(1, progress.completed / progress.total)) : 0;
  const offset = 100 * (1 - ratio);
  const icon = `<svg class="sh-auto-audio-progress" xmlns="http://www.w3.org/2000/svg" viewBox="-48 -48 96 96" width="96" height="96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <defs>
      <mask id="sh-auto-audio-arrow-gap" maskUnits="userSpaceOnUse" x="-50" y="-50" width="100" height="100">
        <rect x="-50" y="-50" width="100" height="100" fill="white" stroke="none"/>
        <path d="M-5 -34 H5 V-19.8 H12.75 L0 0 L-12.75 -19.8 H-5 Z" fill="black" stroke="black" stroke-width="8"/>
      </mask>
    </defs>
    <circle r="42" stroke-width="6" opacity="0.25"/>
    <path class="sh-auto-audio-progress-value" d="M0 -42 A42 42 0 1 1 0 42 A42 42 0 1 1 0 -42" pathLength="100" stroke-width="6" stroke-dasharray="100 100" stroke-dashoffset="${offset}"/>
    <path d="M-33 -9 H-21 L4 -22 V22 L-21 9 H-33 Z" stroke-width="3.5" mask="url(#sh-auto-audio-arrow-gap)"/>
    <path d="M15 -8 V8 M23.5 -15 V15 M32 -7 V7" stroke-width="4"/>
    <path d="M-5 -34 H5 V-19.8 H12.75 L0 0 L-12.75 -19.8 H-5 Z" fill="currentColor" stroke-width="2"/>
  </svg>`;
  const count = progress.active ? `${progress.completed}/${progress.total}` : '';
  button.innerHTML = `<span class="sh-auto-audio-icon">${icon}</span><span class="sh-auto-audio-count" aria-hidden="true">${count}</span><span class="sh-auto-audio-error-icon" aria-hidden="true">${failed ? '!' : ''}</span>`;
  button.classList.toggle('is-processing', progress.active);
  button.classList.toggle('has-error', failed);
  button.setAttribute('aria-busy', progress.active ? 'true' : 'false');
  const enabled = button.getAttribute('aria-pressed') === 'true';
  const message = failed
    ? `Audio preparation needs attention: ${progress.completed} of ${progress.total} sentences are ready; ${progress.failed} failed. ${progress.errorMessage || 'Check the selected model and language, then turn this option off and on to retry.'}`
    : progress.active
      ? `Preparing audio for this set: ${progress.completed} of ${progress.total} sentences are ready. You can continue practising while the remaining clips are prepared.`
      : progress.completed >= progress.total
        ? `Audio is ready for all ${progress.total} sentences in this set. Automatic preparation is ${enabled ? 'on for future new sets' : 'off'}.`
        : progress.completed > 0
          ? `Audio preparation paused at ${progress.completed} of ${progress.total} sentences. Turn this option on to continue preparing this set.`
          : enabled
            ? 'Automatic audio preparation is on. The selected set is prepared now, and new or previously saved sets are prepared when selected.'
            : 'Automatic audio preparation is off. Turn it on to prepare this set immediately; new or previously saved sets are prepared when selected.';
  button.dataset.tooltip = message;
  button.title = message;
  button.setAttribute('aria-label', message);
  button.setAttribute('aria-description', 'Hold or focus this button to read what automatic audio preparation does.');
}

// Why automatic audio preparation cannot run right now (null = it can). Refreshed
// asynchronously after every render; the click handler reads this cached value.
let autoAudioBlockReason: string | null = null;
let shadowingAudioSettingsRevision = 0;
const DETERMINISTIC_AUDIO_PREP_ERROR = /not installed|does not support|not supported on this device|Android system voice only/i;

function getAudioPrepPriorityBlockReason(priority: AppSettings['ttsPriority']): string | null {
  if (priority === 'api-first') {
    return 'Unavailable with API priority: this button only generates offline audio in the background. Change Speech source priority to Built-in Voice Generator first to use it.';
  }
  if (priority === 'android-only') {
    return 'Speech source priority is set to Android system voice only. Choose an option that includes the offline voice in Settings → Offline voice setting.';
  }
  return null;
}

function applyAutoAudioAvailability(container: HTMLElement, reason: string | null): void {
  const button = container.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
  if (!button) return;
  button.classList.toggle('is-unavailable', Boolean(reason));
  button.hidden = Boolean(reason);
  button.setAttribute('aria-hidden', String(Boolean(reason)));
  button.setAttribute('aria-disabled', String(Boolean(reason)));
  if (reason) {
    button.dataset.unavailableReason = reason;
    if (button.dataset.availableTooltip === undefined) button.dataset.availableTooltip = button.title;
    const message = `Unavailable: ${reason}`;
    button.title = message;
    button.dataset.tooltip = message;
    button.setAttribute('aria-label', message);
  } else if (button.dataset.unavailableReason !== undefined) {
    delete button.dataset.unavailableReason;
    const restored = button.dataset.availableTooltip ?? '';
    delete button.dataset.availableTooltip;
    button.title = restored;
    button.dataset.tooltip = restored;
    button.setAttribute('aria-label', restored);
  }
}

function startShadowingAudioSetGeneration(
  container: HTMLElement,
  set: { id: string; createdAt?: number; sentences: ShadowingSentence[] },
  languageCode: string,
  difficulty: ShadowingDifficulty
): void {
  const setId = `${languageCode}:${difficulty}:${set.id}`;
  const status = shadowingAudioSetStatus.get(setId);
  if (status === 'running' || status === 'done' || status === 'failed') return;
  const requestToken = ++shadowingAudioGenerationToken;
  const locale = getShadowingLanguage(languageCode).locale;
  void Promise.all([getOfflineAudioPrepBlockReason(locale), loadAppSettings()]).then(([reason, latestSettings]) => {
    if (requestToken !== shadowingAudioGenerationToken || !container.isConnected || state.languageCode !== languageCode ||
        (!state.autoDownloadShadowingAudio && !latestSettings.autoDownloadShadowingAudio)) return;
    state.autoDownloadShadowingAudio = state.autoDownloadShadowingAudio || latestSettings.autoDownloadShadowingAudio;
    state.ttsPriority = latestSettings.ttsPriority;
    const blockReason = reason ?? getAudioPrepPriorityBlockReason(latestSettings.ttsPriority);
    autoAudioBlockReason = blockReason;
    applyAutoAudioAvailability(container, blockReason);
    if (blockReason) return;
    void runShadowingAudioSetGeneration(container, set, languageCode, difficulty, requestToken);
  }).catch(() => undefined);
}

async function runShadowingAudioSetGeneration(
  container: HTMLElement,
  set: { id: string; createdAt?: number; sentences: ShadowingSentence[] },
  languageCode: string,
  difficulty: ShadowingDifficulty,
  token: number
): Promise<void> {
  // This batch operation is intentionally offline-only; it must never bypass
  // the user's API-first source priority by generating local audio in background.
  const latestSettings = await loadAppSettings();
  if (token !== shadowingAudioGenerationToken || !container.isConnected || state.languageCode !== languageCode || !state.autoDownloadShadowingAudio) return;
  state.ttsPriority = latestSettings.ttsPriority;
  const priorityBlockReason = getAudioPrepPriorityBlockReason(state.ttsPriority);
  if (priorityBlockReason) {
    const toggle = container.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
    autoAudioBlockReason = priorityBlockReason;
    applyAutoAudioAvailability(container, priorityBlockReason);
    toggle?.classList.add('is-off');
    toggle?.classList.remove('is-on');
    toggle?.setAttribute('aria-pressed', 'false');
    return;
  }
  const setId = `${languageCode}:${difficulty}:${set.id}`;
  const status = shadowingAudioSetStatus.get(setId);
  if (status === 'running' || status === 'done' || status === 'failed') return;
  const locale = getShadowingLanguage(languageCode).locale;
  const progress: ShadowingAudioGenerationProgress = {
    setId, completed: 0, total: set.sentences.length, failed: 0, errorMessage: '', active: true
  };
  shadowingAudioSetStatus.set(setId, 'running');
  shadowingAudioSetRunToken.set(setId, token);
  let interrupted = false;
  shadowingAudioGenerationProgress = progress;
  updateShadowingAudioGenerationProgress(container, progress);
  void (async () => {
    try {
      await activateShadowingAudioSet(setId, { createdAt: set.createdAt });
      for (const sentence of set.sentences) {
        if (token !== shadowingAudioGenerationToken) { interrupted = true; break; }
        let saved = false;
        let setChanged = false;
        for (let attempt = 0; attempt < 3 && !saved; attempt++) {
          if (token !== shadowingAudioGenerationToken) { interrupted = true; break; }
          try {
            // The active set generation can change while a sentence is being
            // synthesized or played. Read it again for every retry so a valid
            // completed clip is not discarded because an older generation token
            // was captured before the set changed.
            const activeAudioSet = await getActiveShadowingAudioSet();
            if (activeAudioSet.setId !== setId) { setChanged = true; break; }
            saved = await preloadSentenceAudio(sentence.text, {
              locale,
              offlineOnly: true,
              onError: error => { progress.errorMessage = error instanceof Error ? error.message : String(error); },
              shadowingSetAudio: { setId, generation: activeAudioSet.generation, kind: 'sentence' }
            });
            if (!saved && !progress.errorMessage) {
              progress.errorMessage = 'Check that the selected offline model is downloaded and supports this language, or that an online TTS API is configured.';
            }
            if (!saved && DETERMINISTIC_AUDIO_PREP_ERROR.test(progress.errorMessage)) break;
            if (!saved && attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
          } catch (error) {
            progress.errorMessage = error instanceof Error ? error.message : String(error);
            console.warn('[Shadowing] Could not prepare generated sentence audio.', progress.errorMessage);
            if (DETERMINISTIC_AUDIO_PREP_ERROR.test(progress.errorMessage)) break;
            if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
          }
        }
        if (setChanged) { interrupted = true; break; }
        if (token !== shadowingAudioGenerationToken) { interrupted = true; break; }
        if (saved) progress.completed++;
        else progress.failed++;
        updateShadowingAudioGenerationProgress(container, progress);
      }
    } catch (error) {
      progress.failed += Math.max(0, progress.total - progress.completed - progress.failed);
      progress.errorMessage = error instanceof Error ? error.message : String(error);
      console.warn('[Shadowing] Automatic sentence-audio preparation failed.', error);
    } finally {
      if (shadowingAudioSetRunToken.get(setId) === token) {
        shadowingAudioSetStatus.set(setId, interrupted ? 'interrupted' : progress.failed > 0 ? 'failed' : 'done');
      }
      if (token === shadowingAudioGenerationToken) {
        progress.active = false;
        updateShadowingAudioGenerationProgress(container, progress);
      }
    }
  })();
}

function clearShadowingRecordingTimer(): void {
  if (shadowingRecordingTimeout) clearTimeout(shadowingRecordingTimeout);
  shadowingRecordingTimeout = null;
}

function isAudioCaptureBusy(): boolean {
  return audioRecorder.isRecording() || shadowingIsStopping || state.audioActivity === 'recording' || state.audioActivity === 'stopping/scoring';
}
function isAudioPlaybackActive(): boolean {
  return state.audioActivity.startsWith('playing');
}
function setShadowingCaptureControlsDisabled(container: HTMLElement, disabled: boolean): void {
  container.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('button, select').forEach(control => {
    if (control.id === 'sh-stop-score-btn') return;
    control.disabled = disabled;
    control.setAttribute('aria-disabled', String(disabled));
  });
}

function clearAttemptState(): void {
  quickStep = 'play';
  clearShadowingRecordingTimer();
  state.navigationNotice = null;
  state.recognizerOutputNotice = null;
  state.recognizedTranscript = '';
  state.recognizedConfidence = 0;
  state.recognizedAlternatives = [];
  state.recognizerError = undefined;
  state.emptyAttemptError = null;
  state.lastRecording = null;
  state.lastReport = null;
}

type QuickMode = 'play' | 'playing' | 'record' | 'stop' | 'next';

function renderQuickButton(side: 'left' | 'right', mode: QuickMode, disabled: boolean): string {
  const [label, classes, icon] = {
    play: ['play sentence', 'btn-primary sh-play-main-btn', '<path d="m8 5 11 7-11 7z"/>'],
    playing: ['stop playback', 'btn-primary sh-play-main-btn is-playing', '<path d="M7 7h10v10H7z"/>'],
    record: ['record', 'btn-record', ''],
    stop: ['stop and score', 'btn-record is-recording', '<path d="M7 7h10v10H7z"/>'],
    next: ['next sentence', 'btn-secondary', '<path d="M19 5v14M5 5l10 7L5 19z"/>']
  }[mode];
  const name = `${side === 'left' ? 'Left' : 'Right'} hand: ${label}`;
  return `<button type="button" class="btn sh-quick-btn ${classes}" id="sh-quick-${side}" data-mode="${mode}" aria-label="${name}" title="${name}" ${disabled ? 'disabled' : ''}>${icon ? `<svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>` : stitchIcon('mic')}</button>`;
}

function renderReplayButtons(hasRecording: boolean, audioBusy: boolean, playbackActive: boolean): string {
  return hasRecording
    ? `<button type="button" class="btn btn-secondary" id="sh-replay-my-audio-btn" ${audioBusy || (playbackActive && state.audioActivity !== 'playingMine(normal)') ? 'disabled' : ''}>
         <svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg> Replay My Recording
       </button>
       <button type="button" class="btn btn-secondary" id="sh-replay-my-slow-btn" ${audioBusy || (playbackActive && state.audioActivity !== 'playingMine(slow)') ? 'disabled' : ''}>
         ${stitchIcon('turtle', 'sh-inline-icon')} Replay My Recording Slow (0.75x)
       </button>`
    : `<button type="button" class="btn btn-secondary" id="sh-replay-my-audio-btn" disabled title="No audio kept in System SpeechRecognizer mode">
         <svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4Zm13-1 4 6m0-6-4 6"/></svg> Replay My Recording (Disabled in Offline Mode)
       </button>`;
}

function renderVadWaveformSection(vad?: WavVadAnalysisResult): string {
  if (!vad || vad.waveformBins.length === 0) return '';

  const barsHtml = vad.waveformBins
    .map((b) => {
      const hPct = Math.max(12, Math.round(b.amplitude * 100));
      return `<div class="vad-bar ${escapeHtml(b.state)}" data-vad-state="${escapeHtml(b.state)}" style="height: ${escapeHtml(String(hPct))}%" title="${escapeHtml(String(b.startMs))}-${escapeHtml(String(b.endMs))}ms (${escapeHtml(b.state)})"></div>`;
    })
    .join('');

  const pausesText =
    vad.midSentencePauses.length > 0
      ? vad.midSentencePauses
          .map((p, idx) => `#${escapeHtml(String(idx + 1))}: ${escapeHtml(String(p.durationMs))} ms (@${escapeHtml(String(p.startMs))}–${escapeHtml(String(p.endMs))} ms)`)
          .join(' · ')
      : 'None detected';

  return `
    <div class="vad-box" id="sh-vad-summary">
      <div class="card-header vad-report-header">
        <span class="slot-summary-title"><svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h3l2-6 4 12 3-9 2 3h4"/></svg> Waveform &amp; Voice Activity (Approximate)</span>
        <span class="tier-badge offline">Approximate VAD</span>
      </div>
      <div class="card-subtitle" id="sh-vad-metrics">
        Speech: <strong>${escapeHtml(String(vad.speechDurationMs))} ms</strong> (Expected: ${escapeHtml(String(vad.expectedDurationMs))} ms · Rate: ${escapeHtml(String(Math.round(
          vad.speakingRateRatio * 100
        )))}% ${escapeHtml(vad.speakingRateLabel)}) ·
        Leading Silence: <strong>${escapeHtml(String(vad.leadingSilenceMs))} ms</strong> ·
        Trailing Silence: <strong>${escapeHtml(String(vad.trailingSilenceMs))} ms</strong>
      </div>
      <div class="card-subtitle vad-pauses" id="sh-vad-pauses">
        Mid-Sentence Pauses (${escapeHtml(String(vad.midSentencePauses.length))}): <strong>${escapeHtml(pausesText)}</strong>
      </div>
      <div class="vad-waveform" id="sh-vad-waveform">
        ${barsHtml}
      </div>
      <div class="card-subtitle vad-legend">
        Legend: <span class="vad-legend-speech">■ Speech</span> ·
        <span class="vad-legend-pause">■ Pause Marker</span> ·
        <span class="vad-legend-silence">■ Leading/Trailing Silence</span>
      </div>
    </div>
  `;
}

function renderReportHtml(report: ShadowingScoreReport, hasRecording: boolean, drillMode = false, previousStatuses: Record<string, { status: WordMatchStatus; accuracyScore: number }> = {}, audioBusy = false, playbackActive = false, wordPlayback = false): string {
  const isOfflineMode = report.activeTier.tier === 3 || report.activeTier.label === 'Basic offline';

  const chipsHtml = report.words
    .map((w, wordIndex) => {
      const text =
        w.status === 'extra' ? `+${w.spokenWord}` : w.referenceWord ?? w.spokenWord ?? '';
      const statusMark = w.status === 'match' ? '✓' : w.status === 'mispronounced' ? '!' : w.status === 'missing' ? '−' : '+';
      const speedBadge =
        !drillMode && !isOfflineMode && w.speedLabel
          ? `<span class="speed-tag ${escapeHtml(w.speedLabel.replace(' ', '-'))}">${escapeHtml(w.speedLabel)}</span>`
          : '';
      const durationText = !drillMode && !isOfflineMode && w.spokenDurationMs ? ` · ${escapeHtml(String(w.spokenDurationMs))}ms` : '';
      const previous = w.referenceWord ? previousStatuses[w.referenceWord] : undefined;
      const rank: Record<WordMatchStatus, number> = { missing: 0, mispronounced: 1, match: 2, extra: -1 };
      const currentQuality = rank[w.status] * 100 + w.accuracyScore;
      const previousQuality = previous ? rank[previous.status] * 100 + previous.accuracyScore : 0;
      const progress = drillMode && previous ? (currentQuality > previousQuality + 5 ? 'Improved' : currentQuality < previousQuality - 5 ? 'Needs work' : 'No change') : '';
      const meta =
        w.status === 'missing'
          ? 'missing'
          : w.status === 'extra'
            ? `extra${durationText}`
            : `${escapeHtml(String(w.accuracyScore))}%${durationText}`;
      const replayText = (w.referenceWord ?? w.spokenWord ?? '').trim();
      const activeWord = state.wordPlayback?.index === wordIndex;
      return `
        <button type="button" class="word-chip ${escapeHtml(w.status)} ${activeWord ? 'sh-word-pending' : ''}" data-word-status="${escapeHtml(w.status)}" data-word-index="${escapeHtml(String(wordIndex))}" data-word-replay="${escapeHtml(replayText)}" ${activeWord && state.wordPlayback?.phase === 'loading' ? 'aria-busy="true"' : ''} aria-label="Play pronunciation of ${escapeHtml(replayText)}" ${replayText && !audioBusy && (!playbackActive || (wordPlayback && activeWord)) ? '' : 'disabled'}>
          <span class="word-chip-status" aria-hidden="true">${statusMark}</span>
          <span>${escapeHtml(text)}</span>
          ${activeWord && state.wordPlayback?.phase === 'loading' ? '<span class="sh-word-spinner" aria-hidden="true"></span>' : ''}${speedBadge}
          <span class="word-chip-meta">${escapeHtml(meta)}</span>${progress ? `<span class="drill-word-progress">${escapeHtml(progress)}</span>` : ""}
        </button>
      `;
    })
    .join('');

  const timingSectionHtml = isOfflineMode
    ? `<div class="status-box info sh-offline-timing-disabled" id="sh-offline-timing-disabled">
         <svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg> <strong>Word timing &amp; recording replay disabled in System SpeechRecognizer mode:</strong> Android's system SpeechRecognizer returns transcript text only to SpeakCoach in this mode; the OS recognition service controls audio processing and may require network access. Configure an online Whisper STT slot for recording replay and per-word timing.
       </div>`
    : `<div class="timing-bars-list" id="sh-timing-bars">
         ${report.words
           .filter((w) => w.referenceWord)
           .map((w) => {
             const exp = w.expectedDurationMs ?? 300;
             const spk = w.spokenDurationMs ?? 0;
             const ratioPct = Math.min(220, Math.round((spk / Math.max(100, exp)) * 100));
             const barWidth = Math.min(100, Math.round((ratioPct / 180) * 100));
             const speedClass = w.speedLabel ? w.speedLabel.replace(' ', '-') : 'ok';
             const speedText = w.speedLabel ? ` · Speed: ${w.speedLabel}` : '';
             const spokenTimes =
               w.spokenStartMs !== undefined
                 ? `Spoken: ${w.spokenStartMs}–${w.spokenEndMs ?? (w.spokenStartMs + spk)} ms (${spk} ms)`
                 : `Spoken: ${spk} ms`;
             const modelTimes = `Ref: ${w.expectedStartMs ?? 0}–${w.expectedEndMs ?? ((w.expectedStartMs ?? 0) + exp)} ms (${exp} ms)`;

             return `
               <div class="timing-row">
                 <div class="timing-row-head">
                   <span>
                     <strong>${escapeHtml(w.referenceWord ?? '')}</strong> (${escapeHtml(w.status)})
                     ${w.speedLabel ? `<span class="speed-pill ${escapeHtml(speedClass)}">${escapeHtml(w.speedLabel)}</span>` : ''}
                   </span>
                   <span>${escapeHtml(spokenTimes)} vs ${escapeHtml(modelTimes)} (${escapeHtml(String(ratioPct))}%)${escapeHtml(speedText)}</span>
                 </div>
                 <div class="timing-track">
                   <div class="timing-fill ${escapeHtml(speedClass)}" style="width: ${escapeHtml(String(barWidth))}%"></div>
                 </div>
               </div>
             `;
           })
           .join('')}
       </div>`;

  return `
    <details id="sh-score-card" class="sh-score-card sh-detailed-report" data-has-recording="${hasRecording}" ${state.reportDetailsOpen ? 'open' : ''}>
      <summary class="sh-detailed-report-summary">
        <h2 class="card-title">Detailed Report</h2>
        <span class="card-subtitle sh-report-subtitle">
          Scored via <strong>${escapeHtml(report.activeTier.detailLabel)}</strong> · Overall Pace: <strong>${escapeHtml(String(Math.round(
            report.overallPaceRatio * 100
          )))}% (${escapeHtml(report.overallPaceLabel)})</strong>
        </span>
        <span class="tier-badge ${report.activeTier.label === 'Online AI' ? 'online' : 'offline'}">
          <span class="tier-dot"></span>
          ${escapeHtml(report.activeTier.label)}
        </span>
        ${stitchIcon('chevronDown', 'sc-chevron')}
      </summary>
      <div class="sh-detailed-report-body">

      ${
        report.approximateNotice
          ? `<div class="status-box info" id="sh-tier3-notice">${escapeHtml(report.approximateNotice)}</div>`
          : ''
      }

      <div class="score-metrics-grid ${drillMode ? 'sh-drill-metrics' : ''}">
        ${drillMode ? `
          <div class="metric-tile metric-tile-overall">
            <div class="metric-value" id="sh-pron-score">${escapeHtml(String(report.pronunciationScore))}</div>
            <div class="metric-label">Word match</div>
          </div>
        ` : `
          <div class="metric-tile metric-tile-overall"><div class="metric-value" id="sh-overall-score">${escapeHtml(String(report.overallScore))}</div><div class="metric-label">Overall score</div></div>
          <div class="metric-tile"><div class="metric-value" id="sh-pron-score">${escapeHtml(String(report.pronunciationScore))}</div><div class="metric-label">${report.activeTier.tier >= 2 ? 'Word match' : 'Pronunciation assessment'}</div></div>
          <div class="metric-tile"><div class="metric-value" id="sh-fluency-score">${escapeHtml(String(report.fluencyScore))}</div><div class="metric-label">Fluency${isOfflineMode ? ' (approx.)' : ''}</div></div>
          <div class="metric-tile"><div class="metric-value" id="sh-pace-score">${escapeHtml(String(report.paceScore))}</div><div class="metric-label">Pace${isOfflineMode ? ' (approx.)' : ''} (${escapeHtml(report.overallPaceLabel)})</div></div>
          <div class="metric-tile"><div class="metric-value" id="sh-complete-score">${escapeHtml(String(report.completenessScore))}%</div><div class="metric-label">Completeness</div></div>
        `}
      </div>

      <p class="word-replay-help" id="sh-word-replay-help">Tap any word below to hear its pronunciation separately.</p>
      <div class="word-tokens-wrap" id="sh-word-chips">
        ${chipsHtml}
      </div>


      ${drillMode ? '' : isOfflineMode
        ? `${renderVadWaveformSection(report.vadAnalysis)}${timingSectionHtml}`
        : `<details class="sh-timing-details">
            <summary>Timing &amp; voice activity details</summary>
            ${renderVadWaveformSection(report.vadAnalysis)}
            ${timingSectionHtml}
          </details>`}
      </div>
    </details>
  `;
}

function renderGrammarExplanationHtml(text: string, languageCode: string): string {
  return parseGrammarExplanation(text, languageCode).map(section =>
    '<section class="sh-grammar-section sh-grammar-section-' + escapeHtml(section.id) + '"><h3>' + escapeHtml(section.title) + '</h3><div class="sh-grammar-section-content" dir="auto">' + escapeHtml(section.content).replace(/\n/g, '<br>') + '</div></section>'
  ).join('');
}

export function renderShadowingView(
  container: HTMLElement,
  summary: GlobalTierSummary
): () => void {
  const viewGeneration = ++shadowingViewGeneration;
  const audioSettingsRevision = shadowingAudioSettingsRevision;
  if (!sentenceSetHistory) {
    container.innerHTML = '<div class="shadowing-page shadowing-main-card"><p class="card-subtitle" role="status">Preparing your offline sentence library…</p></div>';
    void ensureSentenceSetHistory().then(history => {
      sentenceSetHistory = history;
      if (viewGeneration === shadowingViewGeneration) renderShadowingView(container, summary);
    }).catch(error => {
      if (viewGeneration !== shadowingViewGeneration) return;
      sentenceSetHistoryPromise = null;
      container.innerHTML = '<div class="shadowing-page shadowing-main-card"><div class="status-box fail" role="alert">Could not load the sentence library. Please restart the app and try again.</div></div>';
      console.error('[SpeakCoach] Shadowing history initialization failed.', error);
    });
    return () => { shadowingViewGeneration++; stopAllTts(); shadowingPrefetchWindowKey = ''; shadowingPrefetchScheduler.reset(); };
  }
  if (!shadowingViewMounted) {
    shadowingViewMounted = true;
    // Settings can change while the learner visits the Settings screen. Refresh
    // the source priority once on each return to Shadowing, not on every UI redraw.
    void loadAppSettings().then(settings => {
      if (viewGeneration !== shadowingViewGeneration) return;
      if (state.ttsPriority !== settings.ttsPriority) {
        state.ttsPriority = settings.ttsPriority;
        renderShadowingView(container, summary);
      }
    }).catch(() => {});
  }
  const activeHistory = sentenceSetHistory[state.difficulty];
  const activeSet = activeHistory.sets.length ? getActiveShadowingSet(sentenceSetHistory, state.difficulty) : undefined;
  state.index = activeHistory.activeSentenceIndex;
  const sentence: ShadowingSentence | undefined = activeSet?.sentences[state.index];
  const hasSentence = !!sentence;
  const targetText = state.customDrillText ?? sentence?.text ?? '';
  const translationSource = state.customDrillText ?? sentence?.text ?? '';
  if (state.translationSourceText !== translationSource) {
    state.translationSourceText = translationSource;
    state.translationText = translationSource;
    state.translationResult = '';
    state.grammarResult = '';
    state.grammarChatMessages = [];
    state.grammarChatDraft = '';
    state.grammarChatBusy = false;
    state.grammarChatError = null;
    state.grammarChatToken++;
    state.translationStatus = null;
    state.translationStatusType = 'info';
    state.autoTranslationError = null;
    state.grammarScrollTop = 0;
    state.grammarChatScrollTop = 0;
  }
  const persistShadowingSettings = (settings: Partial<AppSettings> = {}): Promise<AppSettings> => {
    const snapshot = {
      ...settings,
      autoPlayNextShadowing: state.autoPlayNextShadowing,
      autoTranslateSentenceSets: state.autoTranslateSentenceSets,
      autoDownloadShadowingAudio: state.autoDownloadShadowingAudio,
      explainGrammarInTranslationLanguage: state.explainGrammarInTranslationLanguage
    };
    const save = shadowingSettingsSaveQueue.then(() => saveAppSettings(snapshot));
    shadowingSettingsSaveQueue = save.then(() => undefined, () => undefined);
    return save;
  };
  const targetExpectedDurationMs = state.customDrillText
    ? Math.max(1200, countShadowingLanguageUnits(state.customDrillText, state.languageCode) * 480)
    : sentence?.expectedTotalDurationMs ?? 3500;
  const selectedLanguage = getShadowingLanguage(state.languageCode);
  const activeAudioSetId = activeSet ? `${state.languageCode}:${state.difficulty}:${activeSet.id}` : null;
  const activeAudioBuild = activeAudioSetId && shadowingAudioGenerationProgress?.setId === activeAudioSetId
    ? shadowingAudioGenerationProgress
    : null;
  const activeAudioProgressOffset = activeAudioBuild?.total
    ? 100 * (1 - Math.max(0, Math.min(1, activeAudioBuild.completed / activeAudioBuild.total)))
    : 100;
  const autoAudioUnavailable = state.ttsPriority === 'api-first';
  const autoAudioTooltip = autoAudioUnavailable
    ? 'Unavailable with API priority: this button only generates offline audio in the background. Change Speech source priority to Built-in Voice Generator first to use it.'
    : state.autoDownloadShadowingAudio
      ? 'ON: Prepare the selected set now, and prepare new or previously saved sets whenever you select them.'
      : 'OFF: Turn on to prepare the selected set immediately and prepare new or previously saved sets whenever you select them.';
  const audioSetContextPromise = activeAudioSetId
    ? activateShadowingAudioSet(activeAudioSetId, { createdAt: activeSet?.createdAt }).then(generation => ({ setId: activeAudioSetId, generation }))
    : Promise.resolve(null);
  // Stable identity is the persisted sentence-set ID, not view lifecycle or the first sentence.
  const prefetchWindowKey = `${activeAudioSetId ?? 'none'}:${state.customDrillText ?? ''}`;
  if (activeAudioSetId !== shadowingActiveAudioSetId) {
    if (shadowingActiveAudioSetId && shadowingAudioSetStatus.get(shadowingActiveAudioSetId) === 'running') {
      shadowingAudioSetStatus.set(shadowingActiveAudioSetId, 'interrupted');
    }
    shadowingAudioGenerationToken++;
    shadowingActiveAudioSetId = activeAudioSetId;
    clearPreloadedSentenceAudio(); // Clear RAM-only entries only on a real active-set change.
  }
  if (prefetchWindowKey !== shadowingPrefetchWindowKey) {
    shadowingPrefetchWindowKey = prefetchWindowKey;
    shadowingPrefetchEpoch++;
    shadowingAutoplayPrefetchKey = '';
    shadowingPrefetchScheduler.reset(0);
  }
  const enqueueShadowingPrefetch = (indices: number[]): void => {
    if (!activeSet || !indices.length) return;
    const queue = indices.map(index => activeSet.sentences[index]).filter((item): item is ShadowingSentence => Boolean(item));
    if (!queue.length) return;
    const queuedEpoch = shadowingPrefetchEpoch;
    shadowingPrefetchQueue = shadowingPrefetchQueue.then(async () => {
      if (queuedEpoch !== shadowingPrefetchEpoch) return;
      const context = await audioSetContextPromise;
      if (!context) return;
      const completed = await runShadowingPrefetchBatch(queue, async (item) => {
        if (queuedEpoch !== shadowingPrefetchEpoch) return false;
        const settings = await loadAppSettings();
        if (!settings.prefetchShadowingAudio && !state.autoPlayNextShadowing) return false;
        return preloadSentenceAudio(item.text, {
          locale: selectedLanguage.locale,
          // Shadowing playback should use the selected local model first when
          // preparing the next sentences; online TTS remains the safe fallback.
          preferOfflineModel: true,
          shadowingSetAudio: { ...context, kind: 'sentence' }
        });
      });
      if (queuedEpoch !== shadowingPrefetchEpoch) return;
      shadowingPrefetchScheduler.completeBatch(completed);
      // If the learner crossed the next position threshold while this serial
      // batch was running, release the next window now instead of waiting for
      // another practice score or user action.
      if (completed === queue.length && queuedEpoch === shadowingPrefetchEpoch) {
        const followUp = shadowingPrefetchScheduler.reachPosition(state.index, activeSet.sentences.length);
        if (followUp.length) enqueueShadowingPrefetch(followUp);
      }
    });
  };
  const startShadowingPrefetch = (): void => {
    if (!activeSet || state.customDrillText) return;
    void loadAppSettings().then(settings => {
      if (prefetchWindowKey !== shadowingPrefetchWindowKey || (!settings.prefetchShadowingAudio && !state.autoPlayNextShadowing)) return;
      if (state.autoPlayNextShadowing) {
        const positionKey = `${activeAudioSetId ?? 'none'}:${state.index}`;
        if (positionKey !== shadowingAutoplayPrefetchKey) {
          shadowingAutoplayPrefetchKey = positionKey;
          const start = state.index + 1;
          const next = Array.from({ length: Math.min(4, activeSet.sentences.length - start) }, (_, offset) => start + offset);
          enqueueShadowingPrefetch(next);
        }
      } else {
        shadowingAutoplayPrefetchKey = '';
      }
      if (shadowingAudioSetStatus.get(activeAudioSetId ?? '') !== 'running') {
        enqueueShadowingPrefetch(shadowingPrefetchScheduler.reachPosition(state.index, activeSet.sentences.length));
      }
    }).catch(() => {
      // Fail closed: do not spend provider quota when the preference cannot be read.
    });
  };
  // The navigation belongs to the same app root as this view. Avoid a global
  // lookup, which can update another mounted app instance (or a stale test root).
  const ieltsNavButton = container.parentElement?.querySelector<HTMLButtonElement>('#nav-ielts') ?? null;
  if (ieltsNavButton) {
    // IELTS remains available regardless of the selected Shadowing language.
    ieltsNavButton.disabled = false;
    ieltsNavButton.title = 'IELTS practice';
    ieltsNavButton.removeAttribute('aria-disabled');
  }

  const isRec = audioRecorder.isRecording();
  const isStopping = shadowingIsStopping;
  const isCaptureBusy = isAudioCaptureBusy();
  const isPlaybackActive = isAudioPlaybackActive();
  const isWordPlayback = state.audioActivity === 'playingWord';
  const scoringTier = summary.slots.pronunciation_scoring;
  const hasLanguageSentenceSet = activeHistory.sets.length > 0;
  // Set controls are needed about once per 20 sentences, so they stay collapsed while a set exists.
  const isSetPanelOpen = state.setPanelOpen || !hasLanguageSentenceSet;
  const setPosition = activeSet ? activeHistory.sets.findIndex(set => set.id === activeSet.id) + 1 : 0;

  const drillMode = Boolean(state.customDrillText);
  const drillWords = state.lastReport?.words.filter(word => word.referenceWord) ?? [];
  const drillCorrect = drillWords.filter(word => word.status === 'match').length;
  const weakReferenceWords = [...new Set(state.lastReport?.words.filter(word => word.referenceWord && word.status !== 'match').map(word => word.referenceWord!) ?? [])];
  const remainingDrillWords = [...new Set(drillWords.filter(word => word.status !== 'match').map(word => word.referenceWord!).filter(Boolean))];
  const weakActionHtml = state.lastReport ? (drillMode
    ? remainingDrillWords.length
      ? `<div class="sh-retry-weak-actions"><button type="button" class="btn btn-primary" id="sh-retry-weak-btn" ${isCaptureBusy || isPlaybackActive ? 'disabled' : ''}><span>Retry remaining weak words</span> (<span>${escapeHtml(String(remainingDrillWords.length))}</span>)</button></div>`
      : '<p class="sh-drill-success" role="status">All target words matched.</p>'
    : weakReferenceWords.length
      ? `<div class="sh-retry-weak-actions"><button type="button" class="btn btn-primary" id="sh-retry-weak-btn" ${isCaptureBusy || isPlaybackActive ? 'disabled' : ''}><span>${weakReferenceWords.length === 1 ? 'Practice weak word' : 'Retry weak words'}</span> ${weakReferenceWords.length === 1 ? '' : `(<span>${escapeHtml(String(weakReferenceWords.length))}</span>)`}</button></div>`
      : '') : '';
  const resultStripHtml = state.lastReport ? `
    <div class="sh-result-strip" role="group" aria-label="Latest recording result">
      <div class="sh-result-strip-score" role="status" aria-live="polite">
        ${drillMode ? `<strong>Correct words</strong><span id="sh-drill-correct-count">${escapeHtml(String(drillCorrect))} / ${escapeHtml(String(drillWords.length))}</span>` : `<strong>Score ${escapeHtml(String(state.lastReport.overallScore))}</strong><span>${escapeHtml(String(state.lastReport.completenessScore))}% complete · ${escapeHtml(state.lastReport.overallPaceLabel)} pace${state.lastReport.activeTier.tier >= 3 ? ' (approx.)' : ''}</span><span class="tier-badge ${state.lastReport.activeTier.label === 'Online AI' ? 'online' : 'offline'}"><span class="tier-dot"></span>${escapeHtml(state.lastReport.activeTier.label)}</span>`}
      </div>
      <div class="sh-result-strip-words">${state.lastReport.words.map((word, wordIndex) => { const replayWord = (word.referenceWord || word.spokenWord || '').trim(); const mark = word.status === 'match' ? '✓' : word.status === 'mispronounced' ? '!' : word.status === 'missing' ? '−' : '+'; const activeWord = state.wordPlayback?.index === wordIndex; return `<button type="button" class="sh-result-chip ${escapeHtml(word.status)} ${activeWord ? 'sh-word-pending' : ''}" data-word-index="${escapeHtml(String(wordIndex))}" data-word-replay="${escapeHtml(replayWord)}" ${activeWord && state.wordPlayback?.phase === 'loading' ? 'aria-busy="true"' : ''} aria-label="Play pronunciation of ${escapeHtml(replayWord)}" ${replayWord && !isCaptureBusy && (!isPlaybackActive || (isWordPlayback && activeWord)) ? '' : 'disabled'}>${drillMode ? mark + ' ' : ''}${escapeHtml(replayWord)}${activeWord && state.wordPlayback?.phase === 'loading' ? '<span class="sh-word-spinner" aria-hidden="true"></span>' : ''}</button>`; }).join('')}</div>
      <p class="sh-result-replay-help">${drillMode ? 'Each chip shows the latest result for that target word.' : 'Tap a word to hear it. For more details and practice with difficult words, see Detailed Report below.'}</p>
      ${state.recognizerOutputNotice ? `<p class="sh-recognizer-output-notice">${escapeHtml(state.recognizerOutputNotice)}</p>` : ''}
      <div class="sh-result-actions">
        ${weakActionHtml}
        <div class="sh-report-playback-actions">${renderReplayButtons(Boolean(state.lastRecording?.wavBase64), isCaptureBusy, isPlaybackActive)}</div>
      </div>
    </div>` : '';
  const focusedControlId = container.contains(document.activeElement) ? (document.activeElement as HTMLElement | null)?.id : undefined;
  const focusedSelectionStart = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement ? document.activeElement.selectionStart : null;
  const focusedSelectionEnd = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement ? document.activeElement.selectionEnd : null;
  const shadowingSetupNotices: ApiSetupNotice[] = [];
  if (!isSlotConnected(summary, 'llm_generator')) {
    shadowingSetupNotices.push({
      id: 'generator',
      slotId: 'llm_generator',
      title: 'Sentence generation',
      body: [
        'New sentence sets need an AI text API. Connect and test one in Settings → Question & Sentence Generator.',
        slotStatusDetail(summary, 'llm_generator')
      ].filter(Boolean).join(' ')
    });
  }
  if (!isSlotConnected(summary, 'voice_tts')) {
    shadowingSetupNotices.push({
      id: 'tts',
      slotId: 'voice_tts',
      title: 'Model voice (text-to-speech)',
      body: [
        'Playback can use the Built-in Voice Generator when its model is downloaded and supports the selected language. For audio generation, you need a usable API or a downloaded Built-in Voice Generator model. Configure an API in Settings → Voice for natural online audio. Custom OpenAI-compatible gateways must provide an /audio/speech endpoint.',
        slotStatusDetail(summary, 'voice_tts')
      ].filter(Boolean).join(' ')
    });
  }
  if (!isSlotConnected(summary, 'pronunciation_scoring')) {
    shadowingSetupNotices.push({
      id: 'stt',
      slotId: 'pronunciation_scoring',
      title: 'Speech recognition (speech-to-text)',
      body: [
        'Your repetition is checked with the offline recognizer, which is approximate. For more dependable transcription and word timing, connect and test a speech-to-text API in Settings → Shadowing speech analysis (for example Groq Whisper, if your account offers it). Text-to-speech and speech-to-text are separate services: an API that provides one does not automatically provide the other, and custom gateways must provide an /audio/transcriptions endpoint.',
        slotStatusDetail(summary, 'pronunciation_scoring')
      ].filter(Boolean).join(' ')
    });
  }
  if (!isSlotConnected(summary, 'llm_translation')) {
    shadowingSetupNotices.push({
      id: 'translation',
      slotId: 'llm_translation',
      title: 'Translation & grammar',
      body: [
        'Translation and grammar explanations need an AI text API. Connect and test one in Settings → Translation & Grammar.',
        slotStatusDetail(summary, 'llm_translation')
      ].filter(Boolean).join(' ')
    });
  }
  if (state.forceSpeechApiNotice) {
    shadowingSetupNotices.push({
      id: 'speech-compat',
      title: 'Speech API compatibility',
      body: 'A recent audio request failed. Check the provider, the exact model name and the endpoint, and confirm the API supports that operation (speech output or transcription). API 2 may use the same provider as API 1, so it is not always an independent fallback, and a passing connection test does not prove both directions work.'
    });
  }
  const quickMode: QuickMode = state.activeModelPlayback ? 'playing' : isRec ? 'stop' : quickStep;
  const quickDisabled = !hasSentence || shadowingIsStopping ||
    (quickMode !== 'playing' && quickMode !== 'stop' && (isAudioCaptureBusy() || isAudioPlaybackActive()));
  clearShadowingScrollRails(container);
  container.innerHTML = `
    <div class="shadowing-page shadowing-main-card sc-ui sc-shadowing">
      <div class="page-heading shadowing-main-header">
        <div class="page-heading-title">
          <h1 class="card-title shadowing-page-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v3m-4 0h8"/></svg>Shadowing Trainer</h1>
        </div>

      </div>

      ${renderApiSetupPanel({ panelId: 'sh-guidance-panel', panelClass: 'sh-guidance-panel', hintClass: 'sh-guidance-hint', contentClass: 'sh-guidance-content', actionsClass: 'sh-guidance-actions', openSettingsId: 'sh-api-open-settings-btn', moveBottomId: 'sh-guidance-move-bottom-btn', notices: shadowingSetupNotices, open: state.forceSpeechApiNotice })}
      <section class="sh-sentence-set-details ${isSetPanelOpen ? 'is-open' : 'is-collapsed'}" aria-labelledby="sh-sentence-set-title">
        <div class="sh-sentence-set-heading section-heading"><h2 id="sh-sentence-set-title">${renderApiHealthLamp('Question & Sentence Generator', [{ name: 'Question & Sentence Generator', connected: summary.slots.llm_generator.label === 'Online AI' }], '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>')}<span>Sentence set</span></h2><span class="sh-sentence-set-summary">${escapeHtml(state.difficulty[0].toUpperCase()+state.difficulty.slice(1))} · Set ${escapeHtml(String(activeSet ? activeHistory.sets.findIndex(set => set.id === activeSet.id)+1 : 0))} of ${escapeHtml(String(activeHistory.sets.length))} · Change${state.isGeneratingAi ? " · Generating…" : state.aiGenerationError ? " · Error" : ""}</span>
          ${hasLanguageSentenceSet ? `<button type="button" class="sh-set-toggle" id="sh-set-toggle" aria-expanded="${isSetPanelOpen}" aria-controls="sh-set-body"><span class="sh-set-toggle-text">${escapeHtml(state.difficulty[0].toUpperCase()+state.difficulty.slice(1))} · ${escapeHtml(String(setPosition))}/${escapeHtml(String(activeHistory.sets.length))}${state.isGeneratingAi ? ' · Generating…' : state.aiGenerationError ? ' · Error' : ''}</span><svg class="sh-set-toggle-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>` : ''}
        </div>
        <div class="sh-set-body" id="sh-set-body" ${isSetPanelOpen ? '' : 'hidden'}>
      <div class="sh-language-picker-field sh-language-combo-field">
        <label class="sh-language-combo" for="sh-language-select">
          <svg class="sh-language-combo-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
          <span class="sh-language-combo-title">Practice language</span><span class="sh-language-combo-colon">:</span>
          <strong class="sh-language-combo-value">${escapeHtml(selectedLanguage.nativeName)} — ${escapeHtml(selectedLanguage.label)}</strong>
          <svg class="sh-language-combo-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
          <select class="form-select sh-language-select" id="sh-language-select" aria-label="Shadowing practice language" ${isCaptureBusy || state.isGeneratingAi ? "disabled" : ""}>
            ${SHADOWING_LANGUAGES.map(language => `<option value="${escapeHtml(language.code)}" ${language.code === state.languageCode ? 'selected' : ''}>${escapeHtml(language.nativeName)} — ${escapeHtml(language.label)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="pill-tabs shadowing-difficulty-tabs" aria-label="Sentence difficulty">
        <button type="button" class="pill-btn ${state.difficulty === 'easy' ? 'active' : ''}" data-diff="easy" aria-pressed="${state.difficulty === 'easy'}" ${isRec || isStopping ? 'disabled' : ''}>Easy</button>
        <button type="button" class="pill-btn ${state.difficulty === 'medium' ? 'active' : ''}" data-diff="medium" aria-pressed="${state.difficulty === 'medium'}" ${isRec || isStopping ? 'disabled' : ''}>Medium</button>
        <button type="button" class="pill-btn ${state.difficulty === 'hard' ? 'active' : ''}" data-diff="hard" aria-pressed="${state.difficulty === 'hard'}" ${isRec || isStopping ? 'disabled' : ''}>Hard</button>
        ${state.languageCode === 'en' ? `<button type="button" class="pill-btn ${state.difficulty === 'ielts' ? 'active' : ''}" data-diff="ielts" aria-pressed="${state.difficulty === 'ielts'}" ${isRec || isStopping ? 'disabled' : ''}>IELTS</button>` : ''}
      </div>

      ${state.languageCode !== 'en' ? '<p class="sh-difficulty-note">IELTS difficulty is available for English only.</p>' : ''}
      <div class="sh-sentence-set-controls">
        ${state.navigationNotice ? `<div class="status-box notice sh-end-notice" role="status" aria-live="polite">${escapeHtml(state.navigationNotice)}</div>` : ''}
        <div class="form-field sh-topic-field">
          <label class="form-label" for="sh-topic-input">Topic (optional)</label>
          <input type="text" class="form-input sh-topic-input" id="sh-topic-input" maxlength="100" placeholder="Leave blank for a mix of topics." value="" />
        </div>
        <div class="sc-set-actions">
        <div class="btn-row sh-generate-actions">
          <button type="button" class="btn ${hasLanguageSentenceSet ? 'btn-secondary' : 'btn-primary'} ${state.navigationNotice?.includes('Generate a new set') ? 'settings-test-attention' : ''}" id="sh-generate-ai-btn" ${state.isGeneratingAi || isRec || isStopping ? 'disabled' : ''} aria-busy="${state.isGeneratingAi}">
            ${state.isGeneratingAi ? '<span class="ielts-loading-spinner" aria-hidden="true"></span><span>Generating…</span>' : `${stitchIcon('sparkle')}<span>New set</span>`}
          </button>
          <button type="button" class="btn btn-secondary sh-translation-toggle sh-auto-download-toggle ${state.autoDownloadShadowingAudio && !autoAudioUnavailable ? 'is-on' : 'is-off'} ${autoAudioUnavailable ? 'is-unavailable' : ''} ${activeAudioBuild?.active ? 'is-processing' : ''} ${activeAudioBuild?.failed ? 'has-error' : ''}" id="sh-auto-download-audio-toggle" ${autoAudioUnavailable ? 'hidden' : ''} aria-hidden="${autoAudioUnavailable ? 'true' : 'false'}" aria-disabled="${autoAudioUnavailable ? 'true' : 'false'}" aria-label="${escapeHtml(autoAudioUnavailable ? autoAudioTooltip : activeAudioBuild?.errorMessage || autoAudioTooltip)}" data-tooltip="${escapeHtml(autoAudioUnavailable ? autoAudioTooltip : activeAudioBuild?.errorMessage || autoAudioTooltip)}" title="${escapeHtml(autoAudioUnavailable ? autoAudioTooltip : activeAudioBuild?.errorMessage || autoAudioTooltip)}" aria-pressed="${state.autoDownloadShadowingAudio && !autoAudioUnavailable}" aria-busy="${activeAudioBuild?.active ? 'true' : 'false'}" ${isRec || isStopping || state.isGeneratingAi ? 'disabled' : ''}>
            <span class="sh-auto-audio-icon"><svg class="sh-auto-audio-progress" xmlns="http://www.w3.org/2000/svg" viewBox="-48 -48 96 96" width="96" height="96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><defs><mask id="sh-auto-audio-arrow-gap" maskUnits="userSpaceOnUse" x="-50" y="-50" width="100" height="100"><rect x="-50" y="-50" width="100" height="100" fill="white" stroke="none"/><path d="M-5 -34 H5 V-19.8 H12.75 L0 0 L-12.75 -19.8 H-5 Z" fill="black" stroke="black" stroke-width="8"/></mask></defs><circle r="42" stroke-width="6" opacity="0.25"/><path class="sh-auto-audio-progress-value" d="M0 -42 A42 42 0 1 1 0 42 A42 42 0 1 1 0 -42" pathLength="100" stroke-width="6" stroke-dasharray="100 100" stroke-dashoffset="${escapeHtml(String(activeAudioProgressOffset))}"/><path d="M-33 -9 H-21 L4 -22 V22 L-21 9 H-33 Z" stroke-width="3.5" mask="url(#sh-auto-audio-arrow-gap)"/><path d="M15 -8 V8 M23.5 -15 V15 M32 -7 V7" stroke-width="4"/><path d="M-5 -34 H5 V-19.8 H12.75 L0 0 L-12.75 -19.8 H-5 Z" fill="currentColor" stroke-width="2"/></svg></span>
            <span class="sh-auto-audio-count" aria-hidden="true">${activeAudioBuild?.active ? `${escapeHtml(String(activeAudioBuild.completed))}/${escapeHtml(String(activeAudioBuild.total))}` : ''}</span><span class="sh-auto-audio-error-icon" aria-hidden="true">${activeAudioBuild?.failed ? '!' : ''}</span>
          </button>
          <button type="button" class="btn btn-secondary sh-translation-toggle ${state.autoTranslateSentenceSets ? 'is-on' : 'is-off'}" id="sh-auto-translate-toggle" aria-label="Translate new sentence sets automatically" title="Translate new sentence sets automatically" aria-pressed="${state.autoTranslateSentenceSets}" ${isRec || isStopping || state.isGeneratingAi ? 'disabled' : ''}><svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h9M7.5 3.5V6"/><path d="M5.2 6c.5 2.9 2.2 5 5 6.3"/><path d="M10 6c-.6 3-2.4 5.3-5.6 6.7"/><path d="m12.2 20.5 3.8-9 3.8 9"/><path d="M13.6 17.5h4.8"/></svg></button>
        </div>
        <div class="sh-history-controls" aria-label="Sentence set history">
          <span class="sh-history-caption">From history</span>
          <span id="sh-history-position" class="card-subtitle sh-history-position"><span class="sc-sr">Set </span><span>${escapeHtml(String(activeSet ? activeHistory.sets.findIndex(set => set.id === activeSet.id) + 1 : 0))}</span><span class="sc-sr"> of </span><span>${escapeHtml(String(activeHistory.sets.length))}</span></span>
          <div class="sh-history-arrows">
            <button type="button" class="btn btn-secondary sh-history-arrow" id="sh-history-prev-btn" aria-label="Older sentence set" title="Older sentence set" ${isRec || isStopping ? 'disabled' : ''} ${!activeSet || activeHistory.sets.findIndex(set => set.id === activeSet.id) <= 0 ? 'disabled' : ''}>←</button>
            <button type="button" class="btn btn-secondary sh-history-arrow" id="sh-history-next-btn" aria-label="Newer sentence set" title="Newer sentence set" ${isRec || isStopping ? 'disabled' : ''}  >→</button>
          </div>
        </div>
        </div>
        
        ${state.aiGenerationError ? `<div class="status-box fail ai-generation-error" id="sh-ai-generation-error" role="alert"><p>Could not generate a new sentence set. Check your connection and Question &amp; Sentence Generator API settings, then try again.</p><details><summary>Click for technical details</summary><p>${escapeHtml(state.aiGenerationError)}</p></details></div>` : ''}
      </div>
      </div>
      ${capacityNotice ? `<p class="sh-capacity-notice" role="status">Storage holds up to ${capacityNotice} sentence sets. It is full, so the count stays at ${capacityNotice}: each new set replaces the oldest generated one.</p>` : ''}
      </section>

      
      ${!hasLanguageSentenceSet ? `<div class="status-box info sh-empty-language-history" role="status">There are no saved ${escapeHtml(selectedLanguage.label)} sentences yet. Generate a sentence set in this language to begin. Your English sentence history remains separate. <button type="button" class="btn btn-primary" id="sh-empty-generate-btn">Generate now</button></div>` : ''}

      <section class="sc-exercise-card" aria-labelledby="sh-exercise-title">
      <div class="sh-sentence-set-heading section-heading sh-exercise-heading"><h2 id="sh-exercise-title">${renderApiHealthLamp('Exercise', [{ name: 'Voice / TTS', connected: summary.slots.voice_tts.label === 'Online AI', fallbackAvailable: false }, { name: 'Pronunciation / STT', connected: summary.slots.pronunciation_scoring.label === 'Online AI' }], '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4M8 6v12M12 3v18M16 8v8M20 11v2"/></svg>')}<span>Exercise</span></h2></div>
      <p class="card-subtitle sh-ai-sentence-count shadowing-topic-label">${state.customDrillText ? 'Weak-word drill' : `<span class="sh-topic-caption" dir="auto">${escapeHtml(sentence?.topic ?? 'Offline practice')}</span><span class="sh-sentence-count">${hasLanguageSentenceSet ? `<span class="sc-sr">Sentence </span>${escapeHtml(String(state.index + 1))} / ${escapeHtml(String(activeSet?.sentences.length ?? 0))}` : 'No sentence set yet'}</span>`}</p>
      <div class="sentence-box" id="sh-target-text">${escapeHtml(targetText)}</div>
      ${state.customDrillText
        ? '<p class="card-subtitle sh-focus-copy">Weak-word practice is active — choose Full Sentence to return.</p>'
        : sentence?.phoneticFocus
          ? `<p class="card-subtitle sh-focus-copy">Focus: ${escapeHtml(sentence.phoneticFocus)}</p>`
          : ''}

      <div class="btn-row sh-player-controls" aria-label="Sentence playback controls">
        ${state.playbackPopupError ? `<div class="sh-playback-error-popup" id="sh-playback-error-popup" role="alert" aria-live="assertive">${escapeHtml(state.playbackPopupError)}</div>` : ''}
        <button type="button" class="btn btn-secondary sh-player-icon-btn sh-autoplay-toggle" id="sh-autoplay-next-btn" aria-label="Auto-play" title="Auto-play" aria-pressed="${state.autoPlayNextShadowing}" ${isCaptureBusy || isStopping ? "disabled" : ""}>
  <svg class="icon-on" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 16" width="28" height="16" aria-hidden="true" ${state.autoPlayNextShadowing ? "" : "style=\"display:none\""}>
    <rect width="28" height="16" rx="8" fill="currentColor"/>
    <circle cx="20" cy="8" r="6" fill="var(--bg-primary, #fff)"/>
    <path d="M18.5 5.5v5l4-2.5z" fill="currentColor"/>
  </svg>
  <svg class="icon-off" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 16" width="28" height="16" aria-hidden="true" opacity="0.55" ${state.autoPlayNextShadowing ? "style=\"display:none\"" : ""}>
    <rect x="0.75" y="0.75" width="26.5" height="14.5" rx="7.25" fill="none" stroke="currentColor" stroke-width="1.5"/>
    <circle cx="8" cy="8" r="6" fill="currentColor"/>
    <path d="M6.5 5.5v5l4-2.5z" fill="var(--bg-primary, #fff)"/>
  </svg>
</button>
        <button type="button" class="btn btn-secondary sh-player-icon-btn" id="sh-prev-btn" aria-label="Previous sentence" ${isCaptureBusy ? 'disabled' : ''} title="Previous sentence"><svg class="sh-player-symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14M19 5 9 12l10 7z"/></svg></button>
        <button type="button" class="btn btn-primary sh-player-icon-btn sh-play-main-btn model-play-btn ${state.activeModelPlayback ? 'is-playing' : ''}" id="sh-play-normal-btn" ${hasSentence && (!isCaptureBusy || state.activeModelPlayback !== null) && (!isPlaybackActive || state.activeModelPlayback !== null) ? '' : 'disabled'} aria-label="${state.activeModelPlayback ? 'Stop model playback' : 'Play model at normal speed'}" title="${state.activeModelPlayback ? 'Stop playback' : 'Play model at normal speed'}" aria-busy="${Boolean(state.activeModelPlayback)}">
          ${state.activeModelPlayback ? '<svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10H7z"/></svg>' : '<svg class="sh-inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>'}
        </button>
        <button type="button" class="btn btn-secondary sh-player-icon-btn" id="sh-next-btn" aria-label="Next sentence" ${isCaptureBusy ? 'disabled' : ''} title="Next sentence"><svg class="sh-player-symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5v14M5 5l10 7L5 19z"/></svg></button>
        <button type="button" class="btn btn-secondary sh-player-icon-btn sh-slow-btn model-play-btn ${state.activeModelPlayback === 'slow' ? 'is-playing' : ''}" id="sh-play-slow-btn" ${hasSentence && (!state.activeModelPlayback || state.activeModelPlayback === 'slow') && !isCaptureBusy && (!isPlaybackActive || state.audioActivity === 'playingModel(slow)') ? '' : 'disabled'} aria-label="Slow playback at 0.72 speed" title="Slow playback (0.72×)" aria-busy="${state.activeModelPlayback === 'slow'}">
          ${state.activeModelPlayback === 'slow' ? '<span class="model-play-spinner" aria-hidden="true"></span>' : stitchIcon('turtle')}
        </button>
      </div>
      ${!isAutoPlayNoticeDismissed() ? "<p class='sh-autoplay-notice' id='sh-autoplay-notice' role='note'>When Auto-play is on, the next sentence plays automatically as soon as you move to it. Tap the Auto-play button to dismiss this tip.</p>" : ''}
      ${state.customDrillText ? `<div class="sh-drill-exit-actions"><button type="button" class="btn btn-secondary" id="sh-exit-drill-btn">Full Sentence</button></div>` : ''}

      <div class="btn-row sh-record-controls">
        ${renderQuickButton('left', quickMode, quickDisabled)}
        <button type="button" class="btn btn-record sh-record-action ${isRec ? 'is-recording' : ''} ${isStopping ? 'is-stopping' : ''}" id="sh-record-btn" ${hasSentence && !isStopping && !isPlaybackActive ? '' : 'disabled'} aria-label="${isStopping ? 'Finishing recording' : isRec ? 'Stop recording and score repetition' : 'Start recording repetition'}" aria-pressed="${isRec ? 'true' : 'false'}">
          ${isStopping ? 'Wait…' : isRec ? '<span class="recording-led" aria-hidden="true"></span> Stop &amp; Score <span class="recording-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' : `${stitchIcon('mic')} Record Repetition`}
        </button>
        <button type="button" class="sh-record-action" id="sh-stop-score-btn" hidden aria-hidden="true" tabindex="-1" aria-label="Finish recording and score repetition"></button>
        ${renderQuickButton('right', quickMode, quickDisabled)}
      </div>
      ${state.autoTranslateSentenceSets && hasSentence && !state.customDrillText ? `<div class="sh-auto-translation-card" id="sh-auto-translation-card" dir="auto">${escapeHtml(sentence?.translations?.[state.translationTargetLanguage] ?? (state.autoTranslationError ?? 'Translating this sentence…'))}${!sentence?.translations?.[state.translationTargetLanguage] && state.autoTranslationError ? ' <button type="button" class="btn btn-secondary" id="sh-auto-translation-retry">Retry</button>' : ''}</div>` : ''}

      ${
        state.emptyAttemptError
          ? `<div class="status-box fail" id="sh-empty-error" role="alert">${escapeHtml(
              state.emptyAttemptError
            )}</div>`
          : state.statusMessage ? `<div class="status-box info" id="sh-status-msg" role="status" aria-live="polite">${escapeHtml(state.statusMessage)}</div>` : ''
      }

      ${resultStripHtml}
    <section class="sh-result-details">
      ${state.lastReport ? renderReportHtml(state.lastReport, Boolean(state.lastRecording?.wavBase64), drillMode, state.drillPreviousStatuses, isCaptureBusy, isPlaybackActive, isWordPlayback) : ''}
    </section>
    </section>
    </div>

    <section class="card sh-translation-card sc-ui sc-shadowing ${state.translationPanelOpen ? 'is-open' : 'is-collapsed'}" id="sh-translation-card">
      <div class="card-header sh-translation-card-header">
        <div>
          <h2 class="card-title">${renderApiHealthLamp('Translation & Grammar', [{ name: 'Translation & Grammar API', connected: summary.slots.llm_translation.label === 'Online AI' }], stitchIcon('translate'))}<span>Translation &amp; Grammar</span></h2>
          <p class="card-subtitle">Edit the sentence or enter a single word, then translate or explore its grammar.</p>
        </div>
        <button type="button" class="sh-tr-panel-toggle" id="sh-tr-panel-toggle" aria-expanded="${state.translationPanelOpen}" aria-controls="sh-translation-body"><span>${state.translationPanelOpen ? 'Hide' : 'Open'}</span><svg class="sh-set-toggle-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
      </div>
      <div class="sh-translation-body" id="sh-translation-body" ${state.translationPanelOpen ? '' : 'hidden'}>
      <div class="form-field">
        <label class="form-label" for="sh-translation-input">Text to translate</label>
        <textarea class="form-input sh-translation-input" id="sh-translation-input" rows="3" maxlength="4000" placeholder="Your sentence or word will appear here." ${state.isTranslating ? 'disabled' : ''}></textarea>
      </div>
      <div class="sh-translation-controls">
        <div class="sh-translation-actions">
          <button type="button" class="btn btn-secondary sh-translate-btn" id="sh-translate-btn" ${state.isTranslating ? 'disabled' : ''}>Translate</button>
          <div class="sh-grammar-button-group" role="group" aria-label="Grammar explanation options">
            <button type="button" class="btn btn-secondary sh-grammar-btn" id="sh-grammar-btn" ${state.isTranslating ? 'disabled' : ''}>Explain Grammar</button>
            <button type="button" class="sh-grammar-language-toggle ${state.explainGrammarInTranslationLanguage ? 'is-on' : 'is-off'}" id="sh-grammar-language-toggle" aria-label="Include translation in grammar explanation" title="Show translation" aria-pressed="${state.explainGrammarInTranslationLanguage}" ${state.isTranslating ? 'disabled' : ''}><svg class="sh-grammar-translation-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5.5h9M8 3v2.5"/><path d="M5.5 5.5c.6 3 2.3 5.1 5 6.4"/><path d="M11.5 5.5c-.6 3-2.3 5.1-5 6.4"/><path d="m12.5 20 3.6-8.5 3.6 8.5M14 17h4.2"/></svg></button>
          </div>
        </div>
      </div>
      <div class="sh-language-picker-field sh-language-combo-field">
        <label class="sh-language-combo" for="sh-translation-language-global">
          <svg class="sh-language-combo-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h9M7.5 3.5V6"/><path d="M5.2 6c.5 2.9 2.2 5 5 6.3"/><path d="M10 6c-.6 3-2.4 5.3-5.6 6.7"/><path d="m12.2 20.5 3.8-9 3.8 9"/><path d="M13.6 17.5h4.8"/></svg>
          <span class="sh-language-combo-title">Translation language</span><span class="sh-language-combo-colon">:</span>
          <strong class="sh-language-combo-value">${escapeHtml(getTranslationLanguageLabel(state.translationTargetLanguage))}</strong>
          <svg class="sh-language-combo-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
          <select class="form-select sh-language-select" id="sh-translation-language-global" aria-label="Translation language" ${isCaptureBusy || state.isGeneratingAi ? 'disabled' : ''}>${renderTranslationLanguageOptions(state.translationTargetLanguage)}</select>
        </label>
      </div>
      ${state.translationResult ? `<div class="sh-translation-result" id="sh-translation-result"><div class="form-label">Translation</div><p dir="auto">${escapeHtml(state.translationResult)}</p></div>` : ''}
      ${state.grammarResult ? `<div class="sh-translation-result sh-grammar-result" id="sh-grammar-result"><div class="form-label">Grammar explanation</div><div class="sh-scroll-field sh-grammar-scroll-shell sh-resizable-scroll-field" data-resize-key="grammar" data-default-height="112"><div class="sh-grammar-scroll-body sh-scroll-body" id="sh-grammar-scroll-body" dir="auto">${renderGrammarExplanationHtml(state.grammarResult, state.explainGrammarInTranslationLanguage ? state.translationTargetLanguage : state.languageCode).replace(/\n/g, "<br>")}</div><div class="sh-scroll-rail"><button type="button" class="sh-scroll-arrow is-up" id="sh-grammar-scroll-up" aria-label="Scroll grammar explanation up" title="Scroll up"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg></button><div class="sh-scroll-track" id="sh-grammar-scroll-track" role="scrollbar" aria-label="Grammar explanation scroll position" aria-controls="sh-grammar-scroll-body" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0"><div class="sh-scroll-thumb" id="sh-grammar-scroll-thumb"></div></div><button type="button" class="sh-scroll-arrow is-down" id="sh-grammar-scroll-down" aria-label="Scroll grammar explanation down" title="Scroll down"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 10 6 6 6-6"/></svg></button></div><button type="button" class="sh-resize-handle" data-resize-handle role="slider" aria-orientation="vertical" tabindex="0" aria-label="Resize grammar explanation height" title="Drag to resize · Use arrow keys" aria-valuemin="96" aria-valuemax="640" aria-valuenow="112"><svg viewBox="0 0 24 12" aria-hidden="true"><path d="M5 2h14M5 6h14M5 10h14"/></svg></button></div></div>
      <div class="sh-grammar-chat" id="sh-grammar-chat"><div class="sh-grammar-chat-heading"><strong>Ask a follow-up</strong><span>Continue the conversation about this explanation</span></div><div class="sh-scroll-field sh-grammar-chat-scroll-field sh-resizable-scroll-field" data-resize-key="chat" data-default-height="112"><div class="sh-grammar-chat-messages sh-scroll-body" id="sh-grammar-chat-messages" role="log" aria-live="polite" aria-relevant="additions">${state.grammarChatBusy ? '<div class="sh-grammar-chat-thinking" role="status" aria-label="AI is responding"><span></span><span></span><span></span></div>' : ''}${state.grammarChatError ? `<div class="status-box fail" role="alert">${escapeHtml(state.grammarChatError)}</div>` : ''}</div><div class="sh-scroll-rail"><button type="button" class="sh-scroll-arrow is-up" id="sh-grammar-chat-scroll-up" aria-label="Scroll follow-up messages up" title="Scroll up"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg></button><div class="sh-scroll-track" id="sh-grammar-chat-scroll-track" role="scrollbar" aria-label="Follow-up messages scroll position" aria-controls="sh-grammar-chat-messages" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0"><div class="sh-scroll-thumb"></div></div><button type="button" class="sh-scroll-arrow is-down" id="sh-grammar-chat-scroll-down" aria-label="Scroll follow-up messages down" title="Scroll down"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 10 6 6 6-6"/></svg></button></div><button type="button" class="sh-resize-handle" data-resize-handle role="slider" aria-orientation="vertical" tabindex="0" aria-label="Resize AI conversation height" title="Drag to resize · Use arrow keys" aria-valuemin="96" aria-valuemax="640" aria-valuenow="112"><svg viewBox="0 0 24 12" aria-hidden="true"><path d="M5 2h14M5 6h14M5 10h14"/></svg></button></div><div class="sh-grammar-chat-compose"><textarea class="form-input" id="sh-grammar-chat-input" aria-label="Ask a follow-up question" rows="1" maxlength="500" placeholder="Ask a follow-up question…" ${state.grammarChatBusy ? 'disabled' : ''}></textarea><button type="button" class="sh-grammar-chat-send" id="sh-grammar-chat-send" aria-label="Send message" title="Send message" ${state.grammarChatBusy || !state.grammarChatDraft.trim() ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg></button></div></div>` : ''}
      ${state.translationStatus ? `<div class="status-box ${escapeHtml(state.translationStatusType)}" id="sh-translation-status" role="status" aria-live="polite">${escapeHtml(state.translationStatus)}</div>` : ''}
      </div>
    </section>

  `;

  const topicInput = container.querySelector<HTMLInputElement>('#sh-topic-input');
  if (topicInput) topicInput.value = state.topicInput;
  const translationInput = container.querySelector<HTMLTextAreaElement>('#sh-translation-input');
  if (translationInput) translationInput.value = state.translationText;
  const grammarChatDraftInput = container.querySelector<HTMLTextAreaElement>('#sh-grammar-chat-input');
  if (grammarChatDraftInput) grammarChatDraftInput.value = state.grammarChatDraft;
  const grammarMessages = container.querySelector<HTMLElement>('#sh-grammar-chat-messages');
  if (grammarMessages) {
    for (const message of [...state.grammarChatMessages].reverse()) {
      const bubble = document.createElement('div');
      bubble.className = `sh-grammar-chat-message ${message.role === 'assistant' ? 'assistant' : 'user'}`;
      bubble.dir = 'auto';
      bubble.textContent = message.role === 'assistant' ? stripGrammarMarkdown(message.content) : message.content;
      grammarMessages.prepend(bubble);
    }
  }

  bindApiHealthLamps(container);
  applyAutoAudioAvailability(container, autoAudioBlockReason);
  void Promise.all([
    getOfflineAudioPrepBlockReason(getShadowingLanguage(state.languageCode).locale),
    loadAppSettings()
  ]).then(([reason, latestSettings]) => {
    if (viewGeneration !== shadowingViewGeneration || audioSettingsRevision !== shadowingAudioSettingsRevision || !container.isConnected) return;
    const blockReason = reason ?? getAudioPrepPriorityBlockReason(latestSettings.ttsPriority);
    const settingsChanged = state.autoDownloadShadowingAudio !== latestSettings.autoDownloadShadowingAudio ||
      state.ttsPriority !== latestSettings.ttsPriority;
    state.autoDownloadShadowingAudio = latestSettings.autoDownloadShadowingAudio;
    state.ttsPriority = latestSettings.ttsPriority;
    autoAudioBlockReason = blockReason;
    if (settingsChanged) {
      renderShadowingView(container, summary);
      return;
    }
    applyAutoAudioAvailability(container, blockReason);
  }).catch(() => undefined);
  void isBuiltInVoiceGeneratorAvailable(getShadowingLanguage(state.languageCode).locale).then(available => {
    // Update even while this view is being attached; a detached render can be
    // inserted after the async model-status lookup has already completed.
    setApiHealthLampFallbackAvailability(container, 'Exercise', available);
  });
  const grammarChatScrollOnRender = container.querySelector<HTMLElement>('#sh-grammar-chat-messages');
  if (grammarChatScrollOnRender) grammarChatScrollOnRender.scrollTop = state.grammarChatScrollTop;
  const grammarScrollOnRender = container.querySelector<HTMLElement>('#sh-grammar-scroll-body');
  if (grammarScrollOnRender) grammarScrollOnRender.scrollTop = state.grammarScrollTop;
  const grammarScrollField = container.querySelector<HTMLElement>('.sh-grammar-scroll-shell');
  if (grammarScrollField) {
    const rail = attachScrollRail(grammarScrollField, { root: container, observeMutations: true, onScroll: top => { state.grammarScrollTop = top; } });
    registerShadowingScrollRail(container, rail ? () => rail.destroy() : null);
  }
  const grammarChatScrollField = container.querySelector<HTMLElement>('.sh-grammar-chat-scroll-field');
  if (grammarChatScrollField) {
    const rail = attachScrollRail(grammarChatScrollField, { root: container, observeMutations: true, onScroll: top => { state.grammarChatScrollTop = top; } });
    registerShadowingScrollRail(container, rail ? () => rail.destroy() : null);
  }
  container.querySelectorAll<HTMLElement>('.sh-resizable-scroll-field').forEach(field => {
    registerShadowingScrollRail(container, bindResizableScrollField(field));
  });
  if (state.autoTranslateSentenceSets && sentence && activeSet && !state.customDrillText && !sentence.translations?.[state.translationTargetLanguage]) {
    const requestLanguageCode = state.languageCode;
    const requestDifficulty = state.difficulty;
    const requestTargetCode = state.translationTargetLanguage;
    const historyForRequest = sentenceSetHistory;
    const requestSetId = activeSet.id;
    const requestKey = `${requestSetId}:${sentence.id}:${requestTargetCode}`;
    if (!shadowingTranslationRequests.has(requestKey) && !shadowingTranslationFailures.has(requestKey)) {
      shadowingTranslationRequests.add(requestKey);
      const targetLanguage = getTranslationLanguageLabel(requestTargetCode);
      void translateShadowingText(sentence.text, targetLanguage).then(async result => {
        const savedSet = historyForRequest?.[requestDifficulty].sets.find(set => set.id === requestSetId);
        const savedSentence = savedSet?.sentences.find(item => item.id === sentence.id);
        if (savedSentence && historyForRequest) {
          savedSentence.translations = { ...(savedSentence.translations ?? {}), [requestTargetCode]: result.text };
          sentenceLanguageHistories = setShadowingHistoryForLanguage(sentenceLanguageHistories, requestLanguageCode, historyForRequest);
          await saveShadowingLanguageHistories(sentenceLanguageHistories);
          if (state.languageCode === requestLanguageCode && state.difficulty === requestDifficulty && state.translationTargetLanguage === requestTargetCode && container.isConnected) { state.autoTranslationError = null; renderShadowingView(container, summary); }
        }
      }).catch(error => {
        shadowingTranslationFailures.add(requestKey);
        if (state.languageCode === requestLanguageCode && state.difficulty === requestDifficulty && state.translationTargetLanguage === requestTargetCode && container.isConnected) { state.autoTranslationError = `Translation unavailable: ${error instanceof Error ? error.message : String(error)}`; renderShadowingView(container, summary); }
      }).finally(() => shadowingTranslationRequests.delete(requestKey));
    }
  }
  container.querySelector<HTMLButtonElement>('#sh-auto-translation-retry')?.addEventListener('click', () => {
    if (!activeSet || !sentence) return;
    shadowingTranslationFailures.delete(`${activeSet.id}:${sentence.id}:${state.translationTargetLanguage}`);
    state.autoTranslationError = null;
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLDetailsElement>('#sh-score-card')?.addEventListener('toggle', event => {
    state.reportDetailsOpen = (event.currentTarget as HTMLDetailsElement).open;
  });
  if (focusedControlId) {
    const focusedControl = Array.from(container.querySelectorAll<HTMLElement>('[id]')).find(element => element.id === focusedControlId);
    focusedControl?.focus();
    if ((focusedControl instanceof HTMLTextAreaElement || focusedControl instanceof HTMLInputElement) && focusedSelectionStart !== null && focusedSelectionEnd !== null) {
      focusedControl.setSelectionRange(focusedSelectionStart, focusedSelectionEnd);
    }
  }
  if (isCaptureBusy) {
    container.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('button, select').forEach(control => {
      if (control.id === 'sh-stop-score-btn' || ((control.id === 'sh-record-btn' || control.classList.contains('sh-quick-btn')) && isRec && !isStopping)) return;
      control.disabled = true;
      control.setAttribute('aria-disabled', 'true');
    });
  }

  container.querySelector<HTMLButtonElement>('#sh-empty-generate-btn')?.addEventListener('click', () => {
    container.querySelector<HTMLButtonElement>('#sh-generate-ai-btn')?.click();
  });
  container.querySelector<HTMLButtonElement>('#sh-set-toggle')?.addEventListener('click', () => {
    state.setPanelOpen = !isSetPanelOpen;
    if (!state.setPanelOpen) state.navigationNotice = null;
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLButtonElement>('#sh-tr-panel-toggle')?.addEventListener('click', () => {
    state.translationPanelOpen = !state.translationPanelOpen;
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLButtonElement>('#sh-api-open-settings-btn')?.addEventListener('click', () => {
    window.dispatchEvent(new Event('speakcoach:open-settings'));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-open-settings-slot]').forEach(button => {
    button.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('speakcoach:open-settings', { detail: { slotId: button.dataset.openSettingsSlot } }));
    });
  });
  container.querySelector<HTMLButtonElement>('#sh-guidance-move-bottom-btn')?.addEventListener('click', () => {
    const panel = container.querySelector<HTMLDetailsElement>('#sh-guidance-panel');
    const page = container.querySelector<HTMLElement>('.shadowing-main-card');
    if (!panel || !page) return;
    panel.open = false;
    page.append(panel);
  });

  container.querySelector<HTMLSelectElement>('#sh-language-select')?.addEventListener('change', async event => {
    if (isAudioCaptureBusy() || isAudioPlaybackActive() || state.isGeneratingAi) return;
    const nextCode = (event.target as HTMLSelectElement).value as ShadowingLanguageCode;
    if (!SHADOWING_LANGUAGES.some(language => language.code === nextCode) || nextCode === state.languageCode) return;
    await persistCurrentShadowingHistory();
    state.languageCode = nextCode;
    if (nextCode !== 'en' && state.difficulty === 'ielts') { state.difficulty = 'easy'; await persistShadowingSettings({ shadowingDifficulty: 'easy' }); }
    await saveSelectedShadowingLanguage(nextCode);
    const nextHistory = getShadowingHistoryForLanguage(sentenceLanguageHistories, nextCode);
    sentenceSetHistory = nextHistory ?? createShadowingHistoryForLanguage(nextCode);
    if (!nextHistory) await persistCurrentShadowingHistory();
    state.index = sentenceSetHistory[state.difficulty].activeSentenceIndex;
    state.customDrillText = null;
    state.aiGenerationError = null;
    clearAttemptState();
    stopAllTts();
    renderShadowingView(container, summary);
  });

  container.querySelector<HTMLTextAreaElement>('#sh-translation-input')?.addEventListener('input', event => {
    state.translationText = (event.target as HTMLTextAreaElement).value;
    state.translationSourceText = state.translationText;
    state.translationResult = '';
    state.grammarResult = '';
    state.grammarChatMessages = [];
    state.grammarChatDraft = '';
    state.grammarChatBusy = false;
    state.grammarChatError = null;
    state.grammarChatToken++;
    state.grammarScrollTop = 0;
    state.grammarChatScrollTop = 0;
    state.translationStatus = null;
    container.querySelector('#sh-translation-result')?.remove();
    container.querySelector('#sh-grammar-result')?.remove();
    container.querySelector('#sh-translation-status')?.remove();
  });
  container.querySelector<HTMLSelectElement>('#sh-translation-language-global')?.addEventListener('change', event => {
    state.translationTargetLanguage = (event.target as HTMLSelectElement).value;
    void persistShadowingSettings({ translationTargetLanguage: state.translationTargetLanguage }).catch(error => {
      console.warn('[SpeakCoach] Could not save translation language preference.', error);
    });
    state.translationResult = '';
    state.translationStatus = null;
    state.autoTranslationError = null;
    state.grammarResult = '';
    state.grammarChatMessages = [];
    state.grammarChatDraft = '';
    state.grammarChatError = null;
    state.grammarChatToken++;
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLButtonElement>('#sh-autoplay-next-btn')?.addEventListener('click', () => {
    dismissAutoPlayNotice();
    state.autoPlayNextShadowing = !state.autoPlayNextShadowing;
    void persistShadowingSettings();
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.addEventListener('click', async () => {
    shadowingAudioSettingsRevision++;
    if (!state.autoDownloadShadowingAudio && autoAudioBlockReason && state.ttsPriority !== 'api-first') {
      state.statusMessage = `Automatic audio preparation is unavailable: ${autoAudioBlockReason}`;
      renderShadowingView(container, summary);
      return;
    }
    const latestSettings = await loadAppSettings();
    state.autoDownloadShadowingAudio = latestSettings.autoDownloadShadowingAudio;
    state.ttsPriority = latestSettings.ttsPriority;
    if (state.ttsPriority === 'api-first' && !state.autoDownloadShadowingAudio) {
      const toggle = container.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
      if (toggle) {
        const message = 'Unavailable with API priority: this button only generates offline audio in the background. Change Speech source priority to Built-in Voice Generator first to use it.';
        toggle.dataset.tooltip = message;
        toggle.title = message;
        toggle.setAttribute('aria-label', message);
        toggle.classList.add('show-unavailable-tooltip');
        window.setTimeout(() => toggle.classList.remove('show-unavailable-tooltip'), 4200);
      }
      return;
    }
    state.autoDownloadShadowingAudio = !state.autoDownloadShadowingAudio;
    if (!state.autoDownloadShadowingAudio) shadowingAudioGenerationToken++;
    if (activeAudioSetId && !state.autoDownloadShadowingAudio) shadowingAudioSetStatus.set(activeAudioSetId, 'interrupted');
    if (!state.autoDownloadShadowingAudio && shadowingAudioGenerationProgress?.active) {
      shadowingAudioGenerationProgress.active = false;
      if (activeAudioSetId) shadowingAudioSetStatus.set(activeAudioSetId, 'interrupted');
      updateShadowingAudioGenerationProgress(container, shadowingAudioGenerationProgress);
    }
    if (!state.autoDownloadShadowingAudio && activeAudioSetId) shadowingAudioSetStatus.set(activeAudioSetId, 'interrupted');
    await persistShadowingSettings();
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle')?.addEventListener('click', () => {
    state.autoTranslateSentenceSets = !state.autoTranslateSentenceSets;
    void persistShadowingSettings();
    renderShadowingView(container, summary);
  });
  container.querySelector<HTMLButtonElement>('#sh-grammar-language-toggle')?.addEventListener('click', () => {
    state.explainGrammarInTranslationLanguage = !state.explainGrammarInTranslationLanguage;
    void persistShadowingSettings();
    renderShadowingView(container, summary);
  });
  const runTranslationAction = async (mode: 'translate' | 'grammar'): Promise<void> => {
    if (state.isTranslating) return;
    const textToTranslate = state.translationText.trim();
    const requestTargetLanguage = state.translationTargetLanguage;
    if (!textToTranslate) {
      state.translationStatus = 'Enter a word or sentence to translate.';
      state.translationStatusType = 'fail';
      renderShadowingView(container, summary);
      return;
    }
    state.isTranslating = true;
    state.translationMode = mode;
    state.translationResult = '';
    state.grammarResult = '';
    state.translationStatus = mode === 'grammar' ? 'Explaining grammar with the configured Translation API…' : 'Translating with the configured Translation API…';
    state.translationStatusType = 'info';
    renderShadowingView(container, summary);
    try {
      const targetLanguage = mode === 'grammar' && !state.explainGrammarInTranslationLanguage
        ? selectedLanguage.label
        : getTranslationLanguageLabel(requestTargetLanguage);
      const result = await translateShadowingText(textToTranslate, targetLanguage, undefined, mode);
      if (state.translationText.trim() === textToTranslate && state.translationTargetLanguage === requestTargetLanguage) {
        if (mode === 'grammar') {
          state.grammarScrollTop = 0;
          state.grammarResult = result.text;
          state.grammarChatMessages = [];
          state.grammarChatDraft = '';
          state.grammarChatError = null;
          state.grammarChatToken++;
        } else state.translationResult = result.text;
        state.translationStatus = `${mode === 'grammar' ? 'Grammar explanation' : 'Translation'} complete via ${result.providerName} (${result.account === 'secondary' ? 'API 2' : 'API 1'}).`;
        state.translationStatusType = 'pass';
      }
    } catch (error) {
      if (state.translationText.trim() === textToTranslate && state.translationTargetLanguage === requestTargetLanguage) {
        state.translationStatus = `Translation failed: ${error instanceof Error ? error.message : String(error)}`;
        state.translationStatusType = 'fail';
      }
    } finally {
      state.isTranslating = false;
      renderShadowingView(container, summary);
    }
  };
  container.querySelector<HTMLButtonElement>('#sh-translate-btn')?.addEventListener('click', () => { void runTranslationAction('translate'); });
  container.querySelector<HTMLButtonElement>('#sh-grammar-btn')?.addEventListener('click', () => { void runTranslationAction('grammar'); });
  const grammarChatInput = container.querySelector<HTMLTextAreaElement>('#sh-grammar-chat-input');
  const resizeGrammarChatInput = (): void => {
    if (!grammarChatInput) return;
    grammarChatInput.style.height = 'auto';
    grammarChatInput.style.height = `${Math.min(grammarChatInput.scrollHeight, 144)}px`;
  };
  resizeGrammarChatInput();
  grammarChatInput?.addEventListener('input', () => {
    state.grammarChatDraft = grammarChatInput.value.slice(0, 500);
    const send = container.querySelector<HTMLButtonElement>('#sh-grammar-chat-send');
    if (send) send.disabled = state.grammarChatBusy || !state.grammarChatDraft.trim();
    resizeGrammarChatInput();
  });
  grammarChatInput?.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); container.querySelector<HTMLButtonElement>('#sh-grammar-chat-send')?.click(); }
  });
  const sendGrammarFollowUp = async (): Promise<void> => {
    const question = state.grammarChatDraft.trim();
    if (!question || state.grammarChatBusy || !state.grammarResult) return;
    const sentenceText = state.translationSourceText ?? state.translationText;
    const explanation = state.grammarResult;
    const explanationLanguage = state.explainGrammarInTranslationLanguage
      ? (getTranslationLanguageLabel(state.translationTargetLanguage))
      : selectedLanguage.label;
    state.grammarChatMessages = [...state.grammarChatMessages, { role: 'user', content: question }];
    state.grammarChatDraft = '';
    state.grammarChatBusy = true;
    state.grammarChatError = null;
    const requestToken = ++state.grammarChatToken;
    const messages = container.querySelector<HTMLElement>('#sh-grammar-chat-messages');
    messages?.querySelectorAll('[role="alert"]').forEach(node => node.remove());
    const input = container.querySelector<HTMLTextAreaElement>('#sh-grammar-chat-input');
    const send = container.querySelector<HTMLButtonElement>('#sh-grammar-chat-send');
    const appendMessage = (role: 'user' | 'assistant', content: string): void => {
      const bubble = document.createElement('div');
      bubble.className = `sh-grammar-chat-message ${role}`;
      bubble.dir = 'auto';
      bubble.textContent = role === 'assistant' ? stripGrammarMarkdown(content) : content;
      messages?.appendChild(bubble);
    };
    appendMessage('user', question);
    const thinking = document.createElement('div');
    thinking.className = 'sh-grammar-chat-thinking';
    thinking.setAttribute('role', 'status');
    thinking.innerHTML = '<span></span><span></span><span></span>';
    messages?.appendChild(thinking);
    if (messages) { messages.scrollTop = messages.scrollHeight; state.grammarChatScrollTop = messages.scrollTop; }
    if (input) { input.value = ''; input.disabled = true; }
    if (send) send.disabled = true;
    try {
      const result = await askGrammarFollowUp({ sentence: sentenceText, practiceLanguage: selectedLanguage.label, explanationLanguage, explanation, history: state.grammarChatMessages.slice(-6), question });
      if (requestToken !== state.grammarChatToken || state.translationSourceText !== sentenceText) return;
      state.grammarChatMessages = [...state.grammarChatMessages, { role: 'assistant', content: stripGrammarMarkdown(result.text) }];
      appendMessage('assistant', result.text);
    } catch (error) {
      if (requestToken !== state.grammarChatToken || state.translationSourceText !== sentenceText) return;
      state.grammarChatDraft = question;
      state.grammarChatError = `Could not send the follow-up: ${error instanceof Error ? error.message : String(error)}`;
      const errorNode = document.createElement('div');
      errorNode.className = 'status-box fail';
      errorNode.setAttribute('role', 'alert');
      errorNode.textContent = state.grammarChatError;
      messages?.appendChild(errorNode);
      state.grammarChatDraft = question;
      if (input) {
        input.value = question;
        input.disabled = false;
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
      }
    } finally {
      if (requestToken === state.grammarChatToken) {
        state.grammarChatBusy = false;
        thinking.remove();
        if (input) input.disabled = false;
        if (send) send.disabled = !state.grammarChatDraft.trim();
        if (messages) { messages.scrollTop = messages.scrollHeight; state.grammarChatScrollTop = messages.scrollTop; }
        input?.focus();
      }
    }
  };
  container.querySelector<HTMLButtonElement>('#sh-grammar-chat-send')?.addEventListener('click', () => { void sendGrammarFollowUp(); });
  container.querySelectorAll<HTMLButtonElement>('[data-word-replay]').forEach(button => {
    button.addEventListener('click', async () => {
      const word = button.dataset.wordReplay?.trim();
      const wordIndex = Number(button.dataset.wordIndex ?? -1);
      if (!word) return;
      state.navigationNotice = null;
      if (state.audioActivity === 'playingWord') { shadowingModelPlaybackToken++; stopAllTts(); state.audioActivity = 'idle'; state.wordPlayback = null; state.statusMessage = 'Word playback stopped.'; renderShadowingView(container, summary); return; }
      if (isAudioCaptureBusy() || isAudioPlaybackActive() || button.disabled) return;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      const wordPlaybackToken = ++shadowingModelPlaybackToken;
      state.activeModelPlayback = null;
      stopAllTts();
      state.audioActivity = 'playingWord';
      state.wordPlayback = { index: wordIndex, phase: 'loading' };
      renderShadowingView(container, summary);
      try {
        const audioContext = await audioSetContextPromise;
        if (wordPlaybackToken !== shadowingModelPlaybackToken || state.audioActivity !== 'playingWord') return;
        const result = await speakSentenceWithTierFallback(word, {
          locale: selectedLanguage.locale,
          shadowingSetAudio: audioContext ? { ...audioContext, kind: 'extra' } : undefined,
          onPlaybackStart: () => {
            if (wordPlaybackToken !== shadowingModelPlaybackToken) return;
            state.wordPlayback = { index: wordIndex, phase: 'playing' };
            container.querySelectorAll<HTMLElement>(`[data-word-index=\"${wordIndex}\"]`).forEach(chip => { chip.classList.remove('sh-word-pending'); chip.classList.add('sh-word-playing'); chip.removeAttribute('aria-busy'); chip.querySelector('.sh-word-spinner')?.remove(); });
          }
        });
        state.statusMessage = `Played “${word}” via ${result.activeTier.detailLabel}.`;
      } catch (error) {
        console.error('[Shadowing] Word playback failed.', error);
        if (wordPlaybackToken !== shadowingModelPlaybackToken) return;
        if (isTtsLanguageRequiresApiError(error)) {
          showApiRequiredPlaybackPopup(container, summary, error, wordPlaybackToken);
        } else {
          reopenSpeechApiNoticeForError(error);
          state.statusMessage = getPlaybackFailureMessage(error);
        }
      } finally {
        if (wordPlaybackToken === shadowingModelPlaybackToken && state.audioActivity === 'playingWord') {
          state.audioActivity = 'idle';
          state.wordPlayback = null;
          renderShadowingView(container, summary);
        }
      }
    });
  });

    container.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
      const requestedDifficulty = (btn.dataset.diff as ShadowingDifficulty) || 'easy';
      if (requestedDifficulty === 'ielts' && state.languageCode !== 'en') return;
      state.difficulty = requestedDifficulty;
      void persistShadowingSettings({ shadowingDifficulty: state.difficulty }).catch(error => {
        console.warn('[SpeakCoach] Could not save Shadowing difficulty preference.', error);
      });
      state.index = sentenceSetHistory?.[state.difficulty].activeSentenceIndex ?? 0;
      state.customDrillText = null;
      state.aiGenerationError = null;
      clearAttemptState();
      renderShadowingView(container, summary);
    });
  });

  container.querySelector<HTMLInputElement>('#sh-topic-input')?.addEventListener('input', event => {
    state.topicInput = (event.target as HTMLInputElement).value;
  });

  container.querySelector<HTMLButtonElement>('#sh-generate-ai-btn')?.addEventListener('click', async () => {
    if (state.isGeneratingAi || isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    state.isGeneratingAi = true;
    state.aiGenerationError = null;
    state.statusMessage = '';
    state.statusMessage = 'Generating 20 new practice sentences...';
    if (capacityNoticeTimer) clearTimeout(capacityNoticeTimer);
    const maxSets = maxShadowingSets(state.difficulty);
    capacityNotice = (sentenceSetHistory?.[state.difficulty].sets.length ?? 0) >= maxSets ? maxSets : null;
    renderShadowingView(container, summary);
    let generatedSetForAudio: ReturnType<typeof getActiveShadowingSet> | null = null;
    try {
      const generated = await generateAiShadowingSentenceBatch(state.difficulty, 20, state.topicInput.trim(), undefined, state.languageCode);
      sentenceSetHistory = appendShadowingSet(sentenceSetHistory!, state.difficulty, generated);
      await persistCurrentShadowingHistory();
      generatedSetForAudio = getActiveShadowingSet(sentenceSetHistory!, state.difficulty);
      if (state.autoTranslateSentenceSets) {
        const historyForBatch = sentenceSetHistory!;
        const languageForBatch = state.languageCode;
        const difficultyForBatch = state.difficulty;
        const targetCodeForBatch = state.translationTargetLanguage;
        const savedSetForBatch = getActiveShadowingSet(historyForBatch, difficultyForBatch);
        const setIdForBatch = savedSetForBatch.id;
        const batchKeys = savedSetForBatch.sentences.map(item => `${setIdForBatch}:${item.id}:${targetCodeForBatch}`);
        batchKeys.forEach(key => shadowingTranslationRequests.add(key));
        const targetLanguage = getTranslationLanguageLabel(targetCodeForBatch);
        void translateShadowingSentenceBatch(savedSetForBatch.sentences.map(item => item.text), targetLanguage).then(async translations => {
          const savedSet = historyForBatch[difficultyForBatch].sets.find(set => set.id === setIdForBatch);
          if (!savedSet) return;
          savedSet.sentences = savedSet.sentences.map((item, index) => ({ ...item, translations: { ...(item.translations ?? {}), [targetCodeForBatch]: translations[index] } }));
          sentenceLanguageHistories = setShadowingHistoryForLanguage(sentenceLanguageHistories, languageForBatch, historyForBatch);
          await saveShadowingLanguageHistories(sentenceLanguageHistories);
          if (state.languageCode === languageForBatch && state.difficulty === difficultyForBatch && state.translationTargetLanguage === targetCodeForBatch && sentenceSetHistory?.[difficultyForBatch].activeSetId === setIdForBatch && container.isConnected) { state.autoTranslationError = null; renderShadowingView(container, summary); }
        }).catch(error => {
          batchKeys.forEach(key => shadowingTranslationFailures.add(key));
          if (state.languageCode === languageForBatch && state.difficulty === difficultyForBatch && state.translationTargetLanguage === targetCodeForBatch && sentenceSetHistory?.[difficultyForBatch].activeSetId === setIdForBatch && container.isConnected) {
            state.autoTranslationError = 'Translation unavailable. Use Retry to translate this sentence separately.';
            state.statusMessage = `Sentences saved. Translation failed: ${error instanceof Error ? error.message : String(error)}`;
            renderShadowingView(container, summary);
          }
        }).finally(() => batchKeys.forEach(key => shadowingTranslationRequests.delete(key)));
      }
      state.index = 0;
      state.customDrillText = null;
      clearAttemptState();
      state.statusMessage = `Added a new set of 20 sentences by ${generated[0]?.providerName ?? 'AI'} to your history.`;
      state.setPanelOpen = false; // land on the new sentence, not on the setup controls
      state.aiGenerationError = null;
    } catch (error) {
      state.aiGenerationError = `AI sentence set generation failed: ${error instanceof Error ? error.message : String(error)}`;
      console.error('[Shadowing] AI sentence-set generation failed.', error);
      state.statusMessage = 'The current sentence set was kept. Correct the issue above and try again.';
    } finally {
      state.isGeneratingAi = false;
      if (!generatedSetForAudio) capacityNotice = null;
      else if (capacityNotice) capacityNoticeTimer = setTimeout(() => {
        capacityNotice = null;
        container.querySelector('.sh-capacity-notice')?.remove();
      }, 8000);
      renderShadowingView(container, summary);
      if (generatedSetForAudio && state.autoDownloadShadowingAudio && container.isConnected &&
          sentenceSetHistory?.[state.difficulty].activeSetId === generatedSetForAudio.id) {
        void startShadowingAudioSetGeneration(container, generatedSetForAudio, state.languageCode, state.difficulty);
      }
    }
  });

  container.querySelector<HTMLButtonElement>('#sh-history-prev-btn')?.addEventListener('click', async () => {
    if (!sentenceSetHistory || isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    state.navigationNotice = null;
    sentenceSetHistory = moveShadowingSet(sentenceSetHistory, state.difficulty, -1);
    state.index = 0;
    state.customDrillText = null;
    state.aiGenerationError = null;
    clearAttemptState();
    await persistCurrentShadowingHistory();
    renderShadowingView(container, summary);
    const selectedEntry = sentenceSetHistory?.[state.difficulty];
    const selectedSet = selectedEntry?.sets.find(set => set.id === selectedEntry.activeSetId);
    if (state.autoDownloadShadowingAudio && selectedSet && !state.customDrillText) {
      void startShadowingAudioSetGeneration(container, selectedSet, state.languageCode, state.difficulty);
    }
  });

  container.querySelector<HTMLButtonElement>('#sh-history-next-btn')?.addEventListener('click', async () => {
    if (!sentenceSetHistory || isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    const entry = sentenceSetHistory[state.difficulty];
    const currentSetIndex = entry.sets.findIndex(set => set.id === entry.activeSetId);
    if (currentSetIndex >= entry.sets.length - 1) {
      state.navigationNotice = "You've reached the end of your generated sets. Generate a new set to continue.";
      state.setPanelOpen = true;
      renderShadowingView(container, summary);
      const generate = container.querySelector<HTMLButtonElement>('#sh-generate-ai-btn');
      generate?.classList.add('sh-attention');
      generate?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      window.setTimeout(() => generate?.classList.remove('sh-attention'), 2000);
      return;
    }
    state.navigationNotice = null;
    sentenceSetHistory = moveShadowingSet(sentenceSetHistory, state.difficulty, 1);
    state.index = 0;
    state.customDrillText = null;
    state.aiGenerationError = null;
    clearAttemptState();
    await persistCurrentShadowingHistory();
    renderShadowingView(container, summary);
    const selectedEntry = sentenceSetHistory?.[state.difficulty];
    const selectedSet = selectedEntry?.sets.find(set => set.id === selectedEntry.activeSetId);
    if (state.autoDownloadShadowingAudio && selectedSet && !state.customDrillText) {
      void startShadowingAudioSetGeneration(container, selectedSet, state.languageCode, state.difficulty);
    }
  });

  container.querySelector<HTMLButtonElement>('#sh-prev-btn')?.addEventListener('click', async () => {
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    state.navigationNotice = null;
    state.index = Math.max(0, state.index - 1);
    if (sentenceSetHistory) {
      sentenceSetHistory = selectShadowingSentence(sentenceSetHistory, state.difficulty, state.index);
      await persistCurrentShadowingHistory();
    }
    state.customDrillText = null;
    state.drillWords = [];
    state.drillPreviousStatuses = {};
    clearAttemptState();
    renderShadowingView(container, summary);
  });

  container.querySelector<HTMLButtonElement>('#sh-next-btn')?.addEventListener('click', async () => {
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    if (!state.customDrillText && state.index >= (activeSet?.sentences.length ?? 0) - 1) {
      const entry = sentenceSetHistory?.[state.difficulty];
      const currentSetIndex = entry?.sets.findIndex(set => set.id === entry.activeSetId) ?? -1;
      if (entry && currentSetIndex >= 0 && currentSetIndex < entry.sets.length - 1) {
        sentenceSetHistory = moveShadowingSet(sentenceSetHistory!, state.difficulty, 1);
        state.statusMessage = `Moved to Set ${currentSetIndex + 2} of ${entry.sets.length}.`;
        state.index = 0;
        state.customDrillText = null;
        state.drillWords = [];
        state.drillPreviousStatuses = {};
        clearAttemptState();
        await persistCurrentShadowingHistory();
        startShadowingPrefetch();
        renderShadowingView(container, summary);
        if (state.autoPlayNextShadowing) window.setTimeout(() => { if (state.autoPlayNextShadowing && container.isConnected) container.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.click(); }, 0);
        const markers = container.querySelectorAll('#sh-history-position, .sh-sentence-set-summary');
        markers.forEach(marker => marker.classList.add('sh-set-flash'));
        window.setTimeout(() => markers.forEach(marker => marker.classList.remove('sh-set-flash')), 1200);
        return;
      }
      state.navigationNotice = "You've reached the end of your generated sets. Generate a new set to continue.";
      state.setPanelOpen = true;
      renderShadowingView(container, summary);
      const generate = container.querySelector<HTMLButtonElement>('#sh-generate-ai-btn');
      generate?.classList.add('sh-attention');
      generate?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      window.setTimeout(() => generate?.classList.remove('sh-attention'), 2000);
      return;
    }
    state.navigationNotice = null;
    state.index = Math.min(Math.max(0, (activeSet?.sentences.length ?? 1) - 1), state.index + 1);
    if (sentenceSetHistory) {
      sentenceSetHistory = selectShadowingSentence(sentenceSetHistory, state.difficulty, state.index);
      await persistCurrentShadowingHistory();
    }
    state.customDrillText = null;
    state.drillWords = [];
    state.drillPreviousStatuses = {};
    clearAttemptState();
    startShadowingPrefetch();
    renderShadowingView(container, summary);
    if (state.autoPlayNextShadowing) window.setTimeout(() => container.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.click(), 0);
  });

  container.querySelector<HTMLButtonElement>('#sh-exit-drill-btn')?.addEventListener('click', () => {
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    state.customDrillText = null;
    state.drillWords = [];
    state.drillPreviousStatuses = {};
    clearAttemptState();
    startShadowingPrefetch();
    renderShadowingView(container, summary);
  });

  container.querySelectorAll<HTMLButtonElement>('.sh-quick-btn').forEach(button => button.addEventListener('click', () => {
    const press = (id: string) => container.querySelector<HTMLButtonElement>(id)?.click();
    const mode = button.dataset.mode;
    if (mode === 'play' || mode === 'playing') press('#sh-play-normal-btn');
    else if (mode === 'record' || mode === 'stop') press('#sh-record-btn');
    else { quickStep = 'play'; press('#sh-next-btn'); }
  }));

  const playModelAudio = async (mode: 'normal' | 'slow'): Promise<void> => {
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    state.navigationNotice = null;
    const playbackToken = ++shadowingModelPlaybackToken;
    const previousStatusMessage = state.statusMessage;
    state.playbackPopupError = null;
    state.activeModelPlayback = mode;
    if (quickStep === 'play') quickStep = 'record';
    state.audioActivity = mode === 'normal' ? 'playingModel(normal)' : 'playingModel(slow)';
    state.statusMessage = 'Generating audio…';
    renderShadowingView(container, summary);
    try {
      const rate = mode === 'normal' ? 1.0 : 0.72;
      const audioContext = await audioSetContextPromise;
      if (playbackToken !== shadowingModelPlaybackToken) return;
      const res = await speakSentenceWithTierFallback(targetText, {
        rate,
        locale: selectedLanguage.locale,
        shadowingSetAudio: audioContext ? { ...audioContext, kind: state.customDrillText ? 'extra' : 'sentence' } : undefined,
        onPlaybackStart: () => {
          if (playbackToken !== shadowingModelPlaybackToken) return;
          state.statusMessage = mode === 'normal' ? 'Playing model audio at normal speed…' : 'Playing model audio slowly…';
          renderShadowingView(container, summary);
          if (mode === 'normal') startShadowingPrefetch();
        }
      });
      if (playbackToken !== shadowingModelPlaybackToken) return;
      const isAndroidNativeFallback = res.activeTier.providerId === 'android_native_tts';
      const offlineVoiceNote = isAndroidNativeFallback
        ? shadowingTier3FallbackNoticeShown
          ? ''
          : ` The basic offline system voice is being used. ${res.activeTier.reason ?? 'The online voice is not currently available.'} Open Settings → Voice/TTS to re-test the provider or configure API 2.`
        : res.activeTier.reason ? ` Notice: ${res.activeTier.reason}` : '';
      if (isAndroidNativeFallback) shadowingTier3FallbackNoticeShown = true;
      const playbackTierLabel = isAndroidNativeFallback ? 'Basic offline' : res.activeTier.detailLabel;
      if (res.storageWarning) console.warn('[Shadowing] Audio played but could not be retained for offline replay.', res.storageWarning);
      state.statusMessage = mode === 'normal'
        ? `Played model audio via ${playbackTierLabel}${res.fromCache ? ' [Cached]' : ''}.${offlineVoiceNote}`
        : `Played slow model audio (0.72x) via ${playbackTierLabel}.${offlineVoiceNote}`;
    } catch (error) {
      if (playbackToken !== shadowingModelPlaybackToken) return;
      if (isTtsLanguageRequiresApiError(error)) {
        state.statusMessage = previousStatusMessage;
        showApiRequiredPlaybackPopup(container, summary, error, playbackToken);
      } else {
        reopenSpeechApiNoticeForError(error);
        state.statusMessage = getPlaybackFailureMessage(error);
      }
      console.error('[Shadowing] Model playback failed.', error);
    } finally {
      if (playbackToken === shadowingModelPlaybackToken) {
        state.activeModelPlayback = null;
        state.audioActivity = 'idle';
        startShadowingPrefetch(); // Retry any batch deferred by user-initiated synthesis.
        renderShadowingView(container, summary);
      }
    }
  };

  container.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.addEventListener('click', () => {
    if (state.activeModelPlayback !== null) {
      shadowingModelPlaybackToken++;
      stopAllTts();
      state.activeModelPlayback = null;
      state.audioActivity = 'idle';
      state.statusMessage = 'Model playback stopped.';
      renderShadowingView(container, summary);
      return;
    }
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    void playModelAudio('normal');
  });

  container.querySelector<HTMLButtonElement>('#sh-play-slow-btn')?.addEventListener('click', () => {
    state.navigationNotice = null;
    if (state.activeModelPlayback === 'slow') {
      shadowingModelPlaybackToken++;
      stopAllTts();
      state.activeModelPlayback = null;
      state.audioActivity = 'idle';
      state.statusMessage = 'Model playback stopped.';
      renderShadowingView(container, summary);
      return;
    }
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    void playModelAudio('slow');
  });

  // Shadowing always uses its own pronunciation-scoring slot. Never borrow
  // the IELTS transcription API: the two features have independent providers,
  // keys, verification and fallback/rotation.
  const resolveShadowingSttSlotId = (): 'pronunciation_scoring' => 'pronunciation_scoring';

  container.querySelector<HTMLButtonElement>('#sh-record-btn')?.addEventListener('click', async () => {
    if (audioRecorder.isRecording()) {
      container.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.click();
      return;
    }
    if (isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    const recordButton = container.querySelector<HTMLButtonElement>('#sh-record-btn');
    if (recordButton) recordButton.disabled = true;
    // User has begun a practice attempt; opportunistic audio prefetch may start now.
    startShadowingPrefetch();
    // Always reset transcript & previous report to EMPTY on every new recording attempt
    clearAttemptState();
    quickStep = 'next';
    state.audioActivity = 'recording';
    const sttSlotId = resolveShadowingSttSlotId();
    const sttTier = summary.slots[sttSlotId];
    const isOnlineStt = sttTier.tier <= 2 && sttTier.label === 'Online AI';

    try {
      await audioRecorder.start(selectedLanguage.locale, { useOfflineRecognizer: !isOnlineStt, preferOffline: !isOnlineStt });
      if (viewGeneration !== shadowingViewGeneration) {
        if (audioRecorder.isRecording()) await audioRecorder.stop();
        state.audioActivity = 'idle';
        return;
      }
      clearShadowingRecordingTimer();
      // A 30-second ceiling comfortably covers long practice sentences while preventing runaway recording.
      // Trigger the same stop-and-score flow the user would invoke manually.
      shadowingRecordingTimeout = setTimeout(() => {
        shadowingRecordingTimeout = null;
        container.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.click();
      }, 30_000);
      state.statusMessage = isOnlineStt
        ? 'Recording 16 kHz WAV (Online STT mode)... Speak clearly, then tap "Stop & Score". Recording stops automatically after 30 seconds.'
        : 'Listening via device/browser speech recognition. The browser may use its own network speech service; SpeakCoach does not upload raw audio in this mode. Recording stops automatically after 30 seconds.';
    } catch (err) {
      state.audioActivity = 'idle';
      quickStep = 'record';
      if (viewGeneration !== shadowingViewGeneration) return;
      console.error('[Shadowing] Microphone could not start.', err);
      state.statusMessage = 'Microphone could not start. Check microphone permission and try again.';
    }
    if (viewGeneration !== shadowingViewGeneration) return;
    renderShadowingView(container, summary);
  });

  container.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.addEventListener('click', async () => {
    if (shadowingIsStopping) return;
    shadowingIsStopping = true;
    state.audioActivity = 'stopping/scoring';
    setShadowingCaptureControlsDisabled(container, true);
    clearShadowingRecordingTimer();
    const visibleStopButton = container.querySelector<HTMLButtonElement>('#sh-record-btn');
    if (visibleStopButton) {
      visibleStopButton.disabled = true;
      visibleStopButton.classList.add('is-stopping');
      visibleStopButton.textContent = 'Wait…';
      visibleStopButton.setAttribute('aria-label', 'Finishing recording');
    }
    const rec = await audioRecorder.stop().catch((error) => {
      if (viewGeneration === shadowingViewGeneration) {
        shadowingIsStopping = false;
        state.audioActivity = 'idle';
        console.error('[Shadowing] Recording could not be stopped.', error);
        state.statusMessage = 'Recording could not be stopped. Please try again.';
        renderShadowingView(container, summary);
      }
      return null;
    });
    if (!rec || viewGeneration !== shadowingViewGeneration) {
      shadowingIsStopping = false;
      state.audioActivity = 'idle';
      if (viewGeneration === shadowingViewGeneration) renderShadowingView(container, summary);
      return;
    }
    state.lastRecording = rec;

    // Resolve the configured online speech provider (Azure, Whisper or Gemini), with API 2 and offline fallbacks.
    const sttSlotId = resolveShadowingSttSlotId();

    const sttOutcome = await transcribeWithTier2WhisperOrFallback({
      slotId: sttSlotId,
      wavBase64: rec.wavBase64,
      durationMs: rec.durationMs,
      offlineTranscript: rec.offlineTranscript,
      offlineConfidence: rec.offlineConfidence,
      referenceText: targetText,
      languageCode: state.languageCode,
      languageLocale: selectedLanguage.locale
    }).catch((error) => {
      if (viewGeneration === shadowingViewGeneration) {
        console.error('[Shadowing] Speech transcription failed.', error);
        state.statusMessage = 'Speech could not be transcribed. Check API Settings and try recording again. If the problem continues, open Diagnostics for technical information.';
      }
      return null;
    });
    if (!sttOutcome || viewGeneration !== shadowingViewGeneration) {
      shadowingIsStopping = false;
      state.audioActivity = 'idle';
      if (viewGeneration === shadowingViewGeneration) renderShadowingView(container, summary);
      return;
    }

    const rawRecognized = sttOutcome.transcript.trim();

    state.recognizedTranscript = rawRecognized;
    state.recognizedConfidence = rec.offlineConfidence;
    state.recognizedAlternatives = rec.offlineAlternatives;
    state.recognizerError = sttOutcome.error ?? rec.recognizerError;
    if (rec.recognizerError && isSpeechApiRelatedError(rec.recognizerError)) {
      reopenSpeechApiNoticeForError(rec.recognizerError);
    }

    // Never fall back to reference text! If recognizer returned empty/null/error, DO NOT score.
    if (!rawRecognized) {
      state.lastReport = null;
      state.emptyAttemptError = state.customDrillText
        ? 'No words were recognized for this weak-word drill. Your previous results are kept; retry when ready.'
        : 'No speech was recognized. Check microphone access and speech API settings, then record again.';

      await recordLastShadowingAttempt({
        referenceText: targetText,
        rawRecognizerText: '',
        recognizerConfidence: 0,
        recognizerAlternatives: [],
        recognizerError: rec.recognizerError,
        sttWordTimestamps: [],
        sttActiveTierLabel: sttOutcome.activeTier.detailLabel,
        report: null
      });
      await import('./DiagnosticsView').then(({ clearDiagnosticsCache }) => clearDiagnosticsCache());
      shadowingIsStopping = false;
      state.audioActivity = 'idle';
      renderShadowingView(container, summary);
      return;
    }

    state.emptyAttemptError = null;
    const vadAnalysis = rec.wavBase64
      ? analyzeWavBase64Vad(rec.wavBase64, targetExpectedDurationMs)
      : undefined;
    const modelTimings = state.languageCode === 'en' ? (await getCachedModelWordTimings(targetText)) ?? undefined : undefined;

    if (sttOutcome.activeTier.tier <= 2 && sttOutcome.words.length > 0) {
      state.lastReport = scoreShadowingTier2({
        referenceText: targetText,
        spokenTranscript: rawRecognized,
        spokenTokens: sttOutcome.words,
        spokenDurationMs: rec.durationMs,
        expectedDurationMs: targetExpectedDurationMs,
        activeTierOverride: sttOutcome.activeTier,
        vadAnalysis,
        referenceTimingsOverride: modelTimings,
        languageCode: state.languageCode
      });
    } else {
      state.lastReport = scoreShadowingOfflineTier3({
        referenceText: targetText,
        spokenTranscript: rawRecognized,
        spokenDurationMs: rec.durationMs,
        expectedDurationMs: targetExpectedDurationMs,
        confidence: rec.offlineConfidence,
        spokenTokensOverride: sttOutcome.words.length > 0 ? sttOutcome.words : undefined,
        activeTierOverride: scoringTier,
        vadAnalysis,
        referenceTimingsOverride: modelTimings,
        languageCode: state.languageCode
      });
    }

    await recordLastShadowingAttempt({
      referenceText: targetText,
      rawRecognizerText: rawRecognized,
      recognizerConfidence: rec.offlineConfidence,
      recognizerAlternatives: rec.offlineAlternatives,
      recognizerError: rec.recognizerError,
      sttWordTimestamps: sttOutcome.words,
      sttActiveTierLabel: sttOutcome.activeTier.detailLabel,
      report: state.lastReport
    });
    await import('./DiagnosticsView').then(({ clearDiagnosticsCache }) => clearDiagnosticsCache());

    state.recognizerOutputNotice = `${sttOutcome.error ? `${sttOutcome.error} ` : ''}Scored recognizer output ("${rawRecognized}") against reference.`;
    state.statusMessage = '';
    shadowingIsStopping = false;
    state.audioActivity = 'idle';
    startShadowingPrefetch();
    renderShadowingView(container, summary);
  });

  const playMyRecording = async (mode: 'normal' | 'slow'): Promise<void> => {
    const activity = mode === 'normal' ? 'playingMine(normal)' : 'playingMine(slow)';
    state.navigationNotice = null;
    if (state.audioActivity === activity) {
      stopAllTts();
      state.audioActivity = 'idle';
      state.statusMessage = 'Recording playback stopped.';
      renderShadowingView(container, summary);
      return;
    }
    if (!state.lastRecording || isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    state.audioActivity = activity;
    renderShadowingView(container, summary);
    try {
      await playAudioDataUrl(state.lastRecording.wavDataUrl, mode === 'normal' ? 1.0 : 0.75);
    } finally {
      if (state.audioActivity === activity) {
        state.audioActivity = 'idle';
        renderShadowingView(container, summary);
      }
    }
  };
  container.querySelector<HTMLButtonElement>('#sh-replay-my-audio-btn')?.addEventListener('click', () => { void playMyRecording('normal'); });
  container.querySelector<HTMLButtonElement>('#sh-replay-my-slow-btn')?.addEventListener('click', () => { void playMyRecording('slow'); });

  container.querySelector<HTMLButtonElement>('#sh-retry-weak-btn')?.addEventListener('click', () => {
    if (!state.lastReport || isAudioCaptureBusy() || isAudioPlaybackActive()) return;
    const words = [...new Set(state.lastReport.words.filter(word => word.referenceWord && word.status !== 'match').map(word => word.referenceWord!))];
    if (!words.length) return;
    state.drillPreviousStatuses = Object.fromEntries(state.lastReport.words.filter(word => word.referenceWord).map(word => [word.referenceWord!, { status: word.status, accuracyScore: word.accuracyScore }]));
    state.drillWords = words;
    state.customDrillText = words.join(' ');
    clearAttemptState();
    state.statusMessage = 'Focused Weak-Word Drill ready! Listen and repeat only your weak words.';
    renderShadowingView(container, summary);
  });

  // Release any position window reached from a saved starting position or a re-render.
  // The scheduler and in-flight map make this idempotent.
  void startShadowingPrefetch();
  // A persisted enabled setting also applies to the set currently selected from history,
  // not only to sets generated after the toggle was enabled.
  if (state.autoDownloadShadowingAudio && activeSet && !state.customDrillText) {
    void startShadowingAudioSetGeneration(container, activeSet, state.languageCode, state.difficulty);
  }

  // The main router invokes this when leaving Shadowing. Invalidate pending
  // async recording/scoring work before stopping native capture and playback.
  return () => {
    shadowingViewMounted = false;
    quickStep = 'play';
    state.grammarChatToken++;
    state.grammarChatBusy = false;
    state.wordPlayback = null;
    shadowingViewGeneration++;
    clearShadowingRecordingTimer();
    shadowingModelPlaybackToken++;
    state.activeModelPlayback = null;
    state.audioActivity = 'idle';
    stopAllTts();
    shadowingPrefetchEpoch++;
    shadowingPrefetchWindowKey = '';
    shadowingPrefetchScheduler.reset();
    shadowingIsStopping = false;
    if (audioRecorder.isRecording()) {
      void audioRecorder.stop().catch((error) => {
        console.warn('[SpeakCoach] Could not stop Shadowing recording during navigation cleanup.', error);
      });
    }
  };
}

export async function pauseShadowingRecordingForBackground(): Promise<void> {
  clearShadowingRecordingTimer();
  const wasScoring = state.audioActivity === 'stopping/scoring';
  if (!wasScoring) shadowingIsStopping = false;
  shadowingModelPlaybackToken++;
  const wasPlayingAudio = isAudioPlaybackActive();
  state.activeModelPlayback = null;
  if (!wasScoring) state.audioActivity = 'idle';
  const wasRecording = audioRecorder.isRecording();
  if (wasScoring) return;
  if (!wasRecording && !wasPlayingAudio) return;
  stopAllTts();

  try {
    if (wasRecording) { quickStep = 'record'; await audioRecorder.stop(); }
    state.statusMessage = wasPlayingAudio
      ? 'Audio playback stopped because SpeakCoach moved to the background. Play it again when you return.'
      : 'Recording stopped because SpeakCoach moved to the background. Start a new recording when you return.';
  } catch (error) {
    state.statusMessage = `Audio was interrupted in the background. Please try again. ${error instanceof Error ? error.message : ''}`.trim();
  }
}

export function resetShadowingViewState(): void {
  // A fresh app/view instance must reload persisted speech priority even when
  // the module-level sentence history has already been initialized.
  shadowingViewMounted = false;
  state.forceSpeechApiNotice = false;
  state.playbackPopupError = null;
  shadowingModelPlaybackToken++;
  stopAllTts();
  state.activeModelPlayback = null;
  state.audioActivity = 'idle';
  shadowingIsStopping = false;
  state.isGeneratingAi = false;
  state.aiGenerationError = null;
  clearShadowingRecordingTimer();
  state.index = sentenceSetHistory?.[state.difficulty].activeSentenceIndex ?? 0;
  state.topicInput = '';
  state.customDrillText = null;
  state.drillWords = [];
  state.drillPreviousStatuses = {};
  state.translationSourceText = null;
  state.translationText = '';
  state.translationResult = '';
  state.translationStatus = null;
  state.wordPlayback = null;
  state.isTranslating = false;
  clearAttemptState();
}
