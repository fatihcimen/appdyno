import { writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { dataPath, run, type AppData, type DataEntry, type Pref } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type Adb, shq } from './adb.js';
import { DATA_MS, dataOpen, withArchive, type Shell } from './app-data.js';
import { EMPTY_PREFS, prefsOfXml, withPref } from './app-prefs.js';

/** What leads each file's text in one read of them all. */
const MARK = '@@appdyno@@ ';
/** A key only an encrypted preferences file holds: its keys and values are the app's cipher. */
const ENCRYPTED = '__androidx_security_crypto_encrypted_prefs_';

/** A SharedPreferences file by its name, as a caller gives it, with or without `.xml`. */
function prefsFile(name: string) {
  const bare = name.replace(/\.xml$/, '');
  if (!/^[\w.-]+$/.test(bare))
    throw new DeviceError('INVALID_ARGUMENT', `not a preferences file: ${name}`);
  return `shared_prefs/${bare}.xml`;
}

/** `stat`'s line for each, size/kind/path, as `find` hands them over: the path is the rest of the line. */
const STAT_LINE = /^(\d+)\/([^/]+)\/\.\/?(.*)$/;

/**
 * A debuggable app's data on an Android device, by `run-as`, which only such a build lets in: its own `lib` link
 * aside. A release build is refused with what `run-as` says.
 */
export class AndroidData implements AppData {
  readonly longs = true;

  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    private readonly sh: Shell,
  ) {}

  async files(app: string, path: string) {
    const pkg = await dataOpen(this.sh, app);
    const from = dataPath(path);
    const out = await this.sh(
      `run-as ${pkg} find ${shq(from ? `./${from}` : '.')} -path ./lib -prune -o -exec stat -c %s/%F/%n {} +`,
      DATA_MS,
    );
    const entries: DataEntry[] = [];
    for (const line of out.split('\n')) {
      const [, size = '0', kind = '', at = ''] = STAT_LINE.exec(line.trimEnd()) ?? [];
      if (!at) continue;
      entries.push(
        kind === 'directory'
          ? { path: at, size: 0, folder: true }
          : { path: at, size: Number(size) },
      );
    }
    return entries;
  }

  async copyOut(app: string, paths: string[], to: string) {
    const pkg = await dataOpen(this.sh, app);
    const named = paths.map((p) => shq(dataPath(p))).join(' ');
    const archive = await this.adb.execBuffer(this.serial, `run-as ${pkg} tar -cf - ${named}`, {
      timeoutMs: DATA_MS,
    });
    await withArchive(async (file) => {
      writeFileSync(file, archive, { mode: 0o600 });
      await run('tar', ['-xf', file, '-C', to]);
    });
  }

  async copyIn(app: string, from: string, path: string) {
    const pkg = await dataOpen(this.sh, app);
    const to = dataPath(path);
    const remote = `/data/local/tmp/appdyno-in-${pkg}`;
    await this.adb.run(['-s', this.serial, 'push', from, remote], DATA_MS);
    try {
      // the app's own user reads it, as a file of this Mac's may be this user's alone
      await this.sh(`chmod 644 ${remote}`);
      const dir = dirname(to);
      const put = `${dir === '.' ? '' : `mkdir -p ${shq(dir)} && `}cp ${remote} ${shq(to)}`;
      const said = (await this.sh(`run-as ${pkg} sh -c ${shq(put)}`)).trim();
      if (said) throw new DeviceError('INTERNAL', `putting ${to}: ${said.slice(0, 200)}`);
    } finally {
      await this.sh(`rm -f ${remote}`);
    }
  }

  async prefs(app: string, name?: string) {
    const pkg = await dataOpen(this.sh, app);
    const which = name ? shq(prefsFile(name)) : 'shared_prefs/*.xml';
    const read = `for f in ${which}; do [ -f "$f" ] && echo "${MARK}$f" && cat "$f"; done; echo "${MARK}datastore"; ls files/datastore 2>/dev/null`;
    const parts = (await this.sh(`run-as ${pkg} sh -c ${shq(read)}`, DATA_MS)).split(MARK).slice(1);
    const files = [];
    const unread: string[] = [];
    for (const part of parts) {
      const [file = '', ...rest] = part.split('\n');
      const text = rest.join('\n');
      if (file === 'datastore') {
        for (const f of rest.filter((l) => /[._]pb$/.test(l.trim())))
          unread.push(`files/datastore/${f.trim()}: DataStore, which only the app reads`);
      } else if (text.includes(ENCRYPTED)) {
        unread.push(`${file}: encrypted, which only the app reads`);
      } else {
        files.push({
          name: file.replace(/^shared_prefs\//, '').replace(/\.xml$/, ''),
          prefs: prefsOfXml(text),
        });
      }
    }
    return { files, unread };
  }

  /**
   * The file edited on this Mac and put back whole, with the app stopped: a backup SharedPreferences left would be read
   * in its place. Not by the shell's input: adb ends the command as that input ends, before what follows it runs.
   */
  async setPref(app: string, name: string, key: string, value?: Omit<Pref, 'key'>) {
    const pkg = await dataOpen(this.sh, app);
    const file = prefsFile(name);
    await this.sh(`am force-stop ${pkg}`);
    const now = await this.sh(`run-as ${pkg} sh -c ${shq(`[ ! -f ${file} ] || cat ${file}`)}`);
    const text = withPref(now.includes('<map') ? now : EMPTY_PREFS, key, value);
    await withArchive(async (local) => {
      writeFileSync(local, text, { mode: 0o600 });
      await this.copyIn(app, local, `${file}.appdyno`);
    });
    const said = await this.sh(
      `run-as ${pkg} sh -c ${shq(`mv ${file}.appdyno ${file} && rm -f ${file}.bak`)}`,
    );
    if (said.trim())
      throw new DeviceError('INTERNAL', `writing ${file}: ${said.trim().slice(0, 200)}`);
  }
}
