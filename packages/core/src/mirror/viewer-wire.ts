import type { NetworkVia } from '../device-network.js';
import type { Need } from './need.js';
import type { NetworkToldMore, PaneControl } from './pane-wire.js';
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

/** The fields a pane's control gives, by its name: most give none. */
type Control =
  | {
      name:
        | 'auditAgain'
        | 'both'
        | 'copy'
        | 'dashboard'
        | 'deviceList'
        | 'measureLaunch'
        | 'measureScroll'
        | 'networkClear'
        | 'networkRead'
        | 'networkSave'
        | 'reconnect'
        | 'record'
        | 'recordFlow'
        | 'screenshot'
        | 'shake';
    }
  | {
      name: 'deviceSet' | 'deviceLocation' | 'deviceRestore' | 'push';
      args: Record<string, unknown>;
    }
  | { name: 'journey'; file: string }
  /** The Flow pane's step, from 1, named `as`: in the file it shows, where it shows one, else in the recording. */
  | { name: 'nameStep'; step: number; as: string; file?: string }
  | { name: 'links'; app?: string }
  | { name: 'networkStart'; via: NetworkVia; bodies?: boolean }
  | { name: 'networkDetail' | 'networkCurl'; id: number; real?: boolean }
  | { name: 'networkMockFrom'; id: number }
  /** One rule, by the name the window was told it by: with none, a new one after the rest. */
  | { name: 'networkRuleSave'; id?: string; rule?: string; fields?: Record<string, string> }
  | { name: 'networkRuleRemove'; id: string }
  | { name: 'networkRuleSwitch'; id: string; on: boolean }
  | { name: 'networkKeep'; strict?: boolean; unmatched?: 'pass' | 'fail' }
  | { name: 'networkThrottle'; value: string }
  /** The capture ended, saved as a HAR on the Desktop first where `save` says so. */
  | { name: 'networkStop'; save?: boolean }
  /** What a person looks for, by words and by what failed: the op is asked past the latest the list holds. */
  | { name: 'networkFind'; words?: string; failed?: boolean }
  | { name: 'openLink'; url?: string; app?: string }
  | { name: 'pushes'; app?: string }
  | { name: 'pushToken'; app?: string; token?: string; kind?: string }
  | PaneControl;

/** What the hub's window asks of the hub, by its action. */
type HubAction =
  | { action: 'select'; serial?: string }
  | { action: 'open'; serial: string; id?: string }
  | { action: 'close'; serial: string; id?: string }
  | { action: 'start' | 'stop'; id: string }
  | { action: 'pair'; serial: string; with: string }
  | { action: 'new'; kind: string; name: string; model: string; system: string }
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
    | { op: 'clicked'; name: string; found: boolean; under?: string; isIt?: boolean }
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
    | { op: 'perfWatch'; on: boolean }
    | { op: 'pick'; x: number; y: number; as: string }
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
        at: number;
        time: string;
        tool: string;
        ms: number;
        ok: boolean;
        args: string;
        done?: string;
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
    | { op: 'audit'; state: string; issues: unknown[]; truncated?: boolean; why?: string }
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
      }
    | { op: 'hub'; devices: unknown[]; kinds: unknown[]; showing?: string }
    | { op: 'hub'; choices: Record<string, unknown> }
    | { op: 'hub'; made: Record<string, unknown> }
    | {
        op: 'logs';
        reset?: boolean;
        app?: string;
        note?: string;
        lines?: unknown[];
        none?: boolean;
      }
    | { op: 'mark'; bigger: boolean }
    | {
        op: 'measured';
        title: string;
        detail: string;
        ok?: boolean;
        hint?: string;
        value?: string;
        why?: string;
        flagged?: boolean;
        kept?: boolean;
      }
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
        };
        /** A request as a command, for the window to copy; and a rule made of a request's answer, for its field. */
        curl?: string;
        rule?: string;
        /** That rule's parts, for a window's fields. */
        fields?: Record<string, string>;
      } & NetworkToldMore)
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
    | { op: 'results'; results: unknown[]; app?: string }
    | { op: 'snapshot'; file: string }
    | { op: 'status'; state: string; title?: string; fix?: string; need?: Need }
    | { op: 'tick'; w?: number; h?: number; seq?: number; turns?: number }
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
