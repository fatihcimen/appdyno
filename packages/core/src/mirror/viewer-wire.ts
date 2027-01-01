import type { NetworkVia } from '../device-network.js';
import type { Control } from './control-wire.js';
import type { HubAction } from './hub-wire.js';
import type { Need } from './need.js';
import type {
  FlowTold,
  HubStarted,
  MeasuredTold,
  NetworkCompared,
  NetworkCookie,
  NetworkUncompared,
  NetworkToldMore,
  PushState,
} from './pane-wire.js';
import type { PathTold } from './path-wire.js';
import type { Poke } from './poke-wire.js';
import type { MotionWatch } from './port.js';
import type { SettingsTold } from './settings-wire.js';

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
    'notes',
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
    'taken',
    'tick',
    'timeline',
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
    'sight',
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

/**
 * A timeline as it stands, for a test: its marks are drawn, and stand in no label a snapshot reads. `past`: the words over
 * the device while a screen it showed earlier stands there.
 */
export type TimelineSays = {
  says: string;
  events: number;
  problems: number;
  readings: number;
  open: boolean;
  past: string;
};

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
    /**
     * `refused`: why macOS posted no click of the viewer's, where it found the control; `chosen`: a row's, whether the
     * row is the one chosen once its click came through; `line`: the timeline after a test's step on it.
     */
    | {
        op: 'clicked';
        name: string;
        found: boolean;
        under?: string;
        isIt?: boolean;
        refused?: string;
        chosen?: boolean;
        line?: TimelineSays;
      }
    | { op: 'closed' }
    | ({ op: 'control' } & Control)
    /** I'm Done to a request, or with `cannot` why not; with `allow`, Allow Once or Deny in the app's question. */
    | { op: 'done'; id: string; allow?: boolean; cannot?: string }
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
    /** Whether a person can see the window: covered or minimised, what only it shows is read no more. */
    | { op: 'sight'; on: boolean }
    | { op: 'sleep' }
    | { op: 'snapped'; file: string; ok: boolean; parts?: unknown }
    | ({ op: 'stats'; decoded: number } & Record<string, string | number>)
    | { op: 'text'; s: string }
    | { op: 'touch'; p: 0 | 1 | 2; x: number; y: number; x2?: number; y2?: number; wheel?: boolean }
    | { op: 'wake' }
    | ({ op: 'watched'; id: string } & MotionWatch)
    | { op: 'zoom'; scale: number }
  );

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
          /** Where it touched, as fractions of the screen. */
          touched?: { x: number; y: number };
        }[];
      }
    /** `app`: where the client's app is on this Mac, for its icon. */
    | { op: 'agent'; driving: boolean; tool?: string; client?: string; app?: string }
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
    | { op: 'apps'; apps: unknown[]; virtual?: true; note?: string; caution?: boolean }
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
        /** When the check it tells of ended, in ms since 1970. */
        at?: number;
        standard: string;
        issues: unknown[];
        /** The head of `check_screen`'s own answer; and its numbers, `fresh` those new since the baseline file. */
        summary?: string;
        counts?: {
          failed: number;
          person: number;
          tested: number;
          criteria: number;
          fresh?: number;
        };
        /** What a project's baseline file asks to be looked at: its fixed ones, and its waivers that ran out. */
        baselineNote?: string;
        /** The baseline file chosen for the app shown, and why it could not be read. */
        baselineFile?: string;
        baselineWhy?: string;
        untested?: string[];
        names?: Record<string, string>;
        was?: unknown[];
        truncated?: boolean;
        why?: string;
      }
    /** What a device waits for, or with `needsDone` what an agent asks: who does, and until when. */
    | {
        op: 'banner';
        id?: string;
        text?: string;
        needsDone?: boolean;
        sound?: boolean;
        client?: string;
        until?: number;
      }
    | ({ op: 'clients' } & Record<string, unknown>)
    | { op: 'copied'; file: string }
    /** `picked`: it names the element a click chose, which ends Select Element; another copy leaves that on. */
    | { op: 'copyText'; text: string; picked?: boolean }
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
    | FlowTold
    | { op: 'hub'; devices: unknown[]; kinds: unknown[]; started?: HubStarted; showing?: string }
    | { op: 'hub'; choices: Record<string, unknown> }
    /** One device's features by the `id` and the `ask` they were asked for, each as it stands, or the `problem` that kept them. */
    | { op: 'hub'; features: Record<string, unknown> }
    /** One made, by its `id`; or its `problem`; or `stopped` at the window's word. Each with the `ask` it came by. */
    | { op: 'hub'; made: Record<string, unknown> }
    /** How far along making one is, as its download goes: `done` from 0 to 1, where that is known. */
    | { op: 'hub'; making: { kind: string; said: string; done?: number; ask?: string } }
    | SettingsTold
    | {
        op: 'logs';
        reset?: boolean;
        app?: string;
        /** What is wrong with the log or missing in it; `aside`: what is so of one with nothing wrong. */
        note?: string;
        aside?: string;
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
        /** The app the requests are of, by its own name; none where the capture is of the whole device. */
        app?: string;
        /** What the op said of the capture, as it said it. */
        note?: unknown;
        ways?: NetworkVia[];
        proxy?: string;
        needs?: string;
        /** The capture keeps each request's headers and bodies, which `networkDetail` asks for. */
        bodies?: boolean;
        /** A capture this window stopped is kept, its list and Save HAR with it, until another starts or it is cleared. */
        kept?: boolean;
        /** Who ended the capture the list is of, as `by` names one, and that its headers and bodies went with it. */
        endedBy?: string;
        lost?: true;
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
        /**
         * The whole capture counted past the latest `entries` holds: `total`, `failed`, which are its problems, and
         * `graphql`, those of them by a GraphQL answer's errors alone; each host's as the first two, and each
         * endpoint's as those with its calls' time in ms, on average and at most.
         */
        counts?: unknown;
        /** What a person's search or the scope of the problems found of the whole, and how many match where known. */
        found?: unknown[];
        matched?: number;
        /** How many requests that are no problem hold the words looked for among the problems, where none of those does. */
        others?: number;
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
          /** The cookies in them, each by its name, with a hidden value as `•••`. */
          requestCookies?: NetworkCookie[];
          responseCookies?: NetworkCookie[];
          requestBody?: string;
          requestBodySize?: number;
          responseBody?: string;
          responseBodySize?: number;
          /** A picture's bytes as base64, whole, for the window to draw. */
          requestImage?: string;
          responseImage?: string;
          /** An answer's bytes as base64, of a file's that is no text: where real values show; else that there are some. */
          responseBytes?: string;
          responseCoded?: true;
          /** A JSON body's keys and their types, as `capture_network` `read` `shape` gives them. */
          requestShape?: string;
          responseShape?: string;
        };
        /**
         * A request as code that makes it again, for the window to copy, `bodiless` where it had a body that was not kept
         * as it was sent; and a rule made of a request's answer, for its field.
         */
        copy?: string;
        bodiless?: true;
        rule?: string;
        /** What differs between two requests, as `networkCompare` asked. */
        compare?: NetworkCompared | NetworkUncompared;
        /** That rule's parts, for a window's fields. */
        fields?: Record<string, string>;
      } & NetworkToldMore)
    /** How the device stands, said for a few seconds in its capsule: a press's result is a `toast`. `fix`: what to do, in the hub's. */
    | { op: 'note'; text: string; fix?: string }
    /** The words a person left for the agent, oldest first, `by` the client that read one. */
    | { op: 'notes'; notes: { id: string; text: string; at: number; read?: number; by?: string }[] }
    | { op: 'pair'; both?: boolean; with?: string; failing?: string; ended?: boolean }
    | PathTold
    | { op: 'perf'; sample: unknown; noise: unknown }
    | ({ op: 'poke' } & Poke)
    | { op: 'quit' }
    | { op: 'raise' }
    | { op: 'record'; file: string }
    | { op: 'recording'; on: boolean }
    | { op: 'recordStop' }
    /** `app`: the app in front by its own name, which a person reads; `appId`: what a command takes. */
    | { op: 'results'; results: unknown[]; app?: string; appId?: string; notYours?: string }
    /**
     * A window of the viewer's by its identifier, `appdynoNetwork:<serial>` a device's Network window; the main one where
     * none. `screen`: a device's window, the device's screen alone.
     */
    | { op: 'snapshot'; file: string; window?: string; screen?: boolean }
    | { op: 'status'; state: string; title?: string; fix?: string; need?: Need }
    /** `fold`: one appdyno sends goes out now, and a foldable simulator's window holds its picture through the wipe. */
    | { op: 'tick'; w?: number; h?: number; seq?: number; turns?: number; fold?: boolean }
    /** What a press came to, said once at the picture's foot: `file`, what it wrote, which Show in Finder shows. */
    /** A person has the device: an agent's touches wait until it is handed back. */
    | { op: 'taken'; on: boolean }
    /** What a person did on the device themself, each by its `id`: one told again went on. */
    | {
        op: 'timeline';
        mine: {
          id: number;
          at: number;
          ms: number;
          said: string;
          on?: string;
          touched?: { x: number; y: number };
        }[];
      }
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
