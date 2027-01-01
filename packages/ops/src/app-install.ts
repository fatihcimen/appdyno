import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { reportProgress } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { approve, approveFetch } from './approval.js';
import { buildLines, buildsFound, packageFolders } from './builds-found.js';
import { checkApp, type Policy } from './policy.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';
import { readInside } from './writes.js';

/** A package by its name, as some are folders: what `install` takes in `path`, where another folder holds builds. */
const PACKAGE = /\.(apk|aab|apks|app|ipa|zip|xcarchive)\/?$/;

const isFolder = (path: string) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** The builds found, for `install` given no package: those this device takes first, each by the path that installs it. */
function offerBuilds(s: Session, folder?: string) {
  const builds = buildsFound((kind) => s.device.apps.installs?.includes(kind) ?? false, folder);
  const where = folder
    ? `in ${folder}`
    : "in Xcode's DerivedData, nor in a Gradle project build_and_run built";
  const t =
    builds.length > 0
      ? [
          'builds found, the newest this device takes first; install one by its path:',
          ...buildLines(builds),
        ].join('\n')
      : `no builds found ${where}: give path the .apk, .aab, .apks, .app, .ipa, .zip or .xcarchive to install`;
  return reply(t, { done: t, builds });
}

/**
 * A fresh install's first step, once the package passed all that can refuse here and before anything reaches the device:
 * the installed app uninstalled, with what it keeps there, which is asked of the person as `manage_app uninstall` is.
 * What the answer says of it; nothing where the app was not there.
 */
async function uninstallFirst(policy: Policy, s: Session, app: string) {
  // a phone of a device service is wiped before each install there
  if (s.device.cloud) return '';
  const state = await s.device.apps.appState(app).catch(() => undefined);
  if (state === 'not_installed') return '';
  const cost = await approve(policy, s, 'manage_app uninstall', app);
  reportProgress(`uninstalling ${app} first, with its data`);
  await s.device.apps.uninstall(app);
  cost();
  s.forgetProcess(app);
  return `uninstalled ${app} first, with all it kept on the device`;
}

/** An install that failed after its fresh uninstall says the app is gone, as it is. */
function gone(e: unknown, app: string) {
  const also = `; ${app} was uninstalled first, with its data, and is not on the device now`;
  if (e instanceof ToolError) return new ToolError(`${e.message}${also}`, e.code, e.hint);
  if (e instanceof DeviceError) return new DeviceError(e.code, `${e.message}${also}`, e.hint);
  return e;
}

/**
 * `manage_app install`: a package, one app's files together, or with neither the builds found, as with a folder that is
 * no package. The driver reads the file's own id before anything reaches the device: the answer names it, an allowlist
 * holds it, and `fresh` uninstalls the app then. A tool the package needs on this Mac is asked of the person first.
 * `older` puts an older version over a newer one with its data kept, where the device can: a person who compares two
 * builds says so, and a tool's call is refused one, as it may have named the wrong file.
 */
export async function installApp(
  policy: Policy,
  s: Session,
  { path, files, fresh, older }: { path?: string; files?: string[]; fresh?: boolean; older?: true },
  /** What the answer adds of the app now installed, by its id. */
  adds: (app: string) => string = () => '',
) {
  if (path && files)
    throw new ToolError('install takes path or files, not both', 'INVALID_ARGUMENT');
  // a list of one is the file by itself
  const given = files && files.length > 1 ? files : (files?.[0] ?? path);
  // what goes to a device comes from where a tool reads, from what Xcode built, as the builds offered are, or from the
  // person's downloads: a package, and no other file, is read there
  for (const f of [given ?? []].flat()) readInside(policy, f, packageFolders());
  if (!given || (typeof given === 'string' && !PACKAGE.test(given) && isFolder(given)))
    return offerBuilds(s, given);
  const named = [given].flat().join(', ');
  reportProgress(
    `installing ${[given]
      .flat()
      .map((f) => basename(f))
      .join(', ')}`,
  );
  let installed: string | undefined;
  let removed = '';
  const said = await s.device.apps
    .install(
      given,
      // the allowlist refuses at once, as a driver that does not wait would hear it
      (id) => {
        installed = policy.apps.length > 0 ? checkApp(policy, id) : id;
        if (fresh)
          return uninstallFirst(policy, s, id).then((said) => {
            removed = said;
          });
      },
      (what) => approveFetch(policy, s, what),
      older,
    )
    .catch((e: unknown) => {
      throw removed && installed ? gone(e, installed) : e;
    });
  if (said.length > 0 || removed) s.acted();
  // what it answered on the device is part of what happened: no read mode shortens this
  const it = `installed ${installed ? `${installed} from ` : ''}${named}${installed ? adds(installed) : ''}`;
  const t = [removed, it, ...said].filter(Boolean).join('\n');
  return reply(t, { done: t, ...(installed && { app: installed }) });
}
