import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderIeltsView } from '../src/ui/IeltsView';
import { ieltsSessionEngine } from '../src/services/ieltsSessionEngine';
import { audioRecorder } from '../src/services/audioRecorder';
import { clearIeltsDraft } from '../src/storage/ieltsHistoryStore';
import { generateIeltsSessionPlan } from './fixtures/legacyIeltsQuestionBank';
import type { GlobalTierSummary } from '../src/services/tierManager';
import { bootstrapApp } from '../src/main';
import { networkMonitor } from '../src/services/networkMonitor';
import * as ttsService from '../src/services/ttsService';
import { clearLastShadowingAttempt } from '../src/services/shadowingTelemetry';
import { clearAllRuntimeFailures } from '../src/services/tierManager';
import { saveSelectedShadowingLanguage } from '../src/services/shadowingLanguageHistory';

const offlineSlot = (slotId: string) => ({ slotId, providerId: 'offline', providerName: 'Offline', tier: 3, label: 'Basic offline', detailLabel: 'Offline', isFallback: false });
const summary = {
  isOnlineNetwork: true,
  onlineSlotsCount: 0,
  totalSlotsCount: 6,
  label: 'Basic offline',
  slots: {
    voice_tts: offlineSlot('voice_tts'),
    ielts_stt: offlineSlot('ielts_stt'),
    pronunciation_scoring: offlineSlot('pronunciation_scoring'),
    llm_evaluator: offlineSlot('llm_evaluator'),
    llm_generator: offlineSlot('llm_generator'),
    llm_translation: offlineSlot('llm_translation')
  }
} as unknown as GlobalTierSummary;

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
    createdAt: Date.now()
  }]));
}

function startSet(container: HTMLElement, mode: 'part1' | 'part2'): void {
  container.querySelector<HTMLButtonElement>(`[data-mode-choice="${mode}"]`)?.click();
  container.querySelector<HTMLButtonElement>('[data-start-set]')?.click();
}

describe('Stitch stylesheets stay scoped to the IELTS and Shadowing views', () => {
  const dir = join(process.cwd(), 'src', 'styles');
  const files = readdirSync(dir).filter((name) => /^stitch-.*\.css$/.test(name));

  it('ships the three view stylesheets alongside the preserved Settings stylesheet', () => {
    expect(files.sort()).toEqual(['stitch-ielts.css', 'stitch-polish.css', 'stitch-settings.css', 'stitch-shadowing.css', 'stitch-ui.css']);
  });

  it.each(files)('%s only styles scoped selectors, with no external URLs', (name) => {
    const css = readFileSync(join(dir, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/url\(\s*['"]?https?:\/\//i);
    expect(css).not.toMatch(/@import/);
    const allowed = /^(\.sc-ui\b|#sh-translation-card\.sc-ui\b|\.card\.ielts-saving-state\b|html\[dir=["']rtl["']\]\s+#sh-translation-card\.sc-ui\b|html(?:\[[^\]]+\])*\s+\.stitch-scope\b|html(?:\[[^\]]+\])?:has\(\.stitch-scope\)\s+body\b)/;
    const keyframeStep = /^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/;
    for (const match of css.matchAll(/([^{}]+)\{/g)) {
      const prelude = match[1].trim();
      if (!prelude || prelude.startsWith('@') || keyframeStep.test(prelude)) continue;
      for (const selector of prelude.split(',').map((part) => part.trim())) {
        expect(selector, `unscoped selector in ${name}`).toMatch(allowed);
      }
    }
  });
});

describe('IELTS library and live session after the Stitch redesign', () => {
  let container: HTMLElement;
  beforeEach(async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.clear();
    seedQuestionSet();
    ieltsSessionEngine.cancelSession();
    await clearIeltsDraft();
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps the library structure, hidden page title and accessible Start buttons', () => {
    const cleanup = renderIeltsView(container, summary, { onComplete: vi.fn(), onViewHistory: vi.fn() });
    const root = container.querySelector('.ielts-library-card');
    expect(root?.classList.contains('sc-ui')).toBe(true);
    expect(root?.classList.contains('card')).toBe(false);
    expect(container.querySelector('.page-heading h1')?.textContent).toBe('IELTS Speaking');
    const setsCard = container.querySelector('.sc-sets-card');
    expect(setsCard?.querySelector('#ielts-generation-prev-btn')).not.toBeNull();
    expect(setsCard?.querySelector('#ielts-generation-next-btn')).not.toBeNull();
    expect(setsCard?.querySelector('#ielts-generate-body > #ielts-set-notice')).not.toBeNull();
    expect(container.querySelector('.ielts-library-heading h2')?.textContent).toContain('Your question sets');
    const start = container.querySelector<HTMLButtonElement>('.ielts-set-start');
    expect(start?.textContent?.trim()).toBe('Start');
    expect(start?.getAttribute('aria-label')).toContain('Start practice');
    expect(container.querySelector('.ielts-set-status')).toBeNull();
    cleanup();
  });

  it('shows state-aware badge and progress while preserving Skip and Quit in Part 1', async () => {
    vi.spyOn(ttsService, 'speakSentenceWithTierFallback').mockResolvedValue({
  activeTier: { slotId: 'voice_tts', providerId: 'native_tts', providerName: 'Native TTS', tier: 3, label: 'Basic offline', detailLabel: 'Native offline', isFallback: false },
  fromCache: false, durationEstimateMs: 1000
});
    const cleanup = renderIeltsView(container, summary, { onComplete: vi.fn(), onViewHistory: vi.fn() });
    startSet(container, 'part1');
    await vi.waitFor(() => expect(ieltsSessionEngine.getState().status).toBe('recording'));
    await vi.waitFor(() => expect(container.querySelector('.ielts-question-text-disclosure')).not.toBeNull());
    expect(container.querySelector('.ielts-session-card')?.classList.contains('sc-session')).toBe(true);
    expect(container.querySelector('.ielts-badge-part')?.textContent).toContain('Part 1');
    expect(container.querySelector('.ielts-question-count')?.textContent).toMatch(/^Question \d+ of \d+$/);
    expect(container.querySelector('#ielts-skip-active-question-btn')?.textContent).toContain('Skip question');
    expect(container.querySelector('#ielts-cancel-test-btn')?.getAttribute('aria-label')).toBe('Quit test');
    cleanup();
  });

  it('keeps Skip, cue card, notes label association and timer hooks on Part 2 preparation', async () => {
    const cleanup = renderIeltsView(container, summary, { onComplete: vi.fn(), onViewHistory: vi.fn() });
    startSet(container, 'part2');
    await vi.waitFor(() => expect(ieltsSessionEngine.getState().status).toBe('prep_countdown'));
    expect(container.querySelector('.ielts-badge-part')?.textContent).toContain('Part 2 · Preparation');
    expect(container.querySelector('.ielts-question-count')?.textContent).toBe('Part 2 · Long turn');
    expect(container.querySelector('.ielts-timer-clock')?.textContent).toBe('01:00');
    expect(container.querySelector('.ielts-cue-card')).not.toBeNull();
    expect(container.querySelector('label.ielts-notes-label')?.getAttribute('for')).toBe('ielts-prep-notes');
    expect(container.querySelector('#ielts-prep-notes')).not.toBeNull();
    expect(container.querySelector('#ielts-skip-prep-btn')?.textContent).toContain('Start speaking now');
    expect(container.querySelector('#ielts-skip-active-question-btn')).toBeNull();
    cleanup();
  });

  it('keeps Retry and Quit on the paused/error state and labels it truthfully', async () => {
    vi.spyOn(audioRecorder, 'start').mockRejectedValue(new Error('Permission denied by user'));
    const cleanup = renderIeltsView(container, summary, { onComplete: vi.fn(), onViewHistory: vi.fn() });
    startSet(container, 'part1');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.querySelector('.ielts-badge-part')?.textContent).toContain('Session paused');
    expect(container.innerHTML).toContain('Test session paused');
    expect(container.querySelector('#ielts-retry-step-btn')?.textContent).toContain('Retry this step');
    expect(container.querySelector('#ielts-error-quit-btn')).not.toBeNull();
    expect(container.querySelector('#ielts-cancel-test-btn')).not.toBeNull();
    cleanup();
  });

  it('hides the close control while evaluating and explains that Back is ignored', async () => {
    const cleanup = renderIeltsView(container, summary, { onComplete: vi.fn(), onViewHistory: vi.fn() });
    const plan = JSON.parse(localStorage.getItem('speakcoach_ielts_question_sets_v1') || '[]')[0].plan;
    await ieltsSessionEngine.startSession('part1', { plan });
    // @ts-expect-error accessing private method for state simulation
    ieltsSessionEngine.setStatus('evaluating', null, 'Testing evaluation state display');
    expect(container.querySelector('#ielts-cancel-test-btn')).toBeNull();
    expect(container.innerHTML).toContain('Evaluating your test');
    expect(container.textContent).toContain('Back is ignored');
    expect(container.textContent).toContain('Practice estimates, not official IELTS scores.');
    cleanup();
    ieltsSessionEngine.reset();
  });
});

describe('Shadowing Trainer after the Stitch redesign', () => {
  beforeEach(async () => {
    localStorage.clear();
    await saveSelectedShadowingLanguage('en');
    clearAllRuntimeFailures();
    await clearLastShadowingAttempt();
    audioRecorder.setMockRecognizerOutputForTest(null);
    networkMonitor.setOnline(true);
  });

  it('applies the scoped design classes without changing DOM order or IDs', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    await bootstrapApp(root, 'shadowing');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(root.querySelector('.shadowing-main-card')?.classList.contains('sc-shadowing')).toBe(true);
    expect(root.querySelector('#sh-translation-card')?.classList.contains('sc-shadowing')).toBe(true);
    expect(root.querySelector('.sc-exercise-card #sh-target-text')).not.toBeNull();
    expect(root.querySelector('.sc-exercise-card .sh-result-details')).not.toBeNull();
    const position = root.querySelector('#sh-history-position');
    expect(position?.textContent).toContain('Set 1 of 5');
    expect(position?.querySelector('.sc-sr')).not.toBeNull();
    expect(root.querySelector('.sh-difficulty-note')).toBeNull();
    expect(root.querySelector<HTMLTextAreaElement>('#sh-translation-input')).not.toBeNull();
    expect(root.querySelector('#sh-auto-translate-toggle')).not.toBeNull();
    expect(root.querySelector('.sh-guidance-panel')).not.toBeNull();
    root.remove();
  });

  it('explains why IELTS difficulty is missing when a non-English language is selected', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    await bootstrapApp(root, 'shadowing');
    await new Promise((resolve) => setTimeout(resolve, 30));
    const select = root.querySelector<HTMLSelectElement>('#sh-language-select');
    select!.value = 'sv';
    select!.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(root.querySelector('.sh-difficulty-note')?.textContent).toContain('English only');
    expect(root.querySelector('[data-diff="ielts"]')).toBeNull();
    root.remove();
  });

  it('collapses the Detailed Report by default, keeps replay in the result strip and remembers an expanded report', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    await bootstrapApp(root, 'shadowing');
    audioRecorder.setMockRecognizerOutputForTest({ transcript: 'Could you tell me where the train station is', confidence: 0.87 });
    root.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.click();
    await new Promise((resolve) => setTimeout(resolve, 60));

    const report = root.querySelector<HTMLDetailsElement>('#sh-score-card');
    expect(report?.tagName).toBe('DETAILS');
    expect(report?.open).toBe(false);
    expect(report?.querySelector('summary h2')?.textContent).toBe('Detailed Report');
    expect(root.querySelector('.sh-result-strip #sh-replay-my-audio-btn')).not.toBeNull();
    expect(root.querySelector('#sh-score-card #sh-replay-my-audio-btn')).toBeNull();
    expect(root.querySelector('.sh-result-strip .sh-retry-weak-actions #sh-retry-weak-btn')).not.toBeNull();

    report!.open = true;
    report!.dispatchEvent(new Event('toggle'));
    root.querySelector<HTMLButtonElement>('#sh-autoplay-next-btn')?.click(); // forces a re-render
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(root.querySelector<HTMLDetailsElement>('#sh-score-card')?.open).toBe(true);
    root.remove();
  });
});
