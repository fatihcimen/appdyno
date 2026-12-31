import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { afterEach, describe, expect, it } from 'vitest';
import { clientApp, CLIENTS } from '../src/clients.js';

const made: string[] = [];

/** A folder of applications that holds these. */
const folder = (...apps: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-apps-'));
  made.push(dir);
  for (const app of apps) mkdirSync(join(dir, `${app}.app`));
  return dir;
};

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("a client's app on this Mac", () => {
  it('is the one in Applications that has its name', () => {
    const mine = folder('Acme Agent');
    expect(clientApp('Acme Agent', [folder(), mine])).toBe(join(mine, 'Acme Agent.app'));
    expect(clientApp('Acme Agent', [folder('Acme')])).toBeUndefined();
  });

  it.each(CLIENTS.filter((c) => c.app))('of $name goes by another name', (client) => {
    const names = must(client.app, 'its names');
    for (const name of names) {
      const mine = folder(name);
      expect(clientApp(client.short ?? client.name, [mine])).toBe(join(mine, `${name}.app`));
    }
    // the first of them, where both are here
    const all = folder(...names);
    expect(clientApp(client.short ?? client.name, [all])).toBe(join(all, `${names[0] ?? ''}.app`));
  });

  it('is looked for nowhere else, whatever a client calls itself', () => {
    const mine = folder('Acme');
    expect(clientApp('../Acme', [join(mine, 'Utilities')])).toBeUndefined();
    expect(clientApp('', [mine])).toBeUndefined();
  });
});
