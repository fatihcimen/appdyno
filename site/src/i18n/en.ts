/** The words every page of the site shares, in English. `tr.ts` has the same keys, held to them by `Words`; a page's
 * own words are in a file of its own, as `home.ts`. */
export const en = {
  meta: {
    title: 'appdyno: mobile MCP server for iOS and Android apps',
    description:
      'Let your AI coding agent drive, test and measure iOS and Android apps on simulators, emulators and real phones. Open source, on your own machine.',
    locale: 'en_US',
    other: 'Türkçe',
  },
  // a share's image for each part of the site: the lines on it, and what it shows
  share: {
    landing: {
      kind: '',
      lines: ['Let an AI agent drive, test and', 'measure your iOS and Android app.'],
      alt: 'The appdyno dragon and name beside the hub: an iPhone simulator live in the shop example’s list while an AI client scrolls it, with the Performance pane reading frames, CPU and memory',
    },
    guides: {
      kind: 'Guides',
      lines: ['Connect a client, drive a device,', 'replay flows and gate in CI.'],
      alt: 'The appdyno dragon and name over the word Guides, beside the hub: an iPhone simulator live in the shop example’s list while an AI client scrolls it, with the Performance pane reading frames, CPU and memory',
    },
    reference: {
      kind: 'Reference',
      lines: ['Every tool, command and call,', 'and what each device can do.'],
      alt: 'The appdyno dragon and name over the word Reference, beside the hub: an iPhone simulator live in the shop example’s list while an AI client scrolls it, with the Performance pane reading frames, CPU and memory',
    },
  },
  nav: {
    label: 'Site',
    skip: 'Skip to content',
    home: 'appdyno, home',
    theme: 'Switch between light and dark',
    menu: 'Menu',
    playground: 'Playground',
    mac: 'Mac app',
    benchmarks: 'Benchmarks',
    docs: 'Docs',
    github: 'GitHub',
    start: 'Get started',
    tools: 'See all 28 tools',
  },
  // the command a page offers to copy, and what its button says
  install: {
    copy: 'Copy',
    copied: 'Copied',
    copyLabel: 'Copy the command',
    copyAsk: 'Copy the question',
    needs:
      'On a Mac with Node 22 or newer. It asks which of your AI apps to connect. They talk to it over MCP, the open standard for giving agents tools.',
  },
  // what a run came to, said in a word and a glyph, never in colour alone
  verdict: {
    label: 'Result',
    idle: 'Ready',
    running: 'Running',
    passed: 'Passed',
    crash: 'Crash reproduced',
    expected: 'Failed as expected',
    regression: 'Regression detected',
    inconclusive: 'Inconclusive',
    unsupported: 'Unsupported',
  },
  mascot: {
    picture: 'A small navy dragon with a cyan belly and magenta wings',
    tap: 'The dragon. Press it for a small puff of fire.',
    rest: 'Rest the dragon',
    wake: 'Wake the dragon',
  },
  footer: {
    /** What a screen reader calls the site's links under a page of the docs. */
    more: 'More of the site',
    tagline: 'Open source, MIT. Runs on your Mac, with no cloud and no telemetry.',
    npm: 'npm',
    github: 'GitHub',
    changelog: 'Changelog',
    releases: 'Releases',
    docs: 'Docs',
    start: 'Start',
    product: 'Product',
    reference: 'Reference',
    project: 'Project',
    clients: 'Connecting a client',
    flows: 'Flows',
    performance: 'Measuring performance',
    accessibility: 'Accessibility baseline',
    example: 'The shop example',
    tools: 'Tools',
    cli: 'Command line',
    library: 'Library',
    hub: 'The window and the hub',
    ci: 'CI and releases',
    security: 'Security',
    contributing: 'Contributing',
    analytics: 'This site counts visits with Cloudflare Web Analytics, without cookies.',
  },
  notFound: {
    title: 'Page not found',
    text: 'There is no page at this address. The dragon says it didn’t do it.',
    home: 'Home',
    docs: 'Docs',
  },
  docs: {
    start: 'Start here',
    devices: 'Devices',
    guides: 'Guides',
    reference: 'Reference',
    examples: 'Examples',
    architecture: 'How it works',
    upgrading: 'Upgrading',
  },
};

export type Words = typeof en;
