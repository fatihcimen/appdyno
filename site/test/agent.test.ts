import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { DEVICES, WORK } from '../src/components/landing/agent.ts';
import { words } from '../src/i18n/index.ts';

test('each kind of work, and of device, leads to a page the docs have in both languages', () => {
  for (const [kind, path] of [...Object.entries(WORK), ...Object.entries(DEVICES)]) {
    const page = /^\/docs\/(.+)\/$/.exec(path)?.[1];
    assert.ok(page, `${kind} leads to ${path}, which is no page of the docs`);
    for (const end of ['.md', '.tr.md'])
      assert.ok(existsSync(new URL(`../../docs/${page}${end}`, import.meta.url)), page + end);
  }
});

test('each kind of work has its words and its tools in both languages, and the same tools', () => {
  for (const kind of Object.keys(WORK) as (keyof typeof WORK)[]) {
    assert.ok(words.en.agent.items[kind].name && words.tr.agent.items[kind].name, kind);
    assert.deepEqual(words.tr.agent.items[kind].tools, words.en.agent.items[kind].tools);
  }
});
