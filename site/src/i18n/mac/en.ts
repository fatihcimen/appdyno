/** The Mac app page's words in English. `tr.ts` has the same keys, held to them by `MacWords`. */
export const en = {
  title: 'The appdyno Mac app: every device in one window, its performance and its network',
  crumb: 'Mac app',
  description:
    'A Mac app that shows every simulator, emulator and phone on your Mac in one window, live, beside its performance and its network, while an AI agent drives it. Install by Homebrew or a .dmg.',
  heading: 'The Mac app',
  sub: 'Every device on this Mac in one window you can touch while an agent drives it, beside its performance and its network.',
  get: 'Get it',
  brew: 'Or by Homebrew:',
  dmg: 'A .dmg from the latest release: drag the app to Applications.',
  download: 'Download for Mac',
  needs: 'Apple silicon, macOS 13.5 or newer. It carries its own Node.',
  clients:
    'It works on its own. For an AI client to drive your devices too, open AI Clients in its sidebar, choose Add beside the one you use, and restart that client.',
  hub: 'The hub in its dark look: an iPhone 17 Pro simulator live in the shop example’s list while an AI client scrolls it, AI client driving in its toolbar, and the Performance pane reading the picture at 59 frames a second, CPU at 37 % and memory at 56 MB.',
  hubSource: 'The hub as the README shows it, taken on a live simulator.',
  network: {
    title: 'The app’s network, a request at a time',
    text: 'Each request with its headers, its body and how its time was spent. One you choose can be opened in a window of its own, compared with another, copied as cURL, fetch or URLSession, answered with a mock, or sent again as it was or edited.',
    shot: 'The Network window: four requests to example.test hosts, one chosen, its JSON body shown and its Actions menu open: Copy Address, Copy as cURL, Show Only This Host, Repeat, Edit and Repeat, Mock This Answer, Pause Requests Like This and more.',
  },
  rules: {
    title: 'Rules that answer, fail, pause or slow',
    text: 'A rule takes requests by method, host, path and what else they must match, then answers with a status and a body, fails in a way you pick, sends them elsewhere or pauses them for you to edit. The same rules an agent sets, and the speed menu has the throttles an agent names.',
    shot: 'The Network window’s Rules: a POST to pay.example.test answered 503 by a rule an agent made, open in its editor, and a rule that takes a feed request offline, turned off.',
  },
  selfTest:
    'From the app’s own self-test, drawn with fixture requests to example.test hosts: no real traffic.',
  more: {
    title: 'And',
    items: [
      [
        'An agent driving, shown',
        'A capsule over the device says an AI client is driving it, and you can touch it at the same time.',
      ],
      [
        'Performance as it happens',
        'Frame rate, CPU and memory read live, and Measure Launch, Scroll and Journey a click away.',
      ],
      [
        'The AI clients you choose',
        'AI Clients lists the MCP clients on this Mac: add appdyno to one or more of them, and test each.',
      ],
    ],
  },
  docs: 'The window and the hub, in full',
};

export type MacWords = typeof en;
