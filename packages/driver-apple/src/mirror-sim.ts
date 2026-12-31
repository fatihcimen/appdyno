import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  type DeviceState,
  type InputEvent,
  type Mirror,
  type MirrorCheck,
  type MirrorOptions,
  type MirrorSource,
  type ViewerOrder,
  imageSize,
  must,
  noteInAnswer,
} from '@appdyno/core';
import { DeviceError, type Key, KEY_USAGES, keyOfUsage } from '@appdyno/protocol';
import { applePress } from './mirror-press.js';
import { LAST_SHOWN, onFoldSent, ShownDisplay, simDisplays } from './sim-fold.js';
import { KEYBOARD_MS, KeyRuns } from './sim-keyboard.js';
import { offNote } from './sim-lean.js';
import { Simctl, xcodeEnv } from './simctl.js';
import { HID_FIRST_ANSWER_MS, startSimAx, startSimHid, type HelperProcess } from './simhelper.js';
import { crownRequest, usageOf } from './simtouch.js';

const KEYBOARD = 7;
const SHIFT = 0xe1;
const COMMAND = 0xe3;
const V = 0x19;
const INPUT_MS = 8_000;
const SHOT_MS = 30_000;
const TURNS_CHECK_MS = 250;
/** How long a read helper that failed is left alone: at the slow end of a simulator shut down or a busy Mac. */
const TURNS_RETRY_MS = 5_000;
/** What a person is told in the window, where the answer to an agent names the command. */
const SIRI_OFF = "Siri is off on this simulator. Lighter… in its row's menu turns it on.";

const run = promisify(execFile);

/**
 * The quarter turns, counterclockwise, that stand up the surface of a simulator whose app in front has this
 * interface orientation; undefined for what says nothing of it.
 */
export function turnsOf(orientation: number): number | undefined {
  return { 1: 0, 2: 2, 3: 1, 4: 3 }[orientation];
}

/** A point of a picture stood up by these turns, as a fraction of the surface beneath it: where a touch goes. */
export function onSurface(x: number, y: number, turns: number): { x: number; y: number } {
  switch (turns) {
    case 1:
      return { x: 1 - y, y: x };
    case 2:
      return { x: 1 - x, y: 1 - y };
    case 3:
      return { x: y, y: 1 - x };
    default:
      return { x, y };
  }
}

/** A touch of a picture stood up by these turns, as it goes to the surface beneath it. */
export function turnedTouch<T extends { x: number; y: number; x2?: number; y2?: number }>(
  e: T,
  turns: number,
): T {
  const second =
    e.x2 !== undefined && e.y2 !== undefined ? onSurface(e.x2, e.y2, turns) : undefined;
  return { ...e, ...onSurface(e.x, e.y, turns), ...(second && { x2: second.x, y2: second.y }) };
}

/**
 * A simulator's mirror. The viewer reads its screen by itself, with nothing to ready here, so only input
 * goes through this process, by the helper that also sends a driven simulator's touches. A guest that turns
 * draws sideways in the same surface and nothing on the Mac says so, so its turns are asked of the read helper.
 */
export class SimulatorMirror implements Mirror {
  /** A still screen draws nothing, but the surface comes at once: silence means someone else has it. */
  readonly noFirstFrame = { ms: 3_000, need: 'presented-elsewhere' as const };
  readonly keyOf = keyOfUsage;
  private hid: Promise<HelperProcess> | undefined;
  private reader: Promise<HelperProcess> | undefined;
  private turns = 0;
  private shownPx: string | undefined;
  private turnsTimer: NodeJS.Timeout | undefined;
  /** A foldable's other display, while it is the one shown: a person's touches go to it. */
  private readonly shown: ShownDisplay;
  private say: (text: string) => void = () => undefined;
  /** The runs of keys, a Mac's or a text's typed as keys. */
  private readonly keys = new KeyRuns();
  /** Ends the window's word of each fold sent here, which it holds its picture through. */
  private unfold: () => void = () => undefined;
  /** No window shows it: its turns are not asked 4 times a second, and are again within a quarter second of showing. */
  private hidden = false;

  constructor(
    private readonly udid: string,
    private readonly simctl: Simctl = new Simctl(),
    private readonly startHid: (udid: string) => Promise<HelperProcess> = startSimHid,
    private readonly paste: (udid: string, text: string) => Promise<void> = (u, text) =>
      simctl.pbcopy(u, text),
    private readonly startReader: (udid: string) => Promise<HelperProcess> = startSimAx,
    private readonly displays = simDisplays,
  ) {
    this.shown = new ShownDisplay(udid, displays);
  }

  /** By the list held while the device set's files stand: a boot or a shutdown writes them, which asks the tool again. */
  async check(): Promise<MirrorCheck> {
    return (await this.simctl.list()).find((d) => d.udid === this.udid)?.state === 'Booted'
      ? { ok: true, routes: ['surface'] }
      : { ok: false, need: 'simulator-off' };
  }

  /** One read at a time, and none for a while after one failed: the window then stays as it was last told. */
  private followTurns(tell: (message: ViewerOrder) => void) {
    clearInterval(this.turnsTimer);
    let notBefore = 0;
    this.turnsTimer = setInterval(() => {
      if (this.hidden || Date.now() < notBefore) return;
      notBefore = Infinity;
      void this.readTurns(tell).then(
        (ok) => (notBefore = ok ? 0 : Date.now() + TURNS_RETRY_MS),
        () => (notBefore = Date.now() + TURNS_RETRY_MS),
      );
    }, TURNS_CHECK_MS);
    this.turnsTimer.unref();
  }

  private async readTurns(tell: (message: ViewerOrder) => void) {
    const running = await this.reader?.catch(() => undefined);
    // closed meanwhile: a helper started now would have no one to end it
    if (!this.turnsTimer) return true;
    if (!running || running.closed) this.reader = this.startReader(this.udid);
    const a = await (await must(this.reader, 'the reader')).call({ op: 'orientation' }, INPUT_MS);
    if (a.ok) await this.shown.seen(a.screen, a.main, a.orientation);
    const turns = turnsOf(a.orientation as number);
    // the inner display's turns alone, and the inner display upright, are asked of devicectl, which has the cover by
    // then: as a Duo closes, the app stands up on the inner display for 3 to 4 s after the cover took over, and an app on
    // the cover that starts again reads as on the inner display, upright, for a moment
    const inner = this.shown.inner?.px;
    if (
      turns !== undefined &&
      inner &&
      (turns !== this.turns || inner !== this.shownPx) &&
      (inner === this.shownPx || turns % 2 === 0)
    )
      await this.shown.confirm();
    // a foldable's display by its size, the cover's too, in the word that turns it: a still screen presents nothing, and
    // a display going dark presents once more after the other took over
    const px = this.shown.display?.px;
    if (turns !== undefined && (turns !== this.turns || px !== this.shownPx)) {
      this.turns = turns;
      this.shownPx = px;
      const [w, h] = (px ?? '').split('x').map(Number);
      if (w && h) LAST_SHOWN.set(this.udid, { turns, w, h });
      tell({ op: 'turns', turns, ...(w && h && { w, h }) });
    }
    return a.ok;
  }

  open(
    _opts?: MirrorOptions,
    _signal?: AbortSignal,
    tell: (message: ViewerOrder) => void = () => undefined,
  ): Promise<MirrorSource> {
    return new Promise((resolve) => {
      // up before a person's first touch, which would otherwise wait over a second for it
      void this.helper().catch(() => undefined);
      this.followTurns(tell);
      this.say = (text) => tell({ op: 'note', text });
      this.unfold();
      this.unfold = onFoldSent(this.udid, () => tell({ op: 'tick', fold: true }));
      const developerDir = xcodeEnv().DEVELOPER_DIR;
      // a foldable as a window last saw it, which its first look tells again
      const last = LAST_SHOWN.get(this.udid);
      if (last) this.turns = last.turns;
      this.shownPx = undefined;
      resolve({
        kind: 'surface',
        udid: this.udid,
        turns: this.turns,
        ...(last && { w: last.w, h: last.h }),
        ...(developerDir && { developerDir }),
      });
    });
  }

  keyframe() {
    // nothing is encoded: each frame is the whole screen
    return Promise.resolve();
  }

  inSight(on: boolean) {
    this.hidden = !on;
  }

  private async helper() {
    const running = await this.hid?.catch(() => undefined);
    if (running && !running.closed) return running;
    this.hid = this.startHid(this.udid).then(async (h) => {
      // a touch sent first on a new connection was lost, where one after an answer was not
      await h.call({ op: 'ping' }, HID_FIRST_ANSWER_MS + 2_000);
      return h;
    });
    return this.hid;
  }

  private async call(request: Record<string, unknown>, ms = INPUT_MS) {
    const a = await (await this.helper()).call(request, ms);
    // a helper that ended sends nothing, on this Mac at all: a refusal with its reason, not a fault of this tool
    if (a.refused === 'helper-gone')
      throw new DeviceError(
        'UNSUPPORTED',
        `the simulator's input helper ended${a.error ? `: ${a.error}` : ''}`,
        'what only it sends, as siri and the app switcher, cannot be pressed on this Mac',
      );
    if (!a.ok) throw new Error(a.error ?? a.refused ?? 'the input helper failed');
  }

  private keyState(page: number, usage: number, state: 1 | 2) {
    return this.call({ op: 'keyState', page, usage, state });
  }

  private async press(usage: number, modifier?: number) {
    if (modifier) await this.keyState(KEYBOARD, modifier, 1);
    await this.keyState(KEYBOARD, usage, 1);
    await this.keyState(KEYBOARD, usage, 2);
    if (modifier) await this.keyState(KEYBOARD, modifier, 2);
  }

  /** Keys where the keyboard has them; anything else by the simulator's pasteboard, as a person would. */
  private async type(text: string) {
    // oxlint-disable-next-line typescript/no-misused-spread -- a key types one code point
    const keys = [...text].map(usageOf);
    if (keys.every((k) => k !== undefined)) {
      await this.keyboardFor(true);
      for (const k of keys) await this.press(k.usage, k.shift ? SHIFT : undefined);
      return;
    }
    await this.paste(this.udid, text).catch((e: unknown) => {
      // a person typing in the window is told why letters with no key did not go in
      if (e instanceof DeviceError && e.code === 'UNSUPPORTED') this.say(e.message);
      throw e;
    });
    await this.press(V, COMMAND);
  }

  /**
   * A key goes where it is on the Mac, which the simulator reads by its own keyboard's language, and a text typed as
   * keys goes as US keys: as a run of either begins, the helper gives the simulator the keyboard it needs, the Mac's
   * or a US one, where the last give by any helper of this Mac left another (`keyboardRecord`), as Simulator.app's
   * setting means to. Keys go on where it cannot.
   */
  private async keyboardFor(text: boolean) {
    if (!this.keys.begins(text)) return;
    await this.call(text ? { op: 'keyboard', text: true } : { op: 'keyboard' }, KEYBOARD_MS).catch(
      () => undefined,
    );
    this.keys.went();
  }

  async input(e: InputEvent) {
    switch (e.kind) {
      case 'touch': {
        await this.call({
          op: 'touch',
          quick: true,
          events: [{ ...turnedTouch(e, this.turns), at: 0 }],
          ...(this.shown.inner && { target: this.shown.inner.id }),
        });
        return;
      }
      case 'key':
        if (e.page === KEYBOARD && e.state === 1) await this.keyboardFor(false);
        await this.keyState(e.page, e.usage, e.state);
        return;
      case 'text':
        await this.type(e.s);
        return;
      case 'button': {
        if (e.name === 'siri') this.siriOff();
        if (await applePress(e.name, (next) => this.input(next))) return;
        const key = KEY_USAGES[e.name as Key];
        // a watch's crown, pressed or turned
        const crown = key ? { op: 'key', ...key } : crownRequest(e.name);
        if (crown) await this.call(crown);
      }
    }
  }

  /** Siri is pressed all the same, as a person would; where it is off, nothing comes of it, and who pressed it is told. */
  private siriOff() {
    const said = 'Siri is off, so it does not answer';
    const off = offNote(this.udid, 'siri', 'com.apple.assistant_service', said);
    if (!off) return;
    noteInAnswer(off);
    this.say(SIRI_OFF);
  }

  /** Lossless and at once, where the runner's would first have to be built; `maxPx`: its long side at most that. */
  async screenshot(format: 'png' | 'jpeg', maxPx?: number) {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-shot-'));
    const file = join(dir, `shot.${format}`);
    const shot = (...display: string[]) =>
      this.simctl.exec(
        ['io', this.udid, 'screenshot', `--type=${format}`, ...display, file],
        SHOT_MS,
      );
    try {
      // a simulator with two displays is asked which: the one shown, which comes as it stands
      const active = await shot().then(
        () => undefined,
        async (e: unknown) => {
          const id = (await this.displays(this.udid)).find((d) => d.active)?.id;
          if (id === undefined) throw e;
          await shot(`--display=${String(id)}`);
          return id;
        },
      );
      // the surface keeps the shape it was built in: stood up as the app in front stands, as a viewer stands it
      const turns = active === undefined ? await this.turnsNow().catch(() => undefined) : 0;
      if (turns)
        await run('sips', ['--rotate', String((4 - turns) * 90), file], { timeout: SHOT_MS });
      if (maxPx) await run('sips', ['-Z', String(maxPx), file], { timeout: SHOT_MS });
      const data = readFileSync(file);
      const size = must(imageSize(data), 'a picture');
      return { meta: { ...size, format, bytes: data.length }, data };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** The turns that stand the app in front up, of the read helper, started for them where none runs. */
  private async turnsNow() {
    const running = await this.reader?.catch(() => undefined);
    if (!running || running.closed) this.reader = this.startReader(this.udid);
    const a = await (await must(this.reader, 'the reader')).call({ op: 'orientation' }, INPUT_MS);
    return a.ok ? turnsOf(a.orientation as number) : undefined;
  }

  async close() {
    this.unfold();
    clearInterval(this.turnsTimer);
    this.turnsTimer = undefined;
    const helpers = [this.hid, this.reader];
    this.hid = this.reader = undefined;
    for (const h of helpers) (await h?.catch(() => undefined))?.close();
  }

  watch(_onChange: (s: DeviceState) => void) {
    // the viewer watches the simulator's state itself, and says `lost` when it goes
    return () => undefined;
  }
}
