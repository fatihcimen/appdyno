import { afterAll, beforeAll } from 'vitest';

/** A host as a test names it: `linux`, or with its processor as a download is named, `linux-x64`. */
type Host = NodeJS.Platform | `${NodeJS.Platform}-${NodeJS.Architecture}`;

/**
 * This process as on another host until the returned call puts it back: `process.platform`, and `process.arch` where
 * it is named, say so, and every check of the host reads them (`core/src/host.ts`).
 */
function fakeHost(host: Host) {
  const [platform, arch] = host.split('-');
  const faked = Object.entries({ platform, arch }).filter(([, value]) => value !== undefined);
  const was = faked.map(([key]) => [key, Object.getOwnPropertyDescriptor(process, key)] as const);
  for (const [key, value] of faked)
    Object.defineProperty(process, key, {
      ...Object.getOwnPropertyDescriptor(process, key),
      value,
    });
  return () => {
    for (const [key, d] of was) if (d) Object.defineProperty(process, key, d);
  };
}

/** `work` as on another host, so a run on a Mac takes Linux's way and a run on Linux the Mac's. */
export async function onHost<T>(host: Host, work: () => T | Promise<T>): Promise<T> {
  const back = fakeHost(host);
  try {
    return await work();
  } finally {
    back();
  }
}

/** Every test of a file as on `host`: a file of what a Mac does, by its fakes, holds on Linux too. */
export function asHost(host: Host) {
  let back: (() => void) | undefined;
  beforeAll(() => {
    back = fakeHost(host);
  });
  afterAll(() => back?.());
}
