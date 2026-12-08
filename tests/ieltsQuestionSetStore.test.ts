import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateIeltsSessionPlan } from './fixtures/legacyIeltsQuestionBank';
import {
  ensureOfflineIeltsStarterSets,
  getIeltsQuestionSets,
  getIeltsQuestionGenerations,
  getSelectedIeltsQuestionGeneration,
  getPreviousIeltsQuestionSetGenerationCount,
  replaceUncompletedIeltsQuestionSets,
  restorePreviousIeltsQuestionSets,
  exportIeltsQuestionSetSnapshot,
  importIeltsQuestionSetSnapshot,
  getIeltsQuestionStoreRecoveryNotices,
  addIeltsQuestionSets,
  markIeltsQuestionSetPartCompleted
} from '../src/services/ieltsQuestionSetStore';

function batch(prefix: string) {
  return Array.from({ length: 5 }, (_, index) => {
    const plan = generateIeltsSessionPlan({ preferUnseen: false });
    plan.id = `${prefix}-${index}-${Date.now()}`;
    plan.part1Questions = plan.part1Questions.map((question, qIndex) => ({
      ...question,
      id: `${prefix}-p1-${index}-${qIndex}`,
      question: `${prefix} unique question ${index} ${qIndex}: ${question.question}`
    }));
    plan.part2CueCard = {
      ...plan.part2CueCard,
      id: `${prefix}-p2-${index}`,
      prompt: `${prefix} unique cue card ${index}: ${plan.part2CueCard.prompt}`
    };
    plan.part3Questions = plan.part3Questions.map((question, qIndex) => ({
      ...question,
      id: `${prefix}-p3-${index}-${qIndex}`,
      question: `${prefix} unique discussion ${index} ${qIndex}: ${question.question}`
    }));
    return { plan };
  });
}

describe('IELTS question-set generations', () => {
  beforeEach(() => { localStorage.clear(); localStorage.setItem('speakcoach_ielts_question_sets_v1', '[]'); });

  it('uses cryptographically random generation IDs when migrating legacy sets', () => {
    const legacySets = batch('legacy').map(({ plan }, index) => ({
      id: plan.id,
      title: plan.part1Questions[0]?.question ?? 'Legacy IELTS set',
      plan,
      status: 'new' as const,
      createdAt: Date.now() + index
    }));
    localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify(legacySets));

    const [generation] = getIeltsQuestionGenerations();
    expect(generation.id).toMatch(/^ielts-generation-1-[0-9a-f-]{36}$/i);
  });

  it('seeds five complete offline starter sets only on a fresh install', () => {
    localStorage.removeItem('speakcoach_ielts_question_sets_v1');
    ensureOfflineIeltsStarterSets();
    const first = getIeltsQuestionSets();
    expect(first).toHaveLength(5);
    expect(getIeltsQuestionGenerations()).toHaveLength(1);
    expect(first.every(set => set.plan.part1Questions.length > 0 && set.plan.part2CueCard.prompt && set.plan.part3Questions.length > 0)).toBe(true);
    first[0].status = 'completed';
    localStorage.setItem('speakcoach_ielts_question_sets_v1', JSON.stringify(first));
    expect(getIeltsQuestionSets()[0].status).toBe('completed');
  });

  it('keeps each completed five-set generation and navigates without replacing it', () => {
    const first = replaceUncompletedIeltsQuestionSets(batch('first'));
    const second = replaceUncompletedIeltsQuestionSets(batch('second'));
    expect(getIeltsQuestionSets()).toHaveLength(10);
    expect(getIeltsQuestionGenerations()).toHaveLength(2);
    expect(getPreviousIeltsQuestionSetGenerationCount()).toBe(1);
    expect(getSelectedIeltsQuestionGeneration()?.sets.map(set => set.id)).toEqual(second.map(set => set.plan.id));

    const restored = restorePreviousIeltsQuestionSets();
    expect(restored?.map(set => set.id)).toEqual(first.map(set => set.plan.id));
    expect(getIeltsQuestionSets()).toHaveLength(10);
    expect(getSelectedIeltsQuestionGeneration()?.sets.map(set => set.id)).toEqual(first.map(set => set.plan.id));
  });

  it('fills an incomplete generation before creating the next generation', () => {
    const firstThree = batch('partial').slice(0, 3);
    addIeltsQuestionSets(firstThree);
    expect(getIeltsQuestionGenerations()).toHaveLength(1);
    expect(getIeltsQuestionGenerations()[0].sets).toHaveLength(3);
    addIeltsQuestionSets(batch('finish').slice(0, 2));
    expect(getIeltsQuestionGenerations()).toHaveLength(1);
    expect(getIeltsQuestionGenerations()[0].sets).toHaveLength(5);
    addIeltsQuestionSets(batch('next'));
    expect(getIeltsQuestionGenerations()).toHaveLength(2);
    expect(getIeltsQuestionGenerations()[1].sets).toHaveLength(5);
  });

  it('retains the newest fifteen generations and discards only the oldest generation', () => {
    for (let index = 1; index <= 16; index++) addIeltsQuestionSets(batch('retention-' + index));
    const generations = getIeltsQuestionGenerations();
    expect(generations).toHaveLength(15);
    expect(generations[0].number).toBe(2);
    expect(generations[14].number).toBe(16);
    expect(getIeltsQuestionSets()).toHaveLength(75);
  });

  it('preserves completed and partially completed parts independently', () => {
    const added = addIeltsQuestionSets(batch('parts'));
    const target = added[0];
    markIeltsQuestionSetPartCompleted(target.id, 'part1');
    const saved = getIeltsQuestionSets().find(set => set.id === target.id)!;
    expect(saved.status).toBe('new');
    expect(saved.partStatus).toMatchObject({ part1: 'completed', part2: 'not_started', part3: 'not_started' });
    markIeltsQuestionSetPartCompleted(target.id, 'part2');
    markIeltsQuestionSetPartCompleted(target.id, 'part3');
    expect(getIeltsQuestionSets().find(set => set.id === target.id)?.status).toBe('completed');
  });
});

describe('IELTS generated question library backup', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips current and previous generated sets', () => {
    const first = replaceUncompletedIeltsQuestionSets(batch('backup-first'));
    const second = replaceUncompletedIeltsQuestionSets(batch('backup-second'));
    const snapshot = exportIeltsQuestionSetSnapshot();

    localStorage.clear();
    importIeltsQuestionSetSnapshot(snapshot);

    expect(getIeltsQuestionSets().map(set => set.id)).toEqual([...first, ...second].map(item => item.plan.id));
    expect(getPreviousIeltsQuestionSetGenerationCount()).toBe(1);
    expect(restorePreviousIeltsQuestionSets()?.map(set => set.id)).toEqual(first.map(item => item.plan.id));
    expect(getSelectedIeltsQuestionGeneration()?.sets.map(set => set.id)).toEqual(first.map(item => item.plan.id));
  });

  it('rejects malformed snapshots without changing existing sets', () => {
    const existing = replaceUncompletedIeltsQuestionSets(batch('keep-current'));
    expect(() => importIeltsQuestionSetSnapshot({ sets: [{ id: 'broken' }], previousGenerations: [] }))
      .toThrow(/invalid generated question set/i);
    expect(getIeltsQuestionSets().map(set => set.id)).toEqual(existing.map(item => item.plan.id));
  });


  it('preserves malformed question-library data before returning an empty view', () => {
    localStorage.setItem('speakcoach_ielts_question_sets_v1', '{broken json');
    expect(getIeltsQuestionSets()).toEqual([]);
    const recoveryKeys = Object.keys(localStorage).filter(key => key.startsWith('speakcoach.ielts_question_recovery.v1.'));
    expect(recoveryKeys).toHaveLength(1);
    expect(localStorage.getItem(recoveryKeys[0])).toBe('{broken json');
    expect(getIeltsQuestionStoreRecoveryNotices().length).toBeGreaterThan(0);
  });

  it('reports a question-library write failure instead of pretending sets were saved', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key: string) {
      if (key === 'speakcoach_ielts_question_sets_v1') throw new Error('quota exceeded');
      return undefined;
    });
    expect(() => addIeltsQuestionSets(batch('storage-failure'))).toThrow(/Could not save generated IELTS questions/i);
    setItem.mockRestore();
  });

});
