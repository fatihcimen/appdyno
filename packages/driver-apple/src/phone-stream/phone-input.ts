import type { InputEvent } from '@appdyno/core';
import { PhoneHid } from './phone-hid.js';
import type { RemoteXpc } from './remotexpc.js';
import { HID_INDIGO, HID_UNIVERSAL } from './services.js';

/**
 * The phone starts its input service as a connection comes, and stops it as the last one closes: it answered 0.05 to
 * 4.8 s after on an iPhone 13 Pro Max, the slowest where one had stopped seconds before. What is sent meanwhile waits
 * there, and is taken all at once.
 */
const START_MS = 15_000;

type InputServices = { hid: PhoneHid; ended: () => boolean; close: () => void };

/** The phone's two input services, once both have answered. */
export async function openInput(
  connect: (port: number) => Promise<RemoteXpc>,
  ports: Record<string, number>,
): Promise<InputServices> {
  const [keys, touches] = [ports[HID_INDIGO], ports[HID_UNIVERSAL]];
  if (!keys || !touches) throw new Error('the phone lists no input service');
  const both = await Promise.all([connect(keys), connect(touches)]);
  const close = () => {
    for (const x of both) x.close();
  };
  try {
    await Promise.all(both.map((x) => x.answered(START_MS)));
  } catch (e) {
    close();
    throw e;
  }
  return { hid: new PhoneHid(...both), ended: () => both.some((x) => x.over), close };
}

/**
 * What a person or an agent does, on its way to the phone in the order it came. Its services stay open however long
 * nothing comes, and through a dark screen: 6 min of quiet and 90 s of dark lost nothing.
 */
export class PhoneInput {
  private queue: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private opened: Promise<InputServices> | undefined;
  /** How much later than it came each event goes, while any before it still waits: a flick sent in one go is a jump. */
  private late = 0;

  constructor(
    private readonly open: () => Promise<InputServices>,
    private display = 1,
    private turns = 0,
  ) {}

  /** Opened ahead of the first event, which then waits for nothing. A failure is the next event's to say. */
  ready(): Promise<void> {
    return this.services().then(
      () => undefined,
      () => undefined,
    );
  }

  /** Quarter turns of the picture a finger is on, and the display it goes to. */
  stands(turns: number, display = this.display) {
    this.turns = turns;
    this.display = display;
  }

  private async services() {
    if (this.opened && (await this.opened).ended()) this.close();
    if (this.opened) return this.opened;
    const opening = (this.opened = this.open());
    opening.catch(() => {
      if (this.opened === opening) this.opened = undefined;
    });
    return opening;
  }

  close() {
    void this.opened?.then(
      (o) => o.close(),
      () => undefined,
    );
    this.opened = undefined;
  }

  send(e: InputEvent): Promise<void> {
    const at = Date.now();
    const behind = this.pending++ > 0;
    const sent = this.queue
      .catch(() => undefined)
      .then(async () => {
        const { hid } = await this.services();
        // the rest of a press keeps the lateness of its finger down
        if (!behind && (e.kind !== 'touch' || e.p === 0)) this.late = Date.now() - at;
        const wait = at + this.late - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        hid.turns = this.turns;
        hid.display = this.display;
        await hid.send(e);
      })
      .finally(() => this.pending--);
    this.queue = sent;
    return sent;
  }
}
