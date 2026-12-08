import { beforeEach, describe, expect, it } from 'vitest';
import { resolveGlobalTierSummary } from '../src/services/tierManager';
import { saveApiKey } from '../src/storage/keyStore';
import { loadAllSlotsConfig } from '../src/storage/localStore';
import { renderSettingsView } from '../src/ui/SettingsView';

async function renderSettings(): Promise<HTMLElement> {
  const configs = await loadAllSlotsConfig();
  const summary = await resolveGlobalTierSummary(configs);
  const container = document.createElement('div');
  await renderSettingsView(container, configs, summary, async () => {});
  return container;
}

describe('Settings visual refresh (Stitch)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps Quick Setup inside one API card directly below Offline voice settings', async () => {
    const container = await renderSettings();
    const offline = container.querySelector('.offline-tts-card');
    const api = container.querySelector('.settings-api-card');
    const quickSetup = container.querySelector('.quick-setup-disclosure');
    expect(offline).not.toBeNull();
    expect(api).not.toBeNull();
    expect(quickSetup?.closest('.settings-api-card')).toBe(api);
    expect(quickSetup?.parentElement?.classList.contains('settings-api-card')).toBe(true);
    expect(api?.classList.contains('settings-intro-card')).toBe(true);
    expect(api?.querySelector('#ai-provider-settings-title')?.textContent).toBe('AI provider settings');
    expect(container.querySelectorAll('.settings-intro-card')).toHaveLength(1);
    expect(container.querySelector('.settings-intro-card')).toBe(api);
    expect(offline!.compareDocumentPosition(api!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(api?.querySelectorAll('.settings-api-subsection')).toHaveLength(2);
    expect(api?.querySelector('.settings-api-test-subsection #test-all-apis-btn')).not.toBeNull();
    const exportRow = api?.querySelector('.api-backup-export-row');
    expect(exportRow?.querySelector('#export-ai-backup')).not.toBeNull();
    expect(exportRow?.querySelector('#export-ai-backup-no-keys')).not.toBeNull();
    expect(api?.querySelector('.settings-api-backup-subsection > #import-ai-backup')).not.toBeNull();
    expect(container.querySelector('.test-all-api-card')).toBeNull();
  });

  it('keeps generated questions, Shadowing sentences and IELTS results in one explained backup card', async () => {
    const container = await renderSettings();
    const backup = container.querySelector('.test-data-backup-card');
    expect(backup).not.toBeNull();
    expect(backup?.querySelector('#export-test-backup')).not.toBeNull();
    expect(backup?.querySelector('#import-test-backup')).not.toBeNull();
    expect(backup?.textContent).toContain('saved Shadowing sentence sets');
    expect(backup?.textContent).toContain('completed IELTS test results');
    expect(container.querySelector('.generated-content-backup-card')).toBeNull();
    expect(container.querySelector('.ielts-history-backup-card')).toBeNull();
  });

  it('scopes the new look to the Settings screen only', async () => {
    const container = await renderSettings();
    expect(container.firstElementChild?.classList.contains('stitch-scope')).toBe(true);
    expect(container.querySelectorAll('.stitch-scope')).toHaveLength(1);
  });

  it('shows typed keys on demand without ever exposing stored keys', async () => {
    const configs = await loadAllSlotsConfig();
    await saveApiKey('voice_tts', configs.voice_tts.providerId, 'stored-secret-key');
    const container = await renderSettings();
    const input = container.querySelector<HTMLInputElement>('#key-voice_tts')!;
    const toggle = container.querySelector<HTMLButtonElement>('button.settings-key-toggle[aria-controls="key-voice_tts"]')!;
    expect(input.value).toBe('');
    expect(input.type).toBe('password');
    input.value = 'typed-key';
    toggle.click();
    expect(input.type).toBe('text');
    expect(input.value).toBe('typed-key');
    expect(container.innerHTML).not.toContain('stored-secret-key');
    toggle.click();
    expect(input.type).toBe('password');
  });

  it('drives the existing appearance and language selects from segmented controls', async () => {
    const container = await renderSettings();
    const themeSelect = container.querySelector<HTMLSelectElement>('#app-theme')!;
    const dark = container.querySelector<HTMLButtonElement>('[data-segment-for="app-theme"] [data-value="dark"]')!;
    dark.click();
    expect(themeSelect.value).toBe('dark');
    expect(dark.classList.contains('active')).toBe(true);
    expect(container.querySelector('#app-language')).not.toBeNull();
    expect(container.querySelectorAll('[data-segment-for="app-language"] button')).toHaveLength(2);
  });

  it('renders a hidden per-slot progress list for Test all APIs and no automatic test on render', async () => {
    const container = await renderSettings();
    const progress = container.querySelector<HTMLElement>('#test-all-progress')!;
    expect(progress.hidden).toBe(true);
    expect(progress.querySelectorAll('[data-progress-slot]')).toHaveLength(6);
    progress.querySelectorAll('.test-all-progress-state').forEach((state) => expect(state.textContent).toBe('Queued'));
  });

  it('renders App updates as a regular always-visible card', async () => {
    const container = await renderSettings();
    const updates = container.querySelector('.settings-update-card');
    expect(updates?.tagName).toBe('SECTION');
    expect(updates?.querySelector('summary')).toBeNull();
    expect(updates?.querySelector('.settings-update-body')).not.toBeNull();
  });

  it('starts preference and updater status areas empty without the removed notices', async () => {
    const container = await renderSettings();
    expect(container.querySelector('#shadowing-prefetch-status')?.textContent).toBe('');
    expect(container.querySelector('#lightweight-generation-status')?.textContent).toBe('');
    expect(container.querySelector('#app-theme-status')?.textContent).toBe('');
    expect(container.querySelector('#app-language-status')?.textContent).toBe('');
    expect(container.textContent).not.toContain('Current appearance:');
    expect(container.textContent).not.toContain('Language preference is saved on this device.');
    expect(container.querySelector('#speakcoach-update-status')?.textContent).toBe('');
    expect(container.querySelector<HTMLElement>('#speakcoach-update-status')?.hidden).toBe(true);
    expect(container.textContent).not.toContain('This preference is saved on this device');
    expect(container.textContent).not.toContain('Updates are checked against the public SpeakCoach repository.');
    expect(container.querySelector('#lightweight-generation-enabled')).not.toBeNull();
    expect(container.querySelector('.lightweight-generation-toggle-row .settings-toggle-label')?.textContent).toBe('Use lightweight generation');
  });

  it('keeps the API 2 switch on its intended track dimensions', async () => {
    const container = await renderSettings();
    const toggle = container.querySelector<HTMLInputElement>('.secondary-api-switch');
    expect(toggle).not.toBeNull();
    expect(toggle?.classList.contains('secondary-api-switch')).toBe(true);
  });

  it('keeps update, diagnostics and coffee controls intact', async () => {
    const container = await renderSettings();
    expect(container.querySelector('#check-speakcoach-update')).not.toBeNull();
    expect(container.querySelector('#download-speakcoach-update')).not.toBeNull();
    expect(container.querySelector('#install-speakcoach-update')).not.toBeNull();
    expect(container.querySelector('#speakcoach-release-link')).not.toBeNull();
    expect(container.querySelector('#settings-open-diagnostics-btn')).not.toBeNull();
    expect(container.querySelector('#settings-buy-me-coffee')?.textContent).toBe('Buy Me a Coffe (for Iran)');
    expect(container.querySelectorAll('[data-copy-address]')).toHaveLength(2);
    expect(container.textContent).toContain('not an official IELTS score');
  });
});
