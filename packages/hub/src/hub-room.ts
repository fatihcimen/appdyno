import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  isAlive,
  must,
  pause,
  type MirrorStatus,
  type Need,
  type ViewerHubAsk,
} from '@appdyno/core';
import type { HubDevice } from './hub-list.js';
import type { Parent } from './parent.js';
import { pathOn } from './path-state.js';
import { RoomReturns } from './room-returns.js';
import {
  bringForward,
  captures,
  liveMirror,
  mirrorLog,
  movieAsked,
  type ServerContext,
  ToolError,
} from '@appdyno/ops';

const CLOSE_MS = 30_000;
const OWN_WINDOW_MS = 20_000;
/** As many windows as a session holds devices stand in a row. */
const MOST_IN_ROW = 4;

/**
 * How many devices of a kind are kept ready once left, the ones left last, and for how long each; `rests`: how many of
 * them stay past that at rest, with no stream and all else of their sessions.
 */
export type Kept = { most: number; ms: number; rests: number };

/**
 * A device left in the room is kept ready, so that chosen again it stands at once, live, with nothing to open: its
 * stream goes on, read and not drawn. What that costs decides how many of a kind are kept, and for how long. Past that
 * only its stream ends: a capture or a recording of its window goes on, and chosen again it takes a new stream alone.
 */
export const KEPT: Record<HubDevice['kind'], Kept> = {
  // a still screen sends nothing, and what changes is read and not drawn; its input helper and its log's two processes
  // wait, about 40 MB a device, measured with three and six kept: one a person no longer comes back to gives them back
  simulator: { most: 6, ms: 30 * 60_000, rests: 8 },
  // the emulator writes each frame into a file and says so, drawn or not
  emulator: { most: 3, ms: 10 * 60_000, rests: 4 },
  // its encoder runs, on a battery
  phone: { most: 2, ms: 2 * 60_000, rests: 8 },
};

/**
 * What a kept device's session may say and keep its stream, one it comes back from among them. One that waits is asked
 * each second whether it can stream: out of sight it rests instead.
 */
const STAYS_KEPT = new Set<MirrorStatus['state']>(['live', 'connecting', 'reconnecting', 'paused']);
/** What waits here is no screen gone off and no cable pulled: shut down, it starts anew, and is kept for nothing. */
const SHUT_DOWN = new Set<Need>(['emulator-off', 'simulator-off']);
/** What ended a mirror and is this Mac's: the same device opened anew would end the same way. */
const FOR_GOOD = new Set<Need | undefined>(['no-compiler', 'no-hardware-decoder', 'no-display']);

/** How often a device left is looked at again while a movie of it is made here. */
const FILMED_MS = 5_000;

/**
 * A window of its own for a device: a process of its own, which outlives the hub. `row`: its place in a row of windows,
 * `k/n`.
 */
function openWindow(ctx: ServerContext, serial: string, behind: boolean, row?: string) {
  const command = ctx.options.mirrorCommand;
  if (!command) throw new ToolError('this host cannot start a window', 'UNSUPPORTED');
  const log = mirrorLog(serial);
  mkdirSync(dirname(log), { recursive: true, mode: 0o700 });
  const out = openSync(log, 'w', 0o600);
  const child = spawn(
    must(command[0], "the window's command"),
    [
      ...command.slice(1),
      ...['--device', serial],
      ...(row ? ['--row', row] : []),
      ...(behind ? ['--behind'] : []),
    ],
    { detached: true, stdio: ['ignore', out, out] },
  );
  closeSync(out);
  child.unref();
}

async function closeWindow(serial: string) {
  const f = liveMirror(serial);
  // what stands in the hub's own room is closed by choosing
  if (!f || f.pid === process.pid) return;
  process.kill(f.pid, 'SIGTERM');
  const end = Date.now() + CLOSE_MS;
  while (isAlive(f) && Date.now() < end) await pause(100);
}

/** What stands in the hub's window, and the one thing that opens or closes a stream. */
export class HubRoom {
  private showing: string[] = [];
  /** A window of its own takes a moment to start: until then a choice of its device would take it first, and both hold it. */
  private readonly ownWindows = new Map<string, number>();
  private wanted: string | undefined;
  private choosing: Promise<unknown> = Promise.resolve();
  /** Which choice is the last: one the person left before its turn came opens nothing. */
  private choices = 0;
  /** Each stream's end under way, by its device: one chosen again opens once its end is done. */
  private readonly ending = new Map<string, Promise<unknown>>();
  /** Each device's open under way: one left before it was open ends once it is, as an end before finds nothing to end. */
  private readonly opening = new Map<string, Promise<unknown>>();
  /** The devices left and kept, the one left last at the end: ready, each with its time running out, or at rest. */
  private readonly kept = new Map<string, { timer?: NodeJS.Timeout; rests?: true }>();
  /** What stands was opened side by side, each with the look of its side: none of a pair is kept. */
  private paired = false;

  /** `kindOf`: what the sidebar lists a device as; one it does not know is kept as a phone is, the least. */
  constructor(
    private readonly ctx: ServerContext,
    private readonly parent: Parent,
    private readonly behind: boolean,
    private readonly note: (e: Error) => void,
    private readonly kindOf: (serial: string) => HubDevice['kind'] | undefined = () => undefined,
    private readonly keeps: Record<HubDevice['kind'], Kept> = KEPT,
  ) {
    parent.onStatus = (serial, status) => {
      if (status.state === 'live') this.returns.live(serial);
      if (status.state === 'stopped' && !FOR_GOOD.has(status.need)) this.returns.gaveUp(serial);
      if (STAYS_KEPT.has(status.state)) return;
      if (status.state === 'waiting' && !SHUT_DOWN.has(status.need)) this.rest(serial, 'it waits');
      else void this.letGo(serial, `it went ${status.state}`);
    };
    // the window brings a kept device a question comes on forward, as a person would; a goal open where the room
    // stands could not be left for it, and the question goes as a closed window's does
    parent.onAsk = (serial) => {
      if (this.showing.some((s) => pathOn(s)))
        void this.letGo(serial, 'it was wanted while a goal stands');
    };
    // a capture would end with it: that device comes forward here instead
    parent.onGive = (serial) => {
      if (!this.kept.has(serial) || captures.read(serial) || this.filmed(serial)) return false;
      void this.letGo(serial, 'another window shows it');
      return true;
    };
  }

  /** Its device is opened anew after its mirror gave up; a pair, which begins and ends as one, is not. */
  private readonly returns = new RoomReturns(
    (serial) => !this.paired && this.showing.includes(serial),
    (serial) => void this.openAnew(serial),
  );

  /** The devices that are ready, as the sidebar's list is made. */
  listed(ready: string[]) {
    this.returns.listed(ready);
  }

  /** A person looks at a device's window again, or the Mac woke. */
  looked(serial: string) {
    this.returns.looked(serial);
  }

  /** The hub closes: nothing comes back. */
  closed() {
    this.returns.end();
  }

  /** As a stopped window's Try Again opens it, where no one did meanwhile; what fails is tried again later. */
  private async openAnew(serial: string) {
    await this.parent.done.get(serial);
    if (!this.showing.includes(serial) || this.parent.sessions.has(serial)) return;
    if (this.opening.has(serial)) return;
    const open = this.parent.open(serial, true).catch(() => this.returns.gaveUp(serial));
    this.opening.set(serial, open);
    await open;
    if (this.opening.get(serial) === open) this.opening.delete(serial);
  }

  private costOf(serial: string) {
    return this.keeps[this.kindOf(serial) ?? 'phone'];
  }

  /** A stream ends once its open is done, as an end before it finds nothing to end; chosen again, it opens after this. */
  private end(serial: string, why: string) {
    const end = Promise.resolve(this.opening.get(serial))
      .then(() => this.parent.close(serial, why))
      .catch(this.note);
    this.ending.set(serial, end);
    void end.then(() => {
      if (this.ending.get(serial) === end) this.ending.delete(serial);
    });
    return end;
  }

  /**
   * A device left, kept ready once its open is done where it opened and is still left: one skipped in a run of quick
   * choices, or whose open failed, has nothing to keep, and would count against the device the run started from.
   */
  private leave(serial: string) {
    const kept = () => {
      if (this.showing.includes(serial) || this.kept.has(serial)) return;
      if (!this.parent.sessions.has(serial)) return;
      // a pair stood up meanwhile, and keeps nothing
      if (this.paired) void this.end(serial, 'two devices stand side by side');
      else this.keep(serial);
    };
    const open = this.opening.get(serial);
    if (open) void open.then(kept);
    else kept();
  }

  /** Left, and kept ready: out of sight it reads only its stream, and past what its kind may keep the oldest rests. */
  private keep(serial: string) {
    const { most, ms } = this.costOf(serial);
    this.parent.shown(serial, false);
    this.forget(serial);
    const timer = Number.isFinite(ms)
      ? setTimeout(() => this.rest(serial, 'it was kept ready long enough'), ms)
      : undefined;
    timer?.unref();
    this.kept.set(serial, timer ? { timer } : {});
    for (const s of this.past(serial, most, false))
      this.rest(s, 'devices left since are kept ready');
  }

  /** Those kept of a device's kind, ready or at rest, past the `most` left last. */
  private past(serial: string, most: number, resting: boolean) {
    const kind = this.kindOf(serial);
    const alike = [...this.kept].flatMap(([s, k]) =>
      this.kindOf(s) === kind && (k.rests ?? false) === resting ? [s] : [],
    );
    return alike.slice(0, Math.max(0, alike.length - most));
  }

  private forget(serial: string) {
    clearTimeout(this.kept.get(serial)?.timer);
    this.kept.delete(serial);
  }

  /** A movie of the device is made here, a person's or an agent's, or an agent has just asked for one. */
  private filmed(serial: string) {
    return this.parent.filming.get(serial)?.() || movieAsked(serial) !== undefined;
  }

  /** A kept device's stream ends, and its session stays: past what its kind may rest, the one at rest longest ends. */
  private rest(serial: string, why: string) {
    const kept = this.kept.get(serial);
    if (!kept || kept.rests) return;
    if (this.filmed(serial)) {
      // the movie would end with the stream: it rests once that is over
      clearTimeout(kept.timer);
      kept.timer = setTimeout(() => this.rest(serial, why), FILMED_MS).unref();
      return;
    }
    const { rests } = this.costOf(serial);
    if (rests === 0) {
      void this.letGo(serial, why);
      return;
    }
    this.forget(serial);
    this.kept.set(serial, { rests: true });
    this.parent.rest(serial);
    for (const s of this.past(serial, rests, true))
      void this.letGo(s, 'devices left since are at rest');
  }

  /** A kept device chosen again: its session is the one it had, where it has one; one still opening opens as it would. */
  private takeBack(serial: string) {
    if (!this.kept.has(serial)) return false;
    this.forget(serial);
    return this.parent.sessions.has(serial);
  }

  /** A kept device's session ends: past its kind's count, shut down, or stopped. */
  private letGo(serial: string, why: string) {
    if (!this.kept.has(serial)) return Promise.resolve();
    this.forget(serial);
    return this.end(serial, `kept ready, ${why}`);
  }

  get first() {
    return this.showing[0];
  }

  /** A window that is up is on its way no more: closed soon after, its device must not be kept from the room. */
  windowUp(serial: string) {
    this.ownWindows.delete(serial);
  }

  /**
   * Choosing keeps ready what no longer stands here, or ends its stream. A choice in the room waits for nothing of another
   * device's (`waits` false): not for a goodbye but that of the device it opens again, where each waited half a second
   * to a second for the one before it to end, and not for the open of one chosen before it, where a phone slow to
   * answer or an emulator still booting held the next choice's picture back until it had opened. A device left is kept
   * where `keeps` says so, unless it was a pair's side, which has the look of its side, or its goal is open, which ends
   * with its window; a pair ends every device kept first.
   */
  private choose(serials: string[], { paired = false, waits = true, keeps = true } = {}) {
    const choice = ++this.choices;
    // a pair's sides open in their order, and the choice is answered once its own are open
    let opened: Promise<unknown> = Promise.resolve();
    this.choosing = this.choosing
      .then(async () => {
        const stays = paired ? [] : serials;
        const left = this.showing.filter((serial) => !stays.includes(serial));
        const kept = (serial: string) =>
          keeps && !paired && !this.paired && !pathOn(serial) && this.costOf(serial).most > 0;
        // one kept and chosen again is taken back first: what it leaves is kept after it, and may end the oldest kept
        const fresh = paired
          ? serials
          : serials.filter((s) => !this.showing.includes(s) && !this.takeBack(s));
        const keeping = left.filter(kept);
        const leaving = [
          ...left.filter((s) => !kept(s)).map((s) => this.end(s, 'another device was chosen')),
          ...(paired
            ? [...this.kept.keys()].map((s) => this.letGo(s, 'two devices stand side by side'))
            : []),
        ];
        // a pair opens what was just closed; else a phone's slow goodbye holds nothing up
        if (paired) await Promise.all(leaving);
        this.showing = serials;
        this.paired = paired;
        this.parent.pairing = paired;
        // once the room stands on the choice: what it left is no longer what it shows
        for (const serial of keeping) this.leave(serial);
        for (const serial of serials) this.parent.shown(serial, true);
        for (const serial of fresh) {
          const before = this.opening.get(serial);
          const open = (opened = opened
            .then(() => Promise.all([this.ending.get(serial), before]))
            // a run of quick choices opens the last alone: each opened and closed in turn held its picture back by
            // seconds, at Connecting. One kept while it opened has its stream by now
            .then(() =>
              choice === this.choices && !this.parent.sessions.has(serial)
                ? this.parent.open(serial)
                : undefined,
            )
            .catch((e: unknown) => {
              this.returns.gaveUp(serial);
              this.note(e as Error);
            }));
          this.opening.set(serial, open);
          void open.then(() => {
            if (this.opening.get(serial) === open) this.opening.delete(serial);
          });
        }
        if (paired || waits) await Promise.all([opened, ...leaving]);
      })
      .catch(this.note);
    return this.choosing.then(() => opened);
  }

  select(m: ViewerHubAsk<'select'>): Promise<unknown> | undefined {
    const { serial } = m;
    this.wanted = serial;
    const held = serial ? (this.ownWindows.get(serial) ?? 0) - Date.now() : 0;
    // the window says a thing once: a choice held off is not lost, as nothing will ask again
    if (held > 0) {
      setTimeout(() => this.wanted === serial && void this.select(m), held).unref();
      return undefined;
    }
    // a place over a device whose goal is open leaves its stream behind it: the goal's flight recorder and recording go
    // on in its session, and the device comes back as it was
    return this.choose(serial ? [serial] : this.showing.filter((s) => pathOn(s)), { waits: false });
  }

  /**
   * A device let go of whole, for another runner to drive: one whose goal is open is held behind a place, stream and all,
   * and with it an Android's one UI automation. What the goal's steps turned on in its window ends as it does when
   * another device is chosen, and the goal stays open, to go on with once the device is chosen again.
   */
  async free(serial: string) {
    if (this.showing.includes(serial) && pathOn(serial))
      await this.choose(
        this.showing.filter((s) => s !== serial),
        { waits: false },
      );
  }

  async open(m: ViewerHubAsk<'open'>) {
    // a device with a window of its own has that one brought forward: a second would do only that, and empty its log
    const own = liveMirror(m.serial);
    if (own && own.pid !== process.pid) {
      bringForward(own);
      return;
    }
    this.ownWindows.set(m.serial, Date.now() + OWN_WINDOW_MS);
    // kept here, its stream would be this process's, and the window would refuse it
    await this.letGo(m.serial, 'it opens in a window of its own');
    await this.choose([], { keeps: false });
    openWindow(this.ctx, m.serial, this.behind);
  }

  /** Windows already open are each a process of their own: the pair is one. */
  async pair(m: ViewerHubAsk<'pair'>) {
    const serials = [m.serial, m.with];
    await Promise.all(serials.map(closeWindow));
    return this.choose(serials, { paired: true });
  }

  /**
   * Each device's own window, in a row across the screen in the order given: one already open on it opens again in its
   * place. What a window asks for is a serial each, and nothing that would read as a flag.
   */
  async side(m: ViewerHubAsk<'side'>) {
    const serials = m.serials
      .filter((s) => typeof s === 'string' && s !== '' && !s.startsWith('-'))
      .slice(0, MOST_IN_ROW);
    await this.choose([], { keeps: false });
    await Promise.all(serials.map((s) => this.letGo(s, 'it opens in a window of its own')));
    await Promise.all(serials.map(closeWindow));
    for (const [k, serial] of serials.entries()) {
      this.ownWindows.set(serial, Date.now() + OWN_WINDOW_MS);
      openWindow(this.ctx, serial, this.behind, `${String(k + 1)}/${String(serials.length)}`);
    }
  }

  async close(m: ViewerHubAsk<'close'>) {
    await closeWindow(m.serial);
    this.ownWindows.delete(m.serial);
  }
}
