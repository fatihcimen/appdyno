export type LogLevel = 'verbose' | 'debug' | 'info' | 'warn' | 'error';

export type LogsQuery = {
  app: string;
  /** Epoch ms; absent: the newest lines. */
  since?: number;
  level: LogLevel;
  maxLines: number;
  /** Each line's time too, in `LogsAnswer.marks`; `since` is then by the device's clock. */
  timed?: boolean;
  /** The process, for one that may have ended: a crash's own lines are read after it is gone. */
  pid?: string;
};

/** What a log read says of an app with no process: none to read by, or the lines of the one that ended. */
export const notRunningLog = (app: string, ended: boolean) =>
  ended
    ? `${app} is not running: these are the lines of its process that ended; its crash and exit reports say why it ended`
    : `${app} is not running, so it has no log to read by process; its crash and exit reports say why it ended`;

/** A line's place on the device's clock, in ms since the epoch, and how the platform ranked it. */
export type LogMark = { at: number; level?: 'warn' | 'error' };

/** The app's log lines as the platform prints them, and what the platform could not give. */
export type LogsAnswer = {
  lines: string[];
  source: string;
  note?: string;
  /** Where a log's info and debug lines slow the app, as an iPhone's do: whether they are followed now. */
  fine?: boolean;
  /** Asked with `timed`, one for each of `lines`. */
  marks?: LogMark[];
  /** One for each of `lines`: whether a library of the system's wrote it, in the app's own process. */
  system?: boolean[];
};

/** How long after the last read at debug such lines are followed still: an agent reads, acts and reads again. */
export const FINE_MS = 120_000;

/** What an agent, or a program, is told of a log: what is wrong or missing in it, and what its finest lines cost. */
export const logNotes = ({ note, fine }: Pick<LogsAnswer, 'note' | 'fine'>) =>
  [
    note,
    fine === false &&
      'info and debug lines are not followed, as they slow the app: level debug follows them',
    fine &&
      `info and debug lines are followed, so the app runs slower, until a flow runs or ${FINE_MS / 60_000} min after the last read at level debug`,
  ]
    .filter(Boolean)
    .join('; ') || undefined;

export type CrashesQuery = {
  app: string;
  /** Epoch ms, by when each crash was; absent: any time. */
  since?: number;
  limit: number;
  /** A build's symbols: a `.dSYM` or a folder of them; on Android a folder of libraries that keep theirs. */
  symbols?: string;
  /** The app's own process alone: its extensions' (iOS), listed under its id, are not its end. */
  own?: boolean;
  /** Asked again in a moment: what can be read at once, without a crash the system wrote no report of. */
  quick?: boolean;
};

export type CrashReport = {
  /** When, as the platform says it. */
  at: string;
  reason: string;
  /** The first lines of its stack or description. */
  detail?: string;
  /** The whole report on this machine. */
  file?: string;
  /** Its stack with the names `symbols` gave, on this machine. */
  symbolicated?: string;
  /** The system wrote no report of it, as it keeps no more of them: this is from its own log. */
  unkept?: true;
};

/** One way an app's processes ended, as the system keeps them, with how many went that way. */
export type ExitCount = { reason: string; count: number; newest: string; memory?: string };

export type CrashesAnswer = {
  reports: CrashReport[];
  source: string;
  note?: string;
  /** Every exit the system keeps, by reason, what no one calls a crash too (Android). */
  exits?: ExitCount[];
};

/** A notification of an app's, as the system keeps it: one it shows, or one taken back or swiped away. */
export type AppNotification = {
  /** When it was posted, ISO: none for a dismissed one, which the system keeps without it. */
  at?: string;
  title?: string;
  text?: string;
  channel?: string;
  /** As the system ranks it, 0 to 5: 3 is a channel's default. */
  importance?: number;
  dismissed?: true;
};

export type NotificationsAnswer = {
  notifications: AppNotification[];
  source: string;
  note?: string;
};
