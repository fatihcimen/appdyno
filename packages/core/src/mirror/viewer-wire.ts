import type { NetworkVia } from '../device-network.js';
import type { Control } from './control-wire.js';
import type { Need } from './need.js';
import type { HubStarted, MeasuredTold, NetworkToldMore, PushState } from './pane-wire.js';
import type { PathAsk, PathTold } from './path-wire.js';
import type { PoolAsk } from './pool-wire.js';
import type { MotionWatch } from './port.js';

/**
 * The viewer's wire, by name: what it takes and what it says. Both sides pass over a name they do not know, so one
 * changed on one side only would fail in silence: a test holds this list to the viewer's sources.
 */
export const VIEWER_OPS = {
  takes: [
    'activity',
    'agent',
    'answer',
    'approval',
    'apps',
    'attach',
    'audit',
    'banner',
    'clients',
    'copied',
    'copyText',
    'crashes',
    'detach',
    'element',
    'flow',
    'hub',
    'logs',
    'mark',
    'measured',
    'measuring',
    'network',
    'note',
    'pair',
    'path',
    'perf',
    'poke',
    'quit',
    'raise',
    'record',
    'recording',
    'recordStop',
    'results',
    'snapshot',
    'status',
    'tick',
    'toast',
    'touchAt',
    'turns',
    'watch',
  ],
  says: [
    'app',
    'board',
    'button',
    'clicked',
    'closed',
    'control',
    'done',
    'fired',
    'first',
    'hover',
    'hub',
    'inspect',
    'key',
    'lost',
    'marked',
    'needKey',
    'paneWatch',
    'perfWatch',
    'pick',
    'picked',
    'pushState',
    'ready',
    'recorded',
    'refused',
    'sleep',
    'snapped',
    'stats',
    'text',
    'touch',
    'wake',
    'watched',
    'zoom',
  ],
} as const;

/** What a window of the hub says or is told carries its name, where the hub has more than one. */
type Staged = { stage?: string };

/** A device being made: its kind, and `ask`, the window's name for it, which what is told of it carries. */
type Making = { kind: string; ask?: string };

/** What the hub's window asks of the hub, by its action. */
type HubAction =
  | { action: 'select'; serial?: string }
  | { action: 'open'; serial: string; id?: string }
  | { action: 'close'; serial: string; id?: string }
  | { action: 'start' | 'stop'; id: string }
  | { action: 'pair'; serial: string; with: string }
  /** Each of these devices' own windows, in a row across the screen in this order. */
  | { action: 'side'; serials: string[] }
  /** `fetch`: Create was pressed where it said what it downloads, and its terms; `full`: Lighter was unchecked. */
  | ({ action: 'new' } & import('../virtual.js').NewDevice & Making)
  /** The sheet's Cancel, or the Stop on the row of one that downloads: what it downloads stops, and none is made. */
  | ({ action: 'cancel' } & Making)
  /** The app's switch for the notices of a device that waits for a person. */
  | { action: 'notices'; on: boolean }
  | { action: 'choices'; kind: string }
  | PathAsk
  | (PoolAsk & {
      action: 'clients';
      /** What a Clients, Tools or Connect pane asks of the hub's services, with what it gives. */
      do: string;
      client?: string;
      remove?: boolean;
      fresh?: boolean;
      name?: string;
      stop?: boolean;
      app?: string;
      device?: string;
      folder?: string;
      seconds?: string;
      address?: string;
      code?: string;
      /** Connect a Phone's: the team a person chose for the iPhone runner, by its id. */
      team?: string;
      /** The run page's: the kinds a copy keeps or leaves out, and a run's file by its number in the run. */
      with?: string;
      without?: string;
      case?: number;
    });

/**
 * What a viewer says, one member for each name with the fields the viewer's sources give it, held to them by a test.
 * `stats` alone is open, as the viewer adds its source's own counters to it.
 */
export type ViewerMessage = Staged &
  (
    | { op: 'app'; action: 'list' }
    | { op: 'app'; action: 'launch' | 'quit' | 'remove'; id: string }
    | { op: 'board'; text: string }
    | { op: 'button'; name: string }
    /** `refused`: why macOS posted no click of the viewer's, where it found the control. */
    | {
        op: 'clicked';
        name: string;
        found: boolean;
        under?: string;
        isIt?: boolean;
        refused?: string;
      }
    | { op: 'closed' }
    | ({ op: 'control' } & Control)
    /** A banner's I'm Done; with `allow`, Allow Once or Deny in the app's question. */
    | { op: 'done'; id: string; allow?: boolean }
    | { op: 'fired'; name: string; found: boolean; enabled: boolean }
    | { op: 'first'; w: number; h: number; codec: string }
    | { op: 'hover'; x: number; y: number }
    | ({ op: 'hub' } & HubAction)
    | { op: 'inspect'; on: boolean }
    | { op: 'key'; page: number; usage: number; state: 1 | 2 }
    | { op: 'lost'; why: string; fatal: boolean }
    | { op: 'marked'; ms: number }
    | { op: 'needKey'; consecutive: number }
    | { op: 'paneWatch'; pane: string; on: boolean; level?: string }
    | { op: 'perfWatch'; on: boolean; network?: boolean }
    | { op: 'pick'; x: number; y: number; as: string }
    /** The answer to a test's choice in the Push pane: whether the app and the type it named could be chosen. */
    | { op: 'picked'; app?: boolean; type?: boolean }
    /** The answer to a test's read of the Push pane. */
    | ({ op: 'pushState' } & PushState)
    | { op: 'ready' }
    | { op: 'recorded'; frames: number; seconds?: number; dropped?: number; why?: string }
    | { op: 'refused'; need: Need }
    | { op: 'sleep' }
    | { op: 'snapped'; file: string; ok: boolean; parts?: unknown }
    | ({ op: 'stats'; decoded: number } & Record<string, string | number>)
    | { op: 'text'; s: string }
    | { op: 'touch'; p: 0 | 1 | 2; x: number; y: number; x2?: number; y2?: number; wheel?: boolean }
    | { op: 'wake' }
    | ({ op: 'watched'; id: string } & MotionWatch)
    | { op: 'zoom'; scale: number }
  );

/** A part of the window as a test clicks, types or chooses it, as a person would: one of these at a time. */
type Poke = {
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  seconds?: number;
  right?: boolean;
  hover?: boolean;
  clickOn?: string;
  clickRow?: string;
  menu?: string;
  key?: string;
  text?: string;
  button?: string;
  done?: boolean;
  pane?: number;
  journey?: string;
  control?: string;
  link?: string;
  app?: string;
  push?: Record<string, unknown>;
  condition?: string;
  value?: string;
  issue?: string | number;
  /** A real click on the Views pane where a point of the screen is drawn, faced straight, at a spread where given. */
  viewsAt?: { x: number; y: number; spread?: number };
  click?: string;
  board?: boolean;
  ask?: string;
  fill?: string;
  folder?: string;
  press?: string;
  name?: string;
  id?: string;
  /** A page to open as Run Flows' Open does. */
  page?: string;
  /** A place of the hub by its title, as Help's links reach one: this macOS gives a table no click a test sends. */
  place?: string;
};

/**
 * What a viewer is told, one member for each name with the fields this side gives it. `answer` and `clients` are open
 * past their names: each pane's answer, and the hub's services', has fields of its own, which that pane reads whole.
 */
export type ViewerOrder = Staged &
  (
    | {
        op: 'activity';
        /** An agent's calls on the device, oldest first, as a person reads each; the first telling, all kept. */
        calls: {
          at: number;
          ms: number;
          ok: boolean;
          said: string;
          on?: string;
          failure?: string;
          client?: string;
        }[];
      }
    | { op: 'agent'; driving: boolean; tool?: string; client?: string }
    | ({ op: 'answer'; name: string; ok?: boolean; text?: string; line?: string } & Record<
        string,
        unknown
      >)
    /** The app's own question for a client that cannot ask, in its parts; with no id, it is over. */
    | {
        op: 'approval';
        id?: string;
        client?: string;
        name?: string;
        device?: string;
        doing?: string;
        lost?: string;
        sound?: boolean;
      }
    | { op: 'apps'; apps: unknown[]; note?: string }
    | {
        op: 'attach';
        source: unknown;
        title?: string;
        input?: boolean | 'click';
        look?: unknown;
        focus?: boolean;
        zoom?: number;
      }
    /**
     * The Accessibility pane's findings as the rules judge them, under `standard`: the head of `check_screen`'s answer
     * (`summary`), the criteria not tested, each criterion named by its number (`names`), and what the scan it was
     * compared with found that this one does not (`was`).
     */
    | {
        op: 'audit';
        state: string;
        standard: string;
        issues: unknown[];
        summary?: string;
        /** What a project's accessibility baseline file says of the scan, as `check_screen`'s line says it. */
        baseline?: string;
        /** The baseline file chosen for the app shown, and why it could not be read. */
        baselineFile?: string;
        baselineWhy?: string;
        untested?: string[];
        names?: Record<string, string>;
        was?: unknown[];
        truncated?: boolean;
        why?: string;
      }
    | { op: 'banner'; id?: string; text?: string; needsDone?: boolean; sound?: boolean }
    | ({ op: 'clients' } & Record<string, unknown>)
    | { op: 'copied'; file: string }
    | { op: 'copyText'; text: string }
    | { op: 'crashes'; reports: unknown[]; note?: string }
    | { op: 'detach' }
    | {
        op: 'element';
        tap: string;
        role?: string;
        label?: string;
        ref?: string;
        id?: string;
        selector?: string;
        rect?: { x: number; y: number; w: number; h: number };
        contrast?: string[];
        contrastNote?: string;
      }
    | {
        op: 'flow';
        on: boolean;
        starting: boolean;
        lines: string[];
        look: unknown[];
        file?: string;
        /** Each step in a person's words, with why to look at it, when it was recorded and how a replay of it went. */
        steps?: unknown[];
        /** Why to look at the whole recording, as its end on another screen than its start. */
        end?: string;
        /** A replay of `file`: under way, or how it ended, in how long and why. */
        run?: { state: string; ms?: number; why?: string[] };
      }
    | { op: 'hub'; devices: unknown[]; kinds: unknown[]; started?: HubStarted; showing?: string }
    | { op: 'hub'; choices: Record<string, unknown> }
    /** One made, by its `id`; or its `problem`; or `stopped` at the window's word. Each with the `ask` it came by. */
    | { op: 'hub'; made: Record<string, unknown> }
    /** How far along making one is, as its download goes: `done` from 0 to 1, where that is known. */
    | { op: 'hub'; making: { kind: string; said: string; done?: number; ask?: string } }
    | {
        op: 'logs';
        reset?: boolean;
        app?: string;
        note?: string;
        lines?: unknown[];
        none?: boolean;
      }
    | { op: 'mark'; bigger: boolean }
    | MeasuredTold
    | { op: 'measuring'; line: string }
    | ({
        op: 'network';
        capturing?: NetworkVia | false;
        was?: NetworkVia;
        since?: number;
        entries?: unknown[];
        /** How many requests that ended the capture holds: `entries` are the latest of them, to the most a read lists. */
        total?: number;
        /** What the op said of the capture, as it said it. */
        note?: unknown;
        ways?: NetworkVia[];
        proxy?: string;
        needs?: string;
        /** The capture keeps each request's headers and bodies, which `networkDetail` asks for. */
        bodies?: boolean;
        /** A capture this window stopped is kept, its list and Save HAR with it, until another starts or it is cleared. */
        kept?: boolean;
        /** The probe's rules with what each took, and how slow it makes the app's network. */
        rules?: unknown[];
        throttle?: string;
        /** Whether a failed request fails an action, and what becomes of a request no rule takes. */
        strict?: boolean;
        unmatched?: 'pass' | 'fail';
        /** The rules, the speed or what is held beside them changed since this window was last told, and not by it. */
        elsewhere?: boolean;
        /** What the app made that the capture cannot see, each kind counted. */
        unseen?: unknown;
        /** Who started the capture and who set its speed, where not a window: a client by its name, a flow by its file. */
        by?: string;
        throttleBy?: string;
        /** The whole capture counted past the latest `entries` holds: `total`, `failed`, and each host's as both. */
        counts?: unknown;
        /** What a person's search or the scope of what failed found of the whole, and how many match where known. */
        found?: unknown[];
        matched?: number;
        /**
         * One request whole: as its lines, and in its parts for a window to name in its own language. `kept` says
         * whether the capture kept its headers and bodies, and each list of headers has a hidden value as `•••`.
         */
        detail?: {
          id: number;
          lines: string[];
          request?: Record<string, unknown>;
          timings?: Record<string, unknown>;
          kept?: boolean;
          requestHeaders?: { name: string; value: string }[];
          responseHeaders?: { name: string; value: string }[];
          requestBody?: string;
          requestBodySize?: number;
          responseBody?: string;
          responseBodySize?: number;
          /** A picture's bytes as base64, whole, for the window to draw. */
          requestImage?: string;
          responseImage?: string;
          /** A JSON body's keys and their types, as `capture_network` `read` `shape` gives them. */
          requestShape?: string;
          responseShape?: string;
        };
        /** A request as code that makes it again, for the window to copy; and a rule made of a request's answer, for its field. */
        copy?: string;
        rule?: string;
        /** What differs between two requests, as `networkCompare` asked: the lines an agent's `diff=` gives. */
        compare?: { id: number; diff: number; lines: string[] };
        /** That rule's parts, for a window's fields. */
        fields?: Record<string, string>;
      } & NetworkToldMore)
    /** How the device stands, said for a few seconds in its capsule: a press's result is a `toast`. */
    | { op: 'note'; text: string }
    | { op: 'pair'; both?: boolean; with?: string; failing?: string; ended?: boolean }
    | PathTold
    | { op: 'perf'; sample: unknown; noise: unknown }
    | ({ op: 'poke' } & Poke)
    | { op: 'quit' }
    | { op: 'raise' }
    | { op: 'record'; file: string }
    | { op: 'recording'; on: boolean }
    | { op: 'recordStop' }
    | { op: 'results'; results: unknown[]; app?: string; notYours?: string }
    /** A window of the viewer's by its identifier, `appdynoNetwork:<serial>` a device's Network window; the main one where none. */
    | { op: 'snapshot'; file: string; window?: string }
    | { op: 'status'; state: string; title?: string; fix?: string; need?: Need }
    /** `fold`: one appdyno sends goes out now, and a foldable simulator's window holds its picture through the wipe. */
    | { op: 'tick'; w?: number; h?: number; seq?: number; turns?: number; fold?: boolean }
    /** What a press came to, said once under the toolbar: `file`, what it wrote, which Show in Finder shows. */
    | { op: 'toast'; text: string; file?: string }
    | { op: 'touchAt'; x: number; y: number; agent?: boolean }
    | { op: 'turns'; turns: number; w?: number; h?: number }
    | { op: 'watch'; id: string; ms: number; strip: boolean }
  );

/** The members of `U` whose `K` may be `V`: one that has `V` among other names counts. */
type Naming<U, K extends string, V> =
  U extends Record<K, infer N> ? (V extends N ? U : never) : never;

/** What a viewer says by one name. */
export type ViewerSaid<K extends ViewerMessage['op']> = Naming<ViewerMessage, 'op', K>;

/** What a viewer is told by one name, but its name. */
export type ViewerTold<K extends ViewerOrder['op']> = Omit<Naming<ViewerOrder, 'op', K>, 'op'>;

/** A pane's control by its name, with what it gives. */
export type ViewerControl<N extends Control['name']> = Naming<ViewerSaid<'control'>, 'name', N>;

/** What the hub's window asks of the hub by its action. */
export type ViewerHubAsk<A extends HubAction['action']> = Naming<ViewerSaid<'hub'>, 'action', A>;
