// The process of hub-ends.test.ts: a hub whose window has closed while something it started still holds the process,
// as a device's agent still starting does after a quit while it connects. Given an option, one whose window stands until
// the hub is told to stop.
import { hubCommand } from '../src/mirror-args.js';

const args = process.argv.slice(2);

process.exitCode = await hubCommand(args, {
  context: () => ({ close: () => undefined }),
  hub: async () => {
    const held = setInterval(() => undefined, 1_000);
    if (args.length === 0) return 0;
    const told = new Promise<void>((resolve) => process.once('SIGTERM', () => resolve()));
    console.log('stands');
    await told;
    clearInterval(held);
    return 0;
  },
});
console.log('closed');
