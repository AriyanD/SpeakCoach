# Offline neural text-to-speech

SpeakCoach's Android app uses the MediaPipe Tasks Audio TextToSpeech API and LiteRT-LM model bundles.

## Models

| Model | Availability | Approximate size | Language / voices |
|---|---|---:|---|
| Phonon 31M | Bundled in Android APK | 84 MB | English US; freya, claire, lucas, lukas, sofia |
| Kokoro 82M | Optional in-app download | 295 MB | Multiple languages; SpeakCoach currently exposes a curated English voice list |

The APK build downloads Phonon from a pinned Hugging Face revision and verifies SHA-256 before packaging. The generated model file is ignored by Git. An Android build therefore needs network access the first time it builds this model.

Kokoro is downloaded to the app's private files directory, checksum-verified, and can be removed from Settings. It is not included in the APK.

## Playback priority

- **Offline neural first:** selected local model, then configured API providers, then Android system TTS.
- **API first:** configured API providers, then selected local model, then Android system TTS.
- **Offline only:** selected local model, then Android system TTS; no API request is made.
- **Android only:** Android system TTS is used directly.

The default is Offline neural first. If Kokoro is selected but not installed, the bundled Phonon model is used as the offline fallback. Non-English text falls through to the configured API or Android TTS because the bundled Phonon model is English-only. Android system TTS may use a network-backed voice unless the user has installed an offline voice package.

## Android compatibility and performance

MediaPipe neural TTS is enabled on Android API 26 and newer. SpeakCoach retains its existing minimum Android API level; older devices continue to use API TTS or Android system TTS. Phonon runs on CPU and has an approximately 120 MB peak runtime memory footprint in the upstream model card. Kokoro tries GPU when Auto is selected and falls back to CPU if GPU initialization fails. Current playback uses full-utterance synthesis; streaming playback can be added later to reduce first-audio latency for long passages. CPU performance and peak memory vary substantially by device; users can select CPU-only mode for Kokoro.

The model is copied from APK assets into app-private storage on first use. Kokoro is stored in app-private storage and does not require shared-storage permissions.

## Build and verification

Run npm ci, npm test, npm run build, then from android run ./gradlew testDebugUnitTest assembleDebug.

The Android Gradle build downloads and verifies the Phonon model during preBuild. For repeat builds, Gradle reuses the already verified file.

See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) for model and runtime licenses.
