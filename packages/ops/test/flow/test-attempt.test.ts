import { describe, expect, it } from 'vitest';
import { attemptOf } from '../../src/flow/test-attempt.js';
import type { FlowRunner } from '../../src/flow/runner.js';
import { ToolError } from '../../src/index.js';

/** A go that ended before its first step, as the record keeps it. */
const kept = (error: Error) =>
  attemptOf({} as FlowRunner, 'a.flow', { error }, 1, 5, (file) => file).failure;

describe('a go refused before its first step, in the record', () => {
  it('keeps what to do next under why, as the log says it', () => {
    const why = 'flows/a.har: a replay cannot tell which answer is due';
    const next = 'a mock line first in the flow gives such a request the answer it is to get';
    expect(kept(new ToolError(why, 'UNSUPPORTED', next))).toEqual({
      message: why,
      detail: `${why}\nhint: ${next}`,
      code: 'UNSUPPORTED',
    });
  });

  it('says it once where the words end with it, and says none it was not given', () => {
    const said = 'no recording of a.flow; record it first';
    expect(kept(new ToolError(said, 'NOT_FOUND', 'record it first'))?.detail).toBe(said);
    expect(kept(new ToolError(said, 'NOT_FOUND'))?.detail).toBe(said);
    expect(kept(new Error(said))).toEqual({ message: said, detail: said });
  });
});
