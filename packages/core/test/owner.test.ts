import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { must } from '../src/must.js';
import {
  exclusively,
  heldElsewhere,
  isAlive,
  isThisProcess,
  processAlive,
  ownerGone,
  ownerIn,
  startOf,
  thisOwner,
} from '../src/index.js';

/** What another process does to a lock file just before this one first removes or moves it. */
const meanwhile = vi.hoisted(() => ({ file: '', act: undefined as (() => void) | undefined }));

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const first =
    <A extends unknown[], R>(f: (path: string, ...rest: A) => R) =>
    (path: string, ...rest: A) => {
      const act = path === meanwhile.file ? meanwhile.act : undefined;
      if (act) meanwhile.act = undefined;
      act?.();
      return f(path, ...rest);
    };
  return { ...real, rmSync: first(real.rmSync), renameSync: first(real.renameSync) };
});

/** How many times `ps` and the like were run: a waiter's look at its own place runs none. */
const runs = vi.hoisted(() => ({ n: 0 }));

vi.mock('node:child_process', async (original) => {
  const real = await original<typeof import('node:child_process')>();
  const execFileSync = ((...a: Parameters<typeof real.execFileSync>) => {
    runs.n++;
    return real.execFileSync(...a);
  }) as typeof real.execFileSync;
  return { ...real, execFileSync };
});

const file = () => join(mkdtempSync(join(tmpdir(), 'appdyno-owner-')), 'a', 'held.json');
const busy = (o: { tool: string }) => new Error(`held by ${o.tool}`);

describe('a process that runs', () => {
  it('is alive to one that asks in another language', () => {
    const here = thisOwner('one');
    vi.stubEnv('LC_ALL', 'tr_TR.UTF-8');
    try {
      expect(isAlive(here)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('this process', () => {
  it('is alive with no process run to ask, as a waiter looks at its own place each half second', () => {
    const here = thisOwner('one');
    const before = runs.n;
    expect(isAlive(here)).toBe(true);
    expect(isAlive({ pid: here.pid, started: here.started })).toBe(true);
    expect(runs.n).toBe(before);
  });
});

describe('a process that runs, after the Mac moved to another time zone', () => {
  it('is alive still, as is one whose record an older version wrote in the zone it began in', () => {
    const here = thisOwner('one');
    const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
    const pid = must(other.pid, 'pid');
    const older = { pid, started: startOf(pid) };
    const startedUtc = startOf(pid, 'UTC');
    // a zone that is not this Mac's, wherever it is
    const [there, next] =
      older.started === startOf(pid, 'UTC')
        ? ['Asia/Tokyo', 'America/Lima']
        : ['UTC', 'Asia/Tokyo'];
    vi.stubEnv('TZ', there);
    try {
      expect(startOf(pid)).not.toBe(older.started);
      expect(isAlive(here)).toBe(true);
      expect(isAlive({ ...older, startedUtc })).toBe(true);
      // a pid used again began at another moment, in any zone
      expect(isAlive({ ...older, startedUtc: 'Thu Nov 26 10:57:36 2026' })).toBe(false);
      vi.stubEnv('TZ', next);
      expect(isAlive(here)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      other.kill('SIGKILL');
    }
    // one of before this version holds no moment but its zone's, and reads as it did
    expect(isAlive({ pid: process.pid, started: startOf(process.pid) })).toBe(true);
  });
});

describe('one at a time', () => {
  it('refuses a second holder in this process, and frees it at the end', async () => {
    const f = file();
    let inner: unknown;
    await exclusively(f, 'first', busy, async () => {
      inner = await exclusively(f, 'second', busy, () => Promise.resolve('ran')).catch(
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
    });
    expect(inner).toBe('held by first');
    expect(existsSync(f)).toBe(false);
    await expect(exclusively(f, 'third', busy, () => Promise.resolve('ran'))).resolves.toBe('ran');
  });

  it('frees it when the body fails', async () => {
    const f = file();
    await expect(
      exclusively(f, 'x', busy, () => {
        return Promise.reject(new Error('it failed'));
      }),
    ).rejects.toThrow('it failed');
    expect(existsSync(f)).toBe(false);
  });

  it('takes over what a dead process left', async () => {
    const f = file();
    const dead = spawnSync('true').pid;
    await exclusively(f, 'held', busy, () => {
      writeFileSync(f, JSON.stringify({ ...thisOwner('old'), pid: dead }));
      expect(ownerIn(f)).toBeUndefined();
      return Promise.resolve();
    });
    writeFileSync(f, JSON.stringify({ ...thisOwner('old'), pid: dead }));
    await expect(exclusively(f, 'new', busy, () => Promise.resolve('ran'))).resolves.toBe('ran');
  });

  it('is taken over from a dead process by one process alone, where another took it over first', async () => {
    const f = file();
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ ...thisOwner('old'), pid: spawnSync('true').pid }));
    const other = otherProcess();
    // after this one read the dead holder, and before it acts on that, the other process takes the file over
    Object.assign(meanwhile, {
      file: f,
      act: () => writeFileSync(f, JSON.stringify(other.owner)),
    });
    await expect(exclusively(f, 'late', busy, () => Promise.resolve('ran'))).rejects.toThrow(
      'held by other',
    );
    expect(ownerIn(f)).toEqual(other.owner);
    await other.kill();
  });

  it('reads a broken file as no owner', async () => {
    const f = file();
    await exclusively(f, 'x', busy, () => {
      writeFileSync(f, 'not json');
      expect(ownerIn(f)).toBeUndefined();
      return Promise.resolve();
    });
  });
});

/** A process that runs until killed, and what a file would say of it. */
function otherProcess() {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  const pid = must(child.pid, 'its pid');
  const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
    encoding: 'utf8',
  }).trim();
  const kill = async () => {
    child.kill('SIGKILL');
    await new Promise((r) => child.once('exit', r));
  };
  return { owner: { pid, started, tool: 'other', since: 'then' }, kill };
}

describe('who owns a file', () => {
  it('tells a running process from one that is gone, by its pid alone', () => {
    expect(processAlive(process.pid)).toBe(true);
    expect(processAlive(spawnSync('true').pid)).toBe(false);
  });

  it('knows this process, a live one and a dead one', async () => {
    const me = thisOwner('here');
    expect(me.pid).toBe(process.pid);
    expect(isAlive(me)).toBe(true);
    expect(isThisProcess(me)).toBe(true);
    expect(heldElsewhere(me)).toBe(false);
    expect(ownerGone(me)).toBe(false);
    const other = otherProcess();
    const { owner } = other;
    expect(isAlive(owner)).toBe(true);
    expect(isThisProcess(owner)).toBe(false);
    expect(heldElsewhere(owner)).toBe(true);
    expect(ownerGone(owner)).toBe(false);
    await other.kill();
    expect(isAlive(owner)).toBe(false);
    expect(heldElsewhere(owner)).toBe(false);
    expect(ownerGone(owner)).toBe(true);
  });

  it('tells a pid used again by another process from its first owner', () => {
    const before = { ...thisOwner('here'), started: 'long ago', startedUtc: 'long ago' };
    expect(isThisProcess(before)).toBe(false);
    expect(isAlive(before)).toBe(false);
    expect(ownerGone(before)).toBe(true);
  });

  it('holds no file with no owner to anyone: a command line’s stays until asked', () => {
    expect(isThisProcess(undefined)).toBe(false);
    expect(heldElsewhere(undefined)).toBe(false);
    expect(ownerGone(undefined)).toBe(false);
  });

  it('reads a file of another shape as no owner', () => {
    const f = file();
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ pid: process.pid }));
    expect(ownerIn(f)).toBeUndefined();
  });
});
