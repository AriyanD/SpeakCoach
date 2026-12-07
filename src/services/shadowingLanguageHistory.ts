import { Preferences } from '@capacitor/preferences';
import {
  loadShadowingSetHistory,
  makeSeedHistory,
  type ShadowingSetHistory
} from './shadowingSetHistory';
import {
  DEFAULT_SHADOWING_LANGUAGE,
  SHADOWING_LANGUAGES,
  type ShadowingLanguageCode
} from '../data/shadowingLanguages';

/**
 * Stores one independent sentence history per practice language.
 * The existing v2 history remains the migration source for English, so
 * existing sentence sets and the active position are retained unchanged.
 */
export type ShadowingLanguageHistories = Partial<Record<ShadowingLanguageCode, ShadowingSetHistory>>;

export const SHADOWING_LANGUAGE_HISTORY_KEY = 'speakcoach_shadowing_language_history_v1';

function isDifficultyHistory(value: unknown): boolean {
  const entry = value as {
    sets?: unknown[];
    activeSetId?: unknown;
    activeSentenceIndex?: unknown;
  } | null;
  if (!entry || !Array.isArray(entry.sets) || typeof entry.activeSetId !== 'string') return false;
  if (!Number.isInteger(entry.activeSentenceIndex) || Number(entry.activeSentenceIndex) < 0) return false;
  if (entry.sets.length === 0) return entry.activeSetId === '' && entry.activeSentenceIndex === 0;
  const activeSet = entry.sets.find(set => (set as { id?: unknown } | null)?.id === entry.activeSetId) as
    { sentences?: unknown[] } | undefined;
  return !!activeSet && Array.isArray(activeSet.sentences) &&
    Number(entry.activeSentenceIndex) < activeSet.sentences.length &&
    entry.sets.every(set => {
      const item = set as { id?: unknown; source?: unknown; sentences?: unknown[] } | null;
      return !!item && typeof item.id === 'string' &&
        (item.source === 'builtin' || item.source === 'ai') &&
        Array.isArray(item.sentences) && item.sentences.length >= 1 && item.sentences.length <= 20 &&
        (item.source !== 'ai' || item.sentences.length === 20) &&
        item.sentences.every(sentence => {
          const row = sentence as Record<string, unknown> | null;
          return !!row && typeof row.id === 'string' && typeof row.text === 'string' &&
            typeof row.topic === 'string' && (row.phoneticFocus === undefined || typeof row.phoneticFocus === 'string') &&
            typeof row.expectedTotalDurationMs === 'number';
        });
    });
}

function isLanguageHistories(value: unknown): value is ShadowingLanguageHistories {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (!record[DEFAULT_SHADOWING_LANGUAGE]) return false;
  return Object.entries(record).every(([code, history]) =>
    SHADOWING_LANGUAGES.some(language => language.code === code) &&
    !!history && typeof history === 'object' &&
    ['easy', 'medium', 'hard'].every(difficulty =>
      isDifficultyHistory((history as Record<string, unknown>)[difficulty])
    ) && ((history as Record<string, unknown>).ielts === undefined ||
      isDifficultyHistory((history as Record<string, unknown>).ielts))
  );
}

function mergeCurrentMultilingualSeedBanks(
  histories: ShadowingLanguageHistories
): { histories: ShadowingLanguageHistories; changed: boolean } {
  const upgraded: ShadowingLanguageHistories = { ...histories };
  let changed = false;
  for (const language of SHADOWING_LANGUAGES) {
    if (language.code === DEFAULT_SHADOWING_LANGUAGE) continue;
    const current = upgraded[language.code];
    if (!current) continue;
    const seeded = makeSeedHistory(language.code);
    const next = { ...current };
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const currentEntry = current[difficulty];
      const seedSets = seeded[difficulty].sets;
      const seedIds = new Set(seedSets.map(set => set.id));
      const savedSentences = new Map(currentEntry.sets.flatMap(set =>
        set.sentences.map(sentence => [sentence.id, sentence] as const)
      ));
      const freshSets = seedSets.map(set => ({
        ...set,
        sentences: set.sentences.map(sentence => ({
          ...sentence,
          translations: savedSentences.get(sentence.id)?.translations ?? sentence.translations
        }))
      }));
      const retainedSets = currentEntry.sets.filter(set => !seedIds.has(set.id));
      const sets = [...freshSets, ...retainedSets];
      const active = sets.find(set => set.id === currentEntry.activeSetId);
      const nextEntry = {
        ...currentEntry,
        sets,
        activeSetId: active?.id ?? sets[0]?.id ?? '',
        activeSentenceIndex: active ? Math.min(currentEntry.activeSentenceIndex, active.sentences.length - 1) : 0
      };
      if (JSON.stringify(nextEntry) !== JSON.stringify(currentEntry)) changed = true;
      next[difficulty] = nextEntry;
    }
    upgraded[language.code] = next;
  }
  return { histories: upgraded, changed };
}

/**
 * Adds the offline English IELTS starter sets to histories saved before they
 * existed. Saved AI sets, translations and the active position are preserved.
 */
function mergeEnglishIeltsStarterSets(
  histories: ShadowingLanguageHistories
): { histories: ShadowingLanguageHistories; changed: boolean } {
  const english = histories[DEFAULT_SHADOWING_LANGUAGE];
  if (!english) return { histories, changed: false };
  const currentEntry = english.ielts ?? { sets: [], activeSetId: '', activeSentenceIndex: 0 };
  const seedSets = makeSeedHistory(DEFAULT_SHADOWING_LANGUAGE).ielts.sets;
  const seedIds = new Set(seedSets.map(set => set.id));
  const savedSentences = new Map(currentEntry.sets.flatMap(set =>
    set.sentences.map(sentence => [sentence.id, sentence] as const)
  ));
  const freshSets = seedSets.map(set => ({
    ...set,
    sentences: set.sentences.map(sentence => ({
      ...sentence,
      translations: savedSentences.get(sentence.id)?.translations ?? sentence.translations
    }))
  }));
  const retainedSets = currentEntry.sets.filter(set => !seedIds.has(set.id));
  const sets = [...freshSets, ...retainedSets];
  const active = sets.find(set => set.id === currentEntry.activeSetId);
  const nextEntry = {
    ...currentEntry,
    sets,
    activeSetId: active?.id ?? sets[0]?.id ?? '',
    activeSentenceIndex: active ? Math.min(currentEntry.activeSentenceIndex, active.sentences.length - 1) : 0
  };
  if (JSON.stringify(nextEntry) === JSON.stringify(english.ielts)) return { histories, changed: false };
  return { histories: { ...histories, [DEFAULT_SHADOWING_LANGUAGE]: { ...english, ielts: nextEntry } }, changed: true };
}

/**
 * Remove stale offline-bank pronunciation notes from languages whose bundled
 * banks no longer ship reviewed notes. AI-generated sets are intentionally
 * preserved because their notes are produced dynamically by the API.
 */
function stripLegacyBuiltinPhoneticFocus(
  histories: ShadowingLanguageHistories
): { histories: ShadowingLanguageHistories; changed: boolean } {
  const next: ShadowingLanguageHistories = { ...histories };
  let changed = false;

  for (const [languageCode, history] of Object.entries(next)) {
    if (!history || ['en', 'ar', 'de'].includes(languageCode)) continue;
    const updated = { ...history };
    let languageChanged = false;

    for (const difficulty of ['easy', 'medium', 'hard', 'ielts'] as const) {
      const entry = updated[difficulty];
      if (!entry) continue;
      let entryChanged = false;
      const sets = entry.sets.map(set => {
        if (set.source !== 'builtin') return set;
        let setChanged = false;
        const sentences = set.sentences.map(sentence => {
          if (!Object.prototype.hasOwnProperty.call(sentence, 'phoneticFocus')) return sentence;
          const { phoneticFocus: _legacyPhoneticFocus, ...cleanSentence } = sentence;
          setChanged = true;
          return cleanSentence;
        });
        if (!setChanged) return set;
        entryChanged = true;
        return { ...set, sentences };
      });
      if (entryChanged) {
        updated[difficulty] = { ...entry, sets };
        languageChanged = true;
      }
    }

    if (languageChanged) {
      next[languageCode as ShadowingLanguageCode] = updated;
      changed = true;
    }
  }

  return { histories: next, changed };
}

export async function loadShadowingLanguageHistories(): Promise<ShadowingLanguageHistories> {
  try {
    const stored = await Preferences.get({ key: SHADOWING_LANGUAGE_HISTORY_KEY });
    if (stored.value) {
      const parsed: unknown = JSON.parse(stored.value);
      if (isLanguageHistories(parsed)) {
        const withIelts = { ...(parsed as ShadowingLanguageHistories) };
        let changed = false;
        for (const history of Object.values(withIelts)) {
          if (history && !history.ielts) {
            history.ielts = { sets: [], activeSetId: '', activeSentenceIndex: 0 };
            changed = true;
          }
        }
        const multilingual = mergeCurrentMultilingualSeedBanks(withIelts);
        const englishIelts = mergeEnglishIeltsStarterSets(multilingual.histories);
        const merged = { histories: englishIelts.histories, changed: multilingual.changed || englishIelts.changed };
        const cleaned = stripLegacyBuiltinPhoneticFocus(merged.histories);
        if (changed || merged.changed || cleaned.changed || JSON.stringify(cleaned.histories) !== JSON.stringify(parsed)) {
          await saveShadowingLanguageHistories(cleaned.histories);
        }
        return cleaned.histories;
      }
    }
  } catch (error) {
    console.warn('[SpeakCoach] Could not load language-specific Shadowing history; attempting migration.', error);
  }

  // Migration path: the pre-multilingual history is always English.
  // Do not copy English sentences into other languages.
  const englishHistory = await loadShadowingSetHistory();
  const migrated = mergeEnglishIeltsStarterSets({
    [DEFAULT_SHADOWING_LANGUAGE]: englishHistory
  } as ShadowingLanguageHistories).histories;
  await saveShadowingLanguageHistories(migrated);
  return migrated;
}

export async function saveShadowingLanguageHistories(
  histories: ShadowingLanguageHistories
): Promise<void> {
  const cleaned = stripLegacyBuiltinPhoneticFocus(histories).histories;
  await Preferences.set({
    key: SHADOWING_LANGUAGE_HISTORY_KEY,
    value: JSON.stringify(cleaned)
  });
}

export interface ShadowingHistoryBackupSnapshot {
  histories: ShadowingLanguageHistories;
  selectedLanguage: ShadowingLanguageCode;
}

export async function exportShadowingHistorySnapshot(): Promise<ShadowingHistoryBackupSnapshot> {
  return {
    histories: await loadShadowingLanguageHistories(),
    selectedLanguage: await loadSelectedShadowingLanguage()
  };
}

export async function importShadowingHistorySnapshot(snapshot: unknown): Promise<void> {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('The backup Shadowing history section is invalid.');
  }
  const raw = snapshot as Partial<ShadowingHistoryBackupSnapshot>;
  if (!isLanguageHistories(raw.histories)) {
    throw new Error('The backup contains invalid Shadowing sentence sets. The current sentence history was not changed.');
  }
  const selectedLanguage = SHADOWING_LANGUAGES.some(language => language.code === raw.selectedLanguage)
    ? raw.selectedLanguage as ShadowingLanguageCode
    : DEFAULT_SHADOWING_LANGUAGE;
  await saveShadowingLanguageHistories(raw.histories);
  await saveSelectedShadowingLanguage(selectedLanguage);
}

export function getShadowingHistoryForLanguage(
  histories: ShadowingLanguageHistories,
  languageCode: ShadowingLanguageCode
): ShadowingSetHistory | null {
  return histories[languageCode] ?? null;
}

export function setShadowingHistoryForLanguage(
  histories: ShadowingLanguageHistories,
  languageCode: ShadowingLanguageCode,
  history: ShadowingSetHistory
): ShadowingLanguageHistories {
  return { ...histories, [languageCode]: history };
}

export const SHADOWING_SELECTED_LANGUAGE_KEY = 'speakcoach_shadowing_selected_language_v1';

export async function loadSelectedShadowingLanguage(): Promise<ShadowingLanguageCode> {
  try {
    const stored = await Preferences.get({ key: SHADOWING_SELECTED_LANGUAGE_KEY });
    const code = stored.value;
    return SHADOWING_LANGUAGES.some(language => language.code === code)
      ? code as ShadowingLanguageCode
      : DEFAULT_SHADOWING_LANGUAGE;
  } catch { return DEFAULT_SHADOWING_LANGUAGE; }
}

export async function saveSelectedShadowingLanguage(code: ShadowingLanguageCode): Promise<void> {
  await Preferences.set({ key: SHADOWING_SELECTED_LANGUAGE_KEY, value: code });
}

/** Creates a native offline starter history for a language not used before. */
export function createShadowingHistoryForLanguage(languageCode: ShadowingLanguageCode): ShadowingSetHistory {
  return makeSeedHistory(languageCode);
}
