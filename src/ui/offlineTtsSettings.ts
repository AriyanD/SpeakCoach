import type { AppSettings } from '../storage/appSettings';
import { saveAppSettings } from '../storage/appSettings';
import {
  addOfflineTtsDownloadListener,
  deleteOfflineTtsModel,
  downloadOfflineTtsModel,
  getOfflineTtsStatus,
  speakOfflineNeuralTts,
  exportOfflineTtsModel,
  importOfflineTtsModel,
  type OfflineTtsStatus
} from '../services/offlineTtsService';

const PHONON_VOICES = [
  ['freya', 'Freya · English US'],
  ['claire', 'Claire · English US'],
  ['lucas', 'Lucas · English US'],
  ['lukas', 'Lukas · English US'],
  ['sofia', 'Sofia · English US']
] as const;

const KOKORO_VOICES: Record<string, Array<[string, string]>> = {
  'en-US': [['af_heart','Heart · US female'],['af_bella','Bella · US female'],['af_nicole','Nicole · US female'],['af_sarah','Sarah · US female'],['af_sky','Sky · US female'],['am_adam','Adam · US male'],['am_michael','Michael · US male']],
  'en-GB': [['bf_emma','Emma · UK female'],['bf_isabella','Isabella · UK female'],['bm_george','George · UK male'],['bm_lewis','Lewis · UK male']],
  es: [['ef_dora','Dora · Spanish female'],['em_alex','Alex · Spanish male'],['em_santa','Santa · Spanish male']],
  'fr-FR': [['ff_siwis','Siwis · French female']],
  hi: [['hf_alpha','Alpha · Hindi female'],['hf_beta','Beta · Hindi female'],['hm_omega','Omega · Hindi male'],['hm_psi','Psi · Hindi male']],
  it: [['if_sara','Sara · Italian female'],['im_nicola','Nicola · Italian male']],
  'pt-BR': [['pf_dora','Dora · Portuguese female'],['pm_alex','Alex · Portuguese male'],['pm_santa','Santa · Portuguese male']],
  cmn: [['zf_xiaobei','Xiaobei · Chinese female'],['zf_xiaoni','Xiaoni · Chinese female'],['zf_xiaoxiao','Xiaoxiao · Chinese female'],['zf_xiaoyi','Xiaoyi · Chinese female'],['zm_yunjian','Yunjian · Chinese male'],['zm_yunxi','Yunxi · Chinese male'],['zm_yunxia','Yunxia · Chinese male'],['zm_yunyang','Yunyang · Chinese male']],
  ja: [['jf_alpha','Alpha · Japanese female'],['jf_gongitsune','Gongitsune · Japanese female'],['jf_nezumi','Nezumi · Japanese female'],['jf_tebukuro','Tebukuro · Japanese female'],['jm_kumo','Kumo · Japanese male']]
};
const POCKET_VOICES = [
  ['alba','Alba · English'],
  ['marius','Marius · English'],
  ['javert','Javert · English'],
  ['jean','Jean · English'],
  ['fantine','Fantine · English'],
  ['cosette','Cosette · English'],
  ['eponine','Eponine · English'],
  ['azelma','Azelma · English']
] as const;
const LANGUAGE_OPTIONS = [
  ['en-US','English (US)'],['en-GB','English (UK)'],['es','Spanish'],['fr-FR','French'],
  ['it','Italian'],['pt-BR','Portuguese (Brazil)'],['hi','Hindi'],['cmn','Chinese (Mandarin)'],['ja','Japanese']
] as const;
type OfflineModel = 'phonon' | 'kokoro' | 'pocket';
function modelLanguages(model: OfflineModel): Array<[string,string]> {
  if (model === 'kokoro') return LANGUAGE_OPTIONS.map(([code, label]) => [code, label] as [string, string]);
  if (model === 'pocket') return [['en-US','English (US)']];
  return [['en-US','English (US)']];
}
function voicesFor(model: OfflineModel, language: string): Array<[string,string]> {
  if (model === 'kokoro') return KOKORO_VOICES[language] ?? KOKORO_VOICES['en-US'];
  if (model === 'pocket') return POCKET_VOICES as unknown as Array<[string,string]>;
  return PHONON_VOICES as unknown as Array<[string,string]>;
}
function renderPicker(id: string, label: string, selected: string, options: Array<[string,string]>, disabled = false): string {
  const selectedLabel = options.find(([value]) => value === selected)?.[1] ?? options[0]?.[1] ?? 'Select';
  return `<div class="form-field offline-tts-picker-field">
    <span class="form-label" id="${id}-label">${label}</span>
    <div class="provider-picker offline-tts-picker ${disabled ? 'is-disabled' : ''}" data-offline-picker="${id}">
      <button type="button" class="provider-picker-trigger" id="${id}-trigger" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${id}-label" ${disabled ? 'disabled' : ''}>
        <span data-offline-picker-label>${selectedLabel}</span><span class="provider-picker-chevron" aria-hidden="true">⌄</span>
      </button>
      <div class="provider-picker-options offline-tts-picker-options" id="${id}-options" role="listbox" hidden>
        ${options.map(([value, name]) => `<button type="button" role="option" aria-selected="${value === selected}" class="provider-picker-option ${value === selected ? 'active' : ''}" data-offline-value="${value}">${name}</button>`).join('')}
      </div>
    </div>
  </div>`;
}
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(0)} MB`
    : `${Math.round(bytes / 1024)} KB`;
}

export function renderOfflineTtsSettingsHtml(settings: AppSettings, status: OfflineTtsStatus): string {
  const model = settings.offlineTtsModel as OfflineModel;
  const installed = status.supported && (model === 'phonon' ? status.phononInstalled : model === 'kokoro' ? status.kokoroInstalled : status.pocketInstalled);
  const optionalInstalled = model === 'kokoro' ? status.kokoroInstalled : model === 'pocket' ? status.pocketInstalled : true;
  const languages = modelLanguages(model);
  const language = languages.some(([id]) => id === settings.offlineTtsLanguage) ? settings.offlineTtsLanguage : 'en-US';
  const voices = voicesFor(model, language);
  const voice = voices.some(([id]) => id === settings.offlineTtsVoice) ? settings.offlineTtsVoice : voices[0]?.[0] ?? 'freya';
  const initialStatus = !status.supported
    ? 'Offline neural TTS requires Android 9+ (API 28) on a supported 64-bit device. Older devices keep the existing API and Android system TTS paths.'
    : model === 'phonon'
      ? (status.phononInstalled ? `Phonon is included with the app (${formatBytes(status.phononBytes)}). It supports English (US) only.` : 'The bundled Phonon model is not available in this build.')
      : model === 'kokoro'
        ? (status.kokoroInstalled ? `Kokoro is installed (${formatBytes(status.kokoroBytes)}). It supports nine locales and is intended for higher-end phones.` : 'Kokoro is an optional download (about 295 MB). It supports nine locales but may be too slow on mid-range phones.')
        : (status.pocketInstalled ? `PocketTTS English is installed (${formatBytes(status.pocketBytes ?? 0)}). CPU-only; actual speed varies by device.` : 'PocketTTS English is an optional download (about 156 MB). It runs on CPU and has not been validated on mid-range phones.');
  return `
    <section class="card offline-tts-card" aria-labelledby="offline-tts-title">
      <div class="card-header stitch-card-header">
        <span class="stitch-head-icon"><svg class="stitch-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l5 4V6l-5 4H3Z"/><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11"/></svg></span>
        <h2 class="card-title" id="offline-tts-title">Offline voice setting</h2>
      </div>
      <p class="card-subtitle">Choose how SpeakCoach generates speech when offline. Phonon is the lightweight English voice included with the app.</p>
      <div class="form-grid offline-tts-grid">
        ${renderPicker('offline-tts-priority','Speech source priority',settings.ttsPriority,[
          ['offline-first','Offline voice → API → Android'],
          ['api-first','API → Offline voice → Android'],
          ['offline-only','Offline voice → Android (no API)'],
          ['android-only','Android system voice only']
        ])}
        ${renderPicker('offline-tts-model','Offline voice model',model,[
          ['phonon','Phonon 31M · included'],
          ['kokoro','Kokoro 82M · download'],
          ['pocket','PocketTTS 100M · download']
        ])}
        ${renderPicker('offline-tts-language','Language',language,languages)}
        ${renderPicker('offline-tts-voice','Voice',voice,voices)}
        ${model === 'kokoro' ? renderPicker('offline-tts-delegate','Kokoro processing',settings.offlineTtsDelegate,[
          ['auto','Automatic (GPU if available)'],['cpu','CPU only']
        ]) : ''}
      </div>
      <p class="card-subtitle offline-tts-language-note">${model === 'kokoro'
        ? 'One Kokoro download includes all nine supported languages; changing language only selects the matching voice and does not require another model download.'
        : model === 'phonon'
          ? 'The bundled Phonon model supports English (US) only. No non-English Phonon package is published for this model.'
          : 'This PocketTTS download contains the English (US) bundle. Other PocketTTS languages are separate model files and are not exposed in this version.'}</p>
      ${model === 'kokoro' ? '<aside class="offline-quality-notice offline-tts-performance-note" role="note"><strong>For higher-end phones</strong><p>Kokoro was noticeably slow on mid-range devices in testing, including short previews. Choose Phonon for a lighter default experience; use Kokoro only on a powerful phone and allow time for its first model load.</p></aside>' : ''}
      ${model === 'pocket' ? '<aside class="offline-quality-notice offline-tts-performance-note" role="note"><strong>Experimental on Android</strong><p>PocketTTS runs on CPU. It may offer a different voice character, but its speed on mid-range phones is not yet verified. Model file: pocket_tts_en_int8.litertlm. Keep Phonon selected if responsiveness matters most.</p></aside>' : ''}
      <div class="offline-tts-model-status status-box info" id="offline-tts-status" role="status" aria-live="polite">${initialStatus}</div>
      <div class="offline-tts-primary-actions">
        ${model !== 'phonon' && !optionalInstalled ? `<button type="button" class="btn btn-primary offline-tts-wide-action" id="offline-tts-download-model" ${!status.supported ? 'disabled' : ''}>Download ${model === 'kokoro' ? 'Kokoro · about 295 MB (all 9 languages)' : 'PocketTTS · about 156 MB'}</button>` : ''}
        ${model !== 'phonon' && optionalInstalled ? '<button type="button" class="btn btn-secondary offline-tts-wide-action" id="offline-tts-delete-model">Remove downloaded model</button>' : ''}
        <button type="button" class="btn btn-secondary offline-tts-wide-action" id="offline-tts-preview" ${!status.supported || !installed ? 'disabled' : ''}>Preview selected offline voice</button>
      </div>
      <div class="btn-row offline-tts-backup-actions">
        <button type="button" class="btn btn-secondary" id="offline-tts-import-model" ${model === 'phonon' ? 'disabled' : ''}>Import model file</button>
        <button type="button" class="btn btn-secondary" id="offline-tts-export-model" ${model === 'phonon' || !installed ? 'disabled' : ''}>Export model file</button>
      </div>
      <p class="card-subtitle offline-tts-model-note">Model files are stored in private app storage. Import/export lets you move optional downloaded models between your own devices. All voices in a model bundle are already packaged together; downloading only two voice IDs does not meaningfully reduce its size. Android system fallback voices may require their own offline voice package.</p>
      <p class="card-subtitle offline-tts-license-links"><a href="/licenses/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener noreferrer">Third-party notices</a> · <a href="/licenses/APACHE-2.0.txt" target="_blank" rel="noopener noreferrer">Apache 2.0 license</a> · <a href="/licenses/CC-BY-4.0.txt" target="_blank" rel="noopener noreferrer">PocketTTS CC BY 4.0</a></p>
    </section>
  `;
}

export function bindOfflineTtsSettings(root: HTMLElement, settings: AppSettings, initialStatus?: OfflineTtsStatus): void {
  const section = root.querySelector<HTMLElement>('.offline-tts-card');
  if (!section) return;
  
  const setStatus = (message: string, kind: 'info' | 'pass' | 'fail' = 'info'): void => {
    const statusEl = root.querySelector<HTMLElement>('#offline-tts-status');
    if (!statusEl) return;
    statusEl.className = `offline-tts-model-status status-box ${kind}`;
    statusEl.textContent = message;
  };
  const save = async (patch: Partial<AppSettings>): Promise<void> => {
    try { Object.assign(settings, await saveAppSettings(patch)); }
    catch { setStatus('Could not save the offline voice preference. Please try again.', 'fail'); }
  };
  const closePickers = (): void => {
    section.querySelectorAll<HTMLElement>('.offline-tts-picker').forEach(picker => {
      picker.classList.remove('open');
      const trigger = picker.querySelector<HTMLButtonElement>('.provider-picker-trigger');
      const options = picker.querySelector<HTMLElement>('.provider-picker-options');
      trigger?.setAttribute('aria-expanded','false');
      if (options) options.hidden = true;
    });
  };
  section.querySelectorAll<HTMLButtonElement>('.offline-tts-picker-trigger, .provider-picker-trigger').forEach(trigger => {
    trigger.addEventListener('click', event => {
      event.stopPropagation();
      const picker = trigger.closest<HTMLElement>('.offline-tts-picker');
      const options = picker?.querySelector<HTMLElement>('.provider-picker-options');
      if (!picker || !options) return;
      const opening = options.hidden;
      closePickers();
      if (opening) {
        picker.classList.add('open');
        options.hidden = false;
        trigger.setAttribute('aria-expanded','true');
      }
    });
  });
  const rerender = (): void => {
    const current = renderOfflineTtsSettingsHtml(settings, lastStatus);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = current;
    const replacement = wrapper.firstElementChild;
    if (replacement) section.replaceWith(replacement);
    bindOfflineTtsSettings(root, settings, lastStatus);
  };
  let lastStatus: OfflineTtsStatus = initialStatus ?? { supported: false, androidApi: 0, phononInstalled: false, kokoroInstalled: false, pocketInstalled: false, phononBytes: 0, kokoroBytes: 0, pocketBytes: 0 };
  void getOfflineTtsStatus().then(status => {
    lastStatus = status;
    const currentSection = root.querySelector<HTMLElement>('.offline-tts-card');
    if (!currentSection) return;
    const model = settings.offlineTtsModel;
    const installed = model === 'phonon' ? status.phononInstalled : model === 'kokoro' ? status.kokoroInstalled : status.pocketInstalled;
    const preview = currentSection.querySelector<HTMLButtonElement>('#offline-tts-preview');
    const exportButton = currentSection.querySelector<HTMLButtonElement>('#offline-tts-export-model');
    if (preview) preview.disabled = !status.supported || !installed;
    if (exportButton) exportButton.disabled = model === 'phonon' || !installed;
    setStatus(model === 'phonon'
      ? `Phonon is included (${formatBytes(status.phononBytes)}) and supports English (US).`
      : model === 'kokoro'
        ? status.kokoroInstalled ? `Kokoro is installed (${formatBytes(status.kokoroBytes)}).` : 'Kokoro is not downloaded yet.'
        : status.pocketInstalled ? `PocketTTS is installed (${formatBytes(status.pocketBytes ?? 0)}).` : 'PocketTTS is not downloaded yet.',
      installed ? 'pass' : 'info');
  }).catch(() => {});
  section.querySelectorAll<HTMLButtonElement>('[data-offline-value]').forEach(option => {
    option.addEventListener('click', async () => {
      const picker = option.closest<HTMLElement>('.offline-tts-picker');
      const id = picker?.dataset.offlinePicker;
      const value = option.dataset.offlineValue;
      if (!id || !value) return;
      closePickers();
      if (id === 'offline-tts-priority') {
        if (!['offline-first','api-first','offline-only','android-only'].includes(value)) return;
        await save({ ttsPriority: value as AppSettings['ttsPriority'] });
        rerender();
      } else if (id === 'offline-tts-model') {
        const nextModel = value === 'kokoro' ? 'kokoro' : value === 'pocket' ? 'pocket' : 'phonon';
        const language = nextModel === 'kokoro' ? 'en-US' : 'en-US';
        const nextVoice = nextModel === 'kokoro' ? 'af_heart' : nextModel === 'pocket' ? 'alba' : 'freya';
        await save({ offlineTtsModel: nextModel, offlineTtsLanguage: language, offlineTtsVoice: nextVoice });
        rerender();
      } else if (id === 'offline-tts-language') {
        const model = settings.offlineTtsModel;
        const nextVoice = model === 'kokoro'
          ? (KOKORO_VOICES[value]?.[0]?.[0] ?? 'af_heart')
          : model === 'pocket' ? 'alba' : 'freya';
        await save({ offlineTtsLanguage: value, offlineTtsVoice: nextVoice });
        rerender();
      } else if (id === 'offline-tts-voice') {
        await save({ offlineTtsVoice: value });
        option.classList.add('active');
        picker?.querySelector<HTMLElement>('[data-offline-picker-label]')?.replaceChildren(document.createTextNode(option.textContent ?? value));
        picker?.querySelectorAll('[data-offline-value]').forEach(item => {
          item.classList.toggle('active', item === option);
          item.setAttribute('aria-selected', item === option ? 'true' : 'false');
        });
        closePickers();
      } else if (id === 'offline-tts-delegate') {
        await save({ offlineTtsDelegate: value === 'cpu' ? 'cpu' : 'auto' });
        option.classList.add('active');
        picker?.querySelector<HTMLElement>('[data-offline-picker-label]')?.replaceChildren(document.createTextNode(option.textContent ?? value));
        picker?.querySelectorAll('[data-offline-value]').forEach(item => item.classList.toggle('active', item === option));
        closePickers();
      }
    });
  });
  section.querySelector<HTMLButtonElement>('#offline-tts-download-model')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    const modelId = settings.offlineTtsModel === 'kokoro' ? 'kokoro' : 'pocket';
    button.disabled = true;
    setStatus(`Downloading ${modelId === 'kokoro' ? 'Kokoro' : 'PocketTTS'} model. Keep SpeakCoach open until it finishes.`);
    const progressListener = await addOfflineTtsDownloadListener(progress => {
      if (progress.modelId !== modelId) return;
      const ratio = progress.progress >= 0 ? ` · ${progress.progress}%` : '';
      setStatus(`Downloading ${modelId === 'kokoro' ? 'Kokoro' : 'PocketTTS'}: ${formatBytes(progress.downloadedBytes)} of ${formatBytes(progress.totalBytes)}${ratio}`);
    });
    try {
      const result = await downloadOfflineTtsModel(modelId);
      lastStatus = await getOfflineTtsStatus();
      setStatus(`${modelId === 'kokoro' ? 'Kokoro' : 'PocketTTS'} installed (${formatBytes(result.bytes)}).`, 'pass');
      rerender();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error), 'fail');
      button.disabled = false;
    } finally { if (progressListener) await progressListener.remove().catch(() => {}); }
  });
  section.querySelector<HTMLButtonElement>('#offline-tts-delete-model')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    if (!window.confirm(`Remove the downloaded ${settings.offlineTtsModel === 'kokoro' ? 'Kokoro' : 'PocketTTS'} model?`)) return;
    button.disabled = true;
    try {
      await deleteOfflineTtsModel(settings.offlineTtsModel === 'kokoro' ? 'kokoro' : 'pocket');
      lastStatus = await getOfflineTtsStatus();
      setStatus('Downloaded model removed. Phonon remains available.', 'pass');
      rerender();
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'fail'); button.disabled = false; }
  });
  section.querySelector<HTMLButtonElement>('#offline-tts-preview')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    setStatus('Generating a short offline voice preview…');
    try {
      const result = await speakOfflineNeuralTts('Hello! This voice is generated directly on your device, without an internet connection.', {
        modelId: settings.offlineTtsModel,
        voiceId: settings.offlineTtsVoice,
        locale: settings.offlineTtsLanguage,
        delegate: settings.offlineTtsDelegate
      });
      if (!result) throw new Error('The selected offline model is not installed or is not supported on this device.');
      setStatus(`Preview played with ${result.modelId} · ${result.voiceId}.`, 'pass');
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'fail'); }
    finally { button.disabled = false; }
  });
  section.querySelector<HTMLButtonElement>('#offline-tts-export-model')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement; button.disabled = true;
    try { await exportOfflineTtsModel(settings.offlineTtsModel === 'phonon' ? 'phonon' : settings.offlineTtsModel); setStatus('Model exported successfully.', 'pass'); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'fail'); }
    finally { button.disabled = false; }
  });
  section.querySelector<HTMLButtonElement>('#offline-tts-import-model')?.addEventListener('click', async event => {
    const button = event.currentTarget as HTMLButtonElement; button.disabled = true;
    try { await importOfflineTtsModel(settings.offlineTtsModel === 'phonon' ? 'phonon' : settings.offlineTtsModel); lastStatus = await getOfflineTtsStatus(); setStatus('Model imported and verified successfully.', 'pass'); rerender(); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error), 'fail'); button.disabled = false; }
  });
}
