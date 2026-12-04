import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { isAlive, must, pause, type ViewerHubAsk } from '@appdyno/core';
import type { Parent } from './parent.js';
import { pathOn } from './path-state.js';
import { FOCUS_SIGNAL, liveMirror, mirrorLog, type ServerContext, ToolError } from '@appdyno/ops';

const CLOSE_MS = 30_000;
const OWN_WINDOW_MS = 20_000;
/** As many windows as a session holds devices stand in a row. */
const MOST_IN_ROW = 4;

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

  constructor(
    private readonly ctx: ServerContext,
    private readonly parent: Parent,
    private readonly behind: boolean,
    private readonly note: (e: Error) => void,
  ) {}

  get first() {
    return this.showing[0];
  }

  /** A window that is up is on its way no more: closed soon after, its device must not be kept from the room. */
  windowUp(serial: string) {
    this.ownWindows.delete(serial);
  }

  /**
   * Choosing ends the streams of what no longer stands here. A choice in the room waits for nothing of another device's
   * (`waits` false): not for a goodbye but that of the device it opens again, where each waited half a second to a second
   * for the one before it to end, and not for the open of one chosen before it, where a phone slow to answer or an
   * emulator still booting held the next choice's picture back until it had opened.
   */
  private choose(serials: string[], paired = false, waits = true) {
    const choice = ++this.choices;
    // a pair's sides open in their order, and the choice is answered once its own are open
    let opened: Promise<unknown> = Promise.resolve();
    this.choosing = this.choosing
      .then(async () => {
        const stays = paired ? [] : serials;
        const leaving = this.showing
          .filter((serial) => !stays.includes(serial))
          .map((serial) => {
            const end = Promise.resolve(this.opening.get(serial))
              .then(() => this.parent.close(serial, 'another device was chosen'))
              .catch(this.note);
            this.ending.set(serial, end);
            void end.then(() => {
              if (this.ending.get(serial) === end) this.ending.delete(serial);
            });
            return end;
          });
        // a pair opens what was just closed; else a phone's slow goodbye holds nothing up
        if (paired) await Promise.all(leaving);
        const fresh = paired ? serials : serials.filter((s) => !this.showing.includes(s));
        this.showing = serials;
        this.parent.pairing = paired;
        for (const serial of fresh) {
          const open = (opened = opened
            .then(() => this.ending.get(serial))
            // a run of quick choices opens the last alone: each opened and closed in turn held its picture back by
            // seconds, at Connecting
            .then(() => (choice === this.choices ? this.parent.open(serial) : undefined))
            .catch(this.note));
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
    return this.choose(serial ? [serial] : this.showing.filter((s) => pathOn(s)), false, false);
  }

  async open(m: ViewerHubAsk<'open'>) {
    // a device with a window of its own has that one brought forward: a second would do only that, and empty its log
    const own = liveMirror(m.serial);
    if (own && own.pid !== process.pid) {
      process.kill(own.pid, FOCUS_SIGNAL);
      return;
    }
    this.ownWindows.set(m.serial, Date.now() + OWN_WINDOW_MS);
    await this.choose([]);
    openWindow(this.ctx, m.serial, this.behind);
  }

  /** Windows already open are each a process of their own: the pair is one. */
  async pair(m: ViewerHubAsk<'pair'>) {
    const serials = [m.serial, m.with];
    await Promise.all(serials.map(closeWindow));
    return this.choose(serials, true);
  }

  /**
   * Each device's own window, in a row across the screen in the order given: one already open on it opens again in its
   * place. What a window asks for is a serial each, and nothing that would read as a flag.
   */
  async side(m: ViewerHubAsk<'side'>) {
    const serials = m.serials
      .filter((s) => typeof s === 'string' && s !== '' && !s.startsWith('-'))
      .slice(0, MOST_IN_ROW);
    await this.choose([]);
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
