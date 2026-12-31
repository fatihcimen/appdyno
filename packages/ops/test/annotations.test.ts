import { expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, opsFor, ServerContext } from '../src/index.js';
import { NOT_A_STEP } from '../src/tool-kinds.js';
import { onlyReads, type Op, type Part } from '../src/tool.js';

/** What each tool of several parts is made of, as it is built. */
const made = vi.hoisted(() => new Map<string, readonly Pick<Part, 'annotations'>[]>());
vi.mock(import('../src/merge.js'), async (original) => {
  const own = await original();
  return {
    ...own,
    mergeOp: ((def: { name: string; parts: readonly Part[] }) => {
      made.set(def.name, def.parts);
      return own.mergeOp(def as never);
    }) as unknown as typeof own.mergeOp,
  };
});

/** How far a call may go: 0 leaves the device as it was, 1 acts on it, 2 may lose what it held. */
const reach = (op: Pick<Part, 'annotations'>) =>
  onlyReads(op) ? 0 : op.annotations.destructiveHint === false ? 1 : 2;

const said = (op: Pick<Part, 'annotations'>) =>
  [reach(op), op.annotations.openWorldHint ? 1 : 0] as const;

/** The most any of these does. */
const most = (all: readonly Pick<Part, 'annotations'>[]) => [
  Math.max(...all.map((x) => said(x)[0])),
  Math.max(...all.map((x) => said(x)[1])),
];

const ops: Op[] = Object.values(opsFor(new ServerContext(DEFAULT_POLICY, [])));

it('says of no tool less than the most one of its parts does', () => {
  expect(made.size).toBeGreaterThan(5);
  for (const op of ops) {
    const parts = made.get(op.name);
    if (!parts) continue;
    const [far, beyond] = most(parts);
    expect(said(op)[0], op.name).toBeGreaterThanOrEqual(far ?? 0);
    expect(said(op)[1], op.name).toBeGreaterThanOrEqual(beyond ?? 0);
  }
});

it.each(['run_steps', 'run_flow'])('says of %s the most a step of it does', (name) => {
  const op = ops.find((o) => o.name === name);
  expect(op && [...said(op)]).toEqual(most(ops.filter((o) => !NOT_A_STEP.has(o.name))));
});

it('says a loss may come of each tool whose words say one does', () => {
  const words = /for good|at once[;:.,]|no undo/;
  const told = ops.filter((o) => words.test(o.description));
  expect(told.map((o) => o.name)).toContain('open_link');
  expect(told.filter((o) => reach(o) < 2).map((o) => o.name)).toEqual([]);
});
