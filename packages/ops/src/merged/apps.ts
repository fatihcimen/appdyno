import { z } from 'zod';
import { PROCESS_ACTIONS } from '../app-process.js';
import type { Pieces } from '../catalog.js';
import { mergeOp } from '../merge.js';
import { beyond, DESTRUCTIVE, refuseGiven } from '../tool.js';

export const manageApp = ({
  app,
  terminate_app: stop,
  app_process: proc,
}: Pick<Pieces, 'app' | 'terminate_app' | 'app_process'>) =>
  mergeOp({
    name: 'manage_app',
    title: 'Manage apps',
    description:
      "Install, stop, reset and list the apps of a device, set their permissions, or build one and run it. Starting an app is launch_app's, its files and preferences transfer_files'. uninstall and clear delete the app's data for good, so they ask the person first, as do revoke, a build and install with fresh: true. An install over the app, and stop, keep them. Returns the list, the state or what was done; build_and_run the screen after.",
    words: {
      action:
        'clear: its data; suspend, resume, signal, await_exit: on an iPhone; run_job: Android, a job now',
      path: 'install: .apk .aab .ipa .zip…, none: builds found; build_and_run: an Xcode or Gradle project',
      files: 'install: an .apk with its .dm, or split APKs',
      fresh: 'install: uninstall it first, with its data',
      service: 'location, photos… or a job id; a wrong word lists them',
      scheme: 'build_and_run: the scheme, or Gradle module',
      configuration: 'build_and_run: as Debug, or a Gradle variant',
      args: 'build_and_run: launch arguments; signal: as SIGTERM',
      env: "build_and_run: the app's, { NAME: value }",
      all: 'list: system apps too',
      background: 'stop: end it as the system does, state kept',
    },
    input: z
      .object({
        action: z.enum(
          [
            ...app.input.shape.action.exclude(['download_data', 'replace_data']).options,
            'stop',
            ...PROCESS_ACTIONS,
          ],
          {
            // what a caller reaches for here, and where it is
            error: (x) =>
              x.input === 'launch'
                ? 'manage_app has no launch: launch_app starts an app, and with restart: true starts it fresh'
                : undefined,
          },
        ),
        ...app.input.omit({ action: true }).shape,
        ...stop.input.shape,
      })
      .strict(),
    // a project's build fetches what the project names
    annotations: beyond(DESTRUCTIVE),
    parts: [app, stop, proc],
    pick: ({ action, background, ...a }) => {
      if (action === 'stop') return [stop, { ...a, background }];
      const own = PROCESS_ACTIONS.find((x) => x === action);
      return own ? [proc, { ...a, action: own }] : [app, { ...a, action, background }];
    },
  });

export const transferFiles = ({
  app,
  device_setting: setting,
  app_data: data,
}: Pick<Pieces, 'app' | 'device_setting' | 'app_data'>) =>
  mergeOp({
    name: 'transfer_files',
    title: 'Transfer files',
    description:
      "File transfer between this Mac and a device: download or upload an app's data, look into a part of it, or add photos. push replaces all the app's data and stops it, so it asks the person first: pull before it if the old data matters. For one value or table, prefs and sql are quicker. A preference set here goes back at the session's end, as media on Android does. app may be an App Group, group.… Installing an .apk or .ipa is manage_app's. Returns what moved or was read.",
    words: {
      action:
        'pull: all data to folder path; push: folder path in its place; media: photos, videos, vCards at path; list: files, sizes; prefs; sql: tables',
      path: "pull: a new or empty folder; list, prefs, sql: in the app's data",
      key: 'prefs: the one to read or set',
      value:
        'prefs: to set, null removes (asks); sql: a SELECT, on a copy; list: levels, default 2',
    },
    input: z
      .object({
        action: z.enum(['pull', 'push', 'media', 'list', 'prefs', 'sql']),
        path: z.string().max(1_000).optional(),
        app: app.input.shape.app,
        key: data.input.shape.key,
        value: data.input.shape.value,
      })
      .strict(),
    annotations: DESTRUCTIVE,
    parts: [app, setting, data],
    pick: ({ action, path, app: id, key, value }) => {
      if (action === 'media' || action === 'pull' || action === 'push')
        refuseGiven({ key, value }, action, 'key and value go with list, prefs and sql');
      if (action === 'media')
        return [setting, { name: 'media', value: path, app: id }, { value: 'path' }];
      if (action === 'pull' || action === 'push')
        return [
          app,
          { action: action === 'pull' ? 'download_data' : 'replace_data', path, app: id },
        ];
      return [data, { action, path, app: id, key, value }];
    },
  });

const INSIDE = ['web', 'rn', 'ax'] as const;

export const inspectApp = ({
  webview: web,
  react_native: rn,
  inspector: ax,
}: Pick<Pieces, 'webview' | 'react_native' | 'inspector'>) =>
  mergeOp({
    name: 'inspect_app',
    title: 'Inside an app',
    description:
      "Reach inside an app where read_screen cannot see: a web view's page, a React Native app's console, or an iPhone with no test runner. web_ is for web views of a simulator or a debuggable Android app, rn_ for a debug app by Metro on this Mac, ax_ for an iPhone by its accessibility service. A native element is tap_screen's. web_click, web_eval, rn_reload and ax_press act on the app, and nothing puts that back. Returns the listing, the value or what was done.",
    words: {
      action:
        'web_elements: the DOM, at tap coordinates; web_measure: box, style; rn_logs: the JS console; ax_press: asks the person',
      app: 'web_: default the selected app',
      page: 'web_: its id, or part of its title or URL; default the one shown',
      selector: 'web_click, web_measure: CSS, as #buy',
      js: 'web_eval: code to run; its value comes back',
      metro: "rn_: Metro's address on this Mac",
      target: 'rn_logs, rn_reload: the id in rn_targets',
      ms: 'rn_logs: ms to listen, 100 to 40000',
      name: "ax_press: the element's words or id, from ax_list",
    },
    input: z
      .object({
        action: z.enum([
          'web_pages',
          'web_elements',
          'web_click',
          'web_eval',
          'web_measure',
          'rn_targets',
          'rn_logs',
          'rn_reload',
          'rn_dev_menu',
          'ax_list',
          'ax_press',
        ]),
        ...web.input.pick({ app: true }).shape,
        ...web.input.omit({ action: true }).shape,
        ...rn.input.omit({ action: true }).shape,
        ...ax.input.omit({ action: true }).shape,
      })
      .strict(),
    // a web view's page is the web's, and a script in it reaches what the page can
    annotations: beyond(DESTRUCTIVE),
    parts: [web, rn, ax],
    // an action is its part's own word behind what it reaches into
    pick: ({ action, ...a }) => {
      const inside = INSIDE.findIndex((word) => action.startsWith(`${word}_`));
      const part = ([web, rn, ax] as const)[inside] ?? web;
      return [part, { ...a, action: action.slice(action.indexOf('_') + 1) }];
    },
  });
