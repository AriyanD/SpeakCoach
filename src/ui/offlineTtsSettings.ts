import type { AppSettings } from '../storage/appSettings';
import { saveAppSettings } from '../storage/appSettings';
import {
  addOfflineTtsDownloadListener,
  deleteOfflineTtsModel,
  downloadOfflineTtsModel,
  getOfflineTtsStatus,
  speakOfflineNeuralTts,
  type OfflineTtsStatus
} from '../services/offlineTtsService';

const PHONON_VOICES = [
  ['freya', 'Freya · English US'],
  ['claire', 'Claire · English US'],
  ['lucas', 'Lucas · English US'],
  ['lukas', 'Lukas · English US'],
  ['sofia', 'Sofia · English US']
] as const;

const KOKORO_VOICES = [
  ['af_heart', 'Heart · US female'],
  ['af_bella', 'Bella · US female'],
  ['af_nicole', 'Nicole · US female'],
  ['af_sarah', 'Sarah · US female'],
  ['af_sky', 'Sky · US female'],
  ['am_adam', 'Adam · US male'],
  ['am_michael', 'Michael · US male'],
  ['bf_emma', 'Emma · UK female'],
  ['bf_isabella', 'Isabella · UK female'],
  ['bm_george', 'George · UK male'],
  ['bm_lewis', 'Lewis · UK male']
] as const;

function voiceOptions(model: 'phonon' | 'kokoro', selected: string): string {
  const voices = model === 'kokoro' ? KOKORO_VOICES : PHONON_VOICES;
  return voices.map(([id, label]) => `<option value="${id}" ${id === selected ? 'selected' : ''}>${label}</option>`).join('');
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(0)} MB`
    : `${Math.round(bytes / 1024)} KB`;
}

export function renderOfflineTtsSettingsHtml(settings: AppSettings, status: OfflineTtsStatus): string {
  const model = settings.offlineTtsModel;
  const installed = status.supported && (model === 'phonon' ? status.phononInstalled : status.kokoroInstalled);
  const initialStatus = !status.supported
    ? 'Offline neural TTS requires Android 9+ (API 28) on a supported 64-bit device. Older devices keep the existing API and Android system TTS paths.'
    : status.phononInstalled
      ? `Phonon is included with the app (${formatBytes(status.phononBytes)}). ${status.kokoroInstalled ? 'Kokoro is also installed.' : 'Kokoro can be downloaded optionally (about 295 MB).'}`
      : 'The bundled Phonon model is not available in this build.';
  return `
    <section class="card offline-tts-card" aria-labelledby="offline-tts-title">
      <div class="card-header stitch-card-header">
        <span class="stitch-head-icon">${'<svg class="stitch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l5 4V6l-5 4H3Z"/><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11"/></svg>'}</span>
        <h2 class="card-title" id="offline-tts-title">Offline neural voice</h2>
      </div>
      <p class="card-subtitle">Generate English speech directly on this device. Phonon is bundled with the Android app; Kokoro is an optional download with more voice choices and broader language support.</p>
      <div class="form-grid offline-tts-grid">
        <div class="form-field">
          <label class="form-label" for="offline-tts-priority">TTS source priority</label>
          <select class="form-select" id="offline-tts-priority">
            <option value="offline-first" ${settings.ttsPriority === 'offline-first' ? 'selected' : ''}>Offline neural → API → Android</option>
            <option value="api-first" ${settings.ttsPriority === 'api-first' ? 'selected' : ''}>API → Offline neural → Android</option>
            <option value="offline-only" ${settings.ttsPriority === 'offline-only' ? 'selected' : ''}>Offline neural → Android system TTS (no API)</option>
            <option value="android-only" ${settings.ttsPriority === 'android-only' ? 'selected' : ''}>Android system TTS only</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="offline-tts-model">Offline model</label>
          <select class="form-select" id="offline-tts-model">
            <option value="phonon" ${model === 'phonon' ? 'selected' : ''}>Phonon 31M · included</option>
            <option value="kokoro" ${model === 'kokoro' ? 'selected' : ''}>Kokoro 82M · optional download</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="offline-tts-voice">Voice</label>
          <select class="form-select" id="offline-tts-voice">${voiceOptions(model, settings.offlineTtsVoice)}</select>
        </div>
        <div class="form-field" id="offline-tts-delegate-field" ${model === 'phonon' ? 'hidden' : ''}>
          <label class="form-label" for="offline-tts-delegate">Kokoro processing</label>
          <select class="form-select" id="offline-tts-delegate">
            <option value="auto" ${settings.offlineTtsDelegate === 'auto' ? 'selected' : ''}>Automatic (GPU if available)</option>
            <option value="cpu" ${settings.offlineTtsDelegate === 'cpu' ? 'selected' : ''}>CPU only</option>
          </select>
        </div>
      </div>
      <div class="offline-tts-model-status status-box info" id="offline-tts-status" role="status" aria-live="polite">${initialStatus}</div>
      <div class="btn-row offline-tts-actions">
        <button type="button" class="btn btn-primary" id="offline-tts-download-kokoro" ${!status.supported || status.kokoroInstalled ? 'hidden' : ''}>Download Kokoro · about 295 MB</button>
        <button type="button" class="btn btn-secondary" id="offline-tts-delete-kokoro" ${!status.kokoroInstalled ? 'hidden' : ''}>Remove Kokoro</button>
        <button type="button" class="btn btn-secondary" id="offline-tts-preview" ${!status.supported || !installed ? 'disabled' : ''}>Preview selected offline voice</button>
      </div>
      <p class="card-subtitle">The model download is stored in private app storage and can be removed at any time. Neural speech is generated on-device. Android system fallback voices may require a separate offline voice download or network access.</p>
      <p class="card-subtitle offline-tts-license-links"><a href="/licenses/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener noreferrer">Third-party notices</a> · <a href="/licenses/APACHE-2.0.txt" target="_blank" rel="noopener noreferrer">Apache 2.0 license</a></p>
    </section>
  `;
}

export function bindOfflineTtsSettings(root: HTMLElement, settings: AppSettings): void {
  const priority = root.querySelector<HTMLSelectElement>('#offline-tts-priority');
  const model = root.querySelector<HTMLSelectElement>('#offline-tts-model');
  const voice = root.querySelector<HTMLSelectElement>('#offline-tts-voice');
  const delegate = root.querySelector<HTMLSelectElement>('#offline-tts-delegate');
  const delegateField = root.querySelector<HTMLElement>('#offline-tts-delegate-field');
  const statusEl = root.querySelector<HTMLElement>('#offline-tts-status');
  const downloadButton = root.querySelector<HTMLButtonElement>('#offline-tts-download-kokoro');
  const deleteButton = root.querySelector<HTMLButtonElement>('#offline-tts-delete-kokoro');
  const previewButton = root.querySelector<HTMLButtonElement>('#offline-tts-preview');
  if (!priority || !model || !voice || !statusEl) return;

  const setStatus = (message: string, kind: 'info' | 'pass' | 'fail' = 'info'): void => {
    statusEl.className = `offline-tts-model-status status-box ${kind}`;
    statusEl.textContent = message;
  };
  const save = async (patch: Partial<AppSettings>): Promise<void> => {
    try { Object.assign(settings, await saveAppSettings(patch)); }
    catch { setStatus('Could not save the offline TTS preference. Please try again.', 'fail'); }
  };

  priority.addEventListener('change', () => {
    if (['offline-first', 'api-first', 'offline-only', 'android-only'].includes(priority.value)) {
      void save({ ttsPriority: priority.value as AppSettings['ttsPriority'] });
    }
  });

  model.addEventListener('change', () => {
    const next = model.value === 'kokoro' ? 'kokoro' : 'phonon';
    const defaultVoice = next === 'kokoro' ? 'af_heart' : 'freya';
    voice.innerHTML = voiceOptions(next, defaultVoice);
    if (delegateField) delegateField.hidden = next === 'phonon';
    void save({ offlineTtsModel: next, offlineTtsVoice: defaultVoice });
    if (next === 'kokoro') setStatus('Kokoro must be downloaded before it can be used. Until then, Phonon remains available as the offline fallback.');
  });
  voice.addEventListener('change', () => { void save({ offlineTtsVoice: voice.value }); });
  delegate?.addEventListener('change', () => {
    void save({ offlineTtsDelegate: delegate.value === 'cpu' ? 'cpu' : 'auto' });
  });

  downloadButton?.addEventListener('click', async () => {
    downloadButton.disabled = true;
    setStatus('Starting the Kokoro download. Keep SpeakCoach open until it finishes.');
    const progressListener = await addOfflineTtsDownloadListener((event) => {
      if (event.modelId !== 'kokoro') return;
      const progress = event.progress >= 0 ? ` · ${event.progress}%` : '';
      setStatus(`Downloading Kokoro: ${formatBytes(event.downloadedBytes)} of ${formatBytes(event.totalBytes)}${progress}`);
    });
    try {
      const result = await downloadOfflineTtsModel('kokoro');
      setStatus(`Kokoro installed successfully (${formatBytes(result.bytes)}). Select Kokoro and a voice to use it.`, 'pass');
      if (deleteButton) deleteButton.hidden = false;
      downloadButton.hidden = true;
      if (previewButton) previewButton.disabled = false;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error), 'fail');
    } finally {
      if (progressListener) await progressListener.remove().catch(() => {});
      downloadButton.disabled = false;
    }
  });

  deleteButton?.addEventListener('click', async () => {
    if (!window.confirm('Remove the downloaded Kokoro model? Phonon will remain installed.')) return;
    deleteButton.disabled = true;
    try {
      await deleteOfflineTtsModel('kokoro');
      deleteButton.hidden = true;
      if (downloadButton) downloadButton.hidden = false;
      if (model.value === 'kokoro') {
        model.value = 'phonon';
        voice.innerHTML = voiceOptions('phonon', 'freya');
        if (delegateField) delegateField.hidden = true;
        await save({ offlineTtsModel: 'phonon', offlineTtsVoice: 'freya' });
      }
      if (previewButton) previewButton.disabled = false;
      setStatus('Kokoro removed. The bundled Phonon model is still available.', 'pass');
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'fail'); }
    finally { deleteButton.disabled = false; }
  });

  previewButton?.addEventListener('click', async () => {
    previewButton.disabled = true;
    setStatus('Generating a short offline voice preview…');
    try {
      const result = await speakOfflineNeuralTts('Hello! This voice is generated directly on your device, without an internet connection.', {
        modelId: model.value === 'kokoro' ? 'kokoro' : 'phonon',
        voiceId: voice.value,
        delegate: delegate?.value === 'cpu' ? 'cpu' : 'auto'
      });
      if (!result) throw new Error('The selected offline model is not installed or is not supported on this device.');
      setStatus(`Preview played with ${result.modelId === 'kokoro' ? 'Kokoro' : 'Phonon'} · ${result.voiceId}.`, 'pass');
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'fail'); }
    finally { previewButton.disabled = false; }
  });

  void getOfflineTtsStatus().then((status) => {
    if (!status.supported) return;
    if (downloadButton) downloadButton.hidden = status.kokoroInstalled;
    if (deleteButton) deleteButton.hidden = !status.kokoroInstalled;
    if (previewButton) previewButton.disabled = !(model.value === 'kokoro' ? status.kokoroInstalled : status.phononInstalled);
    setStatus(status.phononInstalled
      ? `Phonon is bundled (${formatBytes(status.phononBytes)}). ${status.kokoroInstalled ? 'Kokoro is installed.' : 'Kokoro is optional and can be downloaded.'}`
      : 'The bundled Phonon model is missing from this build.', status.phononInstalled ? 'pass' : 'fail');
  }).catch(() => {});
}
