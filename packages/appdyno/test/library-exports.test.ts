import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

describe("the library's entry point", () => {
  it('exports every type its connect and its answers are written in', () => {
    const declared = [...source('library.ts').matchAll(/^export (?:type|function) (\w+)/gm)].map(
      (m) => m[1],
    );
    const exported = source('index.ts');
    expect(declared.length).toBeGreaterThan(10);
    expect(declared.filter((name) => !new RegExp(`\\b${String(name)}\\b`).test(exported))).toEqual(
      [],
    );
  });

  it('publishes the types of each file it exports from', () => {
    const bundle = readFileSync(new URL('../scripts/bundle.mjs', import.meta.url), 'utf8');
    const kept = /const PUBLIC = \[([^\]]*)\]/.exec(bundle)?.[1];
    const from = [...source('index.ts').matchAll(/from '\.\/([\w-]+)\.js'/g)].map(
      (m) => `'${String(m[1])}.d.ts'`,
    );
    expect(from.length).toBeGreaterThan(1);
    expect(from.filter((f) => !kept?.includes(f))).toEqual([]);
  });
});
