import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderIeltsView } from '../src/ui/IeltsView';
import { ieltsSessionEngine } from '../src/services/ieltsSessionEngine';
import { audioRecorder } from '../src/services/audioRecorder';
import { clearIeltsDraft, saveIeltsDraft } from '../src/storage/ieltsHistoryStore';
import { generateIeltsSessionPlan } from './fixtures/legacyIeltsQuestionBank';
import * as ieltsQuestionGenerator from '../src/services/ieltsQuestionGenerator';
import { getActiveSlotRuntimeFailure, type GlobalTierSummary } from '../src/services/tierManager';
import * as ttsService from '../src/services/ttsService';

const mockGlobalTierSummary: GlobalTierSummary = {
  isOnlineNetwork: true,
  onlineSlotsCount: 0,
  totalSlotsCount: 6,
  label: 'Basic offline',
  slots: {
    voice_tts: { slotId: 'voice_tts', providerId: 'native_tts', providerName: 'Native Android TTS', tier: 3, label: 'Basic offline', detailLabel: 'Native offline', isFallback: false },
    ielts_stt: { slotId: 'ielts_stt', providerId: 'native_stt', providerName: 'Native Android STT', tier: 3, label: 'Basic offline', detailLabel: 'Native offline', isFallback: false },
    pronunciation_scoring: { slotId: 'pronunciation_scoring', providerId: 'offline_rule_based', providerName: 'Rule-based scorer', tier: 3, label: 'Basic offline', detailLabel: 'Offline', isFallback: false },
    llm_evaluator: { slotId: 'llm_evaluator', providerId: 'offline_ielts_heuristics', providerName: 'Offline IELTS Heuristics', tier: 3, label: 'Basic offline', detailLabel: 'Offline heuristics', isFallback: false },
    llm_generator: { slotId: 'llm_generator', providerId: 'offline_static_bank', providerName: 'Built-in Bank', tier: 3, label: 'Basic offline', detailLabel: 'Offline bank', isFallback: false },
    llm_translation: { slotId: 'llm_translation', providerId: 'offline_translation', providerName: 'Translation unavailable offline', tier: 3, label: 'Basic offline', detailLabel: 'No offline translation', isFallback: false }
  }
};


function seedQuestionSet(): void {
  const plan = generateIeltsSessionPlan({ preferUnseen: false });
  plan.id = 'session_llm_test_fixture';
  plan.part1Questions = plan.part1Questions.map((q) => ({ ...q, id: `llm_${q.id}` }));
  plan.part2CueCard = { ...plan.part2CueCard, id: `llm_${plan.part2CueCard.id}` };
  plan.part3Questions = plan.part3Questions.map((q) => ({ ...q, id: `llm_${q.id}` }));
  localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify([{
    id: plan.id,
    title: plan.part1Questions[0]?.question || 'IELTS Speaking Set',
    plan,
    status: 'new',
    createdAt: Date.now(),
    generationId: 'fixture-generation',
    generationNumber: 1
  }]));
}

function startQuestionSet(container: HTMLElement, mode: 'part1' | 'part2' | 'part3' | 'full' = 'part1'): void {
  const modeSelect = container.querySelector<HTMLSelectElement>('#ielts-set-mode');
  if (modeSelect) {
    const modeButton = container.querySelector<HTMLButtonElement>(`[data-mode-choice="${mode}"]`);
    if (modeButton) modeButton.click();
    else modeSelect.value = mode;
  }
  container.querySelector<HTMLButtonElement>('[data-start-set]')?.click();
}

describe('IeltsView UI Component (Question Set Library)', () => {
  let container: HTMLElement;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.clear();
    seedQuestionSet();
    ieltsSessionEngine.cancelSession();
    await clearIeltsDraft();
  });

  it('renders a contained empty state with a direct Settings action when no AI question sets exist', () => {
    localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify([]));
    const onOpenSettings = vi.fn();
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn(),
      onOpenSettings
    });
    const emptyState = container.querySelector<HTMLElement>('.ielts-library-empty');
    expect(emptyState).not.toBeNull();
    expect(emptyState?.textContent).toContain('Connect and successfully test');
    expect(emptyState?.textContent).toContain('Get new question sets');
    container.querySelector<HTMLButtonElement>('#ielts-empty-settings-btn')?.click();
    expect(onOpenSettings).toHaveBeenCalledOnce();
    cleanup();
  });

  it('shows an explicit AI connection error when question generation is requested offline', () => {
    localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify([]));
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn')?.click();

    const notice = container.querySelector<HTMLElement>('#ielts-set-notice');
    const emptyState = container.querySelector<HTMLElement>('#ielts-library-empty');
    expect(notice?.textContent).toContain('AI is not connected');
    expect(notice?.hidden).toBe(false);
    expect(notice?.parentElement?.id).toBe('ielts-generate-body');
    expect(notice?.getAttribute('role')).toBe('alert');
    expect(emptyState?.classList.contains('needs-ai-connection')).toBe(true);

    cleanup();
  });

  it('shows all five bundled offline starter sets when no generated library exists', () => {
    localStorage.removeItem('speakcoach_ielts_question_sets_v1');
    localStorage.removeItem('speakcoach_ielts_previous_generations_v1');
    localStorage.removeItem('speakcoach_ielts_selected_generation_v1');

    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    expect(container.querySelectorAll('.ielts-set-row')).toHaveLength(5);
    expect(container.querySelectorAll('[data-start-set^="offline-starter-"]')).toHaveLength(5);
    expect(container.textContent).toContain('Hometown and local community');
    expect(container.textContent).toContain('Learning and education');
    expect(container.textContent).toContain('Environment and daily choices');
    expect(container.textContent).toContain('Work and changing careers');
    expect(container.textContent).toContain('Culture, media and communication');
    cleanup();
  });

  it('renders mode selection cards and view history button when idle', () => {
    const onComplete = vi.fn();
    const onViewHistory = vi.fn();
    const onOpenSettings = vi.fn();

    const cleanup = renderIeltsView(container, mockGlobalTierSummary, { onComplete, onViewHistory, onOpenSettings });

    expect(container.innerHTML).toContain('Your question sets');
    expect(container.querySelector('.ielts-library-card')?.classList.contains('card')).toBe(false);
    expect(container.querySelector('.page-heading h1')?.textContent).toBe('IELTS Speaking');
    expect(container.querySelector('[aria-label="Built-in question quality notice"]')).toBeNull();
    const evaluationNotice = container.querySelector('[aria-label="Offline evaluation quality notice"]');
    const guidancePanel = container.querySelector<HTMLDetailsElement>('#ielts-guidance-panel');
    expect(evaluationNotice).toBeNull();
    expect(guidancePanel).not.toBeNull();
    expect(guidancePanel?.open).toBe(false);
    expect(guidancePanel?.textContent).toContain('Answer transcription');
    const moveToBottom = guidancePanel?.querySelector<HTMLButtonElement>('#ielts-guidance-move-bottom-btn');
    expect(moveToBottom).not.toBeNull();
    moveToBottom?.click();
    expect(guidancePanel?.open).toBe(false);
    expect(guidancePanel?.parentElement?.lastElementChild).toBe(guidancePanel);
    expect(container.textContent).toContain('IELTS scoring and feedback need an AI text API');
    expect(container.textContent).not.toContain('A calm space to practise with your saved speaking sets');
    expect(container.querySelectorAll('.ielts-set-row')).toHaveLength(1);
    expect(container.querySelectorAll('.ielts-set-start.btn-primary')).toHaveLength(1);
    expect(container.innerHTML).toContain('Get new question sets');
    const libraryActions = container.querySelector('.ielts-library-actions');
    expect(libraryActions?.querySelectorAll('button')).toHaveLength(2);
    expect(libraryActions?.querySelector('#ielts-generation-prev-btn')).not.toBeNull();
    expect(libraryActions?.querySelector('#ielts-generation-next-btn')).not.toBeNull();
    expect(container.querySelector('.ielts-library-heading .api-health-lamp')).not.toBeNull();
    expect(container.querySelector('.page-heading .api-health-lamp')).toBeNull();
    const topicInput = container.querySelector<HTMLInputElement>('#ielts-topic-input');
    expect(topicInput?.placeholder).toBe('Leave blank for fully random topics.');
    expect(container.querySelector('#ielts-random-topic-btn')?.textContent).toContain('Random topic');
    expect(container.querySelector('#ielts-refresh-sets-btn')?.textContent).toContain('Get new question sets');
    const generatorBody = container.querySelector<HTMLElement>('#ielts-generate-body');
    const generatorNotice = container.querySelector<HTMLElement>('#ielts-set-notice');
    expect(generatorBody?.hidden).toBe(true);
    expect(generatorNotice?.parentElement).toBe(generatorBody);
    expect(generatorNotice?.hidden).toBe(true);
    expect(container.querySelector('#ielts-random-topic-btn')?.parentElement?.classList.contains('ielts-topic-input-row')).toBe(true);
    expect(container.querySelector('#ielts-set-mode')).not.toBeNull();
    const modeRow = container.querySelector('.ielts-set-mode-row');
    const listSection = container.querySelector('.ielts-list-section');
    const listHeading = container.querySelector('.ielts-library-heading');
    const setList = container.querySelector('#ielts-set-list');
    expect(modeRow?.parentElement).toBe(listSection);
    expect(listHeading && modeRow && (listHeading.compareDocumentPosition(modeRow) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
    expect(modeRow && setList && (modeRow.compareDocumentPosition(setList) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
    container.querySelector<HTMLButtonElement>('[data-mode-choice="part2"]')?.click();
    expect(container.querySelector<HTMLSelectElement>('#ielts-set-mode')?.value).toBe('part2');
    expect(container.querySelector('.ielts-set-meta')).toBeNull();
    expect(container.querySelector('.ielts-set-status')).toBeNull();
    const part2ModeButton = container.querySelector<HTMLButtonElement>('[data-mode-choice="part2"]');
    part2ModeButton?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const part3ModeButton = container.querySelector<HTMLButtonElement>('[data-mode-choice="part3"]');
    expect(document.activeElement).toBe(part3ModeButton);
    expect(part3ModeButton?.getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('.ielts-set-meta')).toBeNull();

    // Click history button
    const historyBtn = container.querySelector<HTMLButtonElement>('#ielts-history-btn');
    expect(historyBtn).not.toBeNull();
    historyBtn?.click();
    expect(onViewHistory).toHaveBeenCalled();

    cleanup();
  });

  it('does not show legacy built-in question sets in the active library', () => {
    const legacyPlan = generateIeltsSessionPlan({ preferUnseen: false });
    localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify([{
      id: legacyPlan.id,
      title: 'Legacy offline set',
      plan: legacyPlan,
      status: 'new',
      createdAt: Date.now()
    }]));
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });
    expect(container.querySelectorAll('.ielts-set-row')).toHaveLength(0);
    expect(container.querySelector('.ielts-library-empty')).not.toBeNull();
    cleanup();
  });

  it('shows completed question sets and counts them in their saved generation', () => {
    const existing = JSON.parse(localStorage.getItem('speakcoach_ielts_question_sets_v1') || '[]');
    const completedPlan = generateIeltsSessionPlan({ preferUnseen: false });
    completedPlan.id = 'session_llm_completed_fixture';
    localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify([
      ...existing,
      {
        id: completedPlan.id,
        title: 'Completed fixture — must stay in history',
        plan: completedPlan,
        status: 'completed',
        createdAt: Date.now(),
        generationId: 'fixture-generation',
        generationNumber: 1
      }
    ]));

    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    expect(container.querySelectorAll('.ielts-set-row')).toHaveLength(2);
    expect(container.textContent).toContain('2/5 question sets');
    const completedRow = Array.from(container.querySelectorAll<HTMLElement>('.ielts-set-row')).find(row => row.querySelector('.ielts-set-status.completed'));
    expect(completedRow).not.toBeNull();
    expect(completedRow?.querySelector('.ielts-set-title')?.textContent).toBe(completedPlan.part1Topics[0]);
    expect(container.textContent).toContain('Fully completed');

    cleanup();
  });

  it('displays draft recovery banner when an active draft is present in storage', async () => {
    const plan = generateIeltsSessionPlan();
    await saveIeltsDraft({
      mode: 'part2',
      plan,
      currentStepIndex: 0,
      candidateNotes: 'Notes test',
      completedAnswers: [],
      updatedAt: Date.now()
    });

    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    // Wait for async loadIeltsDraft to resolve
    await new Promise((resolve) => setTimeout(resolve, 50));

    const banner = container.querySelector<HTMLElement>('#ielts-draft-banner');
    expect(banner).not.toBeNull();
    expect(banner?.style.display).not.toBe('none');
    expect(container.innerHTML.toLowerCase()).toContain('a saved session is waiting');

    cleanup();
  });

  it('keeps examiner question text hidden until the user reveals it for that question', async () => {
    vi.spyOn(ttsService, 'speakSentenceWithTierFallback').mockResolvedValue({
  activeTier: { slotId: 'voice_tts', providerId: 'native_tts', providerName: 'Native TTS', tier: 3, label: 'Basic offline', detailLabel: 'Native offline', isFallback: false },
  fromCache: false, durationEstimateMs: 1000
});
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });
    startQuestionSet(container, 'part1');

    await vi.waitFor(() => expect(ieltsSessionEngine.getState().status).toBe('recording'));
    const sessionLamp = container.querySelector<HTMLButtonElement>('.ielts-session-health-indicator [data-api-health-lamp="IELTS test"]');
    expect(sessionLamp).not.toBeNull();
    expect(sessionLamp?.querySelector('.ielts-api-status-dot')).not.toBeNull();
    expect(sessionLamp?.className).toMatch(/is-(connected|partial|disconnected)/);
    sessionLamp?.click();
    const sessionApiPopup = container.querySelector<HTMLElement>('.ielts-session-health-indicator .api-health-lamp-popover');
    expect(sessionApiPopup).not.toBeNull();
    expect(sessionApiPopup?.textContent).toContain('Voice / TTS');
    expect(sessionApiPopup?.textContent).toContain('IELTS Speech Recognition / STT');
    expect(sessionApiPopup?.textContent).toContain('IELTS Evaluator');
    expect(sessionApiPopup?.querySelectorAll('.api-health-lamp-row')).toHaveLength(3);
    await vi.waitFor(() => expect(container.querySelector('.ielts-question-text-disclosure')).not.toBeNull());

    const disclosure = container.querySelector<HTMLDetailsElement>('.ielts-question-text-disclosure');
    expect(disclosure?.open).toBe(false);
    expect(disclosure?.querySelector('summary')?.textContent).toContain('Show question text');
    expect(disclosure?.querySelector('.ielts-question-text')?.textContent?.trim()).toBeTruthy();
    expect(container.querySelector('#ielts-question-source-label')).toBeNull();
    expect(container.querySelector('.ielts-session-step-label')).toBeNull();
    expect(container.querySelector('.ielts-session-topbar')?.textContent).not.toContain('Speaking test');
    const skipButton = container.querySelector<HTMLButtonElement>('#ielts-skip-active-question-btn');
    expect(skipButton?.textContent).toContain('Skip question');
    disclosure?.querySelector('summary')?.click();
    expect(disclosure?.open).toBe(true);

    skipButton?.click();
    await vi.waitFor(() => expect(ieltsSessionEngine.getState().currentStepIndex).toBe(1));
    expect(ieltsSessionEngine.getState().completedAnswers[0]?.wasSkipped).toBe(true);

    cleanup();
  });

  it('interacts with engine when starting Part 2 and renders prep UI with notes textarea', async () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    startQuestionSet(container, 'part2');

    await vi.waitFor(() => expect(ieltsSessionEngine.getState().status).not.toBe('preparing'));
    const state = ieltsSessionEngine.getState();
    expect(state.mode).toBe('part2');
    expect(state.status).not.toBe('idle');
    expect(container.querySelector('.ielts-source-ai')).toBeNull();
    expect(container.querySelector('.ielts-builtin-warning')).toBeNull();
    expect(container.querySelector('.ielts-cue-card')).not.toBeNull();
    const progress = container.querySelector<HTMLElement>('.ielts-progress-track[role="progressbar"]');
    expect(progress).not.toBeNull();
    expect(Number(progress?.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    expect(Number(progress?.getAttribute('aria-valuemax'))).toBeGreaterThan(0);
    expect(container.querySelector('.ielts-question-text')).toBeNull();
    expect(container.querySelector('[aria-label="Offline evaluation quality notice"]')).toBeNull();
    expect(container.querySelector('[aria-label="Offline transcription accuracy notice"]')).toBeNull();

    // Check that quit button is present
    const quitBtn = container.querySelector<HTMLButtonElement>('#ielts-cancel-test-btn');
    expect(quitBtn).not.toBeNull();

    cleanup();
  });

  it('renders explicit error screen with Retry and Quit buttons when recording fails and never silently exits', async () => {
    vi.spyOn(ttsService, 'speakSentenceWithTierFallback').mockResolvedValue({
  activeTier: { slotId: 'voice_tts', providerId: 'native_tts', providerName: 'Native TTS', tier: 3, label: 'Basic offline', detailLabel: 'Native offline', isFallback: false },
  fromCache: false, durationEstimateMs: 1000
});
    vi.spyOn(audioRecorder, 'start').mockRejectedValue(new Error('Permission denied by user'));

    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    startQuestionSet(container, 'part1');

    // Allow async examiner prompt -> recording start attempt to process
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Ensure error screen is displayed
    expect(container.innerHTML).toContain('Test session paused');
    expect(container.innerHTML).toContain('Permission denied by user');

    const retryBtn = container.querySelector<HTMLButtonElement>('#ielts-retry-step-btn');
    const quitBtn = container.querySelector<HTMLButtonElement>('#ielts-error-quit-btn');
    expect(retryBtn).not.toBeNull();
    expect(quitBtn).not.toBeNull();

    // Clicking quit cancels session
    quitBtn?.click();
    expect(ieltsSessionEngine.getState().status).toBe('idle');

    cleanup();
  });

  it('shows the library refresh action that replaces pending sets', () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    const refreshBtn = container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn');
    expect(refreshBtn).not.toBeNull();
    expect(refreshBtn?.textContent).toContain('Get new question sets');
    expect(container.querySelectorAll('[data-start-set]')).toHaveLength(1);

    cleanup();
  });

  it('prompts to generate a new question set when navigating past the last saved generation', () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    const nextButton = container.querySelector<HTMLButtonElement>('#ielts-generation-next-btn');
    expect(nextButton).not.toBeNull();
    expect(nextButton?.disabled).toBe(false);
    nextButton?.click();

    const notice = container.querySelector<HTMLElement>('#ielts-set-notice');
    const generateButton = container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn');
    expect(notice?.hidden).toBe(false);
    expect(notice?.textContent).toContain('Generate a new set to continue');
    expect(generateButton?.classList.contains('settings-test-attention')).toBe(true);

    cleanup();
  });

  it('updates one generation progress label as sets are saved', async () => {
    const onlineSummary: GlobalTierSummary = {
      ...mockGlobalTierSummary,
      slots: {
        ...mockGlobalTierSummary.slots,
        llm_generator: { ...mockGlobalTierSummary.slots.llm_generator, label: 'Online AI' }
      }
    };
    let finishGeneration!: () => void;
    const generateSpy = vi.spyOn(ieltsQuestionGenerator, 'generateIeltsQuestionSets')
      .mockImplementation((_count, options) => new Promise((resolve) => {
        options?.onProgress?.({ completed: 2, total: 5 });
        finishGeneration = () => resolve([]);
      }));

    const cleanup = renderIeltsView(container, onlineSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn')?.click();
    const button = container.querySelector<HTMLButtonElement>('#ielts-refresh-sets-btn');
    await vi.waitFor(() => expect(button?.querySelector('.ielts-loading-copy > span')?.textContent).toBe('2 of 5 sets ready'));
    expect(button?.querySelector('.ielts-loading-hint')).toBeNull();

    finishGeneration();
    await vi.waitFor(() => expect(container.querySelector('#ielts-refresh-sets-btn')?.textContent).toContain('Get new question sets'));
    cleanup();
    generateSpy.mockRestore();
  });

  it('does not offer question replacement during an active IELTS question', async () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    startQuestionSet(container, 'part1');

    await vi.waitFor(() => expect(ieltsSessionEngine.getState().status).not.toBe('preparing'));
    expect(container.querySelector('#ielts-skip-new-question-btn')).toBeNull();
    expect(container.querySelector('.ielts-skip-row')).toBeNull();

    cleanup();
  });

  it('runs non-blocking pre-test deep test when evaluator is online and shows warning banner on failure', async () => {
    const onlineSummary: GlobalTierSummary = {
      isOnlineNetwork: true,
      onlineSlotsCount: 1,
      totalSlotsCount: 6,
      label: 'Online AI',
      slots: {
        ...mockGlobalTierSummary.slots,
        llm_evaluator: {
          slotId: 'llm_evaluator',
          providerId: 'openai_compat_eval',
          providerName: 'OpenAI Evaluator',
          tier: 1,
          label: 'Online AI',
          detailLabel: 'Online AI (Tier 1)',
          isFallback: false
        }
      }
    };

    const onOpenSettings = vi.fn();
    const cleanup = renderIeltsView(container, onlineSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn(),
      onOpenSettings
    });

    // Wait for the async pre-test check to finish (default slot has no key stored, so it will fail)
    await new Promise((resolve) => setTimeout(resolve, 80));

    const warningBanner = container.querySelector<HTMLElement>('[data-notice="evaluator"] p');
    expect(warningBanner).not.toBeNull();
    expect(container.innerHTML.toLowerCase()).toContain('failed a connection check');
    expect(container.innerHTML).toContain('API key is empty');
    expect(warningBanner?.textContent).toContain('failed a connection check');
    expect(container.querySelector('#ielts-guidance-panel')).not.toBeNull();
    container.querySelector<HTMLButtonElement>('#ielts-open-settings-btn')?.click();
    expect(onOpenSettings).toHaveBeenCalled();

    // A2-5: Failed pre-test background check must NOT record a runtime failure on llm_evaluator
    expect(getActiveSlotRuntimeFailure('llm_evaluator')).toBeNull();

    // Starting a test is still allowed and not blocked
    startQuestionSet(container, 'part1');
    expect(ieltsSessionEngine.getState().status).not.toBe('idle');

    cleanup();
  });

  it('resumes an interrupted session via restoreSession without wiping saved answers (A2-1: answer 2 questions, simulate restart, resume, 2 answers preserved)', async () => {
    // 1. Start a Part 1 session and answer 2 questions
    const aiPlan = JSON.parse(localStorage.getItem('speakcoach_ielts_question_sets_v1') || '[]')[0].plan;
    await ieltsSessionEngine.startSession('part1', { plan: aiPlan });
    await new Promise((r) => setTimeout(r, 30));

    const firstQId = ieltsSessionEngine.getState().currentStep?.questionId;
    audioRecorder.setMockRecognizerOutputForTest({
      transcript: 'First answer about my hometown and neighborhood.',
      confidence: 0.91
    });
    await ieltsSessionEngine.finishCurrentAnswer();

    const secondQId = ieltsSessionEngine.getState().currentStep?.questionId;
    audioRecorder.setMockRecognizerOutputForTest({
      transcript: 'Second answer about my daily work routine.',
      confidence: 0.89
    });
    await ieltsSessionEngine.finishCurrentAnswer();

    const thirdQIdBeforeRestart = ieltsSessionEngine.getState().currentStep?.questionId;
    expect(ieltsSessionEngine.getState().completedAnswers).toHaveLength(2);
    expect(ieltsSessionEngine.getState().currentStepIndex).toBe(2);

    // 2. Simulate app restart (engine reset to idle, but draft remains in storage)
    ieltsSessionEngine.reset();
    expect(ieltsSessionEngine.getState().status).toBe('idle');
    expect(ieltsSessionEngine.getState().completedAnswers).toHaveLength(0);

    // 3. Render IeltsView and click "Resume Session"
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    await new Promise((r) => setTimeout(r, 50));

    const resumeBtn = container.querySelector<HTMLButtonElement>('#ielts-resume-btn');
    expect(resumeBtn).not.toBeNull();
    resumeBtn?.click();

    await new Promise((r) => setTimeout(r, 40));

    // 4. Verify the 2 answers are preserved and session continues from question 3 (stepIndex 2)
    const resumedState = ieltsSessionEngine.getState();
    expect(resumedState.completedAnswers).toHaveLength(2);
    expect(resumedState.completedAnswers[0].questionId).toBe(firstQId);
    expect(resumedState.completedAnswers[0].transcript).toBe(
      'First answer about my hometown and neighborhood.'
    );
    expect(resumedState.completedAnswers[1].questionId).toBe(secondQId);
    expect(resumedState.completedAnswers[1].transcript).toBe(
      'Second answer about my daily work routine.'
    );
    expect(resumedState.currentStepIndex).toBe(2);
    expect(resumedState.currentStep?.questionId).toBe(thirdQIdBeforeRestart);
    expect(resumedState.status).not.toBe('idle');

    cleanup();
  });

  it('updates only the timer text during Part 2 prep countdown and typing without replacing the notes textarea or losing focus/cursor (A2-13)', async () => {
    vi.useFakeTimers();
    try {
      const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
        onComplete: vi.fn(),
        onViewHistory: vi.fn()
      });

      startQuestionSet(container, 'part2');

      await vi.waitFor(() => expect(ieltsSessionEngine.getState().status).toBe('prep_countdown'));

      const notesBefore = container.querySelector<HTMLTextAreaElement>('#ielts-prep-notes');
      const clockBefore = container.querySelector<HTMLElement>('.ielts-timer-clock');
      expect(notesBefore).not.toBeNull();
      expect(clockBefore?.textContent).toBe('01:00');

      // Focus textarea, type content, and place cursor in the middle
      notesBefore!.focus();
      notesBefore!.value = 'My childhood trip to the mountains';
      notesBefore!.setSelectionRange(12, 12);
      notesBefore!.dispatchEvent(new Event('input', { bubbles: true }));

      expect(document.activeElement).toBe(notesBefore);
      expect(notesBefore!.selectionStart).toBe(12);
      expect(ieltsSessionEngine.getState().candidateNotes).toBe('My childhood trip to the mountains');

      // Advance 3 seconds of prep countdown
      vi.advanceTimersByTime(3000);

      const notesAfter = container.querySelector<HTMLTextAreaElement>('#ielts-prep-notes');
      const clockAfter = container.querySelector<HTMLElement>('.ielts-timer-clock');

      // Timer text updated in place
      expect(clockAfter?.textContent).toBe('00:57');
      // Exact same textarea DOM node, still focused, cursor & content untouched
      expect(notesAfter).toBe(notesBefore);
      expect(document.activeElement).toBe(notesBefore);
      expect(notesAfter!.value).toBe('My childhood trip to the mountains');
      expect(notesAfter!.selectionStart).toBe(12);
      expect(notesAfter!.selectionEnd).toBe(12);

      cleanup();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops all audio and cancels active session when cleanup is called on navigation', async () => {
    const stopSpy = vi.spyOn(ttsService, 'stopAllTts');
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    startQuestionSet(container, 'part1');

    await vi.waitFor(() => {
      expect(ieltsSessionEngine.getState().status).not.toBe('preparing');
      expect(ieltsSessionEngine.getState().status).not.toBe('idle');
    });

    // Simulate navigation away from IELTS view by calling cleanup
    cleanup();

    expect(stopSpy).toHaveBeenCalled();
    expect(ieltsSessionEngine.getState().status).toBe('idle');
  });

  it('does not show quit button or completion actions while evaluation is in progress', async () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });

    // Start a test and force evaluating state on engine
    const aiPlan = JSON.parse(localStorage.getItem('speakcoach_ielts_question_sets_v1') || '[]')[0].plan;
    await ieltsSessionEngine.startSession('part1', { plan: aiPlan });
    // @ts-expect-error accessing private method for state simulation
    ieltsSessionEngine.setStatus('evaluating', null, 'Testing evaluation state display');

    expect(ieltsSessionEngine.getState().status).toBe('evaluating');
    expect(container.innerHTML).toContain('Evaluating your test');
    expect(container.querySelector('#ielts-cancel-test-btn')).toBeNull();
    expect(container.querySelector('#result-retake-btn')).toBeNull();
    expect(container.querySelector('#result-menu-btn')).toBeNull();

    cleanup();
    ieltsSessionEngine.reset();
  });
  it('updates the IELTS set preview for Part 2 and Part 3 while full and Part 1 use Part 1', () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, { onComplete: vi.fn(), onViewHistory: vi.fn() });
    const first = container.querySelector('.ielts-set-preview')?.textContent;
    expect(first).toBeTruthy();
    expect(container.querySelector('.ielts-generation-position')?.textContent).toContain('1/1');
    container.querySelector<HTMLButtonElement>('[data-mode-choice="part2"]')?.click();
    const part2 = container.querySelector('.ielts-set-preview')?.textContent;
    expect(part2).not.toBe(first);
    container.querySelector<HTMLButtonElement>('[data-mode-choice="part3"]')?.click();
    const part3 = container.querySelector('.ielts-set-preview')?.textContent;
    expect(part3).not.toBe(part2);
    container.querySelector<HTMLButtonElement>('[data-mode-choice="part1"]')?.click();
    expect(container.querySelector('.ielts-set-preview')?.textContent).toBe(first);
    expect(container.querySelector('#ielts-guidance-panel')).not.toBeNull();
    cleanup();
  });


  it('places the API health lamp on the existing IELTS heading icon, not a separate clock', () => {
    const cleanup = renderIeltsView(container, mockGlobalTierSummary, {
      onComplete: vi.fn(),
      onViewHistory: vi.fn()
    });
    const heading = container.querySelector<HTMLHeadingElement>('#ielts-sets-title');
    const lamp = heading?.querySelector<HTMLButtonElement>('[data-api-health-lamp="IELTS test"]');
    expect(lamp).not.toBeNull();
    expect(lamp?.querySelector('svg.sc-icon')).not.toBeNull();
    expect(container.querySelector('.ielts-library-heading > [data-api-health-lamp="IELTS test"]')).toBeNull();
    expect(lamp?.querySelector('circle')).toBeNull();
    cleanup();
  });

});
