/**
 * App-wide user settings that are persisted across restarts.
 * Uses the same dual-storage pattern as localStore.ts (Capacitor Preferences + localStorage fallback).
 */

import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const APP_SETTINGS_KEY = 'speakcoach.app_settings.v1';
const THEME_MIRROR_KEY = 'speakcoach.theme.preference.v1';
const recoveryNotices: string[] = [];

export function getAppSettingsRecoveryNotices(): string[] {
  return [...recoveryNotices];
}

async function preserveCorruptAppSettings(raw: string): Promise<void> {
  const recoveryKey = `${APP_SETTINGS_KEY}.recovery.${Date.now()}`;
  try {
    await setRaw(recoveryKey, raw);
    recoveryNotices.push(`A damaged app-settings copy was preserved as "${recoveryKey}". Default preferences are being used.`);
  } catch (error) {
    recoveryNotices.push('App settings could not be parsed or preserved. Avoid changing preferences until you have exported any recoverable backup.');
    console.error('[SpeakCoach storage] Could not preserve damaged app settings.', error);
  }
}

export type AppThemePreference = 'system' | 'light' | 'dark';
export type AppLanguage = 'en' | 'fa' | null;
export type ShadowingDifficultyPreference = 'easy' | 'medium' | 'hard' | 'ielts';
export type TtsPriorityPreference = 'offline-first' | 'api-first' | 'offline-only' | 'android-only';
export type OfflineTtsModelPreference = 'phonon' | 'supertonic' | 'pocket';
export type OfflineTtsDelegatePreference = 'auto' | 'cpu' | 'gpu';

const SHADOWING_DIFFICULTIES = new Set<ShadowingDifficultyPreference>(['easy', 'medium', 'hard', 'ielts']);
const TTS_PRIORITIES = new Set<TtsPriorityPreference>(['offline-first', 'api-first', 'offline-only', 'android-only']);
const TRANSLATION_TARGET_LANGUAGES = new Set([
  'fa', 'ar', 'de', 'es', 'fr', 'it', 'nl', 'pt', 'ru', 'sv', 'tr', 'zh', 'ja', 'ko'
]);

export interface AppSettings {
  /** Preferred appearance; system follows the device setting. */
  theme: AppThemePreference;
  /** Legacy compatibility field. Built-in IELTS question fallback is no longer supported. */
  allowBuiltinFallback: boolean;
  /** Selected language for app guidance. Null means first launch has not asked yet. */
  language: AppLanguage;
  /** Whether the setup guide should appear automatically on future launches. */
  showTutorialOnStartup: boolean;
  /** Whether the first-run guide has been completed or skipped. */
  onboardingCompleted: boolean;
  /** Whether upcoming Shadowing sentences may be prefetched through the configured TTS provider. */
  prefetchShadowingAudio: boolean;
  /** Use shorter prompts only for Shadowing sentence and IELTS question generation. */
  lightweightGeneration: boolean;
  /** Last selected Shadowing sentence difficulty. */
  shadowingDifficulty: ShadowingDifficultyPreference;
  /** Last selected target language for Shadowing translation. */
  translationTargetLanguage: string;
  /** Automatically play the next Shadowing sentence after manual Next navigation. */
  autoPlayNextShadowing: boolean;
  /** Translate newly generated Shadowing sets after they have been saved. */
  autoTranslateSentenceSets: boolean;
  /** Automatically synthesize and save audio for all sentences in each newly generated Shadowing set. */
  autoDownloadShadowingAudio: boolean;
  /** Explain grammar in the selected translation language instead of the practice language. */
  explainGrammarInTranslationLanguage: boolean;
  /** Preferred source order for text-to-speech playback. */
  ttsPriority: TtsPriorityPreference;
  /** Preferred installed neural model; missing optional models fall back to bundled Phonon. */
  offlineTtsModel: OfflineTtsModelPreference;
  /** Preferred BCP-47 language tag for offline neural synthesis. */
  offlineTtsLanguage: string;
  /** Preferred voice ID inside the selected offline model. */
  offlineTtsVoice: string;
  /** Hardware delegate preference for models that support GPU acceleration. */
  offlineTtsDelegate: OfflineTtsDelegatePreference;
}

const DEFAULTS: AppSettings = {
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
  offlineTtsModel: 'supertonic',
  offlineTtsLanguage: 'en-US',
  offlineTtsVoice: 'F1',
  offlineTtsDelegate: 'auto'
};

async function getRaw(key: string): Promise<string | null> {
  try {
    const res = await Preferences.get({ key });
    if (res && typeof res.value === 'string') return res.value;
    if (Capacitor.isNativePlatform()) return null;
  } catch (error) {
    if (Capacitor.isNativePlatform()) {
      throw new Error(`Could not read app settings from Android storage: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  return null;
}

async function setRaw(key: string, value: string): Promise<void> {
  try {
    await Preferences.set({ key, value });
    const saved = await Preferences.get({ key });
    if (saved?.value !== value) {
      throw new Error('The value read back from Preferences does not match the value that was saved.');
    }
  } catch (error) {
    if (Capacitor.isNativePlatform()) {
      throw new Error(`Could not save app settings to Android storage: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      if (localStorage.getItem(key) !== value) throw new Error('Could not verify the app settings saved in browser storage.');
      return;
    }
    throw error;
  }
  if (!Capacitor.isNativePlatform() && typeof localStorage !== 'undefined') {
    localStorage.setItem(key, value);
  }
}

export async function loadAppSettings(): Promise<AppSettings> {
  const raw = await getRaw(APP_SETTINGS_KEY);
  if (!raw) return { ...DEFAULTS };
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const settings: AppSettings = {
      // Ignore the legacy persisted opt-in: IELTS questions must now come from AI.
      allowBuiltinFallback: false,
      theme: parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
        ? parsed.theme
        : DEFAULTS.theme,
      language: parsed.language === 'en' || parsed.language === 'fa' ? parsed.language : DEFAULTS.language,
      showTutorialOnStartup: typeof parsed.showTutorialOnStartup === 'boolean' ? parsed.showTutorialOnStartup : DEFAULTS.showTutorialOnStartup,
      onboardingCompleted: typeof parsed.onboardingCompleted === 'boolean' ? parsed.onboardingCompleted : DEFAULTS.onboardingCompleted,
      prefetchShadowingAudio: typeof parsed.prefetchShadowingAudio === 'boolean' ? parsed.prefetchShadowingAudio : DEFAULTS.prefetchShadowingAudio,
      lightweightGeneration: typeof parsed.lightweightGeneration === 'boolean' ? parsed.lightweightGeneration : DEFAULTS.lightweightGeneration,
      shadowingDifficulty: SHADOWING_DIFFICULTIES.has(parsed.shadowingDifficulty as ShadowingDifficultyPreference)
        ? parsed.shadowingDifficulty as ShadowingDifficultyPreference
        : DEFAULTS.shadowingDifficulty,
      translationTargetLanguage: typeof parsed.translationTargetLanguage === 'string' && TRANSLATION_TARGET_LANGUAGES.has(parsed.translationTargetLanguage)
        ? parsed.translationTargetLanguage
        : DEFAULTS.translationTargetLanguage,
      autoPlayNextShadowing: typeof parsed.autoPlayNextShadowing === 'boolean' ? parsed.autoPlayNextShadowing : DEFAULTS.autoPlayNextShadowing,
      autoTranslateSentenceSets: typeof parsed.autoTranslateSentenceSets === 'boolean' ? parsed.autoTranslateSentenceSets : DEFAULTS.autoTranslateSentenceSets,
      autoDownloadShadowingAudio: typeof parsed.autoDownloadShadowingAudio === 'boolean' ? parsed.autoDownloadShadowingAudio : DEFAULTS.autoDownloadShadowingAudio,
      explainGrammarInTranslationLanguage: typeof parsed.explainGrammarInTranslationLanguage === 'boolean' ? parsed.explainGrammarInTranslationLanguage : DEFAULTS.explainGrammarInTranslationLanguage,
      ttsPriority: TTS_PRIORITIES.has(parsed.ttsPriority as TtsPriorityPreference) ? parsed.ttsPriority as TtsPriorityPreference : DEFAULTS.ttsPriority,
      // Kokoro was replaced by Supertonic 3; settings saved by older versions migrate automatically.
      offlineTtsModel: (parsed.offlineTtsModel as string) === 'supertonic' || (parsed.offlineTtsModel as string) === 'kokoro' ? 'supertonic' : parsed.offlineTtsModel === 'pocket' ? 'pocket' : DEFAULTS.offlineTtsModel,
      offlineTtsLanguage: typeof parsed.offlineTtsLanguage === 'string' && /^[a-z]{2,3}(?:-[A-Z]{2,4})?$/.test(parsed.offlineTtsLanguage) ? parsed.offlineTtsLanguage : DEFAULTS.offlineTtsLanguage,
      offlineTtsVoice: (parsed.offlineTtsModel as string) === 'kokoro' ? 'F1' : typeof parsed.offlineTtsVoice === 'string' && /^[a-z0-9_]{2,40}$/i.test(parsed.offlineTtsVoice) ? parsed.offlineTtsVoice : DEFAULTS.offlineTtsVoice,
      offlineTtsDelegate: parsed.offlineTtsDelegate === 'cpu' || parsed.offlineTtsDelegate === 'gpu' ? parsed.offlineTtsDelegate : DEFAULTS.offlineTtsDelegate
    };
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_MIRROR_KEY, settings.theme); } catch { /* Best-effort first-paint hint only. */ }
    return settings;
  } catch {
    await preserveCorruptAppSettings(raw);
    return { ...DEFAULTS };
  }
}

export async function saveAppSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadAppSettings();
  const updated: AppSettings = {
    allowBuiltinFallback: false,
    theme: settings.theme ?? current.theme,
    language: settings.language !== undefined ? settings.language : current.language,
    showTutorialOnStartup: settings.showTutorialOnStartup ?? current.showTutorialOnStartup,
    onboardingCompleted: settings.onboardingCompleted ?? current.onboardingCompleted,
    prefetchShadowingAudio: settings.prefetchShadowingAudio ?? current.prefetchShadowingAudio,
    lightweightGeneration: settings.lightweightGeneration ?? current.lightweightGeneration,
    shadowingDifficulty: settings.shadowingDifficulty && SHADOWING_DIFFICULTIES.has(settings.shadowingDifficulty)
      ? settings.shadowingDifficulty
      : current.shadowingDifficulty,
    translationTargetLanguage: settings.translationTargetLanguage && TRANSLATION_TARGET_LANGUAGES.has(settings.translationTargetLanguage)
      ? settings.translationTargetLanguage
      : current.translationTargetLanguage,
    autoPlayNextShadowing: settings.autoPlayNextShadowing ?? current.autoPlayNextShadowing,
    autoTranslateSentenceSets: settings.autoTranslateSentenceSets ?? current.autoTranslateSentenceSets,
    autoDownloadShadowingAudio: settings.autoDownloadShadowingAudio ?? current.autoDownloadShadowingAudio,
    explainGrammarInTranslationLanguage: settings.explainGrammarInTranslationLanguage ?? current.explainGrammarInTranslationLanguage,
    ttsPriority: settings.ttsPriority && TTS_PRIORITIES.has(settings.ttsPriority) ? settings.ttsPriority : current.ttsPriority,
    offlineTtsModel: settings.offlineTtsModel === 'supertonic' || settings.offlineTtsModel === 'pocket' ? settings.offlineTtsModel : settings.offlineTtsModel === 'phonon' ? 'phonon' : current.offlineTtsModel,
    offlineTtsLanguage: typeof settings.offlineTtsLanguage === 'string' && /^[a-z]{2,3}(?:-[A-Z]{2,4})?$/.test(settings.offlineTtsLanguage) ? settings.offlineTtsLanguage : current.offlineTtsLanguage,
    offlineTtsVoice: typeof settings.offlineTtsVoice === 'string' && /^[a-z0-9_]{2,40}$/i.test(settings.offlineTtsVoice) ? settings.offlineTtsVoice : current.offlineTtsVoice,
    offlineTtsDelegate: settings.offlineTtsDelegate === 'cpu' || settings.offlineTtsDelegate === 'auto' || settings.offlineTtsDelegate === 'gpu' ? settings.offlineTtsDelegate : current.offlineTtsDelegate
  };
  await setRaw(APP_SETTINGS_KEY, JSON.stringify(updated));
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_MIRROR_KEY, updated.theme); } catch { /* Native Preferences remains the source of truth. */ }
  return updated;
}
