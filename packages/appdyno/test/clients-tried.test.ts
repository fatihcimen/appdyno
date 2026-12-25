import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Tried = { appdyno: string; on: string; tools: number; clients: Record<string, string> };
type Where = { file: string; from: string; to: string; clients: string[] };
const page = (await import(join(import.meta.dirname, '../../../scripts/clients-tried.mjs'))) as {
  SAID: Where[];
  tried: () => Tried;
  unsaid: (t?: Tried) => string[];
  retold: (text: string, where: Where, was: Tried, now: Tried) => string;
};

describe('the clients appdyno was tried with', () => {
  it('are said by the README and the guide, in both languages, as the last run found them', () => {
    expect(page.SAID.map((w) => w.file)).toEqual([
      'README.md',
      'README.tr.md',
      'docs/guides/clients.md',
      'docs/guides/clients.tr.md',
    ]);
    expect(page.unsaid()).toEqual([]);
    expect(page.unsaid({ ...page.tried(), on: '2031-01-02' })).toHaveLength(4);
  });

  it('are retold by a new run where that run is said, and an earlier one beside it stays', () => {
    const where = { file: 'a.md', from: '## Tried', to: 'No model', clients: ['Codex CLI'] };
    const was = {
      appdyno: '1.0.0',
      on: '2026-01-01',
      tools: 28,
      clients: { 'Codex CLI': '0.1.0' },
    };
    const now = {
      appdyno: '1.1.0',
      on: '2026-02-02',
      tools: 29,
      clients: { 'Codex CLI': '0.2.0' },
    };
    const text = (v: string, on: string, cli: string, n: number) =>
      `Codex CLI 0.1.0 on 2026-01-01\n## Tried\nappdyno ${v} on ${on}: Codex CLI ${cli} listed the ${n} tools\nNo model. Codex CLI 0.1.0`;
    expect(page.retold(text('1.0.0', '2026-01-01', '0.1.0', 28), where, was, now)).toBe(
      text('1.1.0', '2026-02-02', '0.2.0', 29),
    );
    expect(() => page.retold('nothing of it', where, was, now)).toThrow('a.md has no "## Tried"');
  });
});
