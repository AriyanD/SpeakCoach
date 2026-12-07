import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Preferences } from '@capacitor/preferences';
import { bootstrapApp } from '../src/main';
import { audioRecorder } from '../src/services/audioRecorder';
import { networkMonitor } from '../src/services/networkMonitor';
import { clearLastShadowingAttempt } from '../src/services/shadowingTelemetry';
import { clearAllRuntimeFailures } from '../src/services/tierManager';
import { saveSelectedShadowingLanguage } from '../src/services/shadowingLanguageHistory';
import * as ttsService from '../src/services/ttsService';
import * as translationService from '../src/services/translationService';
import { TtsLanguageRequiresApiError } from '../src/services/ttsService';

describe('Shadowing Trainer UI (Empty-By-Default Transcript, No Reference Fallback & Diagnostics)', () => {
  afterEach(() => vi.restoreAllMocks());
  beforeEach(async () => {
    await Preferences.clear();
    localStorage.clear();
    await saveSelectedShadowingLanguage('en');
    clearAllRuntimeFailures();
    await clearLastShadowingAttempt();
    audioRecorder.setMockRecognizerOutputForTest(null);
    networkMonitor.setOnline(true);
    // Automatic audio preparation is available unless a test says otherwise.
    vi.spyOn(ttsService, 'getOfflineAudioPrepBlockReason').mockResolvedValue(null);
  });

  it('keeps grammar follow-up messages as text when they contain HTML markup', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const maliciousMarkup = '<img src=x onerror=alert(1)>';
    vi.spyOn(translationService, 'translateShadowingText').mockResolvedValue({
      text: '[[MEANING]]\nA grammar explanation.',
      providerName: 'Test provider',
      modelName: 'test-model',
      account: 'primary'
    });
    vi.spyOn(translationService, 'askGrammarFollowUp').mockResolvedValue({
      text: maliciousMarkup,
      providerName: 'Test provider',
      modelName: 'test-model',
      account: 'primary'
    });

    await bootstrapApp(root, 'shadowing');
    await vi.waitFor(() => expect(root.querySelector('#sh-translation-input')).not.toBeNull());
    const translationInput = root.querySelector<HTMLTextAreaElement>('#sh-translation-input');
    expect(translationInput).not.toBeNull();
    translationInput!.value = 'A sample sentence.';
    translationInput!.dispatchEvent(new Event('input', { bubbles: true }));
    root.querySelector<HTMLButtonElement>('#sh-grammar-btn')?.click();
    await vi.waitFor(() => expect(root.querySelector('#sh-grammar-result')).not.toBeNull());

    const chatInput = root.querySelector<HTMLTextAreaElement>('#sh-grammar-chat-input');
    expect(chatInput).not.toBeNull();
    chatInput!.value = 'Please explain this markup.';
    chatInput!.dispatchEvent(new Event('input', { bubbles: true }));
    root.querySelector<HTMLButtonElement>('#sh-grammar-chat-send')?.click();
    await vi.waitFor(() => expect(root.querySelector('#sh-grammar-chat-messages')?.textContent).toContain(maliciousMarkup));
    expect(root.querySelector('#sh-grammar-chat-messages img')).toBeNull();
    root.remove();
  });

  it('shows a non-layout popup near Play when the selected language requires an online TTS API', async () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const speakSpy = vi.spyOn(ttsService, 'speakSentenceWithTierFallback').mockRejectedValue(new TtsLanguageRequiresApiError('fa-IR'));
    await bootstrapApp(root, 'shadowing');
    await vi.waitFor(() => expect(root.querySelector('#sh-play-normal-btn')).not.toBeNull());
    const playButton = root.querySelector<HTMLButtonElement>('#sh-play-normal-btn');
    expect(playButton?.disabled).toBe(false);
    playButton?.click();
    await vi.waitFor(() => expect(speakSpy).toHaveBeenCalled());
    await vi.waitFor(() => expect(root.querySelector('#sh-playback-error-popup')?.textContent ?? '').toContain('Persian'));
    const popup = root.querySelector<HTMLElement>('#sh-playback-error-popup');
    expect(popup?.getAttribute('role')).toBe('alert');
    expect(popup?.parentElement?.classList.contains('sh-player-controls')).toBe(true);
    expect(root.querySelector('#sh-play-normal-btn')).not.toBeNull();
    root.remove();
  });

  it('explains why automatic audio preparation is unavailable instead of starting a doomed batch', async () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const reason = 'Phonon 31M is not downloaded. Download it in Settings → Offline voice setting first.';
    vi.spyOn(ttsService, 'getOfflineAudioPrepBlockReason').mockResolvedValue(reason);
    const prepareSpy = vi.spyOn(ttsService, 'preloadSentenceAudio').mockResolvedValue(true);
    await bootstrapApp(root, 'shadowing');
    await new Promise(resolve => setTimeout(resolve, 60));
    const toggle = root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
    expect(toggle?.classList.contains('is-unavailable')).toBe(true);
    expect(toggle?.hidden).toBe(true);
    expect(toggle?.getAttribute('aria-hidden')).toBe('true');
    expect(prepareSpy).not.toHaveBeenCalled();
    root.remove();
  });


  it('keeps Practice language inside Sentence set above difficulty controls on the unframed Shadowing page', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    await bootstrapApp(root, 'shadowing');
    await new Promise(resolve => setTimeout(resolve, 30));
    const trainer = root.querySelector('.shadowing-main-card');
    const language = root.querySelector('#sh-language-select');
    const translationLanguage = root.querySelector('#sh-translation-language-global');
    const sentenceSet = root.querySelector('.sh-sentence-set-details');
    const target = root.querySelector('#sh-target-text');
    const scoreDetails = root.querySelector('.sh-result-details');
    const transcript = root.querySelector('.sh-transcript-details');
    const translation = root.querySelector('#sh-translation-card');
    expect(trainer).not.toBeNull();
    expect(trainer?.classList.contains('card')).toBe(false);
    expect(sentenceSet?.tagName).toBe('SECTION');
    expect(scoreDetails?.tagName).toBe('SECTION');
    expect(sentenceSet?.querySelector('#sh-history-position')).not.toBeNull();
    expect(sentenceSet?.querySelector('.sh-history-arrows')).not.toBeNull();
    expect(sentenceSet?.querySelector('.sh-history-caption')?.nextElementSibling?.id).toBe('sh-history-position');
    expect(root.querySelector('.sh-sentence-set-heading')).not.toBeNull();
    const setTitle = sentenceSet?.querySelector('.sh-sentence-set-heading h2');
    const exerciseTitle = root.querySelector('.sh-exercise-heading h2');
    const translationTitle = translation?.querySelector('.sh-translation-card-header h2');
    expect(setTitle?.textContent).toBe('Sentence set');
    expect(exerciseTitle?.textContent).toBe('Exercise');
    expect(setTitle?.firstElementChild?.matches('.api-health-title-icon')).toBe(true);
    expect(exerciseTitle?.firstElementChild?.matches('.api-health-title-icon')).toBe(true);
    expect(translationTitle?.firstElementChild?.matches('.api-health-title-icon')).toBe(true);
    expect(sentenceSet?.querySelector('.sh-sentence-set-heading > .api-health-lamp')).toBeNull();
    expect(root.querySelector('.sh-exercise-heading > .api-health-lamp')).toBeNull();
    const guidance = root.querySelector<HTMLDetailsElement>('#sh-guidance-panel');
    expect(guidance).not.toBeNull();
    expect(guidance?.open).toBe(false);
    expect(guidance?.querySelector('#sh-guidance-move-bottom-btn')).not.toBeNull();
    expect(sentenceSet?.contains(language ?? null)).toBe(true);
    const setBody = sentenceSet?.querySelector('#sh-set-body');
    const languageField = language?.closest('.sh-language-picker-field');
    expect(languageField?.parentElement).toBe(setBody);
    expect(languageField?.nextElementSibling?.classList.contains('shadowing-difficulty-tabs')).toBe(true);
    const practiceCombo = language?.closest('.sh-language-combo');
    expect(practiceCombo?.querySelector('.sh-language-combo-title')?.nextElementSibling?.classList.contains('sh-language-combo-colon')).toBe(true);
    expect(practiceCombo?.querySelector('.sh-language-combo-icon')?.getAttribute('fill')).toBe('none');
    // The translation-language picker sits below Translate and Explain Grammar.
    expect(translation?.contains(translationLanguage ?? null)).toBe(true);
    const translationControls = translation?.querySelector('.sh-translation-controls');
    expect(translationLanguage?.closest('.sh-language-picker-field')?.previousElementSibling).toBe(translationControls);
    expect(translationLanguage?.querySelector('option[value="en"]')).not.toBeNull();
    const translationCombo = translationLanguage?.closest('.sh-language-combo');
    expect(translationCombo?.querySelector('.sh-language-combo-title')?.nextElementSibling?.classList.contains('sh-language-combo-colon')).toBe(true);
    expect(guidance?.nextElementSibling).toBe(sentenceSet);
    expect(sentenceSet && target && sentenceSet.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trainer?.contains(sentenceSet)).toBe(true);
    expect(trainer?.contains(target)).toBe(true);
    expect(trainer?.contains(scoreDetails)).toBe(true);
    expect(trainer?.contains(translation)).toBe(false);
    const grammarGroup = root.querySelector('.sh-grammar-button-group');
    const grammarAction = root.querySelector('#sh-grammar-btn');
    const grammarLanguageToggle = root.querySelector('#sh-grammar-language-toggle');
    expect(grammarAction?.parentElement).toBe(grammarGroup);
    expect(grammarLanguageToggle?.parentElement).toBe(grammarGroup);
    expect(grammarAction?.nextElementSibling).toBe(grammarLanguageToggle);
    expect(grammarLanguageToggle?.classList.contains('is-off')).toBe(true);
    expect(grammarLanguageToggle?.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('#sh-auto-download-audio-toggle')?.classList.contains('is-off')).toBe(true);
    expect(root.querySelector('#sh-auto-download-audio-toggle')?.nextElementSibling?.id).toBe('sh-auto-translate-toggle');
    expect(root.querySelector<HTMLElement>('#sh-auto-download-audio-status')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.dataset.tooltip).toContain('new or previously saved sets');
    expect(transcript).toBeNull();
    expect(root.querySelector('#sh-record-btn')?.classList.contains('btn-record')).toBe(true);
    expect(root.querySelector('#sh-translate-btn')?.classList.contains('btn-secondary')).toBe(true);
    expect(guidance?.hidden).toBe(false);
    expect(guidance).not.toBeNull();
    guidance!.open = true;
    expect(guidance?.open).toBe(true);
    guidance?.querySelector<HTMLButtonElement>('#sh-guidance-move-bottom-btn')?.click();
    expect(guidance?.open).toBe(false);
    expect(trainer?.lastElementChild).toBe(guidance);
    root.remove();
  });

  it('persists Auto-play and prefetches upcoming sentences as soon as it is enabled', async () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const prefetchSpy = vi.spyOn(ttsService, 'preloadSentenceAudio').mockResolvedValue(true);
    await bootstrapApp(root, 'shadowing');
    await new Promise(resolve => setTimeout(resolve, 40));
    root.querySelector<HTMLButtonElement>('#sh-autoplay-next-btn')?.click();
    await vi.waitFor(() => expect(prefetchSpy).toHaveBeenCalledTimes(4), { timeout: 3000 });
    expect(prefetchSpy.mock.calls[0][1]?.shadowingSetAudio).toBeDefined();
    expect(prefetchSpy.mock.calls.every(([, options]) => options?.preferOfflineModel === true)).toBe(true);
    const autoTranslateToggle = root.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle');
    expect(autoTranslateToggle?.classList.contains('is-off')).toBe(true);
    root.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle')?.click();
    const updatedAutoTranslateToggle = root.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle');
    expect(updatedAutoTranslateToggle?.classList.contains('is-on')).toBe(true);
    expect(updatedAutoTranslateToggle?.getAttribute('aria-pressed')).toBe('true');
    await new Promise(resolve => setTimeout(resolve, 30));
    const { loadAppSettings } = await import('../src/storage/appSettings');
    await expect(loadAppSettings()).resolves.toMatchObject({ autoPlayNextShadowing: true, autoTranslateSentenceSets: true });
    root.querySelector<HTMLButtonElement>('#sh-autoplay-next-btn')?.click();
    root.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle')?.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    root.remove();
    prefetchSpy.mockRestore();
  });

  it('disables offline background audio preparation in API-first mode and explains why when clicked', async () => {
    const { saveAppSettings } = await import('../src/storage/appSettings');
    await saveAppSettings({ ttsPriority: 'api-first' });
    const root = document.createElement('div');
    document.body.appendChild(root);
    const prepareSpy = vi.spyOn(ttsService, 'preloadSentenceAudio').mockResolvedValue(true);
    await bootstrapApp(root, 'shadowing');
    await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.getAttribute('aria-disabled')).toBe('true'), { timeout: 1500 });

    const toggle = root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
    expect(toggle).not.toBeNull();
    expect(toggle?.hidden).toBe(true);
    expect(toggle?.getAttribute('aria-hidden')).toBe('true');
    expect(toggle?.getAttribute('aria-disabled')).toBe('true');
    expect(toggle?.classList.contains('is-unavailable')).toBe(true);
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('.app-toast')).toBeNull();
    expect(prepareSpy).not.toHaveBeenCalled();

    const { loadAppSettings } = await import('../src/storage/appSettings');
    await expect(loadAppSettings()).resolves.toMatchObject({ ttsPriority: 'api-first', autoDownloadShadowingAudio: false });
    root.remove();
    prepareSpy.mockRestore();
  });

  it('does not resume a previously enabled offline background batch while API-first priority is selected', async () => {
    const { saveAppSettings } = await import('../src/storage/appSettings');
    await saveAppSettings({ ttsPriority: 'api-first', autoDownloadShadowingAudio: true });
    const root = document.createElement('div');
    document.body.appendChild(root);
    const prepareSpy = vi.spyOn(ttsService, 'preloadSentenceAudio').mockResolvedValue(true);
    await bootstrapApp(root, 'shadowing');
    await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.getAttribute('aria-disabled')).toBe('true'), { timeout: 1500 });

    expect(root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.getAttribute('aria-disabled')).toBe('true');
    expect(prepareSpy).not.toHaveBeenCalled();
    root.remove();
    prepareSpy.mockRestore();
  });

  it('starts preparing the active set immediately when automatic audio is enabled', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const prepareSpy = vi.spyOn(ttsService, 'preloadSentenceAudio').mockResolvedValue(true);
    await bootstrapApp(root, 'shadowing');
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(prepareSpy).not.toHaveBeenCalled();
    const toggle = root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    const initialAutoTranslation = root.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle')?.getAttribute('aria-pressed');
    toggle?.click();
    await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.classList.contains('is-on')).toBe(true), { timeout: 1500 });
    const updated = root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle');
    expect(updated?.classList.contains('is-on')).toBe(true);
    expect(updated?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector<HTMLButtonElement>('#sh-auto-translate-toggle')?.getAttribute('aria-pressed')).toBe(initialAutoTranslation);
    await vi.waitFor(() => expect(prepareSpy).toHaveBeenCalledTimes(20), { timeout: 5000 });
    expect(prepareSpy.mock.calls.some(([text, options]) => text === 'Could you please tell me where the nearest train station is?' && options?.offlineOnly === true)).toBe(true);
    // The enabled setting also prepares an already-saved set when the user
    // navigates to it; it is not restricted to newly generated sets.
    root.querySelector<HTMLButtonElement>('#sh-history-next-btn')?.click();
    await vi.waitFor(() => expect(prepareSpy).toHaveBeenCalledTimes(40), { timeout: 5000 });
    const { loadAppSettings } = await import('../src/storage/appSettings');
    await expect(loadAppSettings()).resolves.toMatchObject({ autoDownloadShadowingAudio: true });
    root.querySelector<HTMLButtonElement>('#sh-auto-download-audio-toggle')?.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    // Restore the shared in-memory history cursor so later view tests still
    // begin with the default first sentence set.
    root.querySelector<HTMLButtonElement>('#sh-history-prev-btn')?.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(root.querySelector('#sh-history-position')?.textContent).toContain('Set 1 of');
    root.remove();
    prepareSpy.mockRestore();
  });

  it('starts with offline sentence sets, removes source choice, and reports missing AI configuration', async () => {
    const root = document.createElement('div');
    // ShadowingView updates the shared bottom-navigation element through
    // document.querySelector, so mount the app as it is mounted in production.
    document.body.appendChild(root);
    await bootstrapApp(root, 'shadowing');
    await new Promise((resolve) => setTimeout(resolve, 50));

    const initialShadowingText = root.querySelector('#sh-target-text')?.textContent ?? '';
    expect(initialShadowingText).toBe('Could you please tell me where the nearest train station is?');
    expect(root.querySelector<HTMLTextAreaElement>('#sh-translation-input')?.value).toBe(initialShadowingText);
    expect(root.querySelector('.sentence-source-switch')).toBeNull();
    expect(root.querySelectorAll('.sentence-source-card')).toHaveLength(0);
    expect(root.querySelector('#sh-generate-ai-btn')).not.toBeNull();
    expect(root.querySelector('#sh-history-prev-btn')).not.toBeNull();
    expect(root.querySelector('#sh-history-next-btn')).not.toBeNull();
    expect(root.querySelector('#sh-history-position')?.textContent).toContain('Set 1 of 5');
    expect(root.querySelector('#sh-translation-card')).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.disabled).toBe(false);

    root.querySelector<HTMLButtonElement>('#sh-generate-ai-btn')?.click();
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(root.querySelector('#sh-ai-generation-error')?.textContent).toContain('AI sentence set generation failed');
    expect(root.querySelector('#sh-ai-generation-error')?.classList.contains('fail')).toBe(true);
    expect(root.querySelector('#sh-target-text')?.textContent).toBe(initialShadowingText);
  });

  it('labels cached neural-model playback by model name and reserves Basic offline for Android Native TTS', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const speakSpy = vi.spyOn(ttsService, 'speakSentenceWithTierFallback')
      .mockResolvedValueOnce({
        activeTier: {
          slotId: 'voice_tts',
          providerId: 'offline_supertonic_tts',
          providerName: 'Supertonic 3',
          tier: 3,
          label: 'Basic offline',
          detailLabel: 'Offline neural · Supertonic 3 · F1 · cached',
          isFallback: false
        },
        fromCache: true,
        durationEstimateMs: 1200
      })
      .mockResolvedValueOnce({
        activeTier: {
          slotId: 'voice_tts',
          providerId: 'android_native_tts',
          providerName: 'Android Native TTS',
          tier: 3,
          label: 'Basic offline',
          detailLabel: 'Android Native TTS',
          isFallback: true,
          reason: 'No compatible installed neural model was available.'
        },
        fromCache: false,
        durationEstimateMs: 1200
      });

    try {
      await bootstrapApp(root, 'shadowing');
      await vi.waitFor(() => expect(root.querySelector('#sh-play-normal-btn')).not.toBeNull());

      root.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.click();
      await vi.waitFor(() => expect(root.querySelector('#sh-status-msg')?.textContent ?? '')
        .toContain('Played model audio via Offline neural · Supertonic 3 · F1 · cached [Cached].'));
      expect(root.querySelector('#sh-status-msg')?.textContent).not.toContain('Basic offline');
      expect(root.querySelector('#sh-status-msg')?.textContent).not.toContain('basic offline system voice');

      root.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.click();
      await vi.waitFor(() => expect(root.querySelector('#sh-status-msg')?.textContent ?? '')
        .toContain('Played model audio via Basic offline.'));
      expect(root.querySelector('#sh-status-msg')?.textContent).toContain('The basic offline system voice is being used.');
      expect(speakSpy).toHaveBeenCalledTimes(2);
    } finally {
      root.remove();
    }
  });

  it('starts the transcript box EMPTY and refuses to score when recognizer returns empty (silence)', async () => {
    const root = document.createElement('div');
    await bootstrapApp(root, 'shadowing');

    // Recognizer output is retained for scoring/diagnostics but no longer shown in a separate user-facing transcript panel.
    expect(root.querySelector('#sh-transcript-input')).toBeNull();

    // Simulate silence / empty recognizer result
    audioRecorder.setMockRecognizerOutputForTest({
      transcript: '',
      confidence: 0,
      error: 'ERROR_NO_MATCH (No speech recognized)'
    });

    root.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.click();
    await new Promise((r) => setTimeout(r, 40));

    // Must NOT render a score card; must explain that online STT is not verified and offer retry/offline guidance.
    expect(root.querySelector('#sh-score-card')).toBeNull();
    const errBox = root.querySelector('#sh-empty-error');
    expect(errBox).not.toBeNull();
    expect(errBox?.textContent).toContain('No speech was recognized');
  });

  it('scores ONLY what the recognizer returned, supports Weak-Word Drill, and logs to Diagnostics', async () => {
    const root = document.createElement('div');
    await bootstrapApp(root, 'shadowing');

    // Recognizer heard sentence with "please" and "nearest" skipped
    audioRecorder.setMockRecognizerOutputForTest({
      transcript: 'Could you tell me where the train station is',
      confidence: 0.87,
      alternatives: [
        { transcript: 'Could you tell me where the train station is', confidence: 0.87 },
        { transcript: 'Could you tell me where train station is', confidence: 0.72 }
      ]
    });

    root.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.click();
    await new Promise((r) => setTimeout(r, 40));

    expect(root.querySelector('#sh-transcript-input')).toBeNull();
    expect(root.querySelector('#sh-recognizer-meta')).toBeNull();

    expect(root.querySelector('#sh-score-card')).not.toBeNull();
    expect(root.querySelector('.shadowing-main-card')?.contains(root.querySelector('.sh-result-strip'))).toBe(true);
    expect(root.querySelector<HTMLDetailsElement>('.sh-transcript-details')).toBeNull();
    expect(root.querySelector('.metric-tile-overall #sh-overall-score')).not.toBeNull();
    expect(root.querySelector('#sh-word-replay-help')?.textContent).toContain('Tap any word below');
    expect(root.querySelector<HTMLButtonElement>('#sh-word-chips [data-word-replay]')).not.toBeNull();
    const resultWord = root.querySelector<HTMLButtonElement>('.sh-result-strip-words [data-word-replay]');
    expect(resultWord).not.toBeNull();
    expect(resultWord?.tagName).toBe('BUTTON');
    expect(resultWord?.getAttribute('aria-label')).toContain('Play pronunciation of');
    expect(root.querySelectorAll('.sh-result-strip-words [data-word-replay]')).toHaveLength(
      root.querySelectorAll('#sh-word-chips [data-word-replay]').length
    );
    expect(root.querySelector('.sh-result-replay-help')?.textContent).toContain('Detailed Report');
    expect(root.querySelector<HTMLButtonElement>('#sh-word-chips [data-word-replay]')?.getAttribute('aria-label')).toContain('Play pronunciation of');
    // In offline SpeechRecognizer mode, no raw WAV is kept and word timing / replay are disabled with a clear notice
    expect(root.querySelector('#sh-vad-summary')).toBeNull();
    expect(root.querySelector('#sh-offline-timing-disabled')).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>('#sh-replay-my-audio-btn')?.disabled).toBe(true);
    const missingChips = root.querySelectorAll('[data-word-status="missing"]');
    expect(missingChips.length).toBe(2);

    // Diagnostics is now accessed from Settings. Wait for each lazy-loaded
    // view to mount before interacting; fixed sleeps made this test timing-sensitive.
    root.querySelector<HTMLButtonElement>('#nav-settings')?.click();
    await expect.poll(
      () => root.querySelector('#settings-open-diagnostics-btn'),
      { timeout: 5000, interval: 25 }
    ).not.toBeNull();
    root.querySelector<HTMLButtonElement>('#settings-open-diagnostics-btn')?.click();

    await expect.poll(
      () => root.querySelector('#diag-last-ref')?.textContent,
      { timeout: 5000, interval: 25 }
    ).toContain('Could you please tell me where the nearest train station is?');
    expect(root.querySelector('#diag-last-raw')?.textContent).toContain(
      '"Could you tell me where the train station is" (87%)'
    );
    expect(root.querySelector('#diag-last-alignment')?.textContent).toContain('please [missing:0%]');
    expect(root.querySelector('#diag-last-alignment')?.textContent).toContain('nearest [missing:0%]');

    // Return to Shadowing and click Retry Weak Words
    root.querySelector<HTMLButtonElement>('#nav-shadowing')?.click();
    await new Promise((r) => setTimeout(r, 40));

    const retryWeakBtn = root.querySelector<HTMLButtonElement>('#sh-retry-weak-btn');
    expect(retryWeakBtn).not.toBeNull();
    expect(retryWeakBtn?.closest('.sh-result-strip')).not.toBeNull();
    expect(retryWeakBtn?.closest('.sh-retry-weak-actions')).not.toBeNull();
    expect(root.querySelector('#sh-score-card #sh-retry-weak-btn')).toBeNull();
    retryWeakBtn?.click();

    expect(root.querySelector('#sh-target-text')?.textContent).toBe('please nearest');
    expect(root.querySelector('#sh-exit-drill-btn')?.closest('.sh-drill-exit-actions')).not.toBeNull();
    expect(root.querySelector('#sh-exit-drill-btn')?.closest('.sh-player-controls')).toBeNull();
    expect(root.querySelector('#sh-transcript-input')).toBeNull();
    expect(root.querySelector('#sh-fluency-score')).toBeNull();
    expect(root.querySelector('#sh-pace-score')).toBeNull();

    audioRecorder.setMockRecognizerOutputForTest({ transcript: 'please', confidence: 0.93 });
    root.querySelector<HTMLButtonElement>('#sh-record-btn')?.click();
    await new Promise((r) => setTimeout(r, 25));
    root.querySelector<HTMLButtonElement>('#sh-record-btn')?.click();
    await new Promise((r) => setTimeout(r, 60));
    expect(root.querySelector('#sh-drill-correct-count')?.textContent).toContain('1 / 2');
    expect(root.querySelector('.drill-word-progress')?.textContent).toBe('Improved');
    expect(root.querySelector('#sh-retry-weak-btn')?.textContent).toContain('Retry remaining weak words');
    expect(root.querySelector('#sh-target-text')?.textContent).toBe('please nearest');
  });

  it('Part 2B: disables replay and word timing in System SpeechRecognizer mode with clear label, and enables Tier 2 speed tags and timing bars when online', async () => {
    const root = document.createElement('div');
    await bootstrapApp(root, 'shadowing');

    // One visible primary control changes from Start to Stop & Score while recording.
    const recordButton = root.querySelector<HTMLButtonElement>('#sh-record-btn');
    const stopAction = root.querySelector<HTMLButtonElement>('#sh-stop-score-btn');
    expect(recordButton?.hidden).toBe(false);
    expect(recordButton?.textContent).toContain('Record Repetition');
    expect(stopAction?.hidden).toBe(true);

    // 1. Test Tier 3 rendering (offline default -> Mode B: SpeechRecognizer only, no audio kept)
    recordButton?.click();
    await new Promise((r) => setTimeout(r, 20));
    const activeRecordButton = root.querySelector<HTMLButtonElement>('#sh-record-btn');
    expect(activeRecordButton?.hidden).toBe(false);
    expect(activeRecordButton?.textContent).toContain('Stop & Score');
    expect(activeRecordButton?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector<HTMLButtonElement>('#sh-stop-score-btn')?.hidden).toBe(true);
    expect(audioRecorder.getLastStartOptions()?.useOfflineRecognizer).toBe(true);

    audioRecorder.setMockRecognizerOutputForTest({
      transcript: 'Could you please tell me where the nearest train station is',
      confidence: 0.92
    });

    activeRecordButton?.click();
    await new Promise((r) => setTimeout(r, 40));

    expect(root.querySelector('#sh-score-card')).not.toBeNull();
    expect(root.querySelector('#sh-pace-score')).not.toBeNull();
    expect(root.querySelector('#sh-fluency-score')?.parentElement?.querySelector('.metric-label')?.textContent).toBe('Fluency (approx.)');
    expect(root.querySelector('#sh-pace-score')?.parentElement?.querySelector('.metric-label')?.textContent).toContain('Pace (approx.)');
    expect(root.querySelector('#sh-api-open-settings-btn')).not.toBeNull();
    const openSettingsEvent = vi.fn();
    window.addEventListener('speakcoach:open-settings', openSettingsEvent);
    root.querySelector<HTMLButtonElement>('#sh-api-open-settings-btn')?.click();
    expect(openSettingsEvent).toHaveBeenCalledTimes(1);
    window.removeEventListener('speakcoach:open-settings', openSettingsEvent);
    expect(root.querySelector('#sh-score-card .tier-badge')?.textContent).toContain('Basic offline');

    // In offline mode, word timing bars are hidden and replaced by clear notice, and replay button is disabled
    expect(root.querySelector('#sh-timing-bars')).toBeNull();
    expect(root.querySelector('#sh-offline-timing-disabled')?.textContent).toContain(
      'Word timing & recording replay disabled in System SpeechRecognizer mode'
    );
    expect(root.querySelector<HTMLButtonElement>('#sh-replay-my-audio-btn')?.disabled).toBe(true);
    expect(root.querySelectorAll('.speed-tag').length).toBe(0);
  });
  it('keeps playback and navigation controls disabled during recording', async () => {
    const root = document.createElement('div');
    // Mount the app as it is mounted in production. Shadowing controls and the
    // bottom-navigation lifecycle also interact with document-level elements.
    document.body.appendChild(root);

    try {
      await bootstrapApp(root, 'shadowing');
      root.querySelector<HTMLButtonElement>('#sh-record-btn')?.click();
      await vi.waitFor(() => expect(audioRecorder.isRecording()).toBe(true), { timeout: 3000 });

      for (const selector of ['#sh-play-normal-btn','#sh-play-slow-btn','#sh-prev-btn','#sh-next-btn','#sh-generate-ai-btn','#sh-history-prev-btn','#sh-history-next-btn','#sh-language-select','#sh-translate-btn','#sh-grammar-btn','#sh-translation-language-global','#sh-auto-translate-toggle','#sh-autoplay-next-btn','[data-diff]']) {
        expect(root.querySelector<HTMLElement>(selector)?.hasAttribute('disabled')).toBe(true);
      }
      expect(root.querySelector<HTMLButtonElement>('#sh-record-btn')?.disabled).toBe(false);
      expect(root.querySelector<HTMLButtonElement>('#sh-play-normal-btn')?.disabled).toBe(true);

      // End the capture through the same tab-navigation lifecycle used by the app.
      // Clicking Record again starts the asynchronous scoring/STT pipeline, which is
      // outside this control-state test and can legitimately wait on speech providers.
      root.querySelector<HTMLButtonElement>('#nav-ielts')?.click();
      await vi.waitFor(() => expect(audioRecorder.isRecording()).toBe(false), { timeout: 3000 });
    } finally {
      // Do not leak an active capture or a mounted app into subsequent tests.
      if (audioRecorder.isRecording()) await audioRecorder.stop().catch(() => undefined);
      root.remove();
    }
  }, 15000);

  it('stops an active Shadowing recording when navigating to another tab', async () => {
    const root = document.createElement('div');
    await bootstrapApp(root, 'shadowing');

    root.querySelector<HTMLButtonElement>('#sh-record-btn')?.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(audioRecorder.isRecording()).toBe(true);

    root.querySelector<HTMLButtonElement>('#nav-ielts')?.click();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(audioRecorder.isRecording()).toBe(false);
    expect(root.querySelector('.ielts-library-card')).not.toBeNull();
    expect(root.querySelector('.ielts-library-card')?.classList.contains('card')).toBe(false);
  });

  it('loads offline starter sentences after switching languages, keeps IELTS available, and keeps guidance available', async () => {
    const root = document.createElement('div');
    // ShadowingView updates the shared bottom-navigation element through
    // document.querySelector, so mount the app as it is mounted in production.
    document.body.appendChild(root);
    await bootstrapApp(root, 'shadowing');
    await new Promise((resolve) => setTimeout(resolve, 50));

    const notice = root.querySelector<HTMLDetailsElement>('#sh-guidance-panel');
    expect(notice).not.toBeNull();
    expect(notice?.querySelector('#sh-guidance-move-bottom-btn')).not.toBeNull();

    const languageSelect = root.querySelector<HTMLSelectElement>('#sh-language-select');
    expect(languageSelect).not.toBeNull();
    languageSelect!.value = 'sv';
    languageSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(root.querySelector('#sh-target-text')?.textContent).toBe('Jag brukar gå till jobbet när vädret är fint.');
    expect(root.querySelector('.sh-empty-language-history')).toBeNull();
    expect(root.querySelector('#sh-guidance-panel')).not.toBeNull();

    const ieltsButton = root.querySelector<HTMLButtonElement>('#nav-ielts');
    expect(ieltsButton).not.toBeNull();
    expect(ieltsButton?.disabled).toBe(false);
    expect(ieltsButton?.hasAttribute('aria-disabled')).toBe(false);
    expect(ieltsButton?.disabled).toBe(false);
    expect(root.querySelector('.sh-ielts-language-notice')).toBeNull();
    expect(document.body.querySelector('.app-toast-error')).toBeNull();
    ieltsButton?.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(root.querySelector('.ielts-library-card')).not.toBeNull();
    expect(document.body.querySelector('.app-toast-error')).toBeNull();

    languageSelect!.value = 'en';
    languageSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    root.remove();
  });

});
