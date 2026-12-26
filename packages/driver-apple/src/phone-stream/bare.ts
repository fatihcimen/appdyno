import type { InputEvent, InspectedElement } from '@appdyno/core';
import type { BarePhoneLink } from '../phone-stream-port.js';
import { Audit } from './audit.js';
import { DtxInt, greeted, type DtxClient } from './dtx.js';
import type { IpStack } from './ipstack.js';
import { isDict } from './keyed-archive.js';
import { PhoneHid } from './phone-hid.js';
import { RemoteXpc } from './remotexpc.js';
import { HID_INDIGO, HID_UNIVERSAL, oneCapture, readServices, takeScreenshot } from './services.js';
import { askShim, checkIn } from './shim.js';
import { INPUT_IDLE_MS } from './stream.js';
import type { Tunnel } from './tunnel.js';

/**
 * An iPhone driven with nothing installed on it: one tunnel held, and on it its input, its picture, its accessibility
 * walk, its lockdown values and the app in front, each a service of the phone's own.
 */

const LOCKDOWN = 'com.apple.mobile.lockdown.remote.trusted';
const HUB = 'com.apple.instruments.dtservicehub';
const SERVICES = 'com.apple.instruments.server.services.';
const DEVICE_INFO = 1;
const APP_STATES = 2;
/** A press within about 0.3 s of the input services opening was lost once; 1 s after, none of a long run was. */
const INPUT_READY_MS = 1_000;
/** What an app that starts running is said to be, by the phone's own notices. */
const RUNNING = 'Running';
/**
 * Marked in front with any app, and on the home screen, as each draws over every app: never the app in front. The
 * keyboard's interface; and the hang detection's banner, running for as long as Developer's Hang Detection is on, which
 * read as the app in front on the home screen and on a lock screen just woken. The keyboard's sticker service starts
 * running as a field takes the focus, and is not marked.
 */
const NEVER_FRONT = new Set(['com.apple.InputUI', 'com.apple.HangHUD']);

type Listed = { pid: number; bundleIdentifier: string };

/**
 * The app in front, as the phone's list of processes marks it `foregroundRunning`, beside the home screen and what
 * `NEVER_FRONT` names, which it marks always: none is the home screen. What the list said is kept until a notice of an
 * app's state comes; of two marked, the later to start running by the notices is in front.
 */
export class FrontApp {
  /** The processes that started running, the latest last. */
  private readonly running: number[] = [];
  private known: Promise<string | undefined> | undefined;

  constructor(private readonly dtx: DtxClient) {
    dtx.onPush = (m) => {
      const notice = m.args.find((a) => isDict(a) && typeof a.pid === 'number');
      if (!isDict(notice) || typeof notice.pid !== 'number') return;
      this.known = undefined;
      const { pid } = notice;
      this.running.splice(0, this.running.length, ...this.running.filter((p) => p !== pid));
      if (notice.state_description === RUNNING) this.running.push(pid);
    };
  }

  static async open(stack: IpStack, port: number) {
    const dtx = await greeted(await stack.connect(port), undefined, {
      'com.apple.private.DTXBlockCompression': 0,
      'com.apple.private.DTXConnection': 1,
    });
    const front = new FrontApp(dtx);
    for (const [code, name] of [
      [DEVICE_INFO, 'deviceinfo'],
      [APP_STATES, 'mobilenotifications'],
    ] as const)
      await dtx.call('_requestChannelWithCode:identifier:', new DtxInt(code), SERVICES + name);
    await dtx.callOn(APP_STATES, 'setApplicationStateNotificationsEnabled:', true);
    return front;
  }

  /** The bundle of the app in front; undefined for none, as on the home screen. */
  bundle(): Promise<string | undefined> {
    if (!this.known) {
      const asking = (this.known = this.ask());
      asking.catch(() => {
        if (this.known === asking) this.known = undefined;
      });
    }
    return this.known;
  }

  private async ask() {
    const listed = await this.dtx.callOn(DEVICE_INFO, 'runningProcesses');
    const marked = (Array.isArray(listed) ? listed : []).filter(
      (p): p is Listed =>
        isDict(p) &&
        p.foregroundRunning === true &&
        p.isApplication === true &&
        typeof p.pid === 'number' &&
        typeof p.bundleIdentifier === 'string' &&
        !NEVER_FRONT.has(p.bundleIdentifier),
    );
    const started = (p: Listed) => this.running.indexOf(p.pid);
    return marked.sort((a, b) => started(a) - started(b)).at(-1)?.bundleIdentifier;
  }
}

type Opened = { hid: PhoneHid; close(): void };

/**
 * The input services, opened on the first input and again where the phone may have let them go with no word: a finger
 * sent 20 s after the one before went nowhere (seen; 5 s after went through), and a screen that went dark drops what
 * comes on connections opened before it.
 */
export class Input {
  private opened: Promise<Opened> | undefined;
  /** When each way last sent on the connections open now. */
  private last: { touch?: number; keys?: number } = {};

  constructor(private readonly open: () => Promise<Opened>) {}

  async send(e: InputEvent) {
    // a finger and a key go by different connections, each idle on its own
    const way = e.kind === 'touch' ? 'touch' : 'keys';
    const since = this.last[way];
    if (since !== undefined && Date.now() - since > INPUT_IDLE_MS) this.fresh();
    this.last[way] = Date.now();
    if (!this.opened) {
      const opening = (this.opened = this.open());
      opening.catch(() => {
        if (this.opened === opening) this.opened = undefined;
      });
    }
    await (await this.opened).hid.send(e);
  }

  fresh() {
    void this.opened?.then(
      (o) => o.close(),
      () => undefined,
    );
    this.opened = undefined;
    this.last = {};
  }
}

/**
 * The keyboard to type by, as lockdown names it: its international values' own where they hold one, else its answer to
 * that key alone. Neither tells the layout in use, which a phone set to automatic takes from the keyboard chosen on it:
 * an iPhone 13 Pro Max on 24B156 held none, answered US QWERTY, the first of its keyboards, and typed by Turkish Q. So
 * what a field holds after the keys is read back.
 */
export const namedKeyboard = (international: unknown, keyed: unknown) => {
  const held = (international as { Keyboard?: unknown } | undefined)?.Keyboard;
  return typeof held === 'string' ? held : typeof keyed === 'string' ? keyed : undefined;
};

/** Lockdown's values over the tunnel: what the phone is, and the keyboard they name. */
async function lockdownValues(stack: IpStack, port: number | undefined) {
  if (!port) throw new Error('the phone lists no lockdown service');
  const connection = await stack.connect(port);
  try {
    await checkIn(connection);
    const value = async (Domain: string | undefined, Key?: string) =>
      (
        await askShim(connection, {
          Request: 'GetValue',
          ...(Key && { Key }),
          ...(Domain && { Domain }),
        })
      ).Value;
    const number = async (Key: string) => Number(await value('com.apple.mobile.iTunes', Key));
    const [w, h, density] = [
      await number('ScreenWidth'),
      await number('ScreenHeight'),
      await number('ScreenScaleFactor'),
    ];
    const keyboard = namedKeyboard(
      await value('com.apple.international'),
      await value('com.apple.international', 'Keyboard'),
    );
    return {
      screen: { w: w / density, h: h / density, density },
      keyboard,
      osVersion: String(await value(undefined, 'ProductVersion')),
      model: String(await value(undefined, 'ProductType')),
    };
  } finally {
    connection.close();
  }
}

export async function openBare(udid: string, tunnel: Tunnel): Promise<BarePhoneLink> {
  const { stack, rsdPort } = tunnel;
  try {
    const services = await readServices(stack, rsdPort);
    const facts = await lockdownValues(stack, services.ports[LOCKDOWN]);
    const hub = services.ports[HUB];
    if (!hub) throw new Error("the phone's developer disk image is not mounted");
    const front = await FrontApp.open(stack, hub);
    let ended: string | undefined;
    stack.onEnded((why) => (ended = why));
    const live = () => {
      if (ended) throw new Error(`the connection to the phone ended: ${ended}`);
    };
    const input = new Input(async () => {
      const port = (name: string) => {
        const p = services.ports[name];
        if (!p) throw new Error('the phone lists no input service');
        return p;
      };
      const indigo = RemoteXpc.start(await stack.connect(port(HID_INDIGO)));
      const universal = RemoteXpc.start(await stack.connect(port(HID_UNIVERSAL)));
      await new Promise((r) => setTimeout(r, INPUT_READY_MS));
      return {
        hid: new PhoneHid(indigo, universal),
        close: () => {
          indigo.close();
          universal.close();
        },
      };
    });
    return {
      ...facts,
      ended: () => ended,
      front: () => (live(), front.bundle()),
      input: (e: InputEvent) => (live(), input.send(e)),
      freshInput: () => input.fresh(),
      picture: () => (live(), oneCapture(udid, () => takeScreenshot(stack, services))),
      elements: async (): Promise<InspectedElement[]> => {
        live();
        const audit = await Audit.open(stack, services);
        try {
          return (await audit.elements()).map(({ caption, identifier }) => ({
            caption,
            ...(identifier && { identifier }),
          }));
        } finally {
          await audit.close();
        }
      },
      typedValue: async () => {
        live();
        const audit = await Audit.open(stack, services);
        try {
          return await audit.focusedValue();
        } finally {
          await audit.close();
        }
      },
      close: () => stack.close(),
    };
  } catch (e) {
    stack.close();
    throw e;
  }
}
