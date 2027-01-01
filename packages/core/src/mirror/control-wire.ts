import type { NetworkVia } from '../device-network.js';
import type { DesignControl } from './design-wire.js';
import type { NetworkWhere, PaneControl } from './pane-wire.js';

/** The fields a pane's control gives, by its name: most give none. It joins the viewer's `control` message. */
export type Control =
  /**
   * What the window did at once, taken back, by the number its answer carried as `undo`: once, and with `file` where
   * what is put back is one a person chose a place for.
   */
  | { name: 'undo'; id: number; file?: string }
  /**
   * A person takes the device over from the agents on it, whose touches wait until it is handed back; and a word for
   * the agent, said in its next answer on the device, or taken back while it waits, by its id.
   */
  | { name: 'takeOver' | 'handBack' }
  | { name: 'tellAgent'; text: string }
  | { name: 'untellAgent'; note: string }
  | {
      name:
        | 'auditAgain'
        /** The scan the Accessibility pane shows, whole, in a folder on the Desktop. */
        | 'auditExport'
        /** What a check with settings could not put back, put back as `set_device restore` puts it. */
        | 'auditRestore'
        /** The check with settings under way, stopped: the setting under it put back, and what it checked answered. */
        | 'auditSweepStop'
        | 'both'
        | 'copy'
        | 'dashboard'
        | 'deviceList'
        | 'measureLaunch'
        | 'measureScroll'
        /** The journey the Perf pane measured last, measured once more and judged on both goes pooled. */
        | 'measureAgain'
        /** The Perf pane's measure under way, stopped at its next device call, or its next run at the latest. */
        | 'measureStop'
        | 'networkClear'
        | 'networkRead'
        | 'networkStop'
        | 'reconnect'
        | 'record'
        /** The Flow pane's replay under way, stopped before its next step. */
        | 'replayStop'
        | 'shake';
    }
  /**
   * The recording of a flow, begun or stopped; with `folder`, a test begun in Tests, which goes on where one runs and is
   * saved there: the folder of a person's tests, made where it is not there yet.
   */
  | { name: 'recordFlow'; folder?: string }
  /**
   * Saved as ⌘S saves: to `folder`, the one a person chose in Settings, where the hub finds it one to write to, else the
   * Desktop; copied as well where a person chose that there.
   */
  | { name: 'screenshot'; copy?: boolean; folder?: string }
  | {
      name: 'deviceSet' | 'deviceLocation' | 'deviceRestore' | 'push';
      args: Record<string, unknown>;
    }
  | { name: 'journey'; file: string }
  /** What the Accessibility pane's findings are judged against: one of the standards `check_screen` takes. */
  | { name: 'auditStandard'; standard: string }
  /** The screen checked again under each setting, as `check_screen` with `settings` checks it. */
  | { name: 'auditSweep'; settings: string[]; standard?: string; baseline?: string }
  /** The baseline file for the app shown, chosen by the person: each check of it is judged against it. */
  | { name: 'auditBaseline'; file: string }
  /** The baseline file written from the screen shown, as `check_screen` with `accessibility_baseline` writes it. */
  | { name: 'auditBaselineUpdate'; file: string; standard?: string }
  /** The Flow pane's step, from 1, named `as`: in the file it shows, where it shows one, else in the recording. */
  | { name: 'nameStep'; step: number; as: string; file?: string }
  /**
   * The flow's file the Flow pane shows, run again as `run_flow run` runs it, each step's outcome told as it comes;
   * `from`: the step to go on from, on the screen the device is on.
   */
  | { name: 'replayFlow'; file: string; from?: number }
  /** A flow's file a person opened by File › Open…, shown in the Flow pane as its steps, its Replay ready. */
  | { name: 'openFlow'; file: string }
  /**
   * The step a test failed at, shown in the Flow pane as a failed replay is: the run's folder, its record's id, as a
   * later run may take its place there, and the test's place in it.
   */
  | { name: 'failedStep'; folder: string; run: string; case: number }
  /** The Flow pane's file as Maestro YAML, as `run_flow export` writes it, to the file a person chose in a save panel. */
  | { name: 'exportFlow'; file: string; to: string }
  /** The line that runs the Flow pane's file in CI, copied. */
  | { name: 'copyFlowCI'; file: string }
  | { name: 'links'; app?: string }
  | { name: 'networkStart'; via: NetworkVia; bodies?: boolean }
  /** One request whole; and as code that makes it again, a shell's, a web page's, an app's or a script's, to copy. */
  | {
      name:
        | 'networkDetail'
        | 'networkCurl'
        | 'networkFetch'
        | 'networkUrlSession'
        | 'networkKotlin'
        | 'networkPython';
      id: number;
      real?: boolean;
    }
  /**
   * What differs between two requests, `diff` the earlier, in the lines `capture_network` `read` `diff=` gives. With
   * `card`, asked by a request's card and by no press: why the two cannot be compared is told in its place.
   */
  | { name: 'networkCompare'; id: number; diff: number; real?: boolean; card?: boolean }
  /** The capture as a HAR, or the requests of those ids alone, in the file a person chose, or on the Desktop where none. */
  | { name: 'networkSave'; file?: string; ids?: number[] }
  /** The endpoints of the requests of those ids as an OpenAPI file, by types alone, where a person chose or there. */
  | { name: 'networkApi'; ids: number[]; file?: string }
  /** Requests a person keeps in the list, past the latest it holds and past Clear List, or lets go. */
  | { name: 'networkPin'; ids: number[]; on: boolean }
  /** A colour or a note put on some requests, each without the other; an empty one taken off. */
  | { name: 'networkMark'; ids: number[]; color?: string; note?: string }
  /**
   * A request as the form of a rule that answers it as its server did, or, by `like`, as that other one was answered;
   * with `path`, of a value in its JSON, that changes that value alone. A form that is open and asks for the other of the
   * two answers names it by `turn`, which its answer has too, so that it opens no form of its own.
   */
  | { name: 'networkMockFrom'; id: number; path?: string; like?: number; turn?: number }
  /**
   * One rule, by the name the window was told it by: with none, a new one after the rest. As a form's fields, as its
   * line, or as an older window's fields. `turn` names this Save in its answer, as no other answer is one to the form.
   */
  | {
      name: 'networkRuleSave';
      turn?: number;
      id?: string;
      form?: Record<string, unknown>;
      rule?: string;
      fields?: Record<string, string>;
    }
  /**
   * Which requests a rule would take, as its form stands or as its text does: `turn` names what was asked in the answer.
   */
  | {
      name: 'networkRuleTry';
      turn: number;
      form?: Record<string, unknown>;
      rule?: string;
      id?: string;
    }
  | { name: 'networkRuleRemove'; id: string }
  | { name: 'networkRuleSwitch'; id: string; on: boolean }
  | { name: 'networkKeep'; strict?: boolean; unmatched?: 'pass' | 'fail' }
  | { name: 'networkThrottle'; value: string }
  /** Of what the window keeps for the next capture, its rules or its speed, or both, taken off. */
  | { name: 'networkDrop'; rules?: boolean; throttle?: boolean }
  /** A held request held `ms` longer, as a person asks, or while they edit it. */
  | { name: 'networkHoldLonger'; id: number; ms: number }
  /** The rules of a scenario of the project's in place of those of the one chosen before; with none, those go. */
  | { name: 'networkScenario'; scenario?: string }
  /** What a person looks for, by words, by what failed and by conditions: asked past the latest the list holds. */
  | { name: 'networkFind'; words?: string; failed?: boolean; where?: NetworkWhere }
  /** `restart`: the app ends first, so that the link starts it. */
  | { name: 'openLink'; url?: string; app?: string; restart?: boolean }
  | { name: 'pushes'; app?: string }
  /** The Apps pane's: a package to install by `manage_app install`, kept or `fresh`, and the builds found to offer. */
  | { name: 'appInstall'; path?: string; fresh?: boolean }
  | { name: 'appBuilds' }
  | { name: 'pushToken'; app?: string; token?: string; kind?: string }
  | PaneControl
  | DesignControl;
