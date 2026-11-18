/**
 * `work` as on another host: `process.platform` says `platform` until it is done, and every check of the host reads it
 * (`core/src/host.ts`), so a run on a Mac takes Linux's way and a run on Linux the Mac's.
 */
export async function onHost<T>(platform: NodeJS.Platform, work: () => T | Promise<T>): Promise<T> {
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...was, value: platform });
  try {
    return await work();
  } finally {
    if (was) Object.defineProperty(process, 'platform', was);
  }
}
