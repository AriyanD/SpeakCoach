# Third-party notices: offline text-to-speech

SpeakCoach includes or can download the following third-party components for local speech synthesis.

## MediaPipe Tasks Audio

- Component: `com.google.mediapipe:tasks-audio:1.3.0`
- Copyright: Google / MediaPipe Authors
- License: Apache License 2.0
- Project: https://github.com/google-ai-edge/mediapipe
- License text: https://www.apache.org/licenses/LICENSE-2.0

## Phonon 31M English model (optional in-app download)

- File: `phonon_int8.litertlm`
- Publisher: Gradium / LiteRT Community
- Model card: https://huggingface.co/litert-community/phonon-31m-en
- License: Apache License 2.0
- Pinned model revision: `63a6170895a34600560f80dce4c70f7c90e32956`
- SHA-256: `b33a9a0d65acec36762db38a2bff6d899f4aab34b196bb56d89fab5665eabebe`
- The app downloads this model only when selected in Settings, verifies the pinned revision with SHA-256, and stores it in private app storage. It is not bundled in the APK.

## Supertonic 3 model (optional in-app download)

- Publisher: Supertone Inc. (https://huggingface.co/Supertone/supertonic-3), pinned revision `724fb5abbf5502583fb520898d45929e62f02c0b`
- License: BigScience OpenRAIL-M (use-based restrictions apply, including no impersonation without consent and disclosure of machine-generated audio)
- `text_encoder.onnx` and `vector_estimator.onnx` are unofficial int8 derivatives published by robbiemed (https://huggingface.co/robbiemed/supertonic-3-int8, revision `38303b5434210a3bbd1fa287ffce287e10a943b0`), also under OpenRAIL-M. SHA-256: `d32a22d345ecbc288b5fc121ad0aa27bd4708f9617b6c7372410836f6e02db71` and `9c6408bdf36ef1fa534a93baac7f828c0abb5b1b87b792153497603fcf0f5763`.
- `duration_predictor.onnx` SHA-256 `c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db`; `vocoder.onnx` SHA-256 `085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba`.
- The app downloads these files only when Supertonic is selected, verifies them, runs a short self-test and stores them in private app storage. Nothing is bundled in the APK.
- Runtime: ONNX Runtime for Android (MIT License), https://onnxruntime.ai

## PocketTTS 100M English model (optional in-app download)

- File: `pocket_tts_en_int8.litertlm`
- Original model and voice embeddings: Kyutai (PocketTTS / kyutai/tts-voices)
- LiteRT conversion: LiteRT Community
- Model card: https://huggingface.co/litert-community/pocket-tts
- License: Creative Commons Attribution 4.0 International (CC BY 4.0)
- Pinned model revision: `bca93d6756489f9403f94d66826cfa65f80023a1`
- Approximate download size: 156 MB
- Bundled English voices: `alba`, `marius`, `javert`, `jean`, `fantine`, `cosette`, `eponine`, and `azelma`
- The app downloads this model only when selected. The runtime validates that the file can be loaded and stores a SHA-256 digest after installation so later corruption can be detected. The source revision is pinned; unlike Phonon and Supertonic, no upstream SHA-256 was published in the model card.
- PocketTTS uses CPU inference; its speed varies by device and has not been validated on mid-range phones.

CC BY 4.0 requires appropriate credit, a link to the license, and an indication of changes where applicable. SpeakCoach's conversion and packaging are not a claim of endorsement by Kyutai.

## Models not included

Piper is not bundled or enabled in this implementation. Its runtime code and individual voice models have separate licensing considerations, so it requires a model-by-model review before inclusion.


The CC BY 4.0 attribution notice and license link are included at `public/licenses/CC-BY-4.0.txt` in the Android app. A copy of the Apache License 2.0 text is included at `LICENSES/Apache-2.0.txt` and in the Android app at `public/licenses/APACHE-2.0.txt`. Third-party notices are also packaged in the Android app at `public/licenses/THIRD_PARTY_NOTICES.txt`.
