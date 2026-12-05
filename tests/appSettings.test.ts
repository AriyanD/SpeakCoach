import { beforeEach, describe, expect, it } from 'vitest';
import { loadAppSettings, saveAppSettings } from '../src/storage/appSettings';

describe('App settings persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to AI-only IELTS question generation and voice-only examiner prompts', async () => {
    await expect(loadAppSettings()).resolves.toEqual({
      allowBuiltinFallback: false,
      theme: 'system',
      language: null,
      showTutorialOnStartup: true,
      onboardingCompleted: false,
      prefetchShadowingAudio: true,
      lightweightGeneration: false,
      shadowingDifficulty: 'easy',
      translationTargetLanguage: 'fa',
      autoPlayNextShadowing: false,
      autoTranslateSentenceSets: false,
      autoDownloadShadowingAudio: false,
      explainGrammarInTranslationLanguage: false,
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });

  it('persists Shadowing difficulty and translation language across app restarts', async () => {
    await saveAppSettings({ shadowingDifficulty: 'hard', translationTargetLanguage: 'sv' });
    await expect(loadAppSettings()).resolves.toMatchObject({
      shadowingDifficulty: 'hard',
      translationTargetLanguage: 'sv'
    });
  });

  it('sanitizes unsupported Shadowing preferences to safe defaults', async () => {
    localStorage.setItem('speakcoach.app_settings.v1', JSON.stringify({
      shadowingDifficulty: 'expert',
      translationTargetLanguage: 'xx'
    }));
    await expect(loadAppSettings()).resolves.toMatchObject({
      shadowingDifficulty: 'easy',
      translationTargetLanguage: 'fa',
      autoPlayNextShadowing: false,
      autoTranslateSentenceSets: false,
      autoDownloadShadowingAudio: false,
      explainGrammarInTranslationLanguage: false,
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });

  it('persists the Shadowing audio prefetch opt-out without resetting other settings', async () => {
    await saveAppSettings({ prefetchShadowingAudio: false });

    await expect(loadAppSettings()).resolves.toMatchObject({
      prefetchShadowingAudio: false,
      theme: 'system',
      language: null
    });
  });

  it('ignores a legacy stored opt-in to built-in IELTS question fallback', async () => {
    localStorage.setItem('speakcoach.app_settings.v1', JSON.stringify({
      allowBuiltinFallback: true,
      theme: 'dark'
    }));
    await expect(loadAppSettings()).resolves.toMatchObject({
      allowBuiltinFallback: false,
      theme: 'dark'
    });
  });

  it('ignores and removes the retired examiner question text preference', async () => {
    localStorage.setItem('speakcoach.app_settings.v1', JSON.stringify({
      showQuestionText: true,
      theme: 'dark'
    }));

    await saveAppSettings({ theme: 'dark' });

    const saved = JSON.parse(localStorage.getItem('speakcoach.app_settings.v1') || '{}');
    expect(saved).not.toHaveProperty('showQuestionText');
    await expect(loadAppSettings()).resolves.toMatchObject({ theme: 'dark' });
    await expect(loadAppSettings()).resolves.not.toHaveProperty('showQuestionText');
  });

  it('persists the AI-only setting across subsequent loads', async () => {
    await saveAppSettings({ allowBuiltinFallback: false });

    await expect(loadAppSettings()).resolves.toEqual({
      allowBuiltinFallback: false,
      theme: 'system',
      language: null,
      showTutorialOnStartup: true,
      onboardingCompleted: false,
      prefetchShadowingAudio: true,
      lightweightGeneration: false,
      shadowingDifficulty: 'easy',
      translationTargetLanguage: 'fa',
      autoPlayNextShadowing: false,
      autoTranslateSentenceSets: false,
      autoDownloadShadowingAudio: false,
      explainGrammarInTranslationLanguage: false,
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });

  it('merges partial updates without resetting other settings', async () => {
    await saveAppSettings({ allowBuiltinFallback: false });
    await saveAppSettings({});

    await expect(loadAppSettings()).resolves.toEqual({
      allowBuiltinFallback: false,
      theme: 'system',
      language: null,
      showTutorialOnStartup: true,
      onboardingCompleted: false,
      prefetchShadowingAudio: true,
      lightweightGeneration: false,
      shadowingDifficulty: 'easy',
      translationTargetLanguage: 'fa',
      autoPlayNextShadowing: false,
      autoTranslateSentenceSets: false,
      autoDownloadShadowingAudio: false,
      explainGrammarInTranslationLanguage: false,
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });

  it('uses the default when the stored setting has an invalid type', async () => {
    localStorage.setItem('speakcoach.app_settings.v1', JSON.stringify({
      allowBuiltinFallback: 'false',
      theme: 'sepia'
    }));

    await expect(loadAppSettings()).resolves.toEqual({
      allowBuiltinFallback: false,
      theme: 'system',
      language: null,
      showTutorialOnStartup: true,
      onboardingCompleted: false,
      prefetchShadowingAudio: true,
      lightweightGeneration: false,
      shadowingDifficulty: 'easy',
      translationTargetLanguage: 'fa',
      autoPlayNextShadowing: false,
      autoTranslateSentenceSets: false,
      autoDownloadShadowingAudio: false,
      explainGrammarInTranslationLanguage: false,
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });
});


describe('Appearance preference', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each(['system', 'light', 'dark'] as const)('persists the %s theme', async (theme) => {
    await saveAppSettings({ theme });
    await expect(loadAppSettings()).resolves.toMatchObject({ theme });
    expect(localStorage.getItem('speakcoach.theme.preference.v1')).toBe(theme);
  });

  it('sanitizes an unknown stored theme to system', async () => {
    localStorage.setItem('speakcoach.app_settings.v1', JSON.stringify({ theme: 'sepia' }));
    await expect(loadAppSettings()).resolves.toMatchObject({ theme: 'system' });
  });
});

describe('Lightweight generation preference', () => {
  beforeEach(() => { localStorage.clear(); });

  it('is off by default and persists an explicit opt-in across loads', async () => {
    await expect(loadAppSettings()).resolves.toMatchObject({ lightweightGeneration: false });
    await saveAppSettings({ lightweightGeneration: true });
    await expect(loadAppSettings()).resolves.toMatchObject({ lightweightGeneration: true });
  });

  it('merges the preference without changing audio prefetch', async () => {
    await saveAppSettings({ prefetchShadowingAudio: false, lightweightGeneration: true });
    await saveAppSettings({ lightweightGeneration: false });
    await expect(loadAppSettings()).resolves.toMatchObject({
      prefetchShadowingAudio: false,
      lightweightGeneration: false
    });
  });
});


describe('Offline TTS preferences', () => {
  beforeEach(() => { localStorage.clear(); });

  it('defaults to the bundled Phonon voice and prefers offline playback', async () => {
    await expect(loadAppSettings()).resolves.toMatchObject({
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });

  it('persists offline model, voice, delegate and source priority independently', async () => {
    await saveAppSettings({
      ttsPriority: 'api-first',
      offlineTtsModel: 'kokoro',
      offlineTtsVoice: 'af_heart',
      offlineTtsDelegate: 'cpu'
    });
    await saveAppSettings({ ttsPriority: 'offline-only' });
    await expect(loadAppSettings()).resolves.toMatchObject({
      ttsPriority: 'offline-only',
      offlineTtsModel: 'kokoro',
      offlineTtsVoice: 'af_heart',
      offlineTtsDelegate: 'cpu'
    });
  });

  it('persists explicit Kokoro GPU acceleration while keeping CPU as the default', async () => {
    await saveAppSettings({ offlineTtsModel: 'kokoro', offlineTtsDelegate: 'gpu' });
    await expect(loadAppSettings()).resolves.toMatchObject({
      offlineTtsModel: 'kokoro',
      offlineTtsDelegate: 'gpu'
    });
  });

  it('sanitizes invalid offline TTS preferences', async () => {
    localStorage.setItem('speakcoach.app_settings.v1', JSON.stringify({
      ttsPriority: 'send-everything-online',
      offlineTtsModel: 'unknown',
      offlineTtsVoice: '<script>',
      offlineTtsDelegate: 'hardware'
    }));
    await expect(loadAppSettings()).resolves.toMatchObject({
      ttsPriority: 'offline-first',
      offlineTtsModel: 'phonon',
      offlineTtsLanguage: 'en-US',
      offlineTtsVoice: 'freya',
      offlineTtsDelegate: 'auto'
    });
  });
});
