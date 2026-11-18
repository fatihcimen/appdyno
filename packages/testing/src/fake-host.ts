/** A host as a test names it: `linux`, or with its processor as a download is named, `linux-x64`. */
type Host = NodeJS.Platform | `${NodeJS.Platform}-${NodeJS.Architecture}`;

/**
 * `work` as on another host: `process.platform`, and `process.arch` where it is named, say so until it is done, and every
 * check of the host reads them (`core/src/host.ts`), so a run on a Mac takes Linux's way and a run on Linux the Mac's.
 */
export async function onHost<T>(host: Host, work: () => T | Promise<T>): Promise<T> {
  const [platform, arch] = host.split('-');
  const faked = Object.entries({ platform, arch }).filter(([, value]) => value !== undefined);
  const was = faked.map(([key]) => [key, Object.getOwnPropertyDescriptor(process, key)] as const);
  for (const [key, value] of faked)
    Object.defineProperty(process, key, {
      ...Object.getOwnPropertyDescriptor(process, key),
      value,
    });
  try {
    return await work();
  } finally {
    for (const [key, d] of was) if (d) Object.defineProperty(process, key, d);
  }
}
