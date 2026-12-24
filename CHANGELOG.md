## 1.5.1 — 2026-12-25

### Fixed
- Fixed Android backup export crashes with large backups by staging the JSON in the app cache before opening the document picker, then streaming it to the selected destination in chunks.
- Removed the staged backup file after save, cancellation or failure so temporary copies of potentially sensitive backup data are not retained.

## 1.5.0 — 2026-12-25

### Added
- IELTS Speaking sessions now retain recorded candidate-answer audio and examiner-question audio for the five most recent saved tests on the device.
- Added a full-session WAV export that combines the available recorded answers with the corresponding question audio, ready to save or share for external feedback.
- Added clearer guidance on using an external chatbot to review copied answers or an exported audio recording when an IELTS evaluation API is unavailable.
- Added storage-capacity notices for IELTS question batches and Shadowing sentence sets, explaining when the oldest generated content will be replaced.

### Improved
- Added one-handed Shadowing controls with quick Play, Record and Next actions, plus clearer physical left/right control placement in RTL layouts.
- Refined Shadowing and Settings spacing, mobile controls, and Persian translations.
- Improved IELTS audio retention cleanup when test history entries are deleted or replaced.

### Compatibility
- Requires Android 6.0 (API 23) or newer. Android 5.1 (API 22) and older are not supported.

## 1.4.6 — 2026-12-14

### Fixed
- Shadowing generation preserves the original provider failure instead of hiding it behind a cooldown error.
- HTTP 429 and 503 responses are retried once; ambiguous network failures and server errors are not replayed.
- Invalid, empty, blocked and truncated model responses are reported as content errors without cooling down a healthy API key.
- Standard Shadowing generation uses supported low-reasoning controls, truncation retry and a 120-second timeout.
- Style-only opening and pronunciation-focus mismatches can be backfilled while hard validity and duplicate checks remain enforced.
- The response parser accepts bare arrays and common wrapper keys.

## 1.4.5 — 2026-12-08

### Added
- Added offline Shadowing sentence banks for 18 additional languages, each with 300 approved starter sentences across Easy, Medium and Hard. All 33 supported Shadowing languages now include 300 offline starter sentences each (9,900 total).
- Added sentence-by-sentence pronunciation guidance to all 32 non-English offline language banks, with 300 sentence-specific focus notes per language.

### Compatibility
- Requires Android 6.0 (API 23) or newer. Android 5.1 (API 22) and older are not supported.


## 1.4.4 — 2026-12-07

### Added
- Added offline Shadowing sentence banks for 14 additional languages, with 300 approved starter sentences per language (Easy, Medium and Hard; five sets of 20 sentences per level). Together with the existing English bank, 15 languages now have about 4,500 offline starter sentences.
- Expanded the Shadowing language picker to 33 languages. The first 12 follow the 2026 Instituto Cervantes / Duolingo learner-registration ranking; 18 additional languages start with an empty history and generate their first sentence set through an online API.
- Added five offline English-only IELTS Shadowing starter sets (100 sentences total), while preserving previously generated IELTS sets, translations and the active position during migration.
- Added a native Supertonic crash guard that detects interrupted native model operations and prevents automatic retries from repeatedly crashing the app. Manual voice preview remains available as an explicit recovery attempt.

### Improved
- Replaced the Kokoro 82M offline voice model with Supertonic 3 (ONNX Runtime, int8 CPU build, about 190 MB download). It covers 31 languages with ten voices (F1–F5, M1–M5); the model is downloaded on demand and is not packaged in the APK.
- Existing Kokoro settings and backups migrate to Supertonic (voice F1); a leftover Kokoro file is deleted to free about 295 MB.
- Existing Shadowing histories are upgraded to the new starter sets without discarding AI-generated sets, saved translations or the learner's current position. Built-in starter sets are retained when new AI sets are added.

### Known gaps
- Supertonic 3 has no Persian or Chinese voice. Those languages use the configured API or Android system voice when available.

## 1.4.3 — 2026-12-06

### Improved
- Expanded the onboarding guide to eight pages and moved the built-in Voice Generator instructions into a dedicated page 7, with chatbot help now on page 8.
- Updated the English and Persian README files to explain offline voice-model selection, download and language/device trade-offs.

## 1.4.2 — 2026-12-05

### Added
- Five bundled IELTS starter tests can now be started and practised fully offline, without configuring an AI provider.

### Improved
- Added a compact, tappable API-health indicator to the active IELTS session header, with clear healthy, partial and disconnected states and access to the existing API details.
- Tightened the IELTS question-set generator layout, removing unused vertical space and keeping the topic input and random-topic action together.
- Refined IELTS and Shadowing mobile layouts and interaction details.

### Fixed
- Corrected the session-engine guard that prevented bundled offline IELTS starter plans from starting while keeping unsupported legacy plans blocked.
- Added regression coverage for offline starter sessions, session API-health display and generator layout.

## 1.4.1 — 2026-12-02

### Improved
- Refined app-wide glass button styling and interaction feedback, with improved mobile layout consistency and Shadowing control spacing.

### Fixed
- Strengthened CSS integrity and UI layout regression coverage for the updated button and Shadowing styles.

## 1.4.0 — 2026-12-01

### Improved
- Added a consistent glass treatment and temporary click feedback to app-wide button controls, while preserving semantic button fills and toggle states.
- Lightweight generation now uses model-specific, opt-in reasoning controls, avoids restrictive fixed output-token caps, detects truncated responses, and logs privacy-safe timing and token-usage metadata without logging prompts or response bodies.
- Lightweight Shadowing generation now runs two indexed chunks in parallel; IELTS Shadowing uses intact Part 1+2 and Part 3 chunks and validates the merged 20-answer set before saving.
- Lightweight IELTS question-library generation now starts up to five concurrent workers and steps down to two and then one under provider pressure, while preserving strict validation and per-set saves.
- Refined generation-button attention states and Persian interface coverage; removed redundant settings and update notices.

### Fixed
- Corrected the Persian RTL placement styling of the Shadowing grammar-language toggle, keeping its outer rounded edge and active-state divider aligned with its RTL position without mirroring its bilingual icon.

### Compatibility
- The standard generation path retains its prior prompts, request-body fields, concurrency limits, request counts, and validation behavior.

## 1.3.0 — 2026-11-30

### Added
- Redesigned the Settings and Diagnostics experience with a consistent Stitch-based visual system, clearer provider configuration, and more visible API health indicators.
- Added persistent IELTS question-generation history with navigation between saved generations, per-part completion status, and safer backup migration.
- Added a redesigned IELTS result screen with clearer evaluation summaries and recovery paths.

### Improved
- Refined Shadowing and IELTS layouts, navigation, generation progress, and mobile spacing while preserving existing session and answer data.
- Improved Settings import guidance, API test visibility, and post-import navigation.
- Updated Shadowing playback controls for stronger contrast in light and dark themes.

### Fixed
- Corrected Settings section heading alignment in RTL layouts.
- Fixed IELTS generation restoration, partial-generation handling, legacy backup grouping, and several UI state regressions.
- Improved consistency of API health indicators and generation navigation across screens.

# Changelog

## 1.2.2 — 2026-11-28

### Improved
- IELTS question-set generation now runs up to two sets concurrently, preserves strict variety checks, retries only affected sets, and shows live generation progress.


## 1.2.1 — 2026-11-28

### Improved
- IELTS question generation now checks the full stored question/title history with separate recent and older similarity thresholds, and produces more useful Avoid keywords.
- Shadowing sentence validation now follows each difficulty level's length band, maps model responses to explicit prompt rows, and uses faster full-token similarity with tiered history.
- IELTS cue-card subjects cover a broader range of everyday topics with less emphasis on repair, community and volunteer themes.

### Fixed
- Shadowing prompt variants now rotate by persisted IDs across reloads; generation-variety backups include selection decks.
- IELTS weighted seed ordering now scores each seed once before sorting.

### Security

- IELTS technical diagnostics now omit raw LLM evaluation responses and provider error bodies. Existing stored LLM evaluation diagnostic entries are redacted when read.

### Compatibility
- AI provider settings changed in this release. Export an API-key backup before updating; after updating, review and re-enter provider settings if needed, then test each configured API account.


## 1.2.0 — 2026-11-27

### Added
- Shadowing can automatically play the next sentence and translate newly generated AI sentence sets into a selected language.
- Grammar explanations can be read in either the practice language or the selected translation language, with a compact scrollable explanation and follow-up tutor chat.
- English-only IELTS answer-sentence practice generates its own 20-sentence sets without using offline starter sentences.
- The Translation slot can generate a validated one-request translation batch for a saved Shadowing set.

### Improved
- Shadowing history navigation stays usable at the newest set, announces set changes, and highlights the current set.
- Word replay now shows which word is loading and playing.
- Shadowing translation preferences and IELTS difficulty survive backup/restore; existing saved histories are upgraded without discarding earlier sets.
- Shadowing remembers the selected difficulty and translation target language across app restarts.
- Shadowing end-of-set notices use an informational style, and empty-attempt messages no longer imply that a score of zero was calculated.

### Fixed
- Runtime speech and AI requests now follow the saved API 1 → API 2 order; provider family no longer silently changes the user's priority.
- Speech transcription avoids spending API quota on recordings that contain only near-digital silence.
- IELTS cancellation during preparation now correctly explains that no answers have been recorded yet.
- Fixed Translation & Grammar card styles being scoped to the wrong parent, replaced duplicate grammar/chat rules with a single card-scoped theme-aware block, and added independently managed scroll rails to both explanation and follow-up messages.
- Aligned the Translate and Explain Grammar actions with the sentence field and unified their accent colour while preserving the language toggle.

## 1.1.4 — 2026-11-24

### Fixed
- Fixed Groq OpenAI-compatible TTS connection tests to use the WAV response format required by Orpheus, matching playback behavior.

## 1.1.0 — 2026-11-21

### Added
- API 2 is now an explicit opt-in backup account with matching provider, endpoint, model, key, and test controls.
- API 2 configuration stays hidden until enabled; enabling an empty slot chooses a suitable online provider when available.
- A Settings option to disable background Shadowing TTS prefetch and avoid spending provider quota on sentences the learner may not reach.
- A Diagnostics action to clear the latest saved Shadowing recognizer transcript, alternatives, timing and score details.
- IELTS history deletion now clears the corresponding saved evaluation telemetry; deleting all history also clears local IELTS session logs.

### Improved
- Shadowing Trainer keeps Sentence set, practice, recording results, and score details together in a clearer layout.
- Recorded result words can be replayed directly.
- The bulk API test action and key-copy controls have clearer, more consistent layouts.
- Settings → Backup & Restore now has **Test all APIs**: it tests every configured account sequentially (cancellable) and saves a slot's verification only when all its configured online accounts pass.
- AI voice audio for the active Shadowing sentence set is saved on the device (excluded from backups) so replays are instant, even after restarting the app; it is replaced when you switch sets.
- Shadowing prefetch now follows your position in the set (groups of four at sentences #2, #6, #10, …) and no longer skips sentences when the first Play happens at the same time.
- IELTS re-evaluation failures are shown next to the button with a specific reason and no longer replace a previously valid score.
- Connection tests are bound to the provider, endpoint, model/voice and key and expire after 30 days; speech-to-text uses the same verification and cooldown rules as voice.
- The Record button uses its own recording colour; Shadowing shows the score strip directly under it.
- Settings layouts are more robust on narrow screens and in right-to-left layouts.
- Shadowing prefetch discards queued work when the active language or sentence set changes.
- TTS cache account separation uses a truncated SHA-256 fingerprint; if Web Crypto is unavailable, synthesis continues without caching.
- TTS audio storage now uses one shared cache-writing helper.
- Custom provider API-key input is cleared after all compatible tested slots have been applied successfully.
- The in-app updater checks the native Android SDK level before checking or installing an update.
- Voice previews remain memory-only and do not create persistent cache entries.
- The device checklist covers the updated Shadowing flow, telemetry clearing, prefetch preference and Android compatibility.

### Compatibility
- Android 6.0 (API 23) or newer is required. Android 5.1 (API 22) and older are unsupported.

### Documentation
- README and technical notes describe multilingual Shadowing and the bilingual English/Persian interface accurately.
- Release/version history wording distinguishes the initial 1.0.0 release from later 1.0.x releases.
