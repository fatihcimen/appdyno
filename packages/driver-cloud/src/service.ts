import type { OfferedDevice } from '@appdyno/core';
import type { Platform } from '@appdyno/protocol';

/** A user name and an access key, as a service shows them on its account page. */
export type CloudKeys = { user: string; key: string };

/** A device as a call names it: `browserstack:Google Pixel 9-16.0`. */
export type Wanted = { id: string; platform: Platform; model: string; version: string };

/** Sessions of the account that run now, and how many its plan has at once. */
export type Room = { running: number; allowed: number };

/** What the two services do each their own way; how a device is driven is the same behind both. */
export type CloudService = {
  readonly id: 'browserstack' | 'testmu';
  readonly name: string;
  /** The environment variables its own documentation reads its keys from. */
  readonly env: readonly [user: string, key: string];
  /** Where a W3C WebDriver session is asked for. */
  readonly hub: string;
  /** Where a person sees the account's sessions. */
  readonly dashboard: string;
  /** The capabilities of a new session with the uploaded `app` on it. */
  capabilities(device: Wanted, app: string, keys: CloudKeys): Record<string, unknown>;
  /** The upload of a build under an id of this tool's, by which it is found again. */
  readonly upload: {
    url: string;
    fields(file: Blob, name: string, customId: string): Record<string, Blob | string>;
  };
  /** Where a build uploaded before under that id is asked for. */
  earlier(customId: string): string;
  /** The uploaded app's address, from the answer of either. */
  appOf(answer: unknown): string | undefined;
  readonly devices: { urls: string[]; read(answer: unknown): OfferedDevice[] };
  readonly room: { url: string; read(answer: unknown): Room | undefined };
  /** The page of a session with its video and logs: read from the service, or none, where `dashboard` is all there is. */
  readonly page?: { url(session: string): string; read(answer: unknown): string | undefined };
  /** The script that marks the session passed or failed on that page. */
  verdict(passed: boolean, reason: string): string;
};

/** The service's own limit without a request, in seconds: what a killed client's session costs at most. */
export const SERVICE_IDLE_S = 300;

/** What the sessions are listed under, on the services' own pages. */
export const LISTED_AS = 'appdyno';

export type Json = Record<string, unknown>;

/** The value at a path of a parsed answer; undefined where any part of it is missing. */
export const at = (answer: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (v, name) => (typeof v === 'object' && v !== null ? (v as Json)[name] : undefined),
    answer,
  );

export const textAt = (answer: unknown, ...path: string[]) => {
  const v = at(answer, ...path);
  return typeof v === 'string' && v !== '' ? v : undefined;
};

export const listOf = (answer: unknown): unknown[] => (Array.isArray(answer) ? answer : []);

/** Appdyno's name for a device of a service: its model and version, as the service itself writes them. */
export const deviceId = (service: CloudService['id'], model: string, version: string) =>
  `${service}:${model}-${version}`;

/** A row of a device list; none for what this tool does not drive, or a row with no name. */
export function offered(
  service: CloudService['id'],
  row: { os?: string; model?: string; version?: string; busy?: boolean },
): OfferedDevice[] {
  const platform = row.os?.toLowerCase();
  if ((platform !== 'ios' && platform !== 'android') || !row.model || !row.version) return [];
  const { model, version, busy } = row;
  return [{ id: deviceId(service, model, version), platform, ...(busy && { busy }) }];
}
