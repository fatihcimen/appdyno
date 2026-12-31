import type { DartVmReach } from './dart-vm.js';

export type NetworkVia = 'proxy' | 'probe' | 'packets' | 'bytes' | 'trace' | 'dart';

/** One way of seeing traffic on this device: what it sees, or why it cannot. */
export type NetworkPath = { via: NetworkVia; sees?: string; refused?: string };

/** A request, or a count, whichever the way sees. */
export type NetworkEntry = {
  at?: string;
  method?: string;
  url?: string;
  status?: number;
  ms?: number;
  /** A count: which way, and what it was counted against (a port, a uid). */
  direction?: string;
  host?: string;
  packets?: number;
  bytes?: number;
  /** The export holds its response body. */
  body?: boolean;
  error?: string;
  /** The transport's own number for `error`, as the system has it: -999 is a request the app gave up. */
  code?: number;
  /** Its place in the capture, by which its headers and bodies are asked for where the capture keeps them. */
  id?: number;
  /**
   * What a rule did to it: `mocked`, `failed`, `delayed`, `sent` to another host, `changed` on its way; `lost` by the
   * throttle; `unmatched`: failed as no rule took it.
   */
  how?: string;
  /** The status a `changed` or `held` one ended with, or its failure, is what a rule or a person gave it, not the server's. */
  made?: boolean;
  /** What of a `changed` one's rule could not be made, and why: its body was not JSON, or was encoded. */
  unset?: string;
  /** The rule that took it. */
  rule?: string;
  /**
   * The rule whose turn it was and that asks what its body holds, which could not be read whole. It went on to the rules
   * after, as if the body held none of it.
   */
  unasked?: string;
  to?: string;
  /** It has started and not ended: `ms` is how long ago. */
  inFlight?: boolean;
  timings?: NetworkTimings;
  /** A WebSocket, or a stream of server-sent events, with its messages counted each way and the time of the last. */
  kind?: 'ws' | 'sse';
  messages?: { in: number; out: number; lastAt?: string };
  /**
   * A rule holds it now, its request before it goes or its answer before the app has it, until `until`: by `key`, the
   * held request's file in the capture's folder, it is let go.
   */
  holding?: { at: 'request' | 'answer'; until: string; key: string };
  /** How a hold of it ended: let go as it was or changed, failed, at its time, or why it was not held. */
  held?: string;
  /** It was sent again from this Mac, `how` `resent`, of the request of this id. */
  again?: number;
  /** What the app spoke to appdyno's proxy for it, HTTP/1.1 or HTTP/2: of a request the proxy read whole. */
  proto?: 'h1' | 'h2';
};

/**
 * One message of a WebSocket, or one event of a stream, as it was kept: its text only where the capture keeps bodies,
 * to 64 kB, and a binary one by its size alone; an event with its name where it has one.
 */
export type NetworkMessage = {
  at: string;
  dir: 'in' | 'out';
  type: 'text' | 'binary' | 'event';
  bytes: number;
  text?: string;
  event?: string;
};

/**
 * What the session that sent a request measured of it: each phase in milliseconds, -1 where it had none, as a
 * connection that was there already has no connect; whether the answer came from the cache; the body's bytes as they
 * came. The connection and the protocol are those of the session it went through, which under a probe is the probe's.
 */
export type NetworkTimings = {
  dns: number;
  connect: number;
  tls: number;
  wait: number;
  receive: number;
  reused: boolean;
  cache: boolean;
  wire: number;
  proto?: string;
  ip?: string;
};

/**
 * How a rule makes a request fail, by the probe and appdyno's proxy alike: no network, no answer in time, the
 * connection lost, a host with no address, a TLS handshake that fails, an answer whose headers come and then nothing,
 * and one cut half way through its body.
 */
export const NETWORK_FAILS = ['offline', 'timeout', 'reset', 'dns', 'tls', 'stall', 'cut'] as const;
export type NetworkFail = (typeof NETWORK_FAILS)[number];

/** A rule as the probe reads it: what it takes, by patterns over the whole host and path, and what it does. */
export type NetworkRule = {
  /** By which a request in the capture names it. */
  id: string;
  off?: true;
  method?: string;
  host?: string;
  path?: string;
  query?: [string, string][];
  /** What the request's body holds, each: a text of it, and where it is JSON the value at a path. */
  has?: { text: string; path?: (string | number)[]; equals?: string }[];
  /** Headers of the request, each by its name with a pattern over its whole value. */
  when?: { name: string; value: string }[];
  /** Its own answer, and none from the network. */
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  bodyFile?: string;
  delayMs?: number;
  fail?: NetworkFail;
  to?: { scheme?: string; host: string; port?: number };
  /**
   * What it changes of a request it lets go to its server, and of the real answer: headers the request is sent with,
   * the answer's status and headers, and values at paths of its JSON body, each by its keys and indexes.
   */
  set?: {
    request?: Record<string, string>;
    status?: number;
    headers?: Record<string, string>;
    fields?: { path: (string | number)[]; value: unknown }[];
  };
  /** How many requests it takes, and when it was set, which its count begins with: over each start of the app. */
  times?: number;
  since?: number;
  /**
   * It stops a request it takes, before it goes or its answer before the app has it, until it is let go, as it was or
   * changed, or failed, or `ms` pass, when it goes on as it was.
   */
  hold?: { at: 'request' | 'answer'; ms: number };
};

/** A slow network: a wait before each request, bytes a second each way (0: no limit), the percent of requests lost. */
export type NetworkThrottle = { delayMs: [number, number]; down: number; up: number; loss: number };

/** What a capture does beside listing requests. */
export type NetworkControl = {
  bodies: boolean;
  rules: NetworkRule[];
  throttle?: NetworkThrottle;
  /** A request no rule takes fails, as with no network: a run in which nothing leaves the device unseen. */
  unmatched?: 'fail';
};

/** A request's headers and bodies as they were kept: a body's text where it is one, to the cap. */
export type NetworkDetail = {
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBody?: string;
  requestBodySize?: number;
  /** The request was sent compressed, and its body here is the whole text that opened to; its size is what was sent. */
  requestOpened?: boolean;
  responseBody?: string;
  responseBodySize?: number;
  /** What it had more of than is here, or may have had, by a file that does not say: no proof of none. */
  unsaid?: ('request' | 'response' | 'headers')[];
  note?: string;
  /** A socket's or a stream's last 200 messages kept, the oldest first. */
  messages?: NetworkMessage[];
  /**
   * A picture's bytes as base64, kept whole where they are 4 MB at most, for a person's window to draw: no agent's
   * answer and no HAR carries them.
   */
  requestImage?: string;
  responseImage?: string;
};

/** What the app made that this way cannot see, each kind with how many: `webview`, `background`. */
export type NetworkUnseen = Record<string, number>;

export type NetworkAnswer = {
  entries: NetworkEntry[];
  note?: string;
  unseen?: NetworkUnseen;
  /** Why the list may lack requests the app made since the start, as `note` says too: what it has not is no proof of none. */
  lacks?: string;
  /** Until when, of a list that lacks only what came before then: one that asks past it lacks nothing. */
  lacksUntil?: number;
  /** What this very read found lost and made good, said by it alone: what the app asked for meanwhile is in no list. */
  lost?: string;
  /** Why a stop could not read the capture's log, once it had taken all back: its list is not known, never none. */
  unread?: string;
};

/** What later calls need: plain values, as they may be other processes. */
export type NetworkHandle = Record<string, string | number>;

/** What an app's installed build says of which way lists its requests. */
export type NetworkApp = {
  /** Its build lets the probe in. */
  debuggable: boolean;
  /** The device lets the probe into any build, as a simulator does: this one's says nothing of why. */
  anyBuild?: true;
  /** Flutter draws it, and its own requests are Dart's, which `dart` alone lists: whether its Dart VM service is there now. */
  flutter?: { vm: boolean };
};

/** The traffic a device can tell about by itself; a local proxy is the operations' own, through settings. */
export type NetworkSource = {
  paths(): Promise<NetworkPath[]>;
  /**
   * What `app`'s build says of the way to take, read and never changed; one not installed is refused. None where a device
   * cannot tell, as an iPhone, whose start says it.
   */
  about?(app: string): Promise<NetworkApp>;
  /**
   * The probe sends what the app asks for to appdyno's proxy on this Mac, which the operations start for it and give
   * `start` as `proxy`: its folder, its port and its CA's file.
   */
  readonly probesThroughProxy?: boolean;
  /**
   * Whether the probe sends its app's web views, whose requests no protocol of the app's carries, to appdyno's proxy
   * beside it, which the operations start for it where they run in the server's process, and give `start`.
   */
  proxyBeside?(): Promise<boolean>;
  /** The device's network is this Mac's own, as a simulator's is: its loopback is this Mac's. */
  readonly sharesMacNetwork?: boolean;
  start(
    via: NetworkVia,
    app: string | undefined,
    bodies?: boolean,
    proxy?: NetworkHandle,
  ): Promise<NetworkHandle>;
  /** `bare`: the requests alone, with nothing asked of the device for a note. */
  read(handle: NetworkHandle, bare?: boolean): Promise<NetworkAnswer>;
  stop(handle: NetworkHandle): Promise<NetworkAnswer>;
  /**
   * Ends a capture that is read only once it has ended, as an iPhone's trace is: what it saw is kept for `read` and
   * `detail` until `stop`, which ends it too where this was not called.
   */
  end?(handle: NetworkHandle): Promise<void>;
  /** When the capture ended by itself, at a limit of its own, on this Mac's clock, 0 at no time it can say; none while it runs. */
  endedAt?(handle: NetworkHandle): Promise<number | undefined>;
  /** What the capture does from now on, whole; only a way that is in the app takes it. */
  control?(handle: NetworkHandle, control: NetworkControl): void;
  /** One request's headers and bodies, where the capture keeps them. */
  detail?(handle: NetworkHandle, id: number): Promise<NetworkDetail | undefined>;
  /**
   * Many requests' headers and bodies at once, as a save takes them, where the way would ask the device anew for each,
   * or read a capture's whole log for each: none where `detail` reads each as cheaply.
   */
  detailMany?(
    handle: NetworkHandle,
    ids: number[],
  ): Promise<Map<number, NetworkDetail>> | undefined;
};

export type WebPage = { id: string; title: string; url: string; app?: string; visible?: boolean };

/**
 * What runs inside a debuggable app that this Mac can inspect: its web views, as DevTools or the Safari inspector shows
 * them, and a Flutter debug or profile build's Dart VM service.
 */
export type WebInspector = {
  pages(app: string | undefined): Promise<WebPage[]>;
  /** Runs a script on the page, its value back; a thrown error is a refusal with its text. */
  evaluate(page: WebPage, script: string): Promise<unknown>;
  readonly dartVm?: DartVmReach;
};
