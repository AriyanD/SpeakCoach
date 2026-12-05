# Offline neural text-to-speech

SpeakCoach's Android app uses the MediaPipe Tasks Audio TextToSpeech API and LiteRT-LM model bundles.

## Models

| Model | Availability | Approximate size | Language / voices |
|---|---|---:|---|
| Phonon 31M | Optional in-app download | 84 MiB | English US; freya, claire, lucas, lukas, sofia |
| Kokoro 82M | Optional in-app download | 295 MB | Nine locales: English (US/UK), Spanish, French, Hindi, Italian, Portuguese (Brazil), Chinese Mandarin and Japanese |
| PocketTTS 100M | Optional in-app download | 156 MB | English US; eight bundled voices; CPU only |

Phonon is downloaded only when the user selects it in Settings. The app verifies the pinned model revision with SHA-256 before installing it into private app storage. It is not included in the APK, keeping fresh installations smaller. Existing installations migrate a verified Phonon file from the previous APK cache into persistent app storage when possible.

Kokoro is downloaded to the app's private files directory, checksum-verified, and can be removed from Settings. One Kokoro package contains all supported voices/languages; separate voice downloads are not available. Kokoro uses the selected Shadowing practice language to choose the matching voice automatically. Kokoro is not included in the APK.

PocketTTS English is an optional download pinned to the model-card revision. The bundle is validated by loading it with MediaPipe and enumerating its voices. As the model card does not publish an upstream SHA-256, SpeakCoach records a local SHA-256 at installation and verifies it on subsequent starts; this detects later file corruption but is not a substitute for an upstream signed checksum. PocketTTS is CPU-only; its speed varies by hardware and has not been validated on mid-range devices.

## Playback priority

- **Offline neural first:** selected local model, then configured API providers, then Android system TTS.
- **API first:** configured API providers, then selected local model, then Android system TTS.
- **Offline only:** selected local model, then Android system TTS; no API request is made.
- **Android only:** Android system TTS is used directly.

The default is Offline voice first. The selected model is used only when installed and compatible with the requested language. Phonon and PocketTTS support English (US) only; both are optional downloads. Kokoro supports nine locales in one download and automatically chooses a matching voice from the selected Shadowing practice language. Other languages continue to the next configured source, normally an online API; Android system TTS is the final device fallback and may use a network-backed voice unless the user has installed an offline voice package.

## Android compatibility and performance

MediaPipe neural TTS is enabled on Android API 28 and newer (Android 9.0) on supported 64-bit ABIs. SpeakCoach retains its existing minimum Android API level; older or unsupported devices continue to use API TTS or Android system TTS. Phonon runs on CPU and has an approximately 120 MB peak runtime memory footprint in the upstream model card. Kokoro tries GPU when Auto is selected and falls back to CPU if GPU initialization fails. Playback uses a bounded producer/consumer queue: audio samples are copied out of MediaPipe chunks before they are queued, so later inference cannot overwrite samples waiting to play. A single persistent Android AudioTrack plays the stream; the first two chunks are primed before playback begins and underrun diagnostics are collected. A pending set-audio synthesis is not cancelled when the user starts playback of a clip, so the remaining clips can continue generating in the background. This does not guarantee gap-free playback on every device; first-audio latency and throughput still depend on device speed and model warm-up.

Shadowing can optionally pre-generate and save all 20 sentence clips sequentially. The progress count stays inside the toggle, and each clip becomes playable as soon as it is saved. The background generation path uses the selected local model directly rather than silently switching to an API for supported locales. For unsupported locales, the configured API fallback can still be used.

Kokoro is intended for higher-end phones. Its 295 MB model and higher runtime memory/compute requirements make it unsuitable for many mid-range devices. PocketTTS is CPU-only; performance varies by device. Phonon is the lighter English path.

## Model storage and backups

All downloaded neural models are stored persistently in app-private files and do not require shared-storage permissions. Settings provides Import/Export actions using Android's document picker so users can move Phonon, Kokoro or PocketTTS model files between their devices. Generated sentence audio remains device-local and is excluded from the single combined practice-data JSON backup. The combined backup contains generated questions, Shadowing sentence sets and IELTS test history; model files use their own Import/Export actions.

## Build and verification

Run `npm ci`, `npm test`, `npm run build`, then from `android` run `./gradlew testDebugUnitTest assembleDebug`.

The Android Gradle build does not download or package any neural model. Phonon, Kokoro and PocketTTS are fetched on demand from the app and verified before installation.

See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) for model and runtime licenses.

## APK ABI packaging

Release APKs include the two Android phone ABIs (`armeabi-v7a` and `arm64-v8a`) to avoid carrying emulator-only x86 libraries in the user download. CI still builds the debug APK with x86 and x86_64 included for emulator testing by passing `-PincludeEmulatorAbis`. A local debug build can include those emulator ABIs with the same Gradle property.
