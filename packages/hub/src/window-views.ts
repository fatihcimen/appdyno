import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  safeName,
  selectorOfView,
  type Device,
  type NativeView,
  type Screen,
  type ViewerControl,
  type WindowControl,
} from '@appdyno/core';
import { frontApp, type WindowSession } from './controls.js';
import { settledScreens } from './screen-settled.js';
import type { windowSends } from './window-sends.js';

type Call = ReturnType<typeof windowSends>['call'];

/** What the pane is told in a person's words, which the window has in its own language too. */
export const VIEWS_SAY = {
  reading: 'Reading the views',
  gone: 'That view is not shown',
  none: 'Open an app of yours to read its views',
  starting: 'Starting %@ with in-app capture',
  measuring: 'Not read while a measure runs',
  recording: 'In-app capture restarts the app: stop the recording first',
  changed: 'The screen changed: read the views again',
  probe:
    'The app runs without in-app capture, which reads its views. Restart it with in-app capture to read them',
  earlier:
    "This app's in-app capture is an earlier version's, which reads no constraints. Restart it with in-app capture to read them",
};

/** A screen that never stands still, as a clock or a feed, is read again this often all the same. */
const MOVING_MS = 5_000;

/** A refusal that a restart with the view probe answers: none in the app, or an earlier version's. */
const NO_PROBE = /runs without the view probe|view probe in this app is an earlier version's/;

/** Of those, the one an earlier version's probe gives, which reads no constraints. */
const EARLIER = "view probe in this app is an earlier version's";

/**
 * The screen as the Views pane compares it: its layout and its words. A layout's digest leaves words out, and a label
 * that ticks, as a counter or a clock, left the rows saying what it said at the read.
 */
const worded = (latest: (() => Screen | undefined) | undefined) =>
  latest &&
  (() => {
    const s = latest();
    return (
      s && { hash: `${s.hash}\n${s.list.map((e) => `${e.label}\t${e.value ?? ''}`).join('\n')}` }
    );
  });

/** One view chosen: its constraints, as the same call with a selector reads them, where the screen still shows it. */
async function pick(
  views: NativeView[],
  call: Call,
  tell: (m: Record<string, unknown>) => void,
  at: number,
) {
  const held = views[at];
  const selector = selectorOfView({ views, truncated: false }, at);
  if (!held || !selector) {
    tell({ picked: at, ok: false, text: VIEWS_SAY.gone });
    return;
  }
  const { answer, data } = await call('views', 'read_screen', { views: true, selector });
  if (!answer.ok) {
    // a capture missing or an earlier version's is named by the op an agent restarts it with: a person restarts it
    // from the pane
    const said = answer.text.includes(EARLIER)
      ? VIEWS_SAY.earlier
      : NO_PROBE.test(answer.text)
        ? VIEWS_SAY.probe
        : undefined;
    tell({ picked: at, ...(said ? { ok: false, text: said } : answer) });
    return;
  }
  const view = (data?.views as NativeView[] | undefined)?.[0];
  // the selector names the view by its place among those of its class, which a screen that changed gives another
  const same =
    view?.class === held.class &&
    (['x', 'y', 'width', 'height'] as const).every(
      (k) => Math.abs(view.rect[k] - held.rect[k]) < 0.5,
    );
  if (!same) {
    tell({ picked: at, ok: false, text: VIEWS_SAY.changed });
    return;
  }
  // the lines are the op's own, cleaned as an agent is given them; the pane writes the view's line from its data
  tell({ picked: at, ok: true, constraints: view.constraints ?? [], rect: view.rect });
}

/**
 * A window's Views pane: the app's native views as `read_screen` `views` reads them, the call an agent makes, with a
 * picture of the screen to draw them from, and a Flutter app's own widgets as the same call gives them; and one view's
 * constraints as the same call with a selector reads them, so a person sees the lines an agent is given. The picture is
 * a file of this user's alone, written again at each read.
 */
export function windowViews(
  device: Device,
  session: () => Pick<WindowSession, 'tell'>,
  call: Call,
  /**
   * A measure's numbers are not to pay for a read, and a recording writes no restart of the app. `latest`: the screen
   * as the window's follower last read it, which reads while the pane shows.
   */
  o: { recording(): boolean; measuring(): boolean; latest?: () => Screen | undefined },
) {
  const picture = join(
    tmpdir(),
    `appdyno-views-${String(process.pid)}-${safeName(device.serial)}.png`,
  );
  /** The views the pane was last told, which its index names. */
  let views: NativeView[] = [];
  let reading: Promise<void> | undefined;
  const tell = (m: Record<string, unknown>) => {
    session().tell({ op: 'answer', name: 'views', ...m });
  };

  /** The screen as a picture, with no agent started for it where the device gives one without. */
  const shot = async () => {
    const own = await device.mirror.screenshot?.('png').catch(() => undefined);
    const { data } = own ?? (await device.screenshot({ format: 'png' }));
    writeFileSync(picture, data, { mode: 0o600 });
    return picture;
  };

  /** What the pane was last told of the views, to tell no read by itself that found the same. */
  let lastSaid = '';
  const same = (quiet: boolean, said: Record<string, unknown>) => {
    const was = lastSaid;
    lastSaid = JSON.stringify(said);
    return quiet && lastSaid === was;
  };

  /** `quiet`: a read the screen's change asked for, which leaves what the pane shows until it answers. */
  const read = async (quiet = false) => {
    // refused before the read counts as one: the screen the measure ends on is then read by itself, and told in full
    if (o.measuring()) {
      lastSaid = '';
      if (!quiet) tell({ ok: false, text: VIEWS_SAY.measuring, views: [] });
      return;
    }
    screens.reading();
    if (!quiet) tell({ line: VIEWS_SAY.reading });
    const { answer, data, code } = await call(quiet ? '' : 'views', 'read_screen', {
      views: true,
      raw: true,
    });
    if (!answer.ok) {
      views = [];
      // what the person can do here: start their app again with the probe in it, which the pane offers; one that is
      // not theirs, as the system's own, takes no probe, and the way to its views is an app of their own
      const probing = code === 'UNSUPPORTED' && NO_PROBE.test(answer.text);
      const mine = probing && (await frontApp(device).catch(() => undefined))?.mine === true;
      // the probe's own words name the app by its id and how its bundle was looked through: an agent's, not a person's
      const refused = probing
        ? {
            ok: false,
            text: mine ? VIEWS_SAY.probe : VIEWS_SAY.none,
            views: [],
            ...(mine && { probe: true }),
          }
        : { ...answer, views: [] };
      if (!same(quiet, refused)) tell(refused);
      return;
    }
    views = (data?.views as NativeView[] | undefined) ?? [];
    // the same views read again by itself are no news: the pane keeps the view chosen and its constraints, and is told
    // when they were read, that a person sees the pane follows the screen, with a picture taken anew: what changed is
    // what a view draws by itself, as SwiftUI's text, which no view read carries, and the picture showed it as it was
    if (same(quiet, { views, widgets: data?.widgets })) {
      const file = await shot().catch(() => undefined);
      tell({ read: Date.now(), ...(file && { picture: file }) });
      return;
    }
    const file = await shot().catch(() => undefined);
    // the screen in the units of the read's places: what marks a widget where no view says how big the screen is
    const size = (await device.screenNow?.().catch(() => undefined)) ?? device.hello?.screen;
    tell({
      ok: true,
      views,
      // a Flutter app's own widgets, which the same read gives from its Dart VM service
      ...(Array.isArray(data?.widgets) && { widgets: data.widgets }),
      platform: device.platform,
      ...(typeof data?.framework === 'string' && { framework: data.framework }),
      ...(file && { picture: file }),
      ...(size && { screen: { w: size.w, h: size.h } }),
      read: Date.now(),
    });
  };
  /** One read at a time: a second asked meanwhile waits for it, then reads anew. */
  const again = (quiet = false) => {
    const next = reading
      ? reading.then(
          () => read(quiet),
          () => read(quiet),
        )
      : read(quiet);
    // the promise it holds is the one it compares: compared to `next`, it was never let go
    const held: Promise<void> = next.finally(() => {
      if (reading === held) reading = undefined;
    });
    reading = held;
    return next;
  };

  /** The screen changed and has stood still: its views are read as a person would ask, with no button to press. */
  const screens = settledScreens(
    worded(o.latest),
    () =>
      void again(true).catch((e: unknown) =>
        tell({ ok: false, text: e instanceof Error ? e.message : String(e) }),
      ),
    () => reading !== undefined || o.measuring(),
    MOVING_MS,
  );

  /** The app in front, a person's own, started again with the probe in it, as `launch_app` does for an agent. */
  const probe = async () => {
    const busy = o.recording()
      ? VIEWS_SAY.recording
      : o.measuring()
        ? VIEWS_SAY.measuring
        : undefined;
    // nothing is under way, and the pane keeps the button that asked: it is pressed again once that ends
    if (busy) {
      tell({ ok: false, text: busy, views: [], probe: true });
      return;
    }
    const front = await frontApp(device).catch(() => undefined);
    if (!front?.mine || !front.app) {
      tell({ ok: false, text: VIEWS_SAY.none });
      return;
    }
    tell({ line: VIEWS_SAY.starting.replace('%@', front.app) });
    const { answer } = await call(
      'views',
      'launch_app',
      { restart: true, probe: true, read: 'none' },
      front.app,
      true,
    );
    if (!answer.ok) {
      // no view was read, and what would read them is still to be had: the button stays with why it did not start
      tell({ ...answer, views: [], probe: true });
      return;
    }
    await again();
  };

  const controls: Record<string, (m: WindowControl) => Promise<void>> = {
    viewsProbe: probe,
    viewsPick: (m) => pick(views, call, tell, (m as ViewerControl<'viewsPick'>).at),
  };

  return {
    /** The pane shows, or a control of it; false: the message is another's. */
    onWindow(m: WindowControl): boolean {
      const shown = m.op === 'paneWatch' && m.pane === 'views';
      const act = m.op === 'control' ? controls[m.name] : undefined;
      if (!shown && !act) return false;
      if (shown) screens.on(m.on);
      const done = shown ? (m.on ? again() : Promise.resolve()) : act?.(m);
      void done?.catch((e: unknown) =>
        tell({ ok: false, text: e instanceof Error ? e.message : String(e) }),
      );
      return true;
    },

    /** The window closed: its picture goes with it. */
    end() {
      screens.on(false);
      rmSync(picture, { force: true });
    },
  };
}
