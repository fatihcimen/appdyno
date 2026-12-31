import { mkdtempSync } from 'node:fs';
import { basename, join } from 'node:path';
import { dataPath, type AppData, type Pref, type ViewerControl } from '@appdyno/core';
import { prefWrite, prefWritten, type Policy } from '@appdyno/ops';
import { DATA_SAY, said } from './window-data-say.js';
import { undoable } from './window-undo.js';

/** A preference's value with its type; none where the key is not there. */
type Value = Omit<Pref, 'key'> | undefined;

/**
 * What a person changes of an app's data in the Data pane, each made at once as they ask it, with no question first, and
 * offered back as it was: a key's value before, and the file another took the place of. Both are kept in this process
 * and its own folder, `copies`, until the window closes, and a value the window shows hidden is not sent to it.
 */
export function dataWrites(
  policy: Policy,
  data: () => AppData,
  tell: (m: Record<string, unknown>) => void,
  o: {
    recording(): boolean;
    measuring(): boolean;
    copies: string;
    heldFor(app: string): Promise<string>;
    again(pkg: string, part: 'prefs' | 'files'): Promise<void>;
  },
) {
  /** A write stops the app, which a recording or a measure under way needs: why it is not made now is said. */
  const busy = () => {
    const why = o.recording() ? DATA_SAY.recording : o.measuring() ? DATA_SAY.measuring : undefined;
    if (why) tell({ ok: false, text: why });
    return why !== undefined;
  };

  /** One key written and read back, with what goes beside the answer. */
  const write = async (pkg: string, name: string, key: string, to: Value, more = {}) => {
    const own = data();
    await own.setPref(pkg, name, key, to);
    tell({ ok: true, text: await prefWritten(policy, own, pkg, name, key, to), ...more });
    await o.again(pkg, 'prefs');
  };

  /** A copy of the app's file at a path; none where it has no file there. */
  const copyOf = async (pkg: string, path: string) => {
    const folder = path.split('/').slice(0, -1).join('/');
    const had = (await data().files(pkg, folder)).find((e) => e.path === path);
    if (!had || had.folder) return undefined;
    const to = mkdtempSync(join(o.copies, 'was-'));
    await data().copyOut(pkg, [path], to);
    return join(to, path);
  };

  return {
    set: async (m: ViewerControl<'dataSet'>) => {
      if (busy()) return;
      const pkg = await o.heldFor(m.app);
      const asked = { app: pkg, path: m.file, key: m.key, value: m.value ?? null };
      const { name, typed, had } = await prefWrite(data(), asked);
      const was = had && { type: had.type, value: had.value };
      const back = () => (busy() ? undefined : write(pkg, name, m.key, was));
      await write(pkg, name, m.key, typed, undoable('dataSet', back));
    },

    push: async (m: ViewerControl<'dataPush'>) => {
      const pkg = await o.heldFor(m.app);
      const file = basename(m.file);
      const to = dataPath(m.folder ? `${m.folder}/${file}` : file);
      const was = await copyOf(pkg, to);
      await data().copyIn(pkg, m.file, to);
      const back = async () => {
        if (was) await data().copyIn(pkg, was, to);
        tell({ ok: true, text: said(DATA_SAY.restored, file) });
        await o.again(pkg, 'files');
      };
      tell({
        ok: true,
        text: said(was ? DATA_SAY.replaced : DATA_SAY.pushed, file, m.folder || pkg),
        ...(was && undoable('dataPush', back)),
      });
      await o.again(pkg, 'files');
    },
  };
}
