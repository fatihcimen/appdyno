import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { run, sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { SIM_CANNOT } from './sim-events.js';
import { HID_FIRST_ANSWER_MS, startSimHid, type HelperProcess } from './simhelper.js';
import { assertUdid, xcodeEnv, xcodeTool } from './simctl.js';

/** One built-in display of a simulator: its screen id, and its size in points and in pixels as its panel stands. */
export type SimDisplay = {
  id: number;
  active: boolean;
  main: boolean;
  w: number;
  h: number;
  px: string;
  scale: number;
};

type Listed = {
  displayId?: number;
  active?: boolean;
  primary?: boolean;
  nativeSize?: [number, number];
  pointScale?: number;
  type?: { integrated?: unknown };
};

/** The built-in displays in what `devicectl device info displays` answers: a foldable has two, one of them active. */
export function displaysOf(answer: unknown): SimDisplay[] {
  const listed = (answer as { result?: { displays?: Listed[] } } | undefined)?.result?.displays;
  return (listed ?? []).flatMap((d) => {
    const [w, h] = d.nativeSize ?? [];
    const scale = d.pointScale ?? 1;
    if (!d.type?.integrated || d.displayId === undefined || !w || !h) return [];
    return [
      {
        id: d.displayId,
        active: d.active === true,
        main: d.primary === true,
        w: Math.round(w / scale),
        h: Math.round(h / scale),
        px: `${String(w)}x${String(h)}`,
        scale,
      },
    ];
  });
}

/** A simulator's built-in displays, by devicectl (Xcode 27); none where it cannot say, as an older one's for a simulator. */
export async function simDisplays(udid: string): Promise<SimDisplay[]> {
  // devicectl looks 2 s for a device this Mac has not got
  if (!existsSync(join(homedir(), 'Library/Developer/CoreSimulator/Devices', assertUdid(udid))))
    return [];
  const env = xcodeEnv();
  const args = ['device', 'info', 'displays', '--device', udid];
  try {
    const { stdout } = await run(
      ...xcodeTool('devicectl', ['--json-output', '-', '--quiet', ...args], env),
      { timeout: 20_000, env },
    );
    return displaysOf(JSON.parse(stdout));
  } catch {
    return [];
  }
}

/** How long a devicectl that could not say is left alone: each ask is a process, and a touch waits for it. */
const QUIET_MS = 60_000;

/** What devicectl listed of each foldable simulator, by its udid: its displays' ids and sizes stay as long as it does. */
const KNOWN = new Map<string, SimDisplay[]>();

/**
 * The display each foldable was last shown on, by its udid, and its turns: what a window was told, or what a fold set
 * here left, as a session's end puts one back. A window opened again starts there, not on a dark display.
 */
export const LAST_SHOWN = new Map<string, { turns: number; w: number; h: number }>();

/**
 * Which display a foldable simulator shows, told from what the read helper says with each look: the system's frame,
 * `screen`, the main display's size, `main`, and how the app in front lies. Open, the frame's short side is not the main
 * display's. The frame follows the display 0.6 to 0.8 s late, and the app lies on its side at once: an upright frame of
 * the main display under an app on its side is the moment between, taken as opened and asked of devicectl after. Its
 * displays are asked as a window first looks, once: a fold is then named in the look after it, with no ask. A person or
 * another process may fold the device at any time, so nothing here goes by what this process set.
 */
export class ShownDisplay {
  /** The other display, while it is the one shown: touches go to it by its id. */
  inner: SimDisplay | undefined;
  /** A simulator found with one built-in display, which is never asked again. */
  private single = false;
  /** When devicectl, which had nothing to say, may be asked again: an older Xcode's says nothing of a simulator. */
  private askAfter = 0;
  /** The first ask, made as a window first looks. */
  private learnt: Promise<unknown> | undefined;
  /** The moment between as devicectl was asked of it: a look that lasts, as an app on the cover that reads so, stays. */
  private between: { look: string; inner: SimDisplay | undefined } | undefined;

  constructor(
    private readonly udid: string,
    private readonly displays: (udid: string) => Promise<SimDisplay[]> = simDisplays,
  ) {}

  /** The display shown, of a simulator with two: the other one, or the main one; none of one with a display alone. */
  get display(): SimDisplay | undefined {
    return this.inner ?? (this.single ? undefined : KNOWN.get(this.udid)?.find((d) => d.main));
  }

  /**
   * The inner display, as devicectl has it: one it says is no longer active leaves the cover shown, and its touches go
   * there. The look follows the display seconds late as a Duo closes; one that cannot say leaves it as the look has it.
   */
  async confirm() {
    const all = await this.ask().catch(() => []);
    if (all.length > 1 && !all.some((d) => d.active && !d.main)) this.inner = undefined;
  }

  private async ask() {
    const all = await this.displays(this.udid);
    this.single = all.length === 1;
    if (all.length === 0) this.askAfter = Date.now() + QUIET_MS;
    if (all.length > 1) KNOWN.set(this.udid, all);
    return all;
  }

  /** Whether the other display is shown, as this look has it; a look that says no sizes leaves it as it was. */
  async seen(screen: unknown, main: unknown, orientation?: unknown) {
    this.learnt ??= KNOWN.has(this.udid) ? Promise.resolve() : this.ask().catch(() => undefined);
    const [a, b] = Array.isArray(screen) ? (screen as number[]) : [];
    const [c, d] = Array.isArray(main) ? (main as number[]) : [];
    if (!a || !b || !c || !d) return !!this.inner;
    const other = Math.abs(Math.min(a, b) - Math.min(c, d)) >= 1;
    const between = !other && a < b && (orientation === 3 || orientation === 4);
    if (other || between) await this.learnt;
    const known = KNOWN.get(this.udid);
    if (this.single || !(other || between)) this.inner = undefined;
    else if (known && other) this.inner = known.find((x) => !x.main);
    else if (known) this.inner = this.opening(JSON.stringify([a, b, c, d, orientation]), known);
    else if ((between || !this.inner) && Date.now() >= this.askAfter)
      this.inner = (await this.ask()).find((x) => x.active && !x.main);
    return !!this.inner;
  }

  /** The moment between, as opened at once; devicectl's word after it holds for as long as this look lasts. */
  private opening(look: string, known: SimDisplay[]) {
    if (this.between?.look !== look) {
      const asked = { look, inner: known.find((x) => !x.main) };
      this.between = asked;
      this.ask().then(
        (all) => {
          if (all.length > 1) asked.inner = all.find((x) => x.active && !x.main);
        },
        () => undefined,
      );
    }
    return this.between.inner;
  }
}

/** The hinge's angle for each pose: half open is past where the inner display takes over, as a tabletop stands. */
const DEGREES: Partial<Record<string, number>> = { closed: 0, half: 90, open: 180 };
const POSES = Object.keys(DEGREES);
/** A display took over up to 2.5 s after its event: the hinge moves for 0.3 s, and the system waits for it to settle. */
const FOLLOWS_MS = 8_000;
const READ_AGAIN_MS = 300;
/** What an app in front tells of its frame follows the display by up to 0.8 s: a touch sent before goes where it was. */
const TOLD_MS = 1_000;
/** An event the simulator took and did not follow is sent once more: the first after a boot was lost twice. */
const AGAIN_AFTER_MS = 4_000;
/**
 * A pose that leaves the display shown, half from open and back, has nothing to follow: its event was lost 12 times of 12
 * from a helper ended as the event was answered, and taken 24 of 24 from one kept this long after.
 */
const KEPT_MS = 1_500;

/** The windows on each foldable simulator, by its udid, each told as a fold sent here goes out. */
const WINDOWS = new Map<string, Set<() => void>>();

/**
 * A window's word as a fold sent here goes out, said just before the event: the display going dark draws its wipe into
 * the surface the window shows, so the window holds what it showed until the other display has lit. What it gives back
 * ends it.
 */
export function onFoldSent(udid: string, told: () => void) {
  const windows = WINDOWS.get(udid) ?? new Set();
  WINDOWS.set(udid, windows.add(told));
  return () => {
    windows.delete(told);
  };
}

/** A window's copy of the picture it shows took 1 to 4 ms on a Duo simulator: the event waits for it, as the copy is of no wipe. */
const COPIED_MS = 50;

/** Each window on the simulator told of the fold that goes out now. */
export async function foldSent(udid: string) {
  const windows = [...(WINDOWS.get(udid) ?? [])];
  for (const told of windows) told();
  if (windows.length > 0) await sleep(COPIED_MS);
}

/**
 * The hinge set to an angle through the input helper, which stays until `done`: an event of a helper gone at once is
 * lost. One that changes the display shown, `moves`, is said to the windows on the simulator just before it goes.
 */
export async function hingeBy(
  udid: string,
  degrees: number,
  done: () => Promise<unknown>,
  moves: boolean,
  start: (udid: string) => Promise<HelperProcess> = startSimHid,
) {
  const helper = await start(udid);
  try {
    // the daemon's first answer on the hinge's service, a second or more, comes first: a window holds its picture from
    // just before the event, not through that wait
    const ready = await helper.call({ op: 'hingeReady' }, HID_FIRST_ANSWER_MS + 2_000);
    if (ready.ok && moves) await foldSent(udid);
    // 2 s for the answer after the event
    const sent = ready.ok ? await helper.call({ op: 'hinge', degrees }, 4_000) : ready;
    if (!sent.ok)
      throw new DeviceError(
        'UNSUPPORTED',
        `the simulator's input helper could not move the hinge: ${sent.error ?? sent.refused ?? 'no reason given'}`,
      );
    await done();
  } finally {
    helper.close();
  }
}

/**
 * A foldable simulator's pose (the iPhone Duo's, Xcode 27.1+): read by which built-in display is active, set by the hinge
 * event Device Hub's slider sends, which is private. The simulator keeps no request to reset, so the pose found is the
 * condition written down, and putting it back sets it again.
 */
export class SimulatorFold {
  /** Half open and open show the same display, and nothing outside the simulator tells its angle: the last one set here. */
  private half = false;

  constructor(
    private readonly udid: string,
    private readonly displays: () => Promise<SimDisplay[]> = () => simDisplays(udid),
    private readonly hinge: (
      degrees: number,
      done: () => Promise<unknown>,
      moves: boolean,
    ) => Promise<void> = (degrees, done, moves) => hingeBy(udid, degrees, done, moves),
  ) {}

  /** A simulator found with one built-in display, which has no more the next time a window reads its fold row. */
  private single = false;

  /** The active display; refused for a simulator with one display, in the words every other simulator refuses with. */
  private async active() {
    const displays = this.single ? [] : await this.displays();
    const active = displays.find((d) => d.active);
    this.single ||= displays.length === 1;
    if (!this.single && !displays.length)
      throw new DeviceError(
        'UNSUPPORTED',
        "devicectl listed no display of this simulator, so its fold pose cannot be told: ask again, and a foldable's needs Xcode 27.1 or later",
      );
    if (displays.length < 2 || !active) throw new DeviceError('UNSUPPORTED', SIM_CANNOT.fold);
    return active;
  }

  async poses() {
    await this.active();
    return POSES;
  }

  async get() {
    const { main } = await this.active();
    if (main) this.half = false;
    return main ? 'closed' : this.half ? 'half' : 'open';
  }

  /** What the answer adds: the display now shown, and what an app sees of the change. */
  async set(value: string): Promise<string> {
    const pose = value.toLowerCase().replace(/[-_ ]?opened$/, '');
    const degrees = DEGREES[pose];
    if (degrees === undefined)
      throw new DeviceError('INVALID_ARGUMENT', `fold: ${POSES.join(', ')}, not ${value}`);
    let now = await this.active();
    const followed = () => now.main === (pose === 'closed');
    const follow = async (withinMs: number) => {
      const end = Date.now() + withinMs;
      while (!followed() && Date.now() < end) {
        await sleep(READ_AGAIN_MS);
        now = await this.active();
      }
    };
    const kept = followed();
    await this.hinge(degrees, () => (kept ? sleep(KEPT_MS) : follow(AGAIN_AFTER_MS)), !kept);
    if (!followed()) await this.hinge(degrees, () => follow(FOLLOWS_MS - AGAIN_AFTER_MS), true);
    if (!followed())
      throw new DeviceError(
        'UNSUPPORTED',
        `asked for fold ${value} and the simulator stays ${now.main ? 'closed' : 'open'}: its hinge took the angle and its display did not follow`,
        'boot the simulator again: one made a moment ago stayed so until it was',
      );
    this.half = pose === 'half';
    const [w, h] = now.px.split('x').map(Number);
    const was = LAST_SHOWN.get(this.udid);
    // the cover upright, the inner display stood up as an app lies on it, or as it was last shown
    const turns =
      was && `${String(was.w)}x${String(was.h)}` === now.px ? was.turns : now.main ? 0 : 3;
    if (w && h) LAST_SHOWN.set(this.udid, { turns, w, h });
    await sleep(TOLD_MS);
    return `display ${now.px} at ${String(now.scale)}x; an app keeps its process, and its scene moves to this display`;
  }
}
