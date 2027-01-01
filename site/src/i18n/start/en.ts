/** The getting-started page's words in English. `tr.ts` has the same keys, held to them by `StartWords`. */
export const en = {
  title: 'Install appdyno: MCP server, command line, library, Mac app',
  crumb: 'Get started',
  description:
    'Add appdyno to {names}, or use it from the command line, TypeScript or the Mac app, then get a device ready.',
  heading: 'Get started',
  sub: 'Three steps, a couple of minutes. You need Node 22 or newer on a Mac, or on Linux for Android alone, and a device to drive.',
  other: 'Without an AI client',
  otherSub: 'The same tools, from a terminal, from TypeScript or from a window.',
  ways: {
    cli: 'From the command line',
    library: 'From TypeScript',
    mac: 'With the Mac app',
  },
  client: {
    steps: [
      'Run this on your Mac. It finds the MCP clients there, asks which to add appdyno to, and ends their prompt before each tool where they have a setting for it.',
      'Restart the client.',
      'Start a simulator or an emulator, or connect a phone, and ask:',
    ],
    first: 'First time with this device? Get it ready',
    dry: 'To see what it would change, and change nothing:',
    ask: 'List the devices, then open my app and tell me what is on the screen.',
    each: 'Or set your client up by hand',
    works: 'Tested with {every}. {untried} and others should work and were not tried.',
    others: 'Another client',
    any: 'Any other client: add this to its server list.',
    guide: 'The steps for each client',
  },
  cli: {
    text: 'Every tool as a command, and flows that run in CI with no model.',
    link: 'Everything the command line does',
  },
  library: {
    text: 'Typed calls to every tool, for your own scripts and tests.',
    link: 'Everything the library does',
  },
  mac: {
    text: 'Every device in one window, no terminal needed. It connects the AI clients you choose.',
    needs: 'Apple silicon, macOS 13.5 or newer.',
    download: 'Or download the .dmg',
    link: 'A tour of the Mac app',
  },
  device: {
    title: 'Get a device ready',
    sub: 'What each kind needs, and its guide.',
  },
  check: {
    title: 'Check',
    sub: 'One command says what this Mac has, what it is missing, and how to fix it.',
  },
  help: {
    title: 'If something is off',
    items: [
      ['An app cannot find npx or adb', '/docs/guides/clients/#an-app-cannot-find-npx-or-adb'],
      ['Keep appdyno current', '/docs/guides/clients/#keep-appdyno-current'],
      ['Upgrading from an earlier version', '/docs/guides/upgrade-1.8/'],
      ['Every tool an agent has', '/docs/reference/tools/'],
    ],
  },
};

export type StartWords = typeof en;
