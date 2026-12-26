import { onMac, run } from '@appdyno/core';

/**
 * This Mac's processes, one a line: each executable's name, on a Mac, then each process with its arguments, as `ps`
 * lists them. An emulator's QEMU is read here by its executable and by the flags it was started with.
 */
export const processes = async () => {
  const lists = await Promise.all([
    ...(onMac() ? [run('ps', ['-axo', 'comm=']).then((r) => r.stdout)] : []),
    commandLines(),
  ]);
  return lists.join('\n');
};

/** Each process's command line, whole, one a line. */
export const commandLines = () => run('ps', ['-axww', '-o', 'args=']).then((r) => r.stdout);

/**
 * The line of the QEMU of the emulator on this serial's port, by its arguments, which hold the flags it was started
 * with. shortcut: one started by hand with no -port has no line here; read `emu avd name` then.
 */
export const qemuOn = (listed: string, serial: string) => {
  const port = /^emulator-(\d+)$/.exec(serial)?.[1];
  if (!port) return undefined;
  return listed
    .split('\n')
    .find((l) => l.includes('qemu-system') && new RegExp(`\\s-port ${port}(\\s|$)`).test(l));
};
