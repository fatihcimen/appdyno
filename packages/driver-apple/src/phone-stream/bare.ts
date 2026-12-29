import type { InputEvent, InspectedElement } from '@appdyno/core';
import type { BarePhoneLink } from '../phone-stream-port.js';
import { Audit } from './audit.js';
import { DtxInt, greeted, type DtxClient } from './dtx.js';
import type { IpStack } from './ipstack.js';
import { isDict } from './keyed-archive.js';
import { openInput, PhoneInput } from './phone-input.js';
import { RemoteXpc } from './remotexpc.js';
import {
  oneCapture,
  readServices,
  screenNow,
  takeScreenshot,
  type ServiceList,
} from './services.js';
import { askShim, checkIn, springboardOver } from './shim.js';
import { Stand } from './stand.js';
import { ORIENTATION_REQUEST, type Tunnel } from './tunnel.js';

/**
 * An iPhone driven with nothing installed on it: one tunnel held, and on it its input, its picture, its accessibility
 * walk, its lockdown values and the app in front, each a service of the phone's own.
 */

const LOCKDOWN = 'com.apple.mobile.lockdown.remote.trusted';
const HUB = 'com.apple.instruments.dtservicehub';
const SERVICES = 'com.apple.instruments.server.services.';
const DEVICE_INFO = 1;
const APP_STATES = 2;
/** SpringBoard says how the app stands in a few ms: past this a picture goes without its word. */
const TURN_MS = 2_000;
/** What an app that starts running is said to be, by the phone's own notices. */
const RUNNING = 'Running';
/**
 * Marked in front with any app, and on the home screen, as each draws over every app: never the app in front. The
 * keyboard's interface; and the hang detection's banner, running for as long as Developer's Hang Detection is on, which
 * read as the app in front on the home screen and on a lock screen just woken; and on an iPhone Duo held open what draws
 * the Dock's folders, marked all the while, and the home screen's widgets. The keyboard's sticker service starts running
 * as a field takes the focus, and is not marked.
 */
const NEVER_FRONT = new Set([
  'com.apple.InputUI',
  'com.apple.HangHUD',
  'com.apple.DocumentManager.DockFolderViewService',
  'com.apple.chrono.WidgetRenderer-Default',
]);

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

/** Asks SpringBoard how the app in front is drawn; undefined where it does not say, and the next ask is on a new connection. */
function turnAsker(stack: IpStack, services: ServiceList) {
  let springboard: ReturnType<typeof springboardOver> | undefined;
  return async () => {
    try {
      springboard ??= springboardOver(stack, services);
      const answer = await Promise.race([
        springboard.then((connection) => askShim(connection, ORIENTATION_REQUEST)),
        new Promise<void>((resolve) => setTimeout(resolve, TURN_MS).unref()),
      ]);
      if (!answer) throw new Error('SpringBoard did not answer');
      return Number(answer.interfaceOrientation);
    } catch {
      springboard = undefined;
      return undefined;
    }
  };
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
    const input = new PhoneInput(() =>
      openInput(async (port) => RemoteXpc.start(await stack.connect(port)), services.ports),
    );
    void input.ready();
    const stand = new Stand(facts.screen, () => input.stands(stand.turns, stand.display));
    const orientation = turnAsker(stack, services);
    let dark = false;
    const look = async (now = screenNow(stack, services)) => {
      const [screen, turn] = await Promise.all([now, orientation()]);
      dark = screen.dark;
      stand.now(screen.display, turn);
    };
    await look();
    return {
      ...facts,
      get screen() {
        return stand.screen;
      },
      ended: () => ended,
      dark: () => dark,
      front: () => (live(), front.bundle()),
      input: async (e: InputEvent) => {
        live();
        // each is waited for by its sender, who keeps its pace from the first on
        await input.ready();
        await input.send(e);
      },
      picture: () => {
        live();
        return oneCapture(udid, async () => {
          const now = screenNow(stack, services);
          const [picture] = await Promise.all([takeScreenshot(stack, services, now), look(now)]);
          return picture;
        });
      },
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
