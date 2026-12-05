import { beforeEach, describe, expect, it } from 'vitest';
import { loadAppSettings } from '../src/storage/appSettings';
import { renderOfflineTtsSettingsHtml } from '../src/ui/offlineTtsSettings';

describe('Offline neural TTS settings UI', () => {
  beforeEach(() => { localStorage.clear(); });

  it('shows the bundled Phonon model and all source-priority modes', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, {
      supported: true, androidApi: 34, phononInstalled: true,
      kokoroInstalled: false, phononBytes: 84 * 1024 * 1024, kokoroBytes: 0
    });
    expect(html).toContain('Phonon 31M · included');
    expect(html).toContain('Offline neural → API → Android');
    expect(html).toContain('API → Offline neural → Android');
    expect(html).toContain('Offline neural → Android system TTS (no API)');
    expect(html).toContain('Android system TTS only');
    expect(html).toContain('Download Kokoro');
    expect(html).toContain('Freya · English US');
  });

  it('shows the unsupported-device explanation without hiding existing settings', async () => {
    const settings = await loadAppSettings();
    const html = renderOfflineTtsSettingsHtml(settings, {
      supported: false, androidApi: 0, phononInstalled: false,
      kokoroInstalled: false, phononBytes: 0, kokoroBytes: 0
    });
    expect(html).toContain('Offline neural TTS is available on supported Android devices');
    expect(html).toContain('TTS source priority');
    expect(html).toContain('Android system TTS only');
  });
});
