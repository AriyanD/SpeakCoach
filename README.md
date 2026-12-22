<div align="center">

<img src="public/speakcoach-symbol.svg" alt="SpeakCoach logo" width="96" height="96">

# SpeakCoach – Free Android Shadowing & IELTS Speaking Practice

### Stop studying silently. Start speaking.

**33 languages · 9,900 offline sentences · No subscription**

[English](README.md) · [فارسی](README.fa.md)

[![Latest release](https://img.shields.io/github/v/release/AriyanD/SpeakCoach?label=release)](https://github.com/AriyanD/SpeakCoach/releases/latest) [![Build](https://github.com/AriyanD/SpeakCoach/actions/workflows/build-apk.yml/badge.svg)](https://github.com/AriyanD/SpeakCoach/actions/workflows/build-apk.yml) ![Platform](https://img.shields.io/badge/platform-Android-3DDC84) ![Capacitor](https://img.shields.io/badge/Capacitor-6-119EFF) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)

## [⬇️ Download for Android](https://github.com/AriyanD/SpeakCoach/releases/latest)

</div>

<div align="left" style="text-align: justify;">

SpeakCoach is a free Android app for **multilingual speaking practice, shadowing, pronunciation improvement and IELTS Speaking preparation**.

Practise in **33 languages** with **9,900 built-in offline sentences** (300 per language across Easy, Medium and Hard). Every sentence includes its own **sentence-specific pronunciation guidance**, highlighting the sounds, words, stress patterns or other details worth focusing on in that exact sentence—not just generic language-learning advice.

- **Shadowing Trainer** – listen to a sentence, repeat it, and get word-level feedback on your speech and timing against the model. The offline library covers all 33 supported languages; AI-generated sets are also available for fresh sentences or custom topics.
- **IELTS Speaking** – practise Full test, Part 1, Part 2 (with a preparation timer and notes) or Part 3 using the bundled starter tests or AI-generated question sets, then receive a practice-estimate evaluation.

There is **no SpeakCoach server and no subscription**. For online AI features, you connect your own providers (for example Google Gemini or Groq/Whisper), and the app communicates with them directly from your device. **SpeakCoach also includes a built-in offline text-to-speech engine:** after you download a compatible voice model, it can generate speech on your device without requiring a TTS API.

Shadowing practice supports **33 languages:** English, Spanish, French, Japanese, German, Korean, Italian, Chinese, Portuguese, Russian, Hindi, Arabic, Turkish, Dutch, Swedish, Indonesian, Vietnamese, Polish, Ukrainian, Greek, Romanian, Danish, Finnish, Czech, Hungarian, Croatian, Bulgarian, Slovak, Slovenian, Lithuanian, Latvian, Estonian and Persian.

</div>

<a id="support"></a>

<div align="center" dir="ltr">

### 💜 Support SpeakCoach

<sub dir="ltr">SpeakCoach is free and built in spare time. If it helps your practice and you would like to support further development:</sub>

<sub dir="ltr">⭐ Can't donate? You can still support SpeakCoach by starring this repository, sharing the app with someone learning a language, or reporting a bug. Every bit of support helps!</sub>

<table width="100%">
<tr>
<td width="33%" align="center" valign="top">

<b dir="ltr">USDT · TRC-20</b><br><sub dir="ltr">TRON network</sub><br>&nbsp;<br>
<img src="docs/QR/Tron.jpg" width="240" height="240" alt="TRON donation QR"><br>&nbsp;<br>
<sub><sub>TA1Sy5jxd1EM6tMiuAV186ginYpVCdE6TP</sub></sub>

</td>
<td width="33%" align="center" valign="top">

<b dir="ltr">BNB · BEP-20</b><br><sub dir="ltr">BNB Smart Chain</sub><br>&nbsp;<br>
<img src="docs/QR/BNB.jpg" width="240" height="240" alt="BNB Smart Chain donation QR"><br>&nbsp;<br>
<sub><sub>0x8417CBbeafDB90Cd92105DEA44eEEb2434901b39</sub></sub>

</td>
<td width="33%" align="center" valign="top">

<b dir="ltr">Rial · CoffeeBede</b><br><sub dir="ltr">Donate in rials</sub><br>&nbsp;<br>
<a href="https://www.coffeebede.com/ariyand"><img src="docs/QR/coffeebede.png" width="240" height="240" alt="CoffeeBede donation QR"></a><br>&nbsp;<br>
<a href="https://www.coffeebede.com/ariyand"><b dir="ltr">☕ Buy me a coffee</b></a><br><sub><sub><a href="https://www.coffeebede.com/ariyand"></a></sub></sub>

</td>
</tr>
</table>

<sub dir="ltr">⚠️ Always choose the matching network in your wallet; a transfer on the wrong network can be lost.</sub>

</div>

## App preview

<table dir="ltr">
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-02-shadowing-exercise-to-translate.png" width="190" alt="Translate before practising"><br><sub dir="ltr"><b>Translate before practising</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-04-shadowing-exercise-result.png" width="190" alt="Shadowing exercise feedback"><br><sub dir="ltr"><b>Shadowing exercise feedback</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-05-ielts-question-sets.png" width="190" alt="IELTS question sets"><br><sub dir="ltr"><b>IELTS question sets</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-08a-ielts-result-summary-criteria.png" width="190" alt="Result summary and assessment criteria"><br><sub dir="ltr"><b>Result summary and assessment criteria</b></sub></td>
</tr>
</table>

</div>

> Screenshots were captured from the real app UI (version 1.3.0) running in a 390 × 844 phone-size browser viewport, with **clearly fictional sample data**: the bundled starter question sets, one sample IELTS result, and placeholder API keys that exist only to show the “Ready” and “Connected” states. The Shadowing score was produced with simulated speech-recognition output and no speech provider connected (Basic offline scoring). No real provider or account is shown, and no provider was contacted.

## Features

<p align="center">
  <img src="docs/screenshots/light-0-shadowing.jpg" alt="SpeakCoach Shadowing practice screen" width="720">
</p>

### Shadowing
- Built-in multilingual library of **9,900 offline sentences** across **33 languages**, organised by **language**, **topic** and **difficulty** (Easy / Medium / Hard). Every sentence includes tailored focus notes that point out the pronunciation details to practise in that sentence.
- **AI-generated sentence sets** (20 sentences) on demand, optionally on a topic you choose, with a **history** you can step back through.
- A dedicated **IELTS sentence practice mode** with five offline English-only starter sets (20 sentences each), plus AI-generated 20-sentence sets and its own history. It does not mix in the multilingual offline starter library.
- Optional **automatic next-sentence playback** keeps a practice session moving hands-free.
- Playback with **speed control** (normal and 0.72×), word-by-word alignment and timing, and replay of your own recording where available. Word replay indicates when a word is loading and when it is playing.
- **Built-in offline Voice Generator:** choose and download an on-device neural voice model in Settings, then preview the selected voice. The built-in engines provide good English speech, so a separate TTS API is generally unnecessary for English practice. Phonon and PocketTTS are English-only; Supertonic 3 supports 31 languages (not Persian or Chinese) with an int8 CPU build of about 190 MB.
- A **compact score strip** right under the Record button: overall score, colour-coded word chips (tap a word to hear it) and details below.
- Approximate scores for pronunciation, fluency, pace and completeness, with weak words highlighted for a quick retry.
- **Translation and grammar help:** translate a sentence or selected words, or translate a generated set in one batch. Choose the translation language and whether grammar explanations appear in the practice language or translation language; ask follow-up questions in the built-in tutor chat.
- **Fast replays:** AI voice audio for the active set is saved on your phone, so sentences you already heard play again instantly, even after restarting the app. Upcoming sentences are fetched in the background in groups of four as you progress (can be switched off in Settings to save quota).

<p align="center">
  <img src="docs/screenshots/light-0-IELTS.jpg" alt="SpeakCoach IELTS Speaking screen" width="720">
</p>

### IELTS Speaking
- Modes: **Full test, Part 1, Part 2, Part 3**.
- **Five complete offline starter tests** are bundled and ready on first launch, so you can start practising before connecting any AI.
- **AI-generated question sets** (optional topic or random topic), five per generation. Every generation is saved: step back and forth through up to **15 saved generations** with the previous/next arrows, and see which of Part 1, 2 and 3 you have already completed for each set.
- Part 2 **preparation countdown and notes**.
- A redesigned **result screen**: overall practice-band gauge, per-criterion bars with comments and a suggested next focus, with clear recovery paths (Re-evaluate, Back to history, Return to menu).
- **History and trends**, per-criterion feedback, corrections, vocabulary upgrades, and **re-evaluation** with Automatic, API 1 only or API 2 only. A failed re-evaluation shows its reason on the spot and never overwrites a score you already have.
- Interrupted sessions keep your answers so you can retry evaluation later.

<p align="center">
  <img src="docs/screenshots/light-0-IELTS-Result.jpg" alt="SpeakCoach IELTS evaluation result screen" width="720">
</p>

### Flexible AI, with fallbacks
Six independent provider slots, each with its own configuration and **API 1 → API 2 fallback**; an offline tier is available where supported:

| Slot | What it does | Basic fallback |
|---|---|---|
| Voice / TTS | Reads model sentences and examiner prompts | Built-in neural voice models; Android Text-to-Speech if unavailable |
| Pronunciation / Shadowing | Transcribes and aligns your shadowing attempt | Android speech recognition + approximate alignment |
| IELTS Speech-to-Text | Transcribes IELTS answers | Android speech recognition |
| IELTS Evaluator | Fluency, Lexical Resource, Grammar feedback | None – answers are saved for retry |
| Question & Sentence Generator | Creates IELTS sets and shadowing sentences | Previously generated sets stay available |
| Translation & Grammar | Translates sentences, selected words and generated sets; explains grammar and supports follow-up tutor chat | No offline translation or AI explanation; configure an online provider |

### Built-in text-to-speech — generate speech without an API

**SpeakCoach can turn written sentences and examiner prompts into spoken audio using its own downloadable neural voice models. You do not have to connect a TTS API to use this feature.** Once a compatible model is downloaded, speech is synthesized on the phone itself; generation does not send the text to an online TTS provider.

- Open **Settings → Built-in Voice Generator**, choose a model and download it. The available models are **Phonon (about 84 MiB, English US)**, **Supertonic 3 (about 190 MB, 31 languages)** and **PocketTTS (about 156 MB, English US)**.
- The default **Built-in Voice Generator first** priority uses the downloaded local model first, then configured API providers, then Android system TTS. You can choose **Built-in Voice Generator → Android (no API)** to keep speech generation off online APIs, or **API → Built-in Voice Generator → Android** if you prefer online voices first.
- For a language supported by the selected installed model, the built-in generator works without an API key and can synthesize speech offline. Phonon and PocketTTS support English (US); Supertonic 3 supports 31 languages, including English, German, French, Spanish, Italian, Portuguese, Dutch, Swedish, Russian, Turkish, Arabic, Korean and Japanese, but not Persian or Chinese.
- If the model is not downloaded, the device is unsupported, or the requested language is not supported by that model, SpeakCoach follows the selected priority and may use an API or Android system TTS. Android system voices may themselves require a network connection unless an offline voice is installed.
- Model downloads are optional and are not bundled in the APK. Download size, available storage, first-run model loading and phone performance affect the experience; Supertonic 3 runs on the CPU with int8 weights and is designed for ordinary phones.

API 2 is an **opt-in backup account** per slot. A connection test is tied to the exact provider, endpoint, model/voice and key, and stays valid for 30 days; when an API needs a re-test, is cooling down after a rate limit, or the app falls back to the offline tier, SpeakCoach tells you why instead of failing silently. **Settings → Test all APIs** re-tests every configured account in one go and saves a slot only when all its configured online accounts pass.

Supported provider types include OpenAI-compatible endpoints, custom OpenAI-compatible gateways, Azure, ElevenLabs, Google Gemini, Whisper-style transcription (for example Groq) and Android's built-in speech services.

### Built for real phones
- **Guided first launch** in **English or فارسی** with an 8-page setup guide (where to get API keys, which slot does what, a ready-to-paste prompt for asking a chatbot for help).
- **Light / Dark / System** theme.
- **API health indicators:** a small lamp on each Shadowing and IELTS card shows whether the APIs it needs are connected (green), partly connected (amber) or not connected (red); tap it to see which API needs attention.
- **Quick Setup** in Settings pre-fills API 1 and API 2 for compatible slots with Google Gemini and Groq (IELTS Evaluator uses Groq first); you still add your own keys and run the tests.
- **Manual backup & restore** of AI settings (with keys, treat as a password file) or test data (without keys).
- **In-app updates** from GitHub Releases, verified with SHA-256 before install.
- Redesigned Settings and a redacted **System Diagnostics** page for troubleshooting without leaking keys.

### Privacy and security
- No analytics backend and no SpeakCoach-operated server; requests go straight to the providers you configure.
- API keys are stored with **Android Keystore (AES-GCM)** and are never silently downgraded to plaintext.
- Android automatic cloud backup is disabled; use the manual backup instead.
- **Updates are user-initiated:** the app checks for updates only when you tap the check button in Settings. Downloading and installing are separate actions; before installation, the APK's SHA-256 digest is checked and Android's own package installer asks for confirmation. SpeakCoach does not silently reinstall itself or launch at device boot.
- Microphone and TTS are released when the app goes to the background.
- Saved AI voice audio is a device-local cache for up to three sentence sets, including the active set (budgeted at roughly 30 MB per set); when another set is cached, the oldest inactive set is evicted. The cache is never included in backups, and your own microphone recordings are never stored in it.

## Honest limitations

SpeakCoach is a practice tool, not an exam:

- **AI bands are practice estimates, not official IELTS scores.**
- **Pronunciation is not given an IELTS band.** Speech-recognition confidence is not a valid pronunciation measure, so the app marks it "Not assessed".
- **Shadowing scores are approximate** (word matching, alignment, timing); there is no phoneme-level assessment.
- **Only five bundled IELTS starter tests.** Generating new question sets and evaluating answers need an online AI provider; sets you generated earlier stay available offline.
- **Offline neural text-to-speech requires a downloaded compatible model.** Phonon and PocketTTS are English-US only; Supertonic 3 supports 31 languages (not Persian or Chinese). Without a matching installed model, the selected priority may fall back to an online API or Android system voice.
- Online AI features use **your** provider accounts and quota. A successful connection test does not certify a provider's accuracy.

## Install

1. Open the [**Releases**](https://github.com/AriyanD/SpeakCoach/releases/latest) page and download `SpeakCoach-vX.Y.Z.apk`.
2. Allow installation from your browser/file manager when Android asks, then open the APK.
3. Launch SpeakCoach, choose your language and follow the setup guide.

**Important:** For normal installation and updates, use the stable-signed APK attached to a GitHub Release. Debug APKs from Actions are test builds and may use a different signing key, so they may not update an existing installation.


Requires Android 6.0 (API 23) or newer. Android 5.1 (API 22) and older are not supported. See [docs/DEVICE_TEST_CHECKLIST.md](docs/DEVICE_TEST_CHECKLIST.md) for the manual device test list.

## Quick start

1. **You can use built-in text-to-speech without an API.** In Settings → Built-in Voice Generator, download a compatible voice model and keep the default Built-in Voice Generator first priority (or select Offline only). API keys are still needed for online AI features such as question/sentence generation, IELTS evaluation and translation. If you want online TTS or STT providers too, configure them in their own slots; options include [Google AI Studio](https://aistudio.google.com/app/apikey) and [Groq](https://console.groq.com/keys).
2. In **Settings**, configure each of the **six slots separately**: choose its provider, enter its API key (and Base URL/model when required), tap **Test**, then **Save**. The six slots are Voice/TTS, Shadowing analysis, IELTS Speech-to-Text, IELTS Evaluator, Question & Sentence Generator, and **Shadowing Translator**. The translator has its own independent API configuration; set it up too if you want sentence/word translation. You can enable API 2 as a fallback inside each slot. After restoring a backup, or when a test is older than 30 days, use **Settings → Test all APIs** to re-check everything at once. **Quick Setup** can pre-fill API 1 and API 2 for you.
3. **Shadowing:** choose a language, topic and level, or switch to the English-only IELTS sentence mode. Listen, use Translate / Explain Grammar when needed, then record yourself. Enable automatic next-sentence playback if you prefer hands-free practice.
4. **IELTS Speaking:** start one of the five bundled starter tests right away, or tap *Get new question sets* for fresh AI-generated ones. Choose a test mode, practise, then review the result screen and *Test History*.

## Build from source

Requirements: Node.js 22+ and npm (JDK 21 and the Android SDK for APKs).

```bash
npm ci
npm test            # Vitest suite
npm run dev         # browser dev server (see MOBILE_PREVIEW.md)
npm run build       # type-check + production web build

npm run cap:sync    # build and sync to Android
cd android && ./gradlew assembleDebug
```

After merging the versioned changes to `main`, push a `vX.Y.Z` tag. GitHub Actions validates the version, runs tests, builds and signs `SpeakCoach-vX.Y.Z.apk`, and creates a draft release with the APK attached. The release stays unpublished until you click **Publish release**. Signing secrets, version syncing, in-app update rules, backup semantics and dependency notes are documented in [docs/TECHNICAL_NOTES.md](docs/TECHNICAL_NOTES.md).

## Tech stack

TypeScript · vanilla DOM UI · Vite · Capacitor 6 (Android) · Vitest · GitHub Actions. Design decisions are recorded in [DECISIONS.md](DECISIONS.md).

## Documentation

- [Technical notes: release, signing, updates, backups](docs/TECHNICAL_NOTES.md)
- [Device test checklist](docs/DEVICE_TEST_CHECKLIST.md)
- [Architecture decisions](DECISIONS.md)
- [Changelog and upcoming release notes](CHANGELOG.md)
- [Mobile preview in the browser](MOBILE_PREVIEW.md)

## Screenshot gallery

Dark-theme screenshots are shown by default. Expand the section below to view the light-theme versions.

### Shadowing

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-02-shadowing-exercise-to-translate.png" width="200" alt="Translate before practising"><br><sub dir="ltr"><b>Translate before practising</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-03-shadowing-translation-grammar-chat.png" width="200" alt="Translation, grammar help and tutor chat"><br><sub dir="ltr"><b>Translation, grammar help and tutor chat</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-04-shadowing-exercise-result.png" width="200" alt="Shadowing exercise feedback"><br><sub dir="ltr"><b>Shadowing exercise feedback</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-10-sentence-set-settings.png" width="200" alt="Sentence-set options"><br><sub dir="ltr"><b>Sentence-set options</b></sub></td>
</tr>
</table>

</div>

### IELTS Speaking session

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-05-ielts-question-sets.png" width="200" alt="IELTS question sets"><br><sub dir="ltr"><b>IELTS question sets</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-06-ielts-examiner-speaking.png" width="200" alt="Examiner speaking screen"><br><sub dir="ltr"><b>Examiner speaking screen</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-07-ielts-candidate-speaking.png" width="200" alt="Candidate speaking screen"><br><sub dir="ltr"><b>Candidate speaking screen</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/dark-09-ielts-corrections-vocabulary.png" width="200" alt="Corrections and vocabulary improvements"><br><sub dir="ltr"><b>Corrections and vocabulary improvements</b></sub></td>
</tr>
</table>

</div>

### IELTS result

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/dark-08a-ielts-result-summary-criteria.png" width="200" alt="Result summary and assessment criteria"><br><sub dir="ltr"><b>Result summary and assessment criteria</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/dark-08b-ielts-result-focus-progress.png" width="200" alt="Next focus and progress"><br><sub dir="ltr"><b>Next focus and progress</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/dark-08c-ielts-result-corrections.png" width="200" alt="Answer corrections"><br><sub dir="ltr"><b>Answer corrections</b></sub></td>
</tr>
</table>

</div>

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/dark-08d-ielts-result-vocab-statistics.png" width="200" alt="Vocabulary statistics"><br><sub dir="ltr"><b>Vocabulary statistics</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/dark-08e-ielts-result-model-answers.png" width="200" alt="Model answers"><br><sub dir="ltr"><b>Model answers</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/dark-08f-ielts-result-answer-transcripts.png" width="200" alt="Answer transcripts"><br><sub dir="ltr"><b>Answer transcripts</b></sub></td>
</tr>
</table>

</div>

<details>
<summary>Show light theme screenshots</summary>

### Shadowing

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-02-shadowing-exercise-to-translate.png" width="200" alt="Translate before practising"><br><sub dir="ltr"><b>Translate before practising</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-03-shadowing-translation-grammar-chat.png" width="200" alt="Translation, grammar help and tutor chat"><br><sub dir="ltr"><b>Translation, grammar help and tutor chat</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-04-shadowing-exercise-result.png" width="200" alt="Shadowing exercise feedback"><br><sub dir="ltr"><b>Shadowing exercise feedback</b></sub></td>
</tr>
</table>

</div>

### IELTS Speaking session

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/white-05-ielts-question-sets.png" width="200" alt="IELTS question sets"><br><sub dir="ltr"><b>IELTS question sets</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/white-06-ielts-examiner-speaking.png" width="200" alt="Examiner speaking screen"><br><sub dir="ltr"><b>Examiner speaking screen</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/white-07-ielts-candidate-speaking.png" width="200" alt="Candidate speaking screen"><br><sub dir="ltr"><b>Candidate speaking screen</b></sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/white-09-ielts-corrections-vocabulary.png" width="200" alt="Corrections and vocabulary improvements"><br><sub dir="ltr"><b>Corrections and vocabulary improvements</b></sub></td>
</tr>
</table>

</div>

### IELTS result

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-08a-ielts-result-summary-criteria.png" width="200" alt="Result summary and assessment criteria"><br><sub dir="ltr"><b>Result summary and assessment criteria</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-08b-ielts-result-focus-progress.png" width="200" alt="Next focus and progress"><br><sub dir="ltr"><b>Next focus and progress</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-08c-ielts-result-corrections.png" width="200" alt="Answer corrections"><br><sub dir="ltr"><b>Answer corrections</b></sub></td>
</tr>
</table>

</div>

<div align="center">

<table dir="ltr">
<tr>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-08d-ielts-result-vocab-statistics.png" width="200" alt="Vocabulary statistics"><br><sub dir="ltr"><b>Vocabulary statistics</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-08e-ielts-result-model-answers.png" width="200" alt="Model answers"><br><sub dir="ltr"><b>Model answers</b></sub></td>
<td align="center" valign="top" width="33%"><img src="docs/screenshots/white-08f-ielts-result-answer-transcripts.png" width="200" alt="Answer transcripts"><br><sub dir="ltr"><b>Answer transcripts</b></sub></td>
</tr>
</table>

</div>

</details>

## 💜 Keep SpeakCoach free and growing

SpeakCoach is built in spare time, with no subscription. If it has helped you practise, you can support further development in whichever way suits you. **Any amount is appreciated.**

<table dir="ltr" width="100%">
<tr>
<td width="33%" align="center" valign="top">

**USDT · TRC-20**<br>
<sub>TRON network</sub>

<img src="docs/QR/Tron.jpg" width="220" height="220" alt="USDT · TRC-20 donation QR">

```
TA1Sy5jxd1EM6tMiuAV186ginYpVCdE6TP
```

</td>
<td width="33%" align="center" valign="top">

**BNB · BEP-20**<br>
<sub>BNB Smart Chain</sub>

<img src="docs/QR/BNB.jpg" width="220" height="220" alt="BNB · BEP-20 donation QR">

```
0x8417CBbeafDB90Cd92105DEA44eEEb2434901b39
```

</td>
<td width="33%" align="center" valign="top">

**Rial · CoffeeBede**<br>
<sub>Scan or tap the code</sub>

<a href="https://www.coffeebede.com/ariyand"><img src="docs/QR/coffeebede.png" width="220" height="220" alt="Rial · CoffeeBede donation QR"></a>

```
https://www.coffeebede.com/ariyand
```

</td>
</tr>
</table>

> ⚠️ For crypto, choose the matching network in your wallet; a transfer on the wrong network can be lost.

**Can’t donate?** ⭐ Star the repository, send the app to a friend who is learning a language, or [report a bug](https://github.com/AriyanD/SpeakCoach/issues). All of these help.

## License

No license file has been added to this repository yet. Until one is added, all rights are reserved by the author.

## FAQ

**Is it really free?** Yes, there is no subscription. Online AI features use your own provider account, so that provider’s limits and pricing apply.

**Does it work offline?** The sentence library and starter tests are built in, and neural voices work offline after you download a supported model. AI generation, IELTS evaluation and translation need an online provider.

**Are the IELTS bands official?** No. They are practice estimates.

**Is there an iPhone version?** No, SpeakCoach is for Android.

<details>
<summary><b>Which languages are supported?</b></summary>

English, Spanish, French, Japanese, German, Korean, Italian, Chinese, Portuguese, Russian, Hindi, Arabic, Turkish, Dutch, Swedish, Indonesian, Vietnamese, Polish, Ukrainian, Greek, Romanian, Danish, Finnish, Czech, Hungarian, Croatian, Bulgarian, Slovak, Slovenian, Lithuanian, Latvian, Estonian and Persian.

</details>
<div align="center" dir="ltr">

### 💜 Support SpeakCoach

<sub dir="ltr">SpeakCoach is free and built in spare time. If it helps your practice and you would like to support further development:</sub>

<sub dir="ltr">⭐ Can't donate? You can still support SpeakCoach by starring this repository, sharing the app with someone learning a language, or reporting a bug. Every bit of support helps!</sub>

<table width="100%">
<tr>
<td width="33%" align="center" valign="top">

<b dir="ltr">USDT · TRC-20</b><br><sub dir="ltr">TRON network</sub><br>&nbsp;<br>
<img src="docs/QR/Tron.jpg" width="240" height="240" alt="TRON donation QR"><br>&nbsp;<br>
<sub><sub>TA1Sy5jxd1EM6tMiuAV186ginYpVCdE6TP</sub></sub>

</td>
<td width="33%" align="center" valign="top">

<b dir="ltr">BNB · BEP-20</b><br><sub dir="ltr">BNB Smart Chain</sub><br>&nbsp;<br>
<img src="docs/QR/BNB.jpg" width="240" height="240" alt="BNB Smart Chain donation QR"><br>&nbsp;<br>
<sub><sub>0x8417CBbeafDB90Cd92105DEA44eEEb2434901b39</sub></sub>

</td>
<td width="33%" align="center" valign="top">

<b dir="ltr">Rial · CoffeeBede</b><br><sub dir="ltr">Donate in rials</sub><br>&nbsp;<br>
<a href="https://www.coffeebede.com/ariyand"><img src="docs/QR/coffeebede.png" width="240" height="240" alt="CoffeeBede donation QR"></a><br>&nbsp;<br>
<a href="https://www.coffeebede.com/ariyand"><b dir="ltr">☕ Buy me a coffee</b></a><br><sub><sub><a href="https://www.coffeebede.com/ariyand"></a></sub></sub>

</td>
</tr>
</table>

<sub dir="ltr">⚠️ Always choose the matching network in your wallet; a transfer on the wrong network can be lost.</sub>

</div>

## License

No license file has been added to this repository yet. Until one is added, all rights are reserved by the author.

## FAQ

**Is it really free?** Yes, there is no subscription. Online AI features use your own provider account, so that provider’s limits and pricing apply.

**Does it work offline?** The sentence library and starter tests are built in, and neural voices work offline after you download a supported model. AI generation, IELTS evaluation and translation need an online provider.

**Are the IELTS bands official?** No. They are practice estimates.

**Is there an iPhone version?** No, SpeakCoach is for Android.

<details>
<summary><b>Which languages are supported?</b></summary>

English, Spanish, French, Japanese, German, Korean, Italian, Chinese, Portuguese, Russian, Hindi, Arabic, Turkish, Dutch, Swedish, Indonesian, Vietnamese, Polish, Ukrainian, Greek, Romanian, Danish, Finnish, Czech, Hungarian, Croatian, Bulgarian, Slovak, Slovenian, Lithuanian, Latvian, Estonian and Persian.

</details>
