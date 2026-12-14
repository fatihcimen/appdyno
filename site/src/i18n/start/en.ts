/** The getting-started page's words in English. `tr.ts` has the same keys, held to them by `StartWords`. */
export const en = {
  title: 'Get started with appdyno: an AI client, the command line, the library or the Mac app',
  crumb: 'Get started',
  description:
    'Install appdyno for Claude Code, Codex, Gemini CLI or any MCP client, for the command line, as a TypeScript library or as the Mac app, then get a device ready and check it.',
  heading: 'Get started',
  sub: 'Pick how you will use it. Each way needs a Mac, or Linux for Android alone, and a device to drive.',
  choose: 'How will you use appdyno?',
  ways: {
    client: { name: 'In an AI client', hint: 'Claude Code, Codex, Gemini CLI or any MCP client' },
    cli: { name: 'From the command line', hint: 'appdyno doctor, test, perf and more' },
    library: { name: 'As a library', hint: 'in a TypeScript project' },
    mac: { name: 'With the Mac app', hint: 'every device in one window, no terminal needed' },
  },
  client: {
    steps: [
      'Run this on your Mac. It finds the MCP clients there and asks which to add appdyno to.',
      'Restart the client.',
      'Start a simulator or an emulator, or connect a phone, and ask:',
    ],
    dry: 'The change, shown first and written nowhere:',
    ask: 'List the devices, then open my app and tell me what is on the screen.',
    each: 'Client by client',
    any: 'Any other client: add this to its server list.',
    clients: 'Which clients, and what was tried',
    guide: 'Every client, step by step',
  },
  cli: {
    install: 'Installs the appdyno command:',
    then: 'Then, on a device:',
    lines: [
      ['appdyno doctor', 'what is here, what is missing, and how to fix it'],
      ['appdyno devices', 'what is connected'],
      ['appdyno read-screen', 'what is on the screen'],
      ['appdyno test flows/', 'every flow in a folder, to one verdict'],
    ],
    link: 'The command line, in full',
  },
  library: {
    install: 'In a TypeScript project:',
    link: 'The library, in full',
  },
  mac: {
    brew: 'By Homebrew:',
    dmg: 'Or with no terminal: download the .dmg from the releases and drag it to Applications.',
    needs: 'Apple silicon, macOS 13.5 or newer. It carries its own Node.',
    then: 'Then choose Add to All AI Clients in its menu bar, and restart the client. Add to PATH there gives your terminal the appdyno command.',
    download: 'Download the latest release',
    link: 'The Mac app, in full',
  },
  device: {
    title: 'Get a device ready',
    sub: 'What each kind needs, and its guide.',
  },
  check: {
    title: 'Check',
    sub: 'One command says what this Mac has, what it is missing, and how to fix it.',
  },
  journeys: {
    title: 'Then, by what you do',
    items: [
      [
        'An iOS developer',
        [
          ['An iOS simulator', '/docs/guides/ios-simulator/'],
          ['A real iPhone', '/docs/guides/iphone/'],
          ['Evidence', '/docs/guides/evidence/'],
        ],
      ],
      [
        'An Android developer',
        [
          ['An Android emulator', '/docs/guides/android-emulator/'],
          ['A real Android phone', '/docs/guides/android-phone/'],
          ['Evidence', '/docs/guides/evidence/'],
        ],
      ],
      [
        'QA',
        [
          ['Flows', '/docs/guides/flows/'],
          ['Accessibility baseline', '/docs/guides/accessibility-baseline/'],
          ['The shop example', '/docs/examples/shop/'],
        ],
      ],
      [
        'Performance',
        [
          ['Measuring performance', '/docs/guides/performance/'],
          ['Performance, in full', '/docs/reference/perf/'],
          ['Benchmarks', '/benchmarks/'],
        ],
      ],
      [
        'CI',
        [
          ['CI and releases', '/docs/reference/ci/'],
          ['Flows in CI', '/docs/guides/flows/'],
          ['Command line', '/docs/reference/cli/'],
        ],
      ],
      [
        'An MCP user',
        [
          ['Connecting a client', '/docs/guides/clients/'],
          ['Tools', '/docs/reference/tools/'],
          ['Playground', '/playground/'],
        ],
      ],
    ] as [string, [string, string][]][],
  },
  help: {
    title: 'If something is off',
    items: [
      ['An app cannot find npx or adb', '/docs/guides/clients/#an-app-cannot-find-npx-or-adb'],
      ['Keep appdyno current', '/docs/guides/clients/#keep-appdyno-current'],
      ['Upgrading from an earlier version', '/docs/guides/upgrade-1.5/'],
      ['Every tool an agent has', '/docs/reference/tools/'],
    ],
  },
};

export type StartWords = typeof en;
