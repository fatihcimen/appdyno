import type { Socket } from 'node:net';
import { must, TIMEOUTS, type NativeView, type UiElement } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg, shq } from './adb.js';
import { Jdwp } from './jdwp.js';
import { FieldReader } from './jdwp-fields.js';
import { placementLines } from './layout-lines.js';
import { readPlacement, type Step } from './layout-read.js';
import { blockOf, fullName, readViews, type Focus } from './views.js';

/** What a view of an app that is no debuggable build says of its layout parameters. */
export const NOT_DEBUGGABLE =
  'no layout parameters: they are read from inside a debuggable build, which this app is not';
/** What a view Compose lays out says: it has none, its modifiers place it. */
export const PLACED_BY_COMPOSE = 'placed by Compose: no layout parameters';
/** What the view that holds a Compose layout says after its own. */
export const HOLDS_COMPOSE =
  'what it holds is placed by Compose, whose modifiers this read does not reach';

/** The view Compose draws its layout in, which itself is a view. */
const composeView = (cls = '') => cls.endsWith('.AndroidComposeView');

/** A stream to the debugger of the app's process with this pid, as adb's `jdwp:<pid>` opens it. */
export type OpenJdwp = (pid: number) => Promise<{ socket: Socket; rest: Buffer }>;

export type Sh = (command: string, timeoutMs: number) => Promise<string>;

/** The resource names the dump gives the activity's views' ids, as `@id/title`, by the id. */
function idNames(block: string) {
  const names = new Map<number, string>();
  for (const [, hex = '', pkg = '', name = ''] of block.matchAll(
    / #([0-9a-f]+) (\S+?):id\/([^\s}]+)/g,
  ))
    names.set(parseInt(hex, 16), pkg === 'app' ? `@id/${name}` : `@${pkg}:id/${name}`);
  return (id: number) => names.get(id) ?? `#${(id >>> 0).toString(16)}`;
}

/** The way from the window's root to the view at `at`: each view's class, which child it is, its box in its parent. */
function pathTo(views: NativeView[], at: number): Step[] {
  const chain: number[] = [];
  for (let i: number | undefined = at; i !== undefined; i = views[i]?.parent) chain.unshift(i);
  return chain.map((i) => {
    const v = must(views[i], 'a view on the way');
    const up = v.parent === undefined ? undefined : views[v.parent];
    const child = views
      .slice(0, i)
      .filter((k) => k.parent !== undefined && k.parent === v.parent).length;
    return {
      class: v.class,
      child,
      left: v.rect.x - (up?.rect.x ?? 0),
      top: v.rect.y - (up?.rect.y ?? 0),
      width: v.rect.width,
      height: v.rect.height,
    };
  });
}

/** Whether `app` is a debuggable build, as `run-as`, which only one lets in, says. */
export async function debuggable(sh: Sh, app: string) {
  const said = await sh(`run-as ${shq(assertPkg(app))} true 2>&1`, TIMEOUTS.read);
  if (!said.trim()) return true;
  if (said.includes('not debuggable')) return false;
  throw new DeviceError('INTERNAL', `run-as ${app}: ${said.trim().slice(0, 200)}`);
}

/** A debugger's connection to the app's process: its caller lets it go. */
export async function debuggerOf(open: OpenJdwp, pid: number, app: string) {
  const { socket, rest } = await open(pid);
  return Jdwp.open(socket, rest).catch((e: unknown) => {
    throw new DeviceError(
      'UNSUPPORTED',
      `${app} took no debugger: ${e instanceof Error ? e.message : String(e)}`,
      'another debugger may hold it, as Android Studio does: detach it and ask again',
    );
  });
}

/** The app's process the dump read the activity in. */
function pidOf(block: string, component: string) {
  const pid = /^ {2}ACTIVITY \S+ [0-9a-f]+ pid=(\d+)/m.exec(block)?.[1];
  if (!pid) throw new DeviceError('APP_NOT_RUNNING', `${component} has no process`);
  return Number(pid);
}

/**
 * The lines that place the view at `at`, read from inside the app by a debugger's connection, which is let go after:
 * no method of the app is called and nothing in it stays changed.
 */
async function placedBy(
  sh: Sh,
  open: OpenJdwp,
  focus: Focus,
  dump: string,
  views: NativeView[],
  at: number,
) {
  const app = focus.component.split('/')[0] ?? '';
  if (!(await debuggable(sh, app))) return [NOT_DEBUGGABLE];
  const above = pathTo(views, at).slice(0, -1);
  if (above.some((s) => composeView(s.class))) return [PLACED_BY_COMPOSE];
  const block = blockOf(dump, focus.record) ?? '';
  const j = await debuggerOf(open, pidOf(block, focus.component), app);
  const timer = setTimeout(() => j.close(), TIMEOUTS.read);
  try {
    await j.idSizes();
    const p = await readPlacement(new FieldReader(j), fullName(focus.component), pathTo(views, at));
    const lines = placementLines(p, idNames(block));
    return composeView(views[at]?.class) ? [...lines, HOLDS_COMPOSE] : lines;
  } finally {
    clearTimeout(timer);
    await j.dispose();
  }
}

/**
 * The views of the activity in front, with Compose's nodes of `elements` in them where the agent flagged any; `placing`:
 * the view at that index carries the lines that place it, which a debuggable build gives from inside, `open` reaching it.
 */
export async function androidViews(
  sh: Sh,
  open: OpenJdwp,
  placing?: number,
  elements?: UiElement[],
) {
  const { tree, focus, dump } = await readViews(sh, elements);
  const view = placing === undefined ? undefined : tree.views[placing];
  if (view && placing !== undefined)
    tree.views[placing] = {
      ...view,
      constraints: await placedBy(sh, open, focus, dump, tree.views, placing),
    };
  return tree;
}
