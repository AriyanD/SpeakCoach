import { describe, expect, it } from 'vitest';
import { reduceLightweightIeltsWorkerLimit } from '../src/services/ieltsQuestionGenerator';

describe('Lightweight IELTS worker pressure control', () => {
  it('steps down concurrency from five to two and then to one', () => {
    expect(reduceLightweightIeltsWorkerLimit(5)).toBe(2);
    expect(reduceLightweightIeltsWorkerLimit(2)).toBe(1);
    expect(reduceLightweightIeltsWorkerLimit(1)).toBe(1);
  });

  it('never raises a smaller requested worker limit', () => {
    expect(reduceLightweightIeltsWorkerLimit(4)).toBe(2);
    expect(reduceLightweightIeltsWorkerLimit(3)).toBe(2);
  });
});
