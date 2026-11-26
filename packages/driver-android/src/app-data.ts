import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type Adb, assertPkg, shq } from './adb.js';

export const DATA_MS = 600_000;

export type Shell = (command: string, ms?: number) => Promise<string>;

/** Only a debuggable build lets a shell in, and `run-as` says why not on its output. */
export async function dataOpen(sh: Shell, app: string) {
  const pkg = assertPkg(app);
  const said = (await sh(`run-as ${pkg} true`)).trim();
  if (said)
    throw new DeviceError(
      'UNSUPPORTED',
      `${pkg}'s data opens only on a debuggable build: ${said.slice(0, 200)}`,
    );
  return pkg;
}

/**
 * Where what goes into an app waits on the device for the app to read it: the app's own user must read it, so any app
 * could, and its name is one none of them can guess, new each time. Another app cannot list the folder it is in.
 */
export const stagedPath = () => `/data/local/tmp/appdyno-${randomBytes(16).toString('hex')}`;

/** A folder of ours on this Mac for the archive that carries an app's data, gone after. */
export async function withArchive(use: (file: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'appdyno-data-'));
  try {
    await use(join(folder, 'data.tar'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** An app's data on the device, its own `lib` link aside, as an archive the shell of a debuggable build writes. */
export async function downloadData(adb: Adb, serial: string, sh: Shell, app: string, to: string) {
  const pkg = await dataOpen(sh, app);
  const archive = await adb.execBuffer(serial, `run-as ${pkg} tar -cf - --exclude=./lib .`, {
    timeoutMs: DATA_MS,
  });
  await withArchive(async (file) => {
    writeFileSync(file, archive, { mode: 0o600 });
    await run('tar', ['-xf', file, '-C', to]);
  });
}

export async function replaceData(adb: Adb, serial: string, sh: Shell, app: string, from: string) {
  const pkg = await dataOpen(sh, app);
  const names = readdirSync(from);
  const remote = names.length ? stagedPath() : undefined;
  if (remote) {
    await withArchive(async (file) => {
      // by name, not `.`: that entry would put this folder's mode on the app's, and `run-as` then refuses it
      await run('tar', ['-cf', file, '-C', from, '--', ...names], {
        env: { ...process.env, COPYFILE_DISABLE: '1' },
      });
      await adb.run(['-s', serial, 'push', file, remote], DATA_MS);
    });
  }
  try {
    // the old data goes only once the app itself has read the new one
    if (remote) {
      const read = await sh(`run-as ${pkg} tar -tf ${remote} > /dev/null && echo read`);
      if (!/^read$/m.test(read))
        throw new DeviceError('INTERNAL', `${pkg} cannot read its data: ${read.slice(0, 200)}`);
    }
    await sh(`am force-stop ${pkg}`);
    const empty = 'find . -mindepth 1 -maxdepth 1 ! -name lib -exec rm -rf {} +';
    await sh(`run-as ${pkg} sh -c ${shq(empty)}`);
    const wrote = remote ? (await sh(`run-as ${pkg} tar -xf ${remote}`, DATA_MS)).trim() : '';
    if (wrote) throw new DeviceError('INTERNAL', `replacing ${pkg}'s data: ${wrote.slice(0, 200)}`);
  } finally {
    if (remote) await sh(`rm -f ${remote}`);
  }
}
