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

## Kokoro 82M model (optional in-app download)

- File: `kokoro_int8_fp16.litertlm`
- Publisher: LiteRT Community; based on the Kokoro-82M model
- Model card: https://huggingface.co/litert-community/Kokoro-82M
- License: Apache License 2.0
- Pinned model revision: `bf1c2405642aa310bd210205c22d3ae1abc253fb`
- SHA-256: `e7b931ee5d4b7104012a838c9eee240d19ea69cb3ca269041a3274f83dbb7fa1`
- SpeakCoach verifies this checksum after download and before making the model available.

The Apache 2.0 license permits commercial use and redistribution subject to its conditions. Keep the applicable license and copyright notices with distributed builds. Review the upstream model cards and license files again before each public release; model revisions or packaging can change. This notice is informational and is not legal advice.


## PocketTTS 100M English model (optional in-app download)

- File: `pocket_tts_en_int8.litertlm`
- Original model and voice embeddings: Kyutai (PocketTTS / kyutai/tts-voices)
- LiteRT conversion: LiteRT Community
- Model card: https://huggingface.co/litert-community/pocket-tts
- License: Creative Commons Attribution 4.0 International (CC BY 4.0)
- Pinned model revision: `bca93d6756489f9403f94d66826cfa65f80023a1`
- Approximate download size: 156 MB
- Bundled English voices: `alba`, `marius`, `javert`, `jean`, `fantine`, `cosette`, `eponine`, and `azelma`
- The app downloads this model only when selected. The runtime validates that the file can be loaded and stores a SHA-256 digest after installation so later corruption can be detected. The source revision is pinned; unlike Phonon and Kokoro, no upstream SHA-256 was published in the model card.
- PocketTTS uses CPU inference; its speed varies by device and has not been validated on mid-range phones.

CC BY 4.0 requires appropriate credit, a link to the license, and an indication of changes where applicable. SpeakCoach's conversion and packaging are not a claim of endorsement by Kyutai.

## Models not included

Piper is not bundled or enabled in this implementation. Its runtime code and individual voice models have separate licensing considerations, so it requires a model-by-model review before inclusion.


The CC BY 4.0 attribution notice and license link are included at `public/licenses/CC-BY-4.0.txt` in the Android app. A copy of the Apache License 2.0 text is included at `LICENSES/Apache-2.0.txt` and in the Android app at `public/licenses/APACHE-2.0.txt`. Third-party notices are also packaged in the Android app at `public/licenses/THIRD_PARTY_NOTICES.txt`.
