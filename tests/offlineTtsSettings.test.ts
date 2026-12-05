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

describe('Offline voice settings UI', () => {
  beforeEach(() => { localStorage.clear(); });

  it('shows the bundled Phonon model and all source-priority modes without a Kokoro download button', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Offline voice setting');
    expect(html).toContain('Phonon 31M · included');
    expect(html).toContain('Offline voice → API → Android');
    expect(html).toContain('API → Offline voice → Android');
    expect(html).toContain('Offline voice → Android (no API)');
    expect(html).toContain('Android system voice only');
    expect(html).not.toContain('Download Kokoro');
    expect(html).toContain('Freya · English US');
    expect(html).toContain('offline-tts-language');
  });

  it('offers the Kokoro download only when Kokoro is the selected model and explains its performance limits', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'kokoro' as const, offlineTtsVoice: 'af_heart' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Download Kokoro');
    expect(html).toContain('higher-end phones');
    expect(html).toContain('nine locales');
    expect(html).toContain('offline-tts-language');
    expect(html).toContain('offline-tts-import-model');
    expect(html).toContain('offline-tts-export-model');
  });

  it('offers PocketTTS as an optional English model with a clear CPU-performance note', async () => {
    const settings = { ...(await loadAppSettings()), offlineTtsModel: 'pocket' as const, offlineTtsVoice: 'alba' };
    const html = renderOfflineTtsSettingsHtml(settings, status);
    expect(html).toContain('Download PocketTTS');
    expect(html).toContain('Experimental on Android');
    expect(html).toContain('pocket_tts_en_int8');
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

  it('matches Kokoro voice prefixes to supported locale families', () => {
    expect(isOfflineTtsLocaleSupported('kokoro', 'en-US', 'af_heart')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'en-GB', 'bf_emma')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'es', 'ef_dora')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'fr-FR', 'ff_siwis')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'zh-CN', 'zf_xiaobei')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'ja', 'jm_kumo')).toBe(true);
    expect(isOfflineTtsLocaleSupported('kokoro', 'fr-FR', 'af_heart')).toBe(false);
  });
});
