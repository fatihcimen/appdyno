import { randomUUID } from 'node:crypto';
import { threadId } from 'node:worker_threads';
import type { PhoneProcess } from '../phone-stream-port.js';
import { type IpStack } from './ipstack.js';
import { RemoteXpc } from './remotexpc.js';
import { XpcInt64, XpcUuid, type Decoded, type DecodedDict, type XpcValue } from './xpc-codec.js';

/** The phone's service list, and the request shape every CoreDevice service takes. */

const CORE_DEVICE_VERSION = {
  originalComponentsCount: new XpcInt64(2),
  components: [651n, 28n],
  stringValue: '651.28',
};

export type ServiceList = {
  ports: Record<string, number>;
  properties: DecodedDict;
  /** Service ports are numbered per discovery connection, and good while it lasts. */
  close(): void;
};

export const DISPLAY = 'com.apple.coredevice.displayservice';
const SCREEN_CAPTURE = 'com.apple.coredevice.screencaptureservice';
const DEVICE_INFO = 'com.apple.coredevice.deviceinfo';
const APP_SERVICE = 'com.apple.coredevice.appservice';
export const HID_INDIGO = 'com.apple.coredevice.hid.indigo';
export const HID_UNIVERSAL = 'com.apple.coredevice.hid.universalhidservice';

/** On our own tunnel's discovery port, which has no other client. */
export async function readServices(stack: IpStack, rsdPort: number): Promise<ServiceList> {
  const x = RemoteXpc.start(await stack.connect(rsdPort));
  x.send(
    {
      MessageType: 'Handshake',
      MessagingProtocolVersion: 7n,
      UUID: new XpcUuid(randomUUID()),
      Properties: { RemoteXPCVersionFlags: 0x0100000000000006n, SensitivePropertiesVisible: true },
      Services: {},
    },
    false,
  );
  for (;;) {
    const m = await x.next();
    const services = m.Services as Record<string, { Port?: Decoded }> | undefined;
    if (!services) continue;
    const ports: Record<string, number> = {};
    for (const [name, s] of Object.entries(services)) {
      const port = Number(s.Port);
      if (port) ports[name] = port;
    }
    return {
      ports,
      properties: (m.Properties ?? {}) as DecodedDict,
      close: () => x.close(),
    };
  }
}

/** How long a capture waits for another of the same phone: one is given 15 s for its answer, and its connection. */
const CAPTURE_WAIT_MS = 20_000;

/**
 * Each phone's capture word, shared with the threads this process starts for a phone's stream, which capture too: 0
 * free, else the thread that holds it, by its id and 1.
 */
const words = new Map<string, Int32Array>();

/** The capture word of `udid`: made here, or for a thread started for the phone, the one its starter gave it. */
export function captureWord(udid: string, given?: Int32Array): Int32Array {
  let word = words.get(udid);
  if (!word) words.set(udid, (word = given ?? new Int32Array(new SharedArrayBuffer(4))));
  return word;
}

/** Lets go of a capture word `thread` holds: its own capture's end, or a stream's thread that ended holding it. */
export function freeCapture(word: Int32Array, thread: number) {
  if (Atomics.compareExchange(word, 0, thread + 1, 0) === thread + 1) Atomics.notify(word, 0);
}

/**
 * One capture of a phone's screen at a time from this process, from whichever of its threads: the phone refuses a
 * second while one runs. One that waits past `waitMs` for another is refused, and runs nothing.
 */
export async function oneCapture<T>(
  udid: string,
  work: () => Promise<T>,
  waitMs = CAPTURE_WAIT_MS,
): Promise<T> {
  const word = captureWord(udid);
  const end = Date.now() + waitMs;
  for (let held = Atomics.compareExchange(word, 0, 0, threadId + 1); held !== 0;) {
    const left = end - Date.now();
    if (left <= 0) throw new Error(`another capture of the phone's screen ran past ${waitMs} ms`);
    // never Atomics.wait: a thread that blocks stops its stream, or this process's every call
    await Atomics.waitAsync(word, 0, held, left).value;
    held = Atomics.compareExchange(word, 0, 0, threadId + 1);
  }
  try {
    return await work();
  } finally {
    freeCapture(word, threadId);
  }
}

/** How long the phone may take to list its displays, which takes it 5 to 7 ms: past it, the picture is asked plainly. */
const DISPLAYS_MS = 2_000;

/** A built-in display of a foldable, as the phone's own list has it; its bounds in pixels, upright. */
export type ShownDisplay = {
  displayId?: number;
  uniqueId?: string;
  bounds?: [[number, number], [number, number]];
  pointScale?: number;
};

/** What a phone says of its screen now. */
export type ScreenNow = {
  /**
   * The display a foldable shows: of a request that names none the picture is of the first, an iPhone Duo's cover, black
   * while the phone is open. None for a phone with one built-in display, one that shows none, and one that does not say.
   */
  display?: ShownDisplay;
  /**
   * Off, or its lock screen left on dimmed, whose picture is as bright as a lit one's: an iPhone Duo's was for 17 s after
   * its side button. False where the phone does not say.
   */
  dark: boolean;
};

const DARK_STATES: unknown[] = ['off', 'inactiveOn'];

export async function screenNow(stack: IpStack, services: ServiceList): Promise<ScreenNow> {
  const port = services.ports[DEVICE_INFO];
  if (!port) return { dark: false };
  const service = RemoteXpc.start(await stack.connect(port));
  try {
    const feature = 'com.apple.coredevice.feature.getdisplayinfo';
    const { displays, backlightState } = await invoke(service, feature, {}, undefined, DISPLAYS_MS);
    const own = (Array.isArray(displays) ? displays : []).filter(
      (d) => (d as { type?: { integrated?: unknown } }).type?.integrated,
    ) as (ShownDisplay & { active?: boolean })[];
    const display = own.length > 1 ? own.find((d) => d.active === true) : undefined;
    return { ...(display && { display }), dark: DARK_STATES.includes(backlightState) };
  } catch {
    return { dark: false };
  } finally {
    service.close();
  }
}

/** The screen as the phone's own service has it, with no stream: a PNG, as iOS 27.2 refuses every other form. */
export async function takeScreenshot(
  stack: IpStack,
  services: ServiceList,
  now = screenNow(stack, services),
): Promise<Buffer> {
  const port = services.ports[SCREEN_CAPTURE];
  if (!port) throw new Error('the phone lists no screenshot service');
  const displayUniqueID = (await now).display?.uniqueId;
  const service = RemoteXpc.start(await stack.connect(port));
  try {
    const answer = await invoke(
      service,
      'com.apple.coredevice.feature.capturescreenshot',
      { requestedFormat: 'png', ...(displayUniqueID && { displayUniqueID }) },
      'com.apple.coredevice.action.capturescreenshot',
    );
    if (!Buffer.isBuffer(answer.image)) throw new Error('the screenshot came without its image');
    return answer.image;
  } finally {
    service.close();
  }
}

/** The processes running on the phone, by CoreDevice's own list: about 80 ms, where a command takes a second. */
export async function listProcesses(
  stack: IpStack,
  services: ServiceList,
): Promise<PhoneProcess[]> {
  const port = services.ports[APP_SERVICE];
  if (!port) throw new Error('the phone lists no app service');
  const service = RemoteXpc.start(await stack.connect(port));
  try {
    const answer = await invoke(service, 'com.apple.coredevice.feature.listprocesses', {});
    const tokens = Array.isArray(answer.processTokens) ? answer.processTokens : [];
    return tokens.map((t) => {
      const p = t as { processIdentifier?: Decoded; executableURL?: { relative?: Decoded } };
      const executable = p.executableURL?.relative;
      return {
        processIdentifier: Number(p.processIdentifier),
        ...(typeof executable === 'string' && { executable }),
      };
    });
  } finally {
    service.close();
  }
}

/** The readable words of what a service refused with, wherever in its answer they are. */
export function errorWords(error: Decoded | undefined): string {
  if (typeof error === 'string') return error;
  if (!error || typeof error !== 'object' || Buffer.isBuffer(error)) return '';
  const out: string[] = [];
  for (const [k, v] of Object.entries(error)) {
    if (typeof v === 'string' && /description|reason|message|NSLocalized/i.test(k)) out.push(v);
    else if (v && typeof v === 'object') out.push(errorWords(v));
  }
  return out.filter(Boolean).join('; ');
}

/** One feature's request and its answer. Its refusal throws, with the service's words. */
export async function invoke(
  x: RemoteXpc,
  feature: string,
  input: XpcValue,
  action?: string,
  timeoutMs = 15_000,
): Promise<DecodedDict> {
  x.send(
    {
      'CoreDevice.CoreDeviceDDIProtocolVersion': new XpcInt64(action ? 2 : 0),
      'CoreDevice.action': {},
      'CoreDevice.coreDeviceVersion': CORE_DEVICE_VERSION,
      'CoreDevice.deviceIdentifier': randomUUID(),
      'CoreDevice.featureIdentifier': feature,
      'CoreDevice.input': input,
      'CoreDevice.invocationIdentifier': randomUUID(),
      ...(action ? { 'CoreDevice.actionIdentifier': action } : {}),
    },
    true,
  );
  const reply = await x.next(timeoutMs);
  const output = reply['CoreDevice.output'];
  if (output === undefined) {
    throw new Error(errorWords(reply['CoreDevice.error']) || `${feature} was refused`);
  }
  return output as DecodedDict;
}
