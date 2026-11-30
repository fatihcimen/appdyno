import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { install, notKept, WAS } from '../scripts/additive.mjs';

/** A folder with one entry's types. */
function types(text: string) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-types-'));
  writeFileSync(join(dir, 'index.d.ts'), text);
  return dir;
}

describe('the types a release published', () => {
  it('are kept where a field, a member, a value or an option is added, and lost where one is taken or retyped', () => {
    const project = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
    mkdirSync(join(project, 'node_modules'));
    install(
      project,
      WAS,
      types(`export type Field = { a: string; b?: number };
export type Member = { m(): void };
export type Value = 'x' | 'y';
export type Option = { at: (o?: { n?: number }) => void };
export type Generic<T> = { v: T };
export declare function grown(a: string): void;
export interface Tools {
  kept: { args: { x?: string }; data: { r: string } };
  changed: { args: { y?: number }; data: { s: string } };
  gone: { args: { z?: string }; data: { t: string } };
}
export type Removed = { a: string; b?: number };
export type Retyped = { a: string };
export type Required = { a?: string };
export type NewRequired = { a: string };
export type Narrowed = 'x' | 'y';
export declare function asked(a: string): void;
export type Gone = { a: string };
`),
    );
    install(
      project,
      'appdyno',
      types(`export type Field = { a: string; b?: number; c?: boolean };
export type Member = { m(): void; n(): Promise<string> };
export type Value = 'x' | 'y' | 'z';
export type Option = { at: (o?: { n?: number; s?: string }) => void };
export type Generic<T> = { v: T; w?: T };
export declare function grown(a: string, o?: { n?: number }): void;
export interface Tools {
  kept: { args: { x?: string; more?: boolean }; data: { r: string; id: string } };
  changed: { args: { y: number }; data: { s: number } };
  added: { args: object; data: object };
}
export type Removed = { a: string };
export type Retyped = { a: number };
export type Required = { a: string };
export type NewRequired = { a: string; b: number };
export type Narrowed = 'x';
export declare function asked(a: string, b: string): void;
`),
    );
    expect(notKept(project, { 'dist/index.d.ts': 'appdyno' }).sort()).toEqual(
      [
        'Tools',
        'Tools.changed args',
        'Tools.changed data',
        'Tools.gone args',
        'Tools.gone data',
        'Removed',
        'Retyped',
        'Required',
        'NewRequired',
        'Narrowed',
        'asked',
        'Gone',
      ]
        .map((name) => `appdyno ${name}`)
        .sort(),
    );
  });

  it('hold a member that calls a tool by the calls it takes, and what it answers as each tool answers', () => {
    const project = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
    mkdirSync(join(project, 'node_modules'));
    const face = (
      tools: string,
      asked: string,
      close: string,
      returned: string,
    ) => `export interface Tools {
${tools}
}
export type ToolName = keyof Tools & string;
export type Answer<N extends ToolName> = { text: string; data: Tools[N]['data'] };
export type Held = {
  tool<N extends ToolName>(name: N, args: Tools[N]['args']): Promise<Answer<N>>;
  close(): Promise<{ cleanup: string[] }>;
};
export type Asked = { tool<N extends ToolName>(name: N, args: Tools[N]['args']${asked}): Promise<Answer<N>> };
export type Sibling = {
  tool<N extends ToolName>(name: N, args: Tools[N]['args']): Promise<Answer<N>>;
  close(): Promise<{ cleanup: ${close} }>;
};
export type Returned = { tool<N extends ToolName>(name: N, args: Tools[N]['args']): Promise<${returned}> };
`;
    install(
      project,
      WAS,
      types(
        face(`  t: { args: { x?: string }; data: { r: string } };`, '', 'string[]', 'Answer<N>'),
      ),
    );
    install(
      project,
      'appdyno',
      types(
        face(
          `  t: { args: { x?: string; more?: boolean }; data: { r: string; id: string } };
  added: { args: object; data: object };`,
          ', options: { n: number }',
          'number',
          'void',
        ),
      ),
    );
    expect(notKept(project, { 'dist/index.d.ts': 'appdyno' }).sort()).toEqual(
      ['appdyno Asked.tool', 'appdyno Returned.tool answer', 'appdyno Sibling'].sort(),
    );
  });
});
