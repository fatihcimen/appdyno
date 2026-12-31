import type {
  DeviceHardware,
  DeviceProvider,
  ListedDevice,
  Need,
  Startable,
  ViewerOrder,
  VirtualCatalog,
  VirtualDevices,
} from '@appdyno/core';
import { clientCalls, listAll, NEEDS, promptTried } from '@appdyno/core';
import type { Platform } from '@appdyno/protocol';
import { checkCreate, holder, liveMirrors, noteDevice, type ServerContext } from '@appdyno/ops';
import { Asked } from './hub-asked.js';

/** One row of the sidebar. */
export type HubDevice = {
  id: string;
  serial?: string;
  name: string;
  kind: 'phone' | 'simulator' | 'emulator';
  state: 'running' | 'stopped';
  mirrored: boolean;
  platform?: Platform;
  model?: string;
  detail: string;
  /** A simulator or an emulator made lean, and when it was made: the room offers to start the newest. */
  lean?: true;
  made?: number;
  /** How a phone is joined to this Mac. */
  link?: 'USB' | 'Wi-Fi';
  /** How an iPhone is driven: by appdyno's runner, or with nothing installed. */
  drive?: 'bare' | 'runner';
  /** A row by the network: the phone's serial on its cable, so its cable row gone is no phone gone. */
  sameAs?: string;
  /** What a person has to do before it can show. */
  need?: Need;
  /** That need in core's words, as the device's card and `doctor` say it: its row says it too. */
  needSaid?: string;
  /**
   * Who holds it beside the hub: the command, the name its client gave it, and where that holder holds more than one,
   * that this is the one its calls act on by default.
   */
  held?: Held;
};

type Held = { by: string; as?: string; selected?: true };

/** Who holds each of these devices beside the hub, as its row says it. */
export function heldMarks(serials: string[]): Map<string, Held> {
  const held = serials.flatMap((serial) => {
    const h = holder(serial);
    return h && h.pid !== process.pid ? [{ serial, h }] : [];
  });
  const several = (pid: number) => held.filter((x) => x.h.pid === pid).length > 1;
  return new Map(
    held.map(({ serial, h }) => [
      serial,
      {
        by: h.tool,
        ...(h.as && { as: h.as }),
        ...(h.selected && several(h.pid) && { selected: true as const }),
      },
    ]),
  );
}

/** Why a kind has nothing to list or make, in a person's words, and what to do. */
export type Problem = { said: string; fix?: string };

/** A section of the sidebar: each kind this Mac can start is one, empty or not, and says why where it has nothing. */
export type HubKind = { kind: VirtualDevices['kind']; problem?: Problem; waiting?: boolean };

/** A kind's list as last asked: a tool slow to answer leaves what it said before, and is said to be asked still. */
type Listed = { driver: VirtualDevices; found: Startable[]; problem?: Problem; waiting?: boolean };

type Hardware = (d: ListedDevice) => Promise<DeviceHardware | undefined>;
type NeedOf = (d: ListedDevice) => Promise<Need | undefined>;

/** A phone that could not say what it is, as one not allowed yet, is asked again after this, or once it is ready. */
const UNNAMED_MS = 30_000;
/** What made the last empty list empty, asked again only after this: an emulator's catalog starts a JVM. */
const WHY_EMPTY_MS = 300_000;

/** Where a driver's tools are missing altogether, as its catalog says by having none. */
export const NO_TOOLS: Record<VirtualDevices['kind'], Problem> = {
  simulator: { said: 'Xcode is not installed', fix: 'install Xcode from the App Store' },
  emulator: {
    said: "Android's command-line tools or a system image are missing",
    fix: 'Android Studio, Settings, Android SDK: get the Command-line Tools and a system image',
  },
};

/** A tool that never answered: its own words name a command and a limit, which say nothing to a person. */
export const SLOW: Problem = {
  said: 'The tool that lists them gave no answer in 60 s',
  fix: 'wait, then try again; where it lasts, restart the Mac',
};

/** A refusal said to a person: what failed, and its hint as what to do. */
export const problemOf = (e: unknown): Problem => {
  const { message, hint, code } = e as { message?: string; hint?: string; code?: string };
  if (code === 'TIMEOUT') return SLOW;
  return { said: message ?? String(e), ...(hint && { fix: hint }) };
};

/** What can be made of a kind, here and to download, or why nothing can. */
export async function catalogOf(driver: VirtualDevices): Promise<VirtualCatalog | Problem> {
  try {
    return (await driver.catalog?.(true)) ?? NO_TOOLS[driver.kind];
  } catch (e) {
    return problemOf(e);
  }
}

/** What a phone waits for, as its driver says it. */
const needIn =
  (ctx: ServerContext): NeedOf =>
  async (d) =>
    ctx.providers
      .findLast((p) => p.handles(d.serial))
      ?.need?.(d)
      .catch(() => undefined);

/** Every device this Mac can reach and each virtual one that could start, as a person sees them. */
export async function hubDevices(
  ctx: ServerContext,
  hardware: Hardware,
  lists: Promise<Listed[]> = Promise.all(
    ctx.providers.flatMap(({ virtual: driver }) =>
      driver
        ? [
            driver.startable().then(
              (found) => ({ driver, found }),
              (e: unknown) => ({ driver, found: [], problem: problemOf(e) }),
            ),
          ]
        : [],
    ),
  ),
  connected: Promise<ListedDevice[]> = listAll(ctx.providers).then((all) => all.listed),
  needOf: NeedOf = needIn(ctx),
): Promise<HubDevice[]> {
  // what stands in the hub's own room is the hub's
  const mirrored = new Set(
    liveMirrors()
      .filter((m) => m.pid !== process.pid)
      .map((m) => m.serial),
  );
  // each list is a tool of its own, asked at once
  const [startable, listed] = await Promise.all([lists, connected]);
  const virtual: HubDevice[] = startable.flatMap(({ driver, found }) =>
    found.map((d) => ({
      id: d.id,
      ...(d.serial && { serial: d.serial }),
      name: d.name,
      kind: driver.kind,
      state: d.state,
      mirrored: d.serial !== undefined && mirrored.has(d.serial),
      platform: driver.platform,
      ...(d.model && { model: d.model }),
      detail: d.model ?? '',
      ...(d.lean && { lean: true as const }),
      ...(d.made !== undefined && { made: d.made }),
    })),
  );
  const seen = new Set(virtual.map((d) => d.serial ?? d.id));
  // a phone whose Wi-Fi went and came back may be found twice by the network, under its name and the same with "(2)"
  const mine = listed.filter((o) => ctx.allowed(o.serial));
  const byNetwork = (phone: string) =>
    mine.find((o) => o.sameAs === phone && o.ready) ?? mine.find((o) => o.sameAs === phone);
  const shown = listed.filter((d) => {
    // one phone is one row, as it has one encoder: on its cable while it has one, and by the network once it has not
    if (d.sameAs && listed.some((other) => other.serial === d.sameAs)) return false;
    if (d.sameAs && byNetwork(d.sameAs) !== d) return false;
    // what this server may not drive is not even asked of, as asking refuses
    return !seen.has(d.serial) && ctx.allowed(d.serial);
  });
  // each asked beside the others: one slow to answer would keep the rows after it from the sidebar
  const phones = await Promise.all(
    shown.map(async (d): Promise<HubDevice> => {
      const [known, need] = await Promise.all([hardware(d), d.ready ? undefined : needOf(d)]);
      return {
        id: d.serial,
        serial: d.serial,
        name: known?.name ?? known?.model ?? d.model ?? d.serial,
        kind: 'phone',
        state: 'running',
        mirrored: mirrored.has(d.serial),
        ...(known?.platform && { platform: known.platform }),
        ...(known?.model && { model: known.model }),
        // said on the row as well as over the device: a person chooses from the list
        detail: d.link === 'Wi-Fi' ? 'Wi-Fi' : '',
        link: d.link ?? 'USB',
        ...(d.drive && { drive: d.drive }),
        ...(d.sameAs && { sameAs: d.sameAs }),
        ...(need && { need, needSaid: NEEDS[need].title }),
      };
    }),
  );
  const rows = [...phones, ...virtual].filter((d) => ctx.allowed(d.serial ?? d.id));
  const held = heldMarks(rows.flatMap((d) => d.serial ?? []));
  return rows.map((d) => {
    const h = d.serial === undefined ? undefined : held.get(d.serial);
    return h ? { ...d, held: h } : d;
  });
}

/** Why the New sheet makes none, as `checkCreate` refuses it, said to a person. */
export const CREATE_REFUSED =
  'The hub was started with a list of allowed devices, so it makes no new one: start it again without that list to make one.';

/** Where a driver makes none: no window asks this of a kind the sidebar has not, but a message may. */
export const NOTHING_MADE = 'Nothing of this kind can be made on this Mac';

/** What a kind can be made from, asked as its sheet opens: a tool that failed at the hub's start may answer now. */
export async function hubChoices(ctx: ServerContext, kind: string) {
  const driver = ctx.providers.find((p) => p.virtual?.kind === kind)?.virtual;
  if (!driver) return { problem: { said: NOTHING_MADE } };
  const made = await catalogOf(driver);
  // said in the sheet before Create is pressed: the hub's `new` refuses it all the same
  const refused = (() => {
    try {
      checkCreate(ctx.policy);
      return undefined;
    } catch {
      return CREATE_REFUSED;
    }
  })();
  return { ...('said' in made ? { problem: made } : made), ...(refused && { refused }) };
}

/** The sidebar as a window was told it: said again only when it changed. */
export class HubList {
  /** What each phone said it is, once it named itself: it stays so as the hub runs. */
  private readonly known = new Map<string, DeviceHardware>();
  /** Those that could not name themselves: what they said, and how they stood when they were asked. */
  private readonly unnamed = new Map<
    string,
    { said: DeviceHardware | undefined; ready: boolean; at: number }
  >();
  private told = '';
  private readonly names = new Map<string, string>();
  private readonly kinds = new Map<string, HubDevice['kind']>();
  private readonly virtual = new Asked<VirtualDevices, Listed>();
  private readonly plugged = new Asked<DeviceProvider, ListedDevice[]>();
  private readonly said = new Asked<string, DeviceHardware | undefined>();
  private readonly needs = new Asked<string, Need | undefined>();
  /**
   * The welcome's steps a client ticks, kept once ticked: a client taken out of its list takes back no call it made. Each
   * is a look at a small folder while it is not ticked, on the hub's own clock, and none once it is.
   */
  private readonly started = { client: false, tried: false };
  private readonly whyEmpty = new Map<
    VirtualDevices,
    { at: number; problem: Promise<Problem | undefined> }
  >();

  constructor(
    private readonly ctx: ServerContext,
    private readonly hooks: {
      /** What stands in the room first, for a window that came back. */
      showing(): string | undefined;
      /** A device has a window of its own, which is on its way no more. */
      windowUp(serial: string): void;
      /** Each time a list is made: the devices that are ready, whether that changed or not. */
      listed?(ready: string[]): void;
      tell(message: ViewerOrder): void;
    },
  ) {}

  private readonly hardware: Hardware = async (d) => {
    const { serial, ready } = d;
    const known = this.known.get(serial);
    if (known) return known;
    const last = this.unnamed.get(serial);
    if (last?.ready === ready && Date.now() - last.at < UNNAMED_MS) return last.said;
    const { said, waiting } = await this.said.of(serial, () =>
      this.ctx
        .deviceFor(serial)
        .hardware()
        .catch(() => undefined),
    );
    if (waiting) return last?.said;
    if (said && (said.name ?? said.model)) {
      this.unnamed.delete(serial);
      this.known.set(serial, said);
    } else this.unnamed.set(serial, { said, ready, at: Date.now() });
    return said;
  };

  private readonly needOf: NeedOf = async (d) =>
    (await this.needs.of(d.serial, () => needIn(this.ctx)(d))).said;

  /** An empty list that is no failure may still have a reason: no runtime, or no tools, as the catalog says. */
  private emptyBecause(driver: VirtualDevices) {
    const last = this.whyEmpty.get(driver);
    if (last && Date.now() - last.at < WHY_EMPTY_MS) return last.problem;
    const problem = catalogOf(driver).then((made) => ('said' in made ? made : undefined));
    this.whyEmpty.set(driver, { at: Date.now(), problem });
    return problem;
  }

  /** A kind's list, or the last one and that it is asked still: a slow tool holds no other list up. */
  private async listOf(driver: VirtualDevices): Promise<Listed> {
    const { said, waiting } = await this.virtual.of(driver, (last) =>
      driver.startable().then(
        async (found) => {
          const problem = found.length ? undefined : await this.emptyBecause(driver);
          return { driver, found, ...(problem && { problem }) };
        },
        // what it found last stands beside why it cannot say now: a device in use would leave its room for a moment's failure
        (e: unknown) => ({ driver, found: last?.found ?? [], problem: problemOf(e) }),
      ),
    );
    return { ...(said ?? { driver, found: [] }), ...(waiting && { waiting }) };
  }

  /** What the sidebar calls a device: an emulator by its AVD's name, which its own hardware does not know. */
  nameOf(serial: string) {
    return this.names.get(serial);
  }

  /** What a device said it is, once it said its name. */
  knownAs(serial: string) {
    return this.known.get(serial);
  }

  /** What the sidebar lists a device as, by its serial. */
  kindOf(serial: string) {
    return this.kinds.get(serial);
  }

  /** A new window has been told nothing. */
  forgetTold() {
    this.told = '';
  }

  /**
   * What each driver lists, or listed last where it cannot say or is slow to: a phone it did not see has not been
   * unplugged, and an Android phone waits for no iPhone's tool.
   */
  private async connected() {
    const each = await Promise.all(
      this.ctx.providers.map((p) =>
        this.plugged.of(p, async (last) => {
          const { listed, failed } = await listAll([p]);
          return failed.length ? (last ?? []) : listed;
        }),
      ),
    );
    return each.flatMap(({ said }) => said ?? []);
  }

  /**
   * The sidebar listed again and told where it changed, one list at a time: two at once would each write what they
   * found as they end, the slower last, older or not. One asked meanwhile runs once after it, for all who asked then,
   * as each wants a list begun after its ask, of a device it has just made.
   */
  refresh(): Promise<void> {
    if (this.listing) {
      this.next ??= this.listing.then(this.again, this.again);
      return this.next;
    }
    const listing = this.listAgain().finally(() => {
      this.listing = undefined;
    });
    this.listing = listing;
    return listing;
  }

  private listing: Promise<void> | undefined;
  /** The list asked while one runs, for all who asked then. */
  private next: Promise<void> | undefined;
  private readonly again = () => {
    this.next = undefined;
    return this.refresh();
  };

  private noted = new Map<string, string>();

  /** Each device that came, waits for a person or left goes in the log of what became of it. */
  private noteChanged(devices: HubDevice[]) {
    const now = new Map(
      devices.flatMap((d) =>
        d.serial ? [[d.serial, d.need ? `listed, waiting ${d.need}` : 'listed'] as const] : [],
      ),
    );
    for (const [serial, said] of now) if (this.noted.get(serial) !== said) noteDevice(serial, said);
    for (const serial of this.noted.keys())
      if (!now.has(serial)) noteDevice(serial, 'gone from the list');
    this.noted = now;
  }

  private async listAgain() {
    const lists = Promise.all(
      this.ctx.providers.flatMap(({ virtual }) => (virtual ? [this.listOf(virtual)] : [])),
    );
    const devices = await hubDevices(this.ctx, this.hardware, lists, this.connected(), this.needOf);
    const kinds: HubKind[] = (await lists).map(({ driver, problem, waiting }) => ({
      kind: driver.kind,
      ...(problem && { problem }),
      ...(waiting && { waiting }),
    }));
    for (const d of devices) this.names.set(d.serial ?? d.id, d.name);
    for (const d of devices) this.kinds.set(d.serial ?? d.id, d.kind);
    for (const d of devices) if (d.mirrored) this.hooks.windowUp(d.serial ?? d.id);
    this.hooks.listed?.(
      devices.flatMap((d) => (d.serial && d.state === 'running' && !d.need ? [d.serial] : [])),
    );
    this.noteChanged(devices);
    this.started.client ||= clientCalls().length > 0;
    this.started.tried ||= promptTried();
    const started = { ...this.started };
    const text = JSON.stringify({ devices, kinds, started });
    if (text === this.told) return;
    this.told = text;
    const showing = this.hooks.showing();
    this.hooks.tell({ op: 'hub', devices, kinds, started, ...(showing && { showing }) });
  }
}
