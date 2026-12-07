// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { loadAppSettings } from '../src/storage/appSettings';
import { bindOfflineTtsSettings, renderOfflineTtsSettingsHtml } from '../src/ui/offlineTtsSettings';
import { isOfflineTtsLocaleSupported, isOfflineModelCrashBlocked, resolveOfflineVoice } from '../src/services/offlineTtsService';

const status = {
  supported: true,
  androidApi: 34,
  phononInstalled: true,
  supertonicInstalled: false,
  pocketInstalled: false,
  phononBytes: 84 * 1024 * 1024,
  supertonicBytes: 0,
  pocketBytes: 0
};

describe('Built-in Voice Generators UI', () => {
  beforeEach(() => { localStorage.clear(); });

  it('shows Phonon as a removable download and all source-priority modes without a Supertonic download button', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'phonon' as const, offlineTtsVoice: 'freya' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Built-in Voice Generator');
    expect(html).toContain('Phonon is downloaded');
    expect(html).toContain('Built-in Voice Generator → API → Android');
    expect(html).toContain('API → Built-in Voice Generator → Android');
    expect(html).toContain('Built-in Voice Generator → Android (no API)');
    expect(html).toContain('Android system voice only');
    expect(html).not.toContain('Download Supertonic');
    expect(html).toContain('Freya · English US');
    expect(html).not.toContain('data-offline-picker="offline-tts-language"');
  });

  it('offers Phonon as an optional English download when it is not installed', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'phonon' as const, offlineTtsVoice: 'freya' };
    const html = renderOfflineTtsSettingsHtml(settings, { ...status, phononInstalled: false, phononBytes: 0 });
    expect(html).toContain('Download Phonon');
    expect(html).toContain('offline-tts-import-model');
    expect(html).toContain('offline-tts-export-model');
  });

  it('offers the Supertonic download only when selected and lists its limits', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'supertonic' as const, offlineTtsVoice: 'F1' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Download Supertonic 3');
    expect(html).toContain('31 languages');
    expect(html).toContain('Persian and Chinese');
    expect(html).toContain('Female 1');
    expect(html).not.toContain('offline-tts-delegate');
    expect(html).toContain('offline-tts-import-model');
    expect(html).toContain('offline-tts-export-model');
  });

  it('offers PocketTTS as an optional English model with a clear CPU-performance note', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'pocket' as const, offlineTtsVoice: 'alba' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Download PocketTTS');
    expect(html).toContain('English-only downloads');
    expect(html).not.toContain('offline-tts-language-note');
    expect(html).not.toContain('Experimental on Android');
    expect(html).not.toContain('Download Supertonic');
  });

  it('defaults the model menu to Supertonic 3, then PocketTTS, then Phonon, with a compact Preview voice action', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, status);
    const modelMenu = html.slice(html.indexOf('data-offline-picker="offline-tts-model"'));
    const order = ['supertonic', 'pocket', 'phonon'].map(value => modelMenu.indexOf(`data-offline-value="${value}"`));
    expect(settings.offlineTtsModel).toBe('supertonic');
    expect(settings.offlineTtsVoice).toBe('F1');
    expect(order.every(position => position >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain('offline-tts-preview-action');
    expect(html).toContain('class="offline-tts-play-icon"');
    expect(html).toContain('<path d="m8 5 11 7-11 7z"/>');
    expect(html).toContain('<span>Preview voice</span>');
    expect(html).not.toContain('Preview selected offline voice');
  });

  it('closes an open offline picker when a pointer lands outside it, but not inside the menu', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'supertonic' as const, offlineTtsVoice: 'F1' };
    const root = document.createElement('div');
    root.innerHTML = renderOfflineTtsSettingsHtml(settings, status);
    document.body.append(root);
    bindOfflineTtsSettings(root, settings, status);

    const trigger = root.querySelector<HTMLButtonElement>('#offline-tts-model-trigger');
    const options = root.querySelector<HTMLElement>('#offline-tts-model-options');
    const firstOption = options?.querySelector<HTMLButtonElement>('[data-offline-value="supertonic"]');
    expect(trigger).not.toBeNull();
    expect(options).not.toBeNull();
    trigger?.click();
    expect(options?.hidden).toBe(false);

    firstOption?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(options?.hidden).toBe(false);

    const outside = document.createElement('button');
    document.body.append(outside);
    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(options?.hidden).toBe(true);
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');

    outside.remove();
    root.remove();
  });

  it('uses anchored inline provider-style pickers rather than native selects', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'supertonic' as const, offlineTtsVoice: 'F1' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('provider-picker-trigger');
    expect(html).toContain('provider-picker-options');
    expect(html).not.toMatch(/<select/i);
  });

  it('shows the unsupported-device explanation without hiding existing settings', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, { ...status, supported: false, androidApi: 0, phononInstalled: false });
    expect(html).toContain('Offline neural TTS requires Android 9+ (API 28)');
    expect(html).toContain('Speech source priority');
    expect(html).toContain('Android system voice only');
  });

  it('puts the play-icon preview button under the voice picker and drops the repeated language notes', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).not.toContain('offline-tts-language-note');
    expect(html).not.toContain('when an online API is unavailable');
    expect(html).toContain('No offline neural model is available for Persian and Chinese. Use an online API or Android system voice for these languages.');
    const previewAt = html.indexOf('id="offline-tts-preview"');
    expect(html.indexOf('data-offline-picker="offline-tts-voice"')).toBeLessThan(previewAt);
    expect(previewAt).toBeLessThan(html.indexOf('id="offline-tts-status"'));
    expect(html.slice(html.lastIndexOf('<button', previewAt), previewAt + 250)).toContain('offline-tts-play-icon');
    expect(html).toContain('offline-tts-transfer-row');
    expect(html.indexOf('id="offline-tts-import-model"')).toBeLessThan(html.indexOf('id="offline-tts-export-model"'));
    expect(html).not.toContain('offline-tts-danger-actions');
  });
});

describe('Offline TTS crash guard', () => {
  it('blocks automatic Supertonic use after a native crash but leaves explicit preview available', () => {
    const crashed = { ...status, supertonicInstalled: true, supertonicCrashStage: 'synthesizing' };
    expect(isOfflineModelCrashBlocked(crashed, 'supertonic')).toBe(true);
    expect(isOfflineModelCrashBlocked(crashed, 'phonon')).toBe(false);
    expect(isOfflineModelCrashBlocked({ ...status, supertonicInstalled: true }, 'supertonic')).toBe(false);
  });
});

describe('Offline TTS model locale compatibility', () => {
  it('limits Phonon and PocketTTS to their English bundles', () => {
    expect(isOfflineTtsLocaleSupported('phonon', 'en-US', 'freya')).toBe(true);
    expect(isOfflineTtsLocaleSupported('phonon', 'fr-FR', 'freya')).toBe(false);
    expect(isOfflineTtsLocaleSupported('pocket', 'en-US', 'alba')).toBe(true);
    expect(isOfflineTtsLocaleSupported('pocket', 'es', 'alba')).toBe(false);
  });

  it('detects Supertonic language support for every region of its 31 languages', () => {
    for (const locale of ['en-US', 'en-GB', 'de-DE', 'sv-SE', 'nl-NL', 'ru-RU', 'tr-TR', 'ar-SA', 'ko-KR', 'ja-JP', 'es-ES', 'fr-FR', 'it-IT', 'pt-PT', 'pt-BR', 'id-ID', 'in-ID']) {
      expect(isOfflineTtsLocaleSupported('supertonic', locale, 'F1')).toBe(true);
    }
  });

  it('does not claim Supertonic supports Persian or Chinese', () => {
    expect(isOfflineTtsLocaleSupported('supertonic', 'fa-IR', 'F1')).toBe(false);
    expect(isOfflineTtsLocaleSupported('supertonic', 'zh-CN', 'F1')).toBe(false);
  });

  it('falls back to voice F1 for unknown or legacy voice ids', () => {
    expect(resolveOfflineVoice('supertonic', 'de-DE', 'af_heart')).toBe('F1');
    expect(resolveOfflineVoice('supertonic', 'de-DE', 'M3')).toBe('M3');
  });
});
