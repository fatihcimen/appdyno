import type { SecretTool } from '@appdyno/core';

/** The system's store in memory, by the Mac's commands: no keychain hears of a test. */
export function fakeSecretTool(): SecretTool {
  const items = new Map<string, string>();
  return (_file, args, stdin) => {
    const words = args[0] === '-i' ? (stdin ?? '').trim().split(' ') : args;
    const id = words[words.indexOf('-a') + 1] ?? '';
    if (args[0] === '-i') {
      items.set(id, Buffer.from(words.at(-1) ?? '', 'hex').toString('utf8'));
      return Promise.resolve('');
    }
    const had = items.get(id);
    if (had === undefined) return Promise.reject(Object.assign(new Error('none'), { code: 44 }));
    if (args[0] === 'delete-generic-password') items.delete(id);
    return Promise.resolve(args.includes('-w') ? `${had}\n` : '');
  };
}
