import { opsFor, DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import { askedHelp, FIRST_LOOK, noCommand } from '../src/help.js';
import { COMMANDS } from '../src/usage.js';

const ops = opsFor(new ServerContext(DEFAULT_POLICY, []));

describe('appdyno with no command', () => {
  it('fits a first look: 15 lines at most, none past a terminal, in four groups', () => {
    const lines = FIRST_LOOK.split('\n');
    expect(lines.length).toBeLessThanOrEqual(15);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(80);
    expect(lines[0]).toBe('usage: appdyno <command> [flags]');
    expect(lines.flatMap((l) => /^(\S.*?) {2,}\S/.exec(l)?.[1] ?? [])).toEqual([
      'Start',
      'Test',
      'Measure',
      'For an agent',
    ]);
    expect(lines.at(-1)).toContain('appdyno help --all');
  });

  it('names only commands there are', () => {
    const named = FIRST_LOOK.split('\n').flatMap(
      (l) => /^(?:\S.*?)? {2,}([a-z-]+) {2,}\S/.exec(l)?.[1] ?? [],
    );
    expect(named).toEqual([
      'install',
      'demo',
      'hub',
      'doctor',
      'devices',
      'test',
      'run-flow',
      'perf',
      'mcp',
    ]);
    for (const n of named) expect(noCommand(n, ops), n).toBeUndefined();
  });
});

describe('the whole help', () => {
  it('is asked for by --all, the first look without it, and a command by its name', () => {
    expect(askedHelp(undefined, [])).toBe('first');
    for (const word of ['help', '--help', '-h']) {
      expect(askedHelp(word, []), word).toBe('first');
      expect(askedHelp(word, ['--all']), word).toBe('whole');
    }
    expect(askedHelp('help', ['devices'])).toEqual(['devices', '--help']);
    expect(askedHelp('help', ['perf', 'compare'])).toEqual(['perf', 'compare', '--help']);
    expect(askedHelp('devices', ['--help'])).toBeUndefined();
    expect(askedHelp('devices', [])).toBeUndefined();
  });
});

describe('a mistyped command', () => {
  it.each([
    ['devcies', 'devices'],
    ['instal', 'install'],
    ['docter', 'doctor'],
    ['run-flwo', 'run-flow'],
    ['tap_screen', 'tap-screen'],
    ['Test', 'test'],
    ['screenshot', 'take-screenshot'],
    ['flow', 'run-flow'],
  ])('is named, with the nearest real one: %s', (typed, meant) => {
    expect(noCommand(typed, ops)).toBe(
      `no command ${typed}. Did you mean ${meant}? appdyno help --all lists them all.`,
    );
  });

  it.each(['xyzzy', 'go', '--device'])('is named alone where none is near: %s', (typed) => {
    expect(noCommand(typed, ops)).toBe(`no command ${typed}. appdyno help --all lists them all.`);
  });

  it('is none that a table or an operation has', () => {
    const words = Object.keys(COMMANDS).map((n) => n.split(' ')[0] ?? n);
    for (const known of [...words, 'perf', 'tap-screen', 'use-device'])
      expect(noCommand(known, ops), known).toBeUndefined();
  });
});
