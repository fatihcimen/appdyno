import type { Platform } from '@appdyno/protocol';

/** A phone at a device service, as the work done on it is told there. */
export type CloudWork = {
  /** The service's own name. */
  readonly service: string;
  /** The last session, and the page with its video and logs, or the page that lists it; none before the first. */
  readonly session: { id: string; page: string } | undefined;
  /** How long a session of this tool's waits for a call before it is ended, so that it costs no more. */
  readonly idleMinutes: number;
  /** Marks the session that runs passed or failed on its page: nothing where none runs. */
  verdict(passed: boolean, reason: string): Promise<void>;
};

/** A kind of phone a service offers; `busy`: each one of it is in use now, where the service says so. */
export type OfferedDevice = { id: string; platform: Platform; busy?: boolean };

/** The device services a driver knows, asked only when a caller asks for what they offer. */
export type CloudDevices = {
  /** What each service with keys here offers now, by words all of which are in its id or its platform. */
  offered(words: string): Promise<OfferedDevice[]>;
};
