import type { SecretTool } from '../src/passcode-store.js';

export type Call = { file: string; args: string[]; stdin: string | undefined };

/** The Mac's keychain tool, in memory, holding `saved` where given: nothing of a real keychain. */
export function fakeKeychain(saved?: string) {
  const items = new Map<string, string>(saved === undefined ? [] : [['figma', saved]]);
  const calls: Call[] = [];
  const tool: SecretTool = (file, args, stdin) => {
    calls.push({ file, args, stdin });
    const account = (words: string[]) => words[words.indexOf('-a') + 1] ?? '';
    if (args[0] === '-i') {
      const words = (stdin ?? '').trim().split(' ');
      items.set(account(words), Buffer.from(words.at(-1) ?? '', 'hex').toString('utf8'));
      return Promise.resolve('');
    }
    const had = items.get(account(args));
    if (had === undefined)
      return Promise.reject(Object.assign(new Error('not found'), { code: 44 }));
    if (args[0] === 'delete-generic-password') items.delete(account(args));
    return Promise.resolve(args.includes('-w') ? `${had}\n` : 'attributes');
  };
  return { tool, items, calls };
}
