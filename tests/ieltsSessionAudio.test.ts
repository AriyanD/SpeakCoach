import { describe, expect, it } from 'vitest';
import { countRecordedAnswers, pruneIeltsAudio, rememberAnswerAudio } from '../src/services/ieltsSessionAudio';
import { clearIeltsTestHistory, saveIeltsTestResult } from '../src/storage/ieltsHistoryStore';

const answer = (n: number) => ({ questionId: `q${n}`, part: 'part1' as const, questionText: 'Q', transcript: `answer ${n}`, durationSec: 2 });

describe('IELTS recording retention', () => {
  it('keeps the newest five saved tests and clears audio with the history', async () => {
    for (let n = 1; n <= 6; n++) {
      await rememberAnswerAudio(`q${n}`, `answer ${n}`, 2000, 'AAAA');
      await saveIeltsTestResult({ id: `t${n}`, timestamp: n, mode: 'part1', overallBand: null, answers: [answer(n)] });
      await pruneIeltsAudio();
    }
    expect(await countRecordedAnswers([answer(1)])).toBe(0);
    expect(await countRecordedAnswers([2, 3, 4, 5, 6].map(answer))).toBe(5);
    await clearIeltsTestHistory();
    await pruneIeltsAudio();
    expect(await countRecordedAnswers([6].map(answer))).toBe(0);
  });
});
