import { beforeEach, describe, expect, it } from 'vitest';
import { loadAppSettings } from '../src/storage/appSettings';
import { renderOfflineTtsSettingsHtml } from '../src/ui/offlineTtsSettings';
import { isOfflineTtsLocaleSupported } from '../src/services/offlineTtsService';

const status = {
  supported: true,
  androidApi: 34,
  phononInstalled: true,
  kokoroInstalled: false,
  pocketInstalled: false,
  phononBytes: 84 * 1024 * 1024,
  kokoroBytes: 0,
  pocketBytes: 0
};

describe('Built-in Voice Generators UI', () => {
  beforeEach(() => { localStorage.clear(); });

  it('shows Phonon as a removable download and all source-priority modes without a Kokoro download button', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Built-in Voice Generator');
    expect(html).toContain('Phonon is downloaded');
    expect(html).toContain('Built-in Voice Generator → API → Android');
    expect(html).toContain('API → Built-in Voice Generator → Android');
    expect(html).toContain('Built-in Voice Generator → Android (no API)');
    expect(html).toContain('Android system voice only');
    expect(html).not.toContain('Download Kokoro');
    expect(html).toContain('Freya · English US');
    expect(html).not.toContain('data-offline-picker="offline-tts-language"');
  });

  it('offers Phonon as an optional English download when it is not installed', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, { ...status, phononInstalled: false, phononBytes: 0 });
    expect(html).toContain('Download Phonon');
    expect(html).toContain('offline-tts-import-model');
    expect(html).toContain('offline-tts-export-model');
  });

  it('offers the Kokoro download only when Kokoro is the selected model and explains its performance limits', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'kokoro' as const, offlineTtsVoice: 'af_heart' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Download Kokoro');
    expect(html).toContain('higher-end phones');
    expect(html).toContain('nine locales');
    expect(html).toContain('automatically selects a matching voice');
    expect(html).not.toContain('data-offline-picker="offline-tts-language"');
    expect(html).toContain('offline-tts-import-model');
    expect(html).toContain('offline-tts-export-model');
  });

  it('offers PocketTTS as an optional English model with a clear CPU-performance note', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'pocket' as const, offlineTtsVoice: 'alba' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Download PocketTTS');
    expect(html).toContain('PocketTTS supports English (US) only');
    expect(html).not.toContain('Experimental on Android');
    expect(html).not.toContain('Download Kokoro');
  });

  it('uses anchored inline provider-style pickers rather than native selects', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'kokoro' as const, offlineTtsVoice: 'af_heart' };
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
});

describe('Offline TTS model locale compatibility', () => {
  it('limits Phonon and PocketTTS to their English bundles', () => {
    expect(isOfflineTtsLocaleSupported('phonon', 'en-US', 'freya')).toBe(true);
    expect(isOfflineTtsLocaleSupported('phonon', 'fr-FR', 'freya')).toBe(false);
    expect(isOfflineTtsLocaleSupported('pocket', 'en-US', 'alba')).toBe(true);
    expect(isOfflineTtsLocaleSupported('pocket', 'es', 'alba')).toBe(false);
  });

  it('detects Kokoro language support independently of the saved English voice', () => {
    expect(isOfflineTtsLocaleSupported('kokoro', 'en-US', 'af_heart')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'en-GB', 'bf_emma')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'es', 'ef_dora')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'fr-FR', 'ff_siwis')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'zh-CN', 'zf_xiaobei')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'ja', 'jm_kumo')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'fr-FR', 'af_heart')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'ja', 'af_heart')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'pt-BR', 'af_heart')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'de-DE', 'af_heart')).toBe(false);
    expect(isOfflineTtsLocaleSupported('kokoro', 'en-AU', 'af_heart')).toBe(false);
    expect(isOfflineTtsLocaleSupported('kokoro', 'pt-PT', 'pf_dora')).toBe(false);
  });
});
