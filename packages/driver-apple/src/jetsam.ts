import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { CrashesQuery } from '@appdyno/core';
import { infoValue } from './sim-links.js';

/** A phone's crash folder entry, as `devicectl device info files` lists it. */
export type PhoneFile = {
  relativePath: string;
  metadata?: { lastModDate?: string; extendedAttributes?: { bug_type?: string } };
};

/** The report type of a jetsam event: the system ended processes for memory. */
export const JETSAM = '298';

/** iOS writes a process's name there cut at 32 characters. */
const NAME_CHARS = 32;
/** The page size of the phones iOS 27 runs on, where a report gives none. */
const PAGE = 16_384;

type Killed = { name?: string; pid?: number; reason?: string; rpages?: number; states?: string[] };
type Body = {
  date?: string;
  pageSize?: number;
  memoryStatus?: { pageSize?: number };
  processes?: Killed[];
};

/** A build's extensions, each process by its bundle's id: what a jetsam report names them by, and what says them. */
export async function buildExtensions(app: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const dir of ['PlugIns', 'Extensions'])
    for (const appex of await readdir(join(app, dir)).catch(() => [] as string[])) {
      if (!appex.endsWith('.appex')) continue;
      const [exe, id] = await Promise.all([
        infoValue(join(app, dir, appex), 'CFBundleExecutable', 'raw'),
        infoValue(join(app, dir, appex), 'CFBundleIdentifier', 'raw'),
      ]);
      if (typeof exe === 'string' && exe && typeof id === 'string' && id) out[exe] = id;
    }
  return out;
}

const at = (f: PhoneFile) => Date.parse(f.metadata?.lastModDate ?? '') || 0;

/** Of the phone's crash folder, its jetsam reports since `q.since`: named after no process, `JetsamEvent-…`. */
export const jetsamFiles = (files: PhoneFile[], q: CrashesQuery) =>
  files.filter((f) => {
    const type = f.metadata?.extendedAttributes?.bug_type;
    return (
      basename(f.relativePath).startsWith('JetsamEvent-') &&
      f.relativePath.endsWith('.ips') &&
      (!type || type === JETSAM) &&
      (!q.since || at(f) >= q.since)
    );
  });

/**
 * The app's processes a jetsam report says the system ended, each as a report of its own holding that entry alone: the
 * report lists every process on the phone, and another's line is never kept. `extensions`: the app's extensions, each
 * process by its bundle's id, which an extension's entry is said under.
 */
export function appKills(
  text: string,
  app: string,
  name: string,
  extensions: Record<string, string> = {},
): { process: string; text: string }[] {
  const nl = text.indexOf('\n');
  let head: { timestamp?: string };
  let body: Body;
  try {
    head = JSON.parse(text.slice(0, nl)) as typeof head;
    body = JSON.parse(text.slice(nl + 1)) as Body;
  } catch {
    return [];
  }
  const bundles = new Map<string, string>([
    [name.slice(0, NAME_CHARS), app],
    ...Object.entries(extensions).map(([exe, id]) => [exe.slice(0, NAME_CHARS), id] as const),
  ]);
  const pageSize = body.memoryStatus?.pageSize ?? body.pageSize ?? PAGE;
  return (body.processes ?? []).flatMap((p) => {
    const bundleID = p.reason && p.name ? bundles.get(p.name) : undefined;
    if (!bundleID || !p.name) return [];
    const own = { name: p.name, pid: p.pid, reason: p.reason, rpages: p.rpages, states: p.states };
    const lines = [
      { bug_type: JETSAM, timestamp: head.timestamp, bundleID },
      { date: body.date, pageSize, processes: [own] },
    ];
    return [{ process: p.name, text: lines.map((l) => JSON.stringify(l)).join('\n') }];
  });
}

/** What a jetsam report of the app's own says, as a crash report's reason is said; none where it names no reason. */
export function killedSaid(body: Body): string | undefined {
  const p = body.processes?.[0];
  if (!p?.reason) return undefined;
  const mb = Math.round(((p.rpages ?? 0) * (body.pageSize ?? PAGE)) / 1_048_576);
  const where = p.states?.includes('frontmost') ? 'in front' : 'in the background';
  return `killed for memory: ${p.reason}, ${String(mb)} MB, ${where}`;
}
