import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onHost } from '@appdyno/testing/fake-host.js';
import { expect, it, vi } from 'vitest';
import { alertOf } from '../src/alert.js';

it('sounds and shows nothing for a hand_off on a server run --silent or with APPDYNO_SILENT=1', () => {
  expect(alertOf(true, {})).toBeUndefined();
  expect(alertOf(undefined, { APPDYNO_SILENT: '1' })).toBeUndefined();
  expect(alertOf(false, { APPDYNO_SILENT: '1' })).toBeUndefined();
  expect(alertOf(undefined, {})).toBeTypeOf('function');
  expect(alertOf(undefined, { APPDYNO_SILENT: '0' })).toBeTypeOf('function');
});

it('is silent in every server a device suite starts, which takes the environment of its run', () => {
  const config = readFileSync(
    join(import.meta.dirname, '../../../vitest.device.config.ts'),
    'utf8',
  );
  expect(config).toMatch(/\benv: \{ APPDYNO_SILENT: '1' \}/);
});

it("on Linux writes the request on the terminal, on stderr, as stdout is a server's channel", async () => {
  const written = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  // were it taken for a Mac, its sound and notification would find no program to run
  vi.stubEnv('PATH', mkdtempSync(join(tmpdir(), 'appdyno-no-sound-')));
  try {
    await onHost('linux', () => alertOf(undefined, {})?.('Use Face ID on the phone'));
    expect(written).toHaveBeenCalledWith('appdyno needs you: Use Face ID on the phone\n');
  } finally {
    written.mockRestore();
    vi.unstubAllEnvs();
  }
});
