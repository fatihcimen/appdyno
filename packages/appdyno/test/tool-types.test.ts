import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { RunRecord } from '@appdyno/ops';
import { outputType, toolsInterface, typeOf } from '../scripts/tool-types.mjs';

describe('the published types of the tools', () => {
  it('writes a schema as a type, and unknown for what it does not say', () => {
    expect(typeOf({ type: 'string' })).toBe('string');
    expect(typeOf({ type: 'integer' })).toBe('number');
    expect(typeOf({ enum: ['a', 'b'] })).toBe('"a" | "b"');
    expect(typeOf({ anyOf: [{ type: 'string' }, { type: 'null' }] })).toBe('string | null');
    expect(typeOf({ type: 'array', items: { type: 'number' } })).toBe('(number)[]');
    expect(typeOf({ $ref: '#/x' })).toBe('unknown');
    expect(
      typeOf({
        type: 'object',
        properties: { a: { type: 'string' }, 'b-c': { type: 'number' } },
        required: ['a'],
      }),
    ).toBe('{ a: string; "b-c"?: number }');
    expect(typeOf({ type: 'object', additionalProperties: { type: 'number' } })).toBe(
      'Record<string, number>',
    );
  });

  it('takes arguments as a caller writes them: what has a default may be left out', () => {
    const text = toolsInterface([
      {
        name: 'tap',
        input: z.object({ x: z.number(), read: z.string().default('diff') }).strict(),
        output: z.object({ ok: z.boolean() }).strict(),
      },
    ]);
    expect(text).toContain('tap: { args: { x: number; read?: string }; data: { ok: boolean } };');
  });
});

describe("the published type of a run's record", () => {
  it('is written out whole from its schema, with nothing left unknown', () => {
    const text = outputType(RunRecord);
    // the type `unknown` is what the schema left unsaid; a value named "unknown", as a framework, is said in full
    const unsaid = /(?<!")\bunknown\b(?!")/;
    expect(['{ a: unknown }', '(unknown)[]'].every((t) => unsaid.test(t))).toBe(true);
    expect(unsaid.test('framework: "React Native" | "unknown"')).toBe(false);
    expect(text).not.toMatch(unsaid);
    expect(text).toContain('verdict: "PASS" | "FAIL"');
    expect(text).toContain('outcome: "passed" | "failed" | "flaky" | "not_run"');
    expect(text).toContain('conditions: Record<string, string>');
  });
});
