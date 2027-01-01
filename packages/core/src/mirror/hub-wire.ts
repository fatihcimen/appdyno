import type { NewDevice } from '../virtual.js';
import type { PathAsk } from './path-wire.js';
import type { PoolAsk } from './pool-wire.js';
import type { SettingsAsk } from './settings-wire.js';

/** A device being made: its kind, and `ask`, the window's name for it, which what is told of it carries. */
type Making = { kind: string; ask?: string };

/** What the hub's window asks of the hub, by its action. */
export type HubAction =
  | { action: 'select'; serial?: string }
  | { action: 'open'; serial: string; id?: string }
  | { action: 'close'; serial: string; id?: string }
  /** The row's Hand Back: the person who has this device gives it back, whichever window took it over. */
  | { action: 'handBack'; serial: string }
  | { action: 'start' | 'stop'; id: string }
  | { action: 'pair'; serial: string; with: string }
  /** Each of these devices' own windows, in a row across the screen in this order. */
  | { action: 'side'; serials: string[] }
  /** `fetch`: Create was pressed where it said what it downloads, and its terms; `full`: Lighter was unchecked; `keep`: what stays on. */
  | ({ action: 'new' } & NewDevice & Making)
  /** The sheet's Cancel, or the Stop on the row of one that downloads: what it downloads stops, and none is made. */
  | ({ action: 'cancel' } & Making)
  | { action: 'choices'; kind: string }
  /**
   * What a simulator or an emulator has off, once those of `on` and `off` a person changed are turned. The answer carries
   * `ask`, the window's name for it: a read's, come late, is none of a save's.
   */
  | { action: 'features'; id: string; on?: string[]; off?: string[]; ask?: string }
  | PathAsk
  | SettingsAsk
  | (PoolAsk & {
      action: 'clients';
      /** What a Clients, Tests or Connect pane asks of the hub's services, with what it gives. */
      do: string;
      client?: string;
      remove?: boolean;
      fresh?: boolean;
      name?: string;
      stop?: boolean;
      app?: string;
      device?: string;
      folder?: string;
      /** What two builds are measured by, for `results`: a launch, a scroll or a flow's file. */
      by?: string;
      /** The two files the page that compares builds has chosen, for `builds`. */
      old?: string;
      new?: string;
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
