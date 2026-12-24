import type { IeltsTestSessionPlan } from '../data/ieltsQuestionTypes';
import { IELTS_OFFLINE_STARTER_SETS } from '../data/ieltsOfflineStarterSets';

export type IeltsPartCompletion = 'not_started' | 'completed';
export interface StoredIeltsQuestionSet {
  id: string;
  title: string;
  plan: IeltsTestSessionPlan;
  status: 'new' | 'completed';
  createdAt: number;
  providerName?: string;
  modelName?: string;
  generationId?: string;
  generationNumber?: number;
  partStatus?: { part1: IeltsPartCompletion; part2: IeltsPartCompletion; part3: IeltsPartCompletion };
}
export interface IeltsQuestionGeneration {
  id: string;
  number: number;
  createdAt: number;
  sets: StoredIeltsQuestionSet[];
}
const STORAGE_KEY = 'speakcoach_ielts_question_sets_v1';
const PREVIOUS_GENERATIONS_KEY = 'speakcoach_ielts_previous_generations_v1';
const SELECTED_GENERATION_KEY = 'speakcoach_ielts_selected_generation_v1';
const MAX_GENERATIONS = 15;
const SETS_PER_GENERATION = 5;
const RECOVERY_PREFIX = 'speakcoach.ielts_question_recovery.v1.';
const recoveryNotices: string[] = [];

export function getIeltsQuestionStoreRecoveryNotices(): string[] { return [...recoveryNotices]; }
export function ensureOfflineIeltsStarterSets(): void {
  if (localStorage.getItem(STORAGE_KEY) !== null || localStorage.getItem(PREVIOUS_GENERATIONS_KEY) !== null) return;
  const generationId = 'ielts-offline-starter-generation-1';
  const createdAt = Date.now();
  const starterSets: StoredIeltsQuestionSet[] = IELTS_OFFLINE_STARTER_SETS.map((plan, index) => ({
    id: plan.id, title: plan.part1Questions[0]?.question ?? plan.part2CueCard.title, plan,
    status: 'new', createdAt: createdAt + index, providerName: 'SpeakCoach',
    modelName: 'Offline starter library', generationId, generationNumber: 1,
    partStatus: { part1: 'not_started', part2: 'not_started', part3: 'not_started' }
  }));
  writeSets(starterSets);
  localStorage.setItem(SELECTED_GENERATION_KEY, generationId);
}
function preserveQuestionStoreRaw(key: string, raw: string): void {
  const recoveryKey = `${RECOVERY_PREFIX}${key}.${Date.now()}`;
  try {
    localStorage.setItem(recoveryKey, raw);
    recoveryNotices.push(`A damaged question-library copy was preserved as "${recoveryKey}".`);
    console.warn(`[SpeakCoach storage] Preserved unreadable IELTS question data as ${recoveryKey}.`);
  } catch (error) {
    recoveryNotices.push('Some IELTS question-library data could not be parsed or preserved. Avoid refreshing the library until you export a backup.');
    console.error('[SpeakCoach storage] Could not preserve unreadable IELTS question data.', error);
  }
}
type PreviousGeneration = StoredIeltsQuestionSet[];
function readPreviousGenerations(): PreviousGeneration[] {
  const raw = localStorage.getItem(PREVIOUS_GENERATIONS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) { preserveQuestionStoreRaw(PREVIOUS_GENERATIONS_KEY, raw); return []; }
    const valid = parsed.filter(Array.isArray).slice(-MAX_GENERATIONS) as PreviousGeneration[];
    if (valid.length !== parsed.length) preserveQuestionStoreRaw(PREVIOUS_GENERATIONS_KEY, raw);
    return valid;
  } catch { preserveQuestionStoreRaw(PREVIOUS_GENERATIONS_KEY, raw); return []; }
}
function readRawSets(): StoredIeltsQuestionSet[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) { preserveQuestionStoreRaw(STORAGE_KEY, raw); return []; }
    const valid = parsed.filter((item): item is StoredIeltsQuestionSet =>
      !!item && typeof item.id === 'string' && !!item.plan &&
      Array.isArray(item.plan.part1Questions) && !!item.plan.part2CueCard &&
      Array.isArray(item.plan.part3Questions) && (item.status === 'new' || item.status === 'completed')
    );
    if (valid.length !== parsed.length) preserveQuestionStoreRaw(STORAGE_KEY, raw);
    return valid;
  } catch { preserveQuestionStoreRaw(STORAGE_KEY, raw); return []; }
}
function writeSets(sets: StoredIeltsQuestionSet[]): void {
  const oldRaw = localStorage.getItem(STORAGE_KEY);
  const serialized = JSON.stringify(sets);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw new Error('Question library read-back verification failed.');
  } catch (error) {
    try { if (oldRaw === null) localStorage.removeItem(STORAGE_KEY); else localStorage.setItem(STORAGE_KEY, oldRaw); } catch { /* best-effort rollback */ }
    throw new Error(`Could not save generated IELTS questions. Your previous question sets were kept. ${error instanceof Error ? error.message : String(error)}`);
  }
}
function normalizeQuestion(value: string): string {
  return value.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function getPlanTexts(plan: IeltsTestSessionPlan): string[] {
  return [
    ...plan.part1Questions.map(q => normalizeQuestion(q.question)),
    normalizeQuestion(plan.part2CueCard.prompt || plan.part2CueCard.title),
    ...plan.part3Questions.map(q => normalizeQuestion(q.question))
  ];
}
function defaultPartStatus(set: StoredIeltsQuestionSet): NonNullable<StoredIeltsQuestionSet['partStatus']> {
  const saved = set.partStatus;
  if (saved && ['part1', 'part2', 'part3'].every(part => saved[part as 'part1' | 'part2' | 'part3'] === 'completed' || saved[part as 'part1' | 'part2' | 'part3'] === 'not_started')) return saved;
  const completed = set.status === 'completed' ? 'completed' : 'not_started';
  return { part1: completed, part2: completed, part3: completed };
}
function makeGenerationId(number: number): string { return `ielts-generation-${number}-${globalThis.crypto.randomUUID()}`; }

/** Migrate the former current + undo-stack layout into a single ordered 15-generation library. */
export function getIeltsQuestionGenerations(): IeltsQuestionGeneration[] {
  let sets = readRawSets();
  const previous = readPreviousGenerations();
  const hasLegacySets = sets.some(set => !set.generationId);
  if (previous.length || hasLegacySets) {
    const migrated: StoredIeltsQuestionSet[] = [];
    let number = 1;
    for (const generation of previous) {
      const id = makeGenerationId(number);
      migrated.push(...generation.map(set => ({ ...set, generationId: id, generationNumber: number, partStatus: defaultPartStatus(set) })));
      number++;
    }
    if (sets.length) {
      const id = makeGenerationId(number);
      migrated.push(...sets.map(set => ({ ...set, generationId: set.generationId || id, generationNumber: set.generationNumber || number, partStatus: defaultPartStatus(set) })));
    }
    sets = migrated;
    writeSets(sets);
    localStorage.removeItem(PREVIOUS_GENERATIONS_KEY);
  }
  const groups = new Map<string, StoredIeltsQuestionSet[]>();
  for (const set of sets) {
    const id = set.generationId || 'ielts-generation-legacy';
    const group = groups.get(id) ?? [];
    group.push({ ...set, generationId: id, partStatus: defaultPartStatus(set) });
    groups.set(id, group);
  }
  const generations = Array.from(groups.entries()).map(([id, generationSets]) => ({
    id,
    number: Math.max(1, ...generationSets.map(set => set.generationNumber || 1)),
    createdAt: Math.min(...generationSets.map(set => set.createdAt || Date.now())),
    sets: generationSets.sort((a, b) => a.createdAt - b.createdAt)
  })).sort((a, b) => a.number - b.number || a.createdAt - b.createdAt);
  if (generations.length > MAX_GENERATIONS) {
    const kept = generations.slice(-MAX_GENERATIONS);
    const keepIds = new Set(kept.map(item => item.id));
    sets = sets.filter(set => keepIds.has(set.generationId || 'ielts-generation-legacy'));
    writeSets(sets);
    return kept;
  }
  return generations;
}
export function getIeltsQuestionSets(): StoredIeltsQuestionSet[] { return readRawSets(); }
export function getCurrentIeltsQuestionGeneration(): IeltsQuestionGeneration | null {
  const generations = getIeltsQuestionGenerations();
  return generations[generations.length - 1] ?? null;
}
export function getSelectedIeltsQuestionGenerationId(): string | null {
  const generations = getIeltsQuestionGenerations();
  const selected = localStorage.getItem(SELECTED_GENERATION_KEY);
  return selected && generations.some(item => item.id === selected) ? selected : (generations[generations.length - 1]?.id ?? null);
}
export function selectIeltsQuestionGeneration(id: string): boolean {
  if (!getIeltsQuestionGenerations().some(item => item.id === id)) return false;
  localStorage.setItem(SELECTED_GENERATION_KEY, id);
  return true;
}
export function getSelectedIeltsQuestionGeneration(): IeltsQuestionGeneration | null {
  const generations = getIeltsQuestionGenerations();
  const id = getSelectedIeltsQuestionGenerationId();
  return generations.find(item => item.id === id) ?? generations[generations.length - 1] ?? null;
}
export function getPreviousIeltsQuestionSetGenerationCount(): number {
  return Math.max(0, getIeltsQuestionGenerations().length - 1);
}
/** Compatibility wrapper for old callers; generation navigation is now non-destructive. */
export function restorePreviousIeltsQuestionSets(): StoredIeltsQuestionSet[] | null {
  const generations = getIeltsQuestionGenerations();
  const selectedId = getSelectedIeltsQuestionGenerationId();
  const index = generations.findIndex(item => item.id === selectedId);
  if (index <= 0) return null;
  const previous = generations[index - 1];
  selectIeltsQuestionGeneration(previous.id);
  return previous.sets;
}

/** True when the next generation will push the oldest one out of storage. */
export function willReplaceOldestIeltsGeneration(): boolean {
  const generations = getIeltsQuestionGenerations();
  return generations.length >= MAX_GENERATIONS && generations[generations.length - 1].sets.length >= SETS_PER_GENERATION;
}

export function addIeltsQuestionSets(
  incoming: Array<{ plan: IeltsTestSessionPlan; providerName?: string; modelName?: string }>
): StoredIeltsQuestionSet[] {
  const generations = getIeltsQuestionGenerations();
  const existing = readRawSets();
  const latest = generations[generations.length - 1];
  const generationNumber = latest ? latest.number + (latest.sets.length >= SETS_PER_GENERATION ? 1 : 0) : 1;
  const generationId = latest && latest.sets.length < SETS_PER_GENERATION ? latest.id : makeGenerationId(generationNumber);
  const known = new Set(existing.flatMap(set => getPlanTexts(set.plan)));
  const added: StoredIeltsQuestionSet[] = [];
  for (const item of incoming) {
    const texts = getPlanTexts(item.plan);
    const duplicateCount = texts.filter(text => !text || known.has(text)).length;
    if (duplicateCount >= Math.ceil(texts.length * 0.25)) continue;
    texts.forEach(text => known.add(text));
    const title = item.plan.part1Questions[0]?.question || item.plan.part2CueCard.title || 'IELTS Speaking Set';
    added.push({
      id: item.plan.id,
      title: title.length > 76 ? title.slice(0, 73).trimEnd() + '…' : title,
      plan: item.plan,
      status: 'new',
      createdAt: Date.now(),
      providerName: item.providerName,
      modelName: item.modelName,
      generationId,
      generationNumber,
      partStatus: { part1: 'not_started', part2: 'not_started', part3: 'not_started' }
    });
  }
  if (!added.length) return [];
  const updated = [...existing, ...added];
  const updatedGroups = new Map<string, number>();
  for (const set of updated) updatedGroups.set(set.generationId || 'legacy', set.generationNumber || 1);
  let persisted = updated;
  if (updatedGroups.size > MAX_GENERATIONS) {
    const keep = new Set(Array.from(updatedGroups.entries()).sort((a, b) => a[1] - b[1]).slice(-MAX_GENERATIONS).map(entry => entry[0]));
    persisted = updated.filter(set => keep.has(set.generationId || 'legacy'));
  }
  writeSets(persisted);
  localStorage.setItem(SELECTED_GENERATION_KEY, generationId);
  return added;
}
/** Legacy name retained, but new generations are appended and never replace pending or completed sets. */
export function replaceUncompletedIeltsQuestionSets(
  incoming: Array<{ plan: IeltsTestSessionPlan; providerName?: string; modelName?: string }>
): StoredIeltsQuestionSet[] { return addIeltsQuestionSets(incoming); }

export function markIeltsQuestionSetPartCompleted(id: string, part: 'part1' | 'part2' | 'part3' | 'full'): void {
  const sets = readRawSets();
  const target = sets.find(set => set.id === id);
  if (!target) return;
  const status = defaultPartStatus(target);
  if (part === 'full') status.part1 = status.part2 = status.part3 = 'completed';
  else status[part] = 'completed';
  target.partStatus = status;
  target.status = status.part1 === 'completed' && status.part2 === 'completed' && status.part3 === 'completed' ? 'completed' : 'new';
  writeSets(sets);
}
export function markIeltsQuestionSetCompleted(id: string): void { markIeltsQuestionSetPartCompleted(id, 'full'); }

export interface IeltsQuestionSetSnapshot {
  sets: StoredIeltsQuestionSet[];
  previousGenerations: PreviousGeneration[];
  selectedGenerationId?: string | null;
}
/** Export all retained generations and the current navigation selection. */
export function exportIeltsQuestionSetSnapshot(): IeltsQuestionSetSnapshot {
  const generations = getIeltsQuestionGenerations();
  return {
    sets: generations.flatMap(item => item.sets),
    previousGenerations: [],
    selectedGenerationId: getSelectedIeltsQuestionGenerationId()
  };
}
function isStoredQuestionSet(value: unknown): value is StoredIeltsQuestionSet {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<StoredIeltsQuestionSet>;
  return typeof item.id === 'string' && typeof item.title === 'string' &&
    typeof item.createdAt === 'number' && (item.status === 'new' || item.status === 'completed') &&
    !!item.plan && Array.isArray(item.plan?.part1Questions) && !!item.plan?.part2CueCard &&
    Array.isArray(item.plan?.part3Questions);
}
/** Validate the full snapshot before changing local data; old backup shapes remain supported. */
export function importIeltsQuestionSetSnapshot(snapshot: unknown): void {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new Error('The backup question-library section is invalid.');
  const raw = snapshot as { sets?: unknown; previousGenerations?: unknown; selectedGenerationId?: unknown };
  if (!Array.isArray(raw.sets) || !raw.sets.every(isStoredQuestionSet)) {
    throw new Error('The backup contains an invalid generated question set. The current question library was not changed.');
  }
  if (raw.previousGenerations !== undefined && (!Array.isArray(raw.previousGenerations) ||
      !raw.previousGenerations.every(generation => Array.isArray(generation) && generation.every(isStoredQuestionSet)))) {
    throw new Error('The backup contains an invalid question-set history. The current question library was not changed.');
  }
  const oldSets = localStorage.getItem(STORAGE_KEY);
  const oldPrevious = localStorage.getItem(PREVIOUS_GENERATIONS_KEY);
  const oldSelected = localStorage.getItem(SELECTED_GENERATION_KEY);
  try {
    const legacyPrevious = Array.isArray(raw.previousGenerations) ? raw.previousGenerations : [];
    const migratedPrevious = legacyPrevious.flatMap((generation, index) => {
      const number = index + 1;
      const id = makeGenerationId(number);
      return (generation as StoredIeltsQuestionSet[]).map(set => ({ ...set, generationId: id, generationNumber: number, partStatus: defaultPartStatus(set) }));
    });
    const currentGenerationNumber = legacyPrevious.length + 1;
    const currentGenerationId = makeGenerationId(currentGenerationNumber);
    const imported = (raw.sets as StoredIeltsQuestionSet[]).map(set => ({
      ...set,
      generationId: set.generationId || (migratedPrevious.length ? currentGenerationId : 'ielts-generation-1'),
      generationNumber: set.generationNumber || (migratedPrevious.length ? currentGenerationNumber : 1),
      partStatus: defaultPartStatus(set)
    }));
    const all = [...migratedPrevious, ...imported];
    const serialized = JSON.stringify(all);
    localStorage.setItem(STORAGE_KEY, serialized);
    localStorage.removeItem(PREVIOUS_GENERATIONS_KEY);
    if (typeof raw.selectedGenerationId === 'string' && all.some(set => set.generationId === raw.selectedGenerationId)) localStorage.setItem(SELECTED_GENERATION_KEY, raw.selectedGenerationId);
    else localStorage.removeItem(SELECTED_GENERATION_KEY);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw new Error('Question-library read-back verification failed.');
  } catch (error) {
    try {
      if (oldSets === null) localStorage.removeItem(STORAGE_KEY); else localStorage.setItem(STORAGE_KEY, oldSets);
      if (oldPrevious === null) localStorage.removeItem(PREVIOUS_GENERATIONS_KEY); else localStorage.setItem(PREVIOUS_GENERATIONS_KEY, oldPrevious);
      if (oldSelected === null) localStorage.removeItem(SELECTED_GENERATION_KEY); else localStorage.setItem(SELECTED_GENERATION_KEY, oldSelected);
    } catch { throw new Error('Question-library import failed and automatic rollback was incomplete.'); }
    throw new Error(`Could not restore the generated question library. Your previous sets were kept. ${error instanceof Error ? error.message : String(error)}`);
  }
}
