import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { BASELINE_FILE, nextStep } from '@appdyno/core';
import { dropOf, maskOf, stepLine, throttleWords, type FlowStep } from '@appdyno/flows';
import { LOCALE_SETTINGS } from '@appdyno/protocol';
import { HAR_DIR } from '../network-save.js';
import { LONG_PRESS_MS } from '../step-schemas.js';
import { ToolError } from '../tool.js';
import { HIDE_KEYBOARD } from '../touch.js';
import { atMost } from './long-wait.js';
import { projectRoot } from './prepare.js';
import { defined } from './shared.js';

/**
 * How long a replayed step waits for its target, and an assert for its check: a CI machine under load
 * is slower than the session it was recorded in, and a step that reads a settled screen too early fails
 * for nothing. A miss costs this long and then stops.
 */
export const REPLAY_WAIT_MS = 10_000;

/** Where a `screenshot` step saves when the run keeps nothing of its own. */
export const SHOTS_DIR = 'appdyno-screenshots';

/** What a step needs of its run beyond its line. */
export type StepPlace = {
  /** The flow's file: its folder holds `baselines`, where a step of a flow it runs has its own file's. */
  file: string;
  /** Where a `screenshot` step saves. */
  shots: string;
  /** A person's `--update-baselines`: a `visual` step saves its baseline in place of comparing. */
  update: boolean;
  /** The rules the run's `mock` steps have added so far, each as its line. */
  mocked: string[];
  /** Of `mocked`, those a file made, a recording's or a scenario's: a `mock` step's own rule goes before them. */
  made: string[];
  /** Of `made`, the scenario's that holds: a `mock from=` of another `.rules` file takes their place. */
  scenario: string[];
  /** A `request` step of the run reads a body: the capture its `mock` and `network` steps start or find keeps them. */
  bodies?: boolean;
  /** The request a `request` step looks past: the capture's newest as the run began, while that capture runs. */
  after?: () => number | undefined;
};

/** What has a run at a terminal write the baselines its steps compare with. */
const UPDATING = 'this command with --update-baselines';

/** A `visual` step's comparison, refused before the run when there is nothing to compare with. */
function visualCall(st: FlowStep, at: StepPlace): Record<string, unknown> {
  const dir = join(dirname(st.file ?? at.file), 'baselines');
  const file = join(dir, `${String(st.args.name)}.png`);
  if (!at.update && !existsSync(file))
    throw new ToolError(
      `${st.file ?? at.file}:${st.line}: no baseline ${file}: ${nextStep('check_screen', { check: 'visual_baseline', name: st.args.name, dir }, UPDATING)} saves it`,
      'NOT_FOUND',
    );
  return {
    check: at.update ? 'visual_baseline' : 'visual',
    name: st.args.name,
    dir,
    ...defined({
      tolerance: st.args.tolerance,
      masks: (st.args.mask as string[] | undefined)?.map((m) => maskOf(m)),
    }),
  };
}

/**
 * An `audit` step's accessibility baseline: the file `baseline=` names, from the project's root, which must be there
 * unless the run writes it; else the project's own where it has one. With `--update-baselines` the step writes it.
 */
function a11yBaselineOf(st: FlowStep, at: StepPlace) {
  const named = st.args.baseline as string | undefined;
  const file = resolve(projectRoot(dirname(st.file ?? at.file)), named ?? BASELINE_FILE);
  if (existsSync(file)) return file;
  if (named === undefined) return undefined;
  if (at.update) return file;
  throw new ToolError(
    `${st.file ?? at.file}:${st.line}: no accessibility baseline ${file}: ${nextStep('check_screen', { check: 'accessibility_baseline', baseline: file }, UPDATING)} writes it`,
    'NOT_FOUND',
  );
}

/** A `mock` step's rule as `capture_network` takes it: its line, a file it answers with found from the flow's folder. */
export function mockLine(st: FlowStep, at: Pick<StepPlace, 'file'>) {
  const body = st.args.body;
  const placed =
    typeof body === 'string' && body.startsWith('@')
      ? `@${resolve(dirname(st.file ?? at.file), body.slice(1))}`
      : body;
  const args = { ...st.args, ...(placed !== undefined && { body: placed }) };
  // a step's name is the flow's, and no part of the rule
  const { id: _id, ...rule } = st;
  return stepLine({ ...rule, args }).replace(/^mock /, '');
}

/**
 * A file a `mock from=` names: from the flow's folder, or, where that has none, where `save` writes one by a bare name
 * and a scenario's rules are kept, under the folder the run started in.
 */
function nearFlow(st: FlowStep, at: Pick<StepPlace, 'file'>, name: string) {
  const near = resolve(dirname(st.file ?? at.file), name);
  const kept = resolve(HAR_DIR, name);
  return !existsSync(near) && existsSync(kept) ? kept : near;
}

/** `NAME=value` words as a record, the name up to the first `=`. */
const pairs = (words: unknown) =>
  words &&
  Object.fromEntries(
    (words as string[]).map((w): [string, string] => [
      w.slice(0, w.indexOf('=')),
      w.slice(w.indexOf('=') + 1),
    ]),
  );

/** An `audit` step's check, against the flow's baseline file where it has one, written by a run that updates it. */
function auditCall(st: FlowStep, at: StepPlace): Record<string, unknown> {
  const a = st.args;
  // a language is the run's own to start the flow in again: check_screen takes the device's settings
  const settings = (a.settings as string | undefined)
    ?.split(',')
    .filter((x) => !(LOCALE_SETTINGS as readonly string[]).includes(x));
  const baseline = a11yBaselineOf(st, at);
  return {
    check: baseline && at.update ? 'accessibility_baseline' : 'accessibility',
    ...defined({
      types: (a.types as string | undefined)?.split(','),
      standard: a.standard,
      settings: settings?.length ? settings : undefined,
      baseline,
    }),
  };
}

/** A setting's value; a route's file is found beside the flow that names it, as its other files are. */
const routeFile = (st: FlowStep, at: StepPlace) => {
  const value = st.args.value as string | undefined;
  return st.args.name === 'location' && value?.toLowerCase().endsWith('.gpx')
    ? resolve(dirname(st.file ?? at.file), value)
    : value;
};

/** One step as the op it runs through. */
export function opCall(st: FlowStep, at: StepPlace): [string, Record<string, unknown>] {
  const a = st.args;
  // said both ways: a start with nothing said keeps them, and a measured run is not to pay for what no step reads
  const kept = { bodies: at.bodies === true };
  const target = {
    ...(st.selector && { selector: st.selector }),
    ...(a.x !== undefined && { x: a.x, y: a.y }),
  };
  switch (st.action) {
    case 'launch': {
      // arguments and an environment start the app anew, as launch_app takes them
      return [
        'launch_app',
        defined({
          app: a.app,
          args: a.arg,
          env: pairs(a.env),
          language: a.language,
          probe: a.probe,
        }),
      ];
    }
    case 'stop':
      return [
        'manage_app',
        { action: 'stop', ...defined({ app: a.app, background: a.background }) },
      ];
    case 'clear':
      return ['manage_app', { action: 'clear', ...defined({ app: a.app }) }];
    case 'tap':
      return ['tap_screen', target];
    case 'long_press':
      // a hold no step times is the press's own
      return ['tap_screen', { ...target, holdMs: a.durationMs ?? LONG_PRESS_MS }];
    case 'double_tap':
      return ['tap_screen', { ...target, count: 2 }];
    case 'drag':
      return [
        'swipe_screen',
        {
          ...target,
          to: dropOf(String(a.to)),
          ...defined({ holdMs: a.holdMs, durationMs: a.durationMs }),
        },
      ];
    case 'push':
      return [
        'send_push',
        defined({
          type: a.type,
          app: a.app,
          title: a.title,
          body: a.body,
          image: a.image,
          data: pairs(a.data),
          payload: a.payload,
        }),
      ];
    case 'web_click':
      return [
        'inspect_app',
        { action: 'web_click', selector: a.css, ...defined({ page: a.page }) },
      ];
    case 'type':
      return [
        'type_text',
        { text: a.text, ...target, ...defined({ replace: a.replace, submit: a.submit }) },
      ];
    case 'press_key':
      return ['press_key', { key: a.key, ...defined({ count: a.count }) }];
    case 'swipe':
      return [
        'swipe_screen',
        {
          direction: a.direction,
          ...target,
          ...defined({ distance: a.distance, durationMs: a.durationMs, exact: a.exact }),
        },
      ];
    case 'scroll_to':
      return [
        'swipe_screen',
        { until: st.selector, ...defined({ direction: a.direction, maxSwipes: a.maxSwipes }) },
      ];
    case 'wait_for':
      return [
        'check_element',
        {
          ...target,
          ...(a.gone === true && { check: 'absent' }),
          timeoutMs: atMost(Number(a.timeoutMs ?? REPLAY_WAIT_MS)),
        },
      ];
    case 'assert':
      return [
        'check_element',
        {
          ...target,
          ...defined({ check: a.check, equals: a.equals, expect: a.expect }),
          timeoutMs: atMost(Number(a.timeoutMs ?? REPLAY_WAIT_MS)),
        },
      ];
    case 'open_link':
      return ['open_link', defined({ url: a.url, settings: a.settings })];
    case 'set_location':
      return ['set_device', { name: 'location', value: `${String(a.lat)},${String(a.lon)}` }];
    case 'alert':
      return ['answer_alert', { answer: a.answer }];
    case 'hide_keyboard':
      return ['press_key', { key: HIDE_KEYBOARD }];
    case 'screenshot':
      // a run again, a retry or a journey's next iteration takes the picture anew
      return [
        'take_screenshot',
        { file: join(at.shots, `${String(a.name)}.png`), overwrite: true, inline: false },
      ];
    case 'visual':
      return ['check_screen', visualCall(st, at)];
    case 'setting':
      // a name a variable gave is known only here: a flow saves no passcode by any spelling
      if (a.name === 'passcode')
        throw new ToolError('setting passcode: a flow holds no passcode', 'INVALID_ARGUMENT');
      // photos into the gallery are a setting of a flow, and a transfer of the tools
      return a.name === 'media'
        ? ['transfer_files', { action: 'media', path: a.value, ...defined({ app: a.app }) }]
        : [
            'set_device',
            defined({ name: a.name, value: routeFile(st, at), app: a.app, title: a.title }),
          ];
    case 'mock': {
      // added to the rules there, before those a file made, and taken out when the run of its file ends
      if (a.request !== undefined)
        return [
          'capture_network',
          { action: 'mock', rules: [mockLine(st, at), ...at.made], add: true, ...kept },
        ];
      // a file of answers or of a scenario's rules is found from the flow's folder, as a rule's own file is
      const from =
        typeof a.from === 'string' && !/^\d+$/.test(a.from) ? nearFlow(st, at, a.from) : a.from;
      return [
        'capture_network',
        { action: 'mock', ...defined({ from, unmatched: a.unmatched }), ...kept },
      ];
    }
    case 'network':
      return [
        'capture_network',
        a.name === 'throttle'
          ? { action: 'throttle', throttle: throttleWords(a), ...kept }
          : { action: 'mock', strict: a.value !== 'off', ...kept },
      ];
    case 'request':
      return [
        'capture_network',
        {
          action: 'check',
          ...defined({
            contains: a.part,
            method: a.method,
            status: a.status,
            has: a.has,
            absent: a.none,
            count: a.count,
            after: at.after?.(),
          }),
          timeoutMs: a.timeoutMs ?? REPLAY_WAIT_MS,
        },
      ];
    case 'clipboard':
      // a check of what it holds is the run's own: see `checkHere`
      return ['set_device', { name: 'clipboard', value: a.text }];
    case 'notification':
      // a wait for one is the run's own: see `checkHere`
      return ['read_logs', { source: 'notifications', contains: a.contains }];
    case 'audit':
      return ['check_screen', auditCall(st, at)];
    case 'wait':
      // the run's own: see `checkHere`
      throw new ToolError(`wait ${String(a.ms)} is the run's own, by no tool`, 'INVALID_ARGUMENT');
    case 'prepare':
      throw new ToolError(
        `prepare ${String(a.name)} is the run's own to carry out, by no tool`,
        'INVALID_ARGUMENT',
      );
    case 'unrecorded':
      throw new ToolError(
        `this action has no step and was not recorded: ${String(a.what)}. Replace or delete this line`,
        'UNSUPPORTED',
      );
    case 'run':
      throw new ToolError(
        `${String(a.file)} was not read in: run a flow from its file`,
        'INVALID_ARGUMENT',
      );
  }
}
