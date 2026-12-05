# Offline neural text-to-speech

SpeakCoach's Android app uses the MediaPipe Tasks Audio TextToSpeech API and LiteRT-LM model bundles.

## Models

| Model | Availability | Approximate size | Language / voices |
|---|---|---:|---|
| Phonon 31M | Bundled in Android APK | 84 MB | English US; freya, claire, lucas, lukas, sofia |
| Kokoro 82M | Optional in-app download | 295 MB | Nine locales exposed in Settings: English (US/UK), Spanish, French, Hindi, Italian, Portuguese (Brazil), Chinese Mandarin and Japanese |\n| PocketTTS 100M | Optional in-app download | 156 MB | English US; eight bundled voices; CPU only |

The APK build downloads Phonon from a pinned Hugging Face revision and verifies SHA-256 before packaging. The generated model file is ignored by Git. An Android build therefore needs network access the first time it builds this model.

Kokoro is downloaded to the app's private files directory, checksum-verified, and can be removed from Settings. One Kokoro package contains all supported voices/languages; separate voice downloads are not available. It is not included in the APK.\n\nPocketTTS English is an optional download pinned to the model-card revision. The bundle is validated by loading it with MediaPipe and enumerating its voices. As the model card does not publish an upstream SHA-256, SpeakCoach records a local SHA-256 at installation and verifies it on subsequent starts; this detects later file corruption but is not a substitute for an upstream signed checksum. PocketTTS is CPU-only and is presented as experimental; mid-range device speed has not been validated.

## Playback priority

- **Offline neural first:** selected local model, then configured API providers, then Android system TTS.
- **API first:** configured API providers, then selected local model, then Android system TTS.
- **Offline only:** selected local model, then Android system TTS; no API request is made.
- **Android only:** Android system TTS is used directly.

The default is Offline voice first. The selected model is used only when installed and compatible with the requested language. Phonon supports English (US) only; it is bundled with the APK. Kokoro supports nine locales in one download. PocketTTS English is a separate optional bundle. Unsupported/uninstalled voices continue to the next configured source. Android system TTS may use a network-backed voice unless the user has installed an offline voice package.

## Android compatibility and performance

MediaPipe neural TTS is enabled on Android API 28 and newer (Android 9.0) on supported 64-bit ABIs. SpeakCoach retains its existing minimum Android API level; older or unsupported devices continue to use API TTS or Android system TTS. Phonon runs on CPU and has an approximately 120 MB peak runtime memory footprint in the upstream model card. Kokoro tries GPU when Auto is selected and falls back to CPU if GPU initialization fails. Playback uses a bounded producer/consumer queue: a producer continues reading MediaPipe audio chunks while a consumer writes them to one persistent Android AudioTrack. The first two chunks are primed before playback begins; a larger playback buffer and underrun diagnostics reduce audible gaps caused by inference/write blocking. This does not guarantee gap-free playback on every device; first-audio latency and throughput still depend on device speed and model warm-up. Shadowing can optionally pre-generate and save all 20 sentence clips; completed clips become playable as soon as each is persisted. CPU performance and peak memory vary substantially by device; users can select CPU-only mode for Kokoro.

The bundled Phonon model is staged from APK assets into the app-private cache on first use; Android may clear this cache and SpeakCoach can recreate it from the APK without a network request. Kokoro and PocketTTS are stored persistently in app-private files and do not require shared-storage permissions. Settings provides Import/Export actions using Android's document picker so users can move downloaded model files between their devices. Generated sentence audio remains device-local and is excluded from generated-content and IELTS-history JSON backups.

## Build and verification

Run npm ci, npm test, npm run build, then from android run ./gradlew testDebugUnitTest assembleDebug.

The Android Gradle build downloads and verifies the Phonon model during preBuild. For repeat builds, Gradle reuses the already verified file.

See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) for model and runtime licenses.


## APK ABI packaging

Release APKs include the two Android phone ABIs (`armeabi-v7a` and `arm64-v8a`) to avoid carrying emulator-only x86 libraries in the user download. CI still builds the debug APK with x86 and x86_64 included for emulator testing by passing `-PincludeEmulatorAbis`. A local debug build can include those emulator ABIs with the same Gradle property.
