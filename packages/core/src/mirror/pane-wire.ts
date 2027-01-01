/**
 * What the Network pane's messages, the Device pane's certificate and the Performance pane's measures say over the
 * viewer's wire, and the hub's first steps, beside the rest of `viewer-wire.ts`, which holds them as members of its own.
 */
export type PaneControl =
  /** A socket's or a stream's messages, by its id, those with the words in their text, as `capture_network` reads them. */
  | { name: 'networkMessages'; id: number; words?: string }
  /**
   * A CA certificate a person picked, read before anything is done with it; trusted, as the sheet showed it by its
   * SHA-256; or the one put on from here taken back.
   */
  | { name: 'deviceCaRead' | 'deviceCaTrust' | 'deviceCaBack'; args: Record<string, unknown> }
  /**
   * The Views pane's: the app in front started again with the view probe in it, then read; and the constraints of one
   * view, by its index in the views it was told.
   */
  | { name: 'viewsProbe' }
  | { name: 'viewsPick'; at: number }
  /**
   * The Data pane's: a part of the app's data read, `files`, `prefs` or `sql`, of one of its App Groups by `group`, ""
   * for its own container again; a file opened; a table's first rows, or
   * one query's; real values shown or not, the person's choice; a preference set, or with no value removed; what is
   * chosen pulled to the Desktop; a file of this Mac pushed into a folder; a simulator's container shown in Finder.
   */
  | { name: 'dataRead'; part: string; group?: string }
  | { name: 'dataOpen'; path: string }
  | { name: 'dataTable'; path: string; table: string }
  | { name: 'dataQuery'; path: string; query: string }
  | { name: 'dataReal'; on: boolean }
  | { name: 'dataSet'; app: string; file: string; key: string; value?: string }
  | { name: 'dataPull'; path?: string }
  | { name: 'dataPush'; app: string; file: string; folder: string }
  | { name: 'dataReveal' }
  /**
   * A request a rule holds: its parts for the Network pane's editor, cleaned unless a person asked for real values; let
   * go with what the editor holds, each field as its text and the headers a line each, or failed by a rule's word; and
   * a rule that holds requests like one listed, or their answers.
   */
  | { name: 'networkHeld'; id: number; real?: boolean }
  | {
      name: 'networkRelease';
      id: number;
      real?: boolean;
      method?: string;
      url?: string;
      status?: string;
      headers?: string;
      body?: string;
      fail?: string;
    }
  | { name: 'networkHoldFrom'; id: number; answer?: boolean }
  /**
   * A request sent again from this Mac: its parts for the card's editor, cleaned unless a person asked for real values;
   * and sent, as it was or with what the editor holds, each field as its text and the headers a line each.
   */
  | { name: 'networkRepeatForm'; id: number; real?: boolean }
  | {
      name: 'networkRepeat';
      id: number;
      real?: boolean;
      method?: string;
      url?: string;
      headers?: string;
      body?: string;
    }
  /** The same one sent as it was several times, a few at once, told as `runs`; and no more of them sent. */
  | { name: 'networkRepeatMany'; id: number; times: number; atOnce: number }
  | { name: 'networkRepeatStop' }
  /** A request a person wrote, sent from this Mac: its headers a line each, and no more in it than is written. */
  | { name: 'networkNew'; url: string; method: string; headers?: string; body?: string }
  /** What some requests have in the columns a person added to the list, told as `cells`. */
  | { name: 'networkCells'; columns: NetworkColumn[]; ids: number[] }
  /** A HAR file a person picked, opened in the Network pane to read; with no file, the one open closed. */
  | { name: 'networkHar'; file?: string }
  /**
   * The page that connects an iPhone over Wi-Fi: turned on, on the address of this Mac's a person chose where it has more
   * than one, or off; a new QR; the paired phone let go. `bodies`: whether the capture that begins as it is paired keeps
   * headers and bodies, as it does unless a person wants none kept.
   */
  | {
      name: 'networkPhone';
      act: 'on' | 'off' | 'fresh' | 'unpair';
      address?: string;
      bodies?: boolean;
    };

/**
 * Where two requests differ: the part, the path in it, and each one's value as text, none where one lacks the place.
 * `types`: of two values that read alike and are not of one type. `always`: a header no two answers share.
 */
type NetworkPlace = {
  in: string;
  at?: string;
  was?: string;
  now?: string;
  types?: [string, string];
  always?: boolean;
};

/**
 * Two requests compared, the earlier as `was`: the places an agent's `diff=` names, how many more there are, the bodies
 * that are not both JSON by their sizes, those kept in part, and the headers, which an agent's lines leave out.
 * `bodiless`: of a capture that keeps no bodies, which are then not compared.
 */
export type NetworkCompared = {
  id: number;
  diff: number;
  was: unknown;
  now: unknown;
  differ: NetworkPlace[];
  more?: number;
  unlike: { in: string; was?: number; now?: number }[];
  unsure: string[];
  bodiless?: true;
  headers: NetworkPlace[];
};

/** Two that cannot be compared, and why, for the card that asked. */
export type NetworkUncompared = { id: number; diff: number; why: string };

/**
 * Something done on the device while its requests are captured, by the number the requests that came after it name: what
 * it was, as the Activity pane says it, and who did it, a client by its name or the person in this window.
 */
export type NetworkAct = {
  id: number;
  at: number;
  said: string;
  on?: string;
  client?: string;
  you?: boolean;
};

/** One cookie a request sent or its answer set: `about`, what the server said of it beside its value, as it came. */
export type NetworkCookie = { name: string; value: string; about?: string };

/** What a person marked a request with: a colour by its name, and a note. */
export type NetworkMark = { color?: string; note?: string };

/** One of a request's repeats as it came: its row's id, how it ended, and whether its answer was not as the first's. */
export type NetworkRun = {
  id?: number;
  status?: number;
  ms?: number;
  bytes?: number;
  error?: string;
  unlike?: true;
};

/** A column a person added to the list: what a header by its name says, or a JSON body at a path. */
export type NetworkColumn = { field: 'header' | 'json'; name: string };

/**
 * One thing a person asks of a request: a field of it, by `name` where that is one of many, a header's or a path in a
 * JSON body, and how it compares. `sent` and `got` are its bodies; `there` and `gone` ask for no value.
 */
export type NetworkCondition = {
  field:
    | 'url'
    | 'host'
    | 'path'
    | 'method'
    | 'status'
    | 'type'
    | 'ms'
    | 'bytes'
    | 'header'
    | 'sent'
    | 'got'
    | 'json';
  name?: string;
  is: 'is' | 'not' | 'has' | 'lacks' | 'starts' | 'ends' | 'over' | 'under' | 'there' | 'gone';
  value?: string;
};

/** What a person asks of a request in all: each of the conditions or any, and when it began, in ms since the epoch. */
export type NetworkWhere = { of: NetworkCondition[]; any?: boolean; from?: number; to?: number };

/** What the Network pane is told beside a capture's requests. */
export type NetworkToldMore = {
  /**
   * What the requests listed came after. Each request has in `act` the number of the newest act begun before it, and in
   * `actMs` how long before; one that comes at regular intervals has in `everyMs` how often; and one that came after none, neither.
   */
  acts?: NetworkAct[];
  /** The capture is appdyno's own proxy's, which takes rules, a throttle and bodies as the probe's does. */
  own?: boolean;
  /**
   * The device's platform, as a way such as the probe sees otherwise on each: with the ways it has, and with a capture
   * that already runs, which is told without them, as asking the device for them would hold its list back.
   */
  platform?: string;
  /** A socket's or a stream's messages, as `networkMessages` asked for them. */
  messages?: unknown;
  /**
   * The form of a rule made of a request, as `networkMockFrom` asked for it, and what its body lacks of the answer:
   * `none` of it was kept, or a `part`; `of` which request, `like` whose answer it has where that is another's, and the
   * `turn` of an open form that asked for it; and which requests a form's rule would take, as `networkRuleTry` asked,
   * with how many are `unsure`, the rule's line, the form of one asked of as text, the id of one above that hides it,
   * or what is wrong with it.
   */
  form?: unknown;
  of?: { id: number; like?: number; turn?: number };
  lacks?: 'none' | 'part';
  trying?: {
    turn: number;
    ids?: number[];
    unsure?: number;
    rule?: string;
    form?: unknown;
    hiddenBy?: string;
    wrong?: string;
  };
  /** A held request in its parts, as `networkHeld` asked for it; and one to send again, as `networkRepeatForm` did. */
  held?: unknown;
  repeat?: unknown;
  /**
   * A request's repeats, in the order they came; how many kinds of answers came, and where in their bodies they differ,
   * with no value; `unread`: a body was not kept, so that it is known by its size alone; why no more go, where one
   * could not.
   */
  runs?: {
    id: number;
    times: number;
    atOnce: number;
    done: NetworkRun[];
    kinds: number;
    differ?: string[];
    unread?: true;
    why?: string;
    stopped?: true;
    over?: true;
  };
  /** The HAR file the list holds, by its name, in place of a capture's requests. */
  har?: string;
  /**
   * What a search found in the headers and bodies of an open HAR's requests, or of a capture's: for each word of
   * `sought`, in their order, the part that holds it by the request's id; how many requests the file left a body out of,
   * and how many a capture keeps only in part. `unread`: they could not be looked in. `searching`: some are still to be,
   * which the next list tells.
   */
  inside?: Record<string, string>[];
  bare?: number;
  partly?: number;
  unread?: boolean;
  searching?: boolean;
  /** An iPhone's card for appdyno's proxy over Wi-Fi: off, or where it listens, the QR's address, and whom it paired. */
  phone?: unknown;
  /** What a person's search looked for in this read, for the window to know its search is done. */
  sought?: { words?: string; failed?: boolean; where?: NetworkWhere };
  /**
   * Which of the requests told fit the conditions of `sought`, by their ids, as the whole capture was asked; and those
   * conditions as a window may keep them, with no value a capture hides.
   */
  fits?: number[];
  safe?: NetworkCondition[];
  /** When a file's requests began, by stretches of time, as the `counts` of a capture say it of theirs. */
  spread?: { from: number; step: number; all: number[]; bad: number[] };
  /** What requests have in the columns `networkCells` asked of, by their ids: null where one has nothing there. */
  cells?: { columns: NetworkColumn[]; of: Record<number, (string | null)[]> };
  /**
   * The requests a person keeps, by their ids, and those of them the list has no room for. Told with each list while
   * any is kept, and by itself as one is kept or let go.
   */
  pins?: number[];
  past?: unknown[];
  /** The requests a person marked, by their ids, told as `pins` is. */
  marks?: Record<number, NetworkMark>;
  /** The scenarios of the project, its `appdyno-network/*.rules` by name, and the one whose rules hold. */
  scenarios?: string[];
  scenario?: string;
};

/** The Flow pane's recording, its steps, and a replay of what it saved. */
export type FlowTold = {
  op: 'flow';
  on: boolean;
  starting: boolean;
  /** While it records, when the recording began, in ms since the epoch: its time is counted from it. */
  since?: number;
  /** While it records, where Stop saves it: `to the Desktop`, `in the goal's folder` or `in the folder of your tests`. */
  saves?: string;
  /** The folder of a person's tests, where the recording was begun for it: while it records, and as it is saved. */
  folder?: string;
  lines: string[];
  look: unknown[];
  file?: string;
  /** Each step in a person's words, with why to look at it, when it was recorded and how a replay of it went. */
  steps?: unknown[];
  /** Why to look at the whole recording, as its end on another screen than its start. */
  end?: string;
  /** A replay of `file`: under way, or how it ended, in how long and why; `at`: the step it failed at, which it can go on from. */
  run?: { state: string; ms?: number; why?: string[]; detail?: string; at?: number };
};

/** A measure that ended, as the Performance pane lists it. */
export type MeasuredTold = {
  op: 'measured';
  title: string;
  detail: string;
  ok?: boolean;
  hint?: string;
  value?: string;
  why?: string;
  flagged?: boolean;
  kept?: boolean;
  /** What the gate made of a journey kept, and whether one more go could decide what it could not. */
  verdict?: 'pass' | 'regression' | 'inconclusive';
  again?: boolean;
  /** The pane's Stop ended it: it measured nothing, and its list stays as it was. */
  stopped?: boolean;
};

/** What a test reads of the Push pane: what it offers and shows, and where each of its rows stands. */
export type PushState = {
  wide: number;
  frames: unknown[];
  app: string;
  apps: unknown[];
  types: { type: string; enabled: boolean }[];
  chosen: string;
  how: string;
  cannot: string;
  fields: string[];
  send: boolean;
  said: string;
};

/** The welcome's steps a client ticks, as the hub's list tells them: one called a tool here, and a prompt was tried. */
export type HubStarted = { client: boolean; tried: boolean };
