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
      title: 'Go back to the tap that broke it.',
      said: 'Every tap, request and log line of your app, on one clock.',
      alt: 'A phone with the coffee shop example’s checkout stands on a clock: under it the agent’s taps, the requests and the log lie on one line of time, a slip beside it lists the steps, and the appdyno dragon is on the phone',
    },
    guides: {
      title: 'Guides',
      said: 'Connect a client, get a device ready, keep a flow and run it in CI.',
      alt: 'The word Guides beside a coffee shop’s counter: the appdyno dragon stands on a phone with the shop example’s list, beside a till',
    },
    reference: {
      title: 'Reference',
      said: 'Every tool, command and call, and what each kind of device can do.',
      alt: 'The word Reference beside a coffee shop’s counter: the appdyno dragon stands on a phone with the shop example’s list, beside a till',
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
    tools: 'See all 29 tools',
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
    tagline: 'Open source, MIT. Runs on your Mac, with no cloud of its own and no telemetry.',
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
    upgrading: 'Upgrading',
    maintainers: 'For maintainers',
  },
};

export type Words = typeof en;
