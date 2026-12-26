/** The Mac app page's words in English. `tr.ts` has the same keys, held to them by `MacWords`. */
export const en = {
  title: 'appdyno for Mac: every simulator and phone in one window',
  crumb: 'Mac app',
  description:
    'Every simulator, emulator and phone live in one window, its performance and network beside it, while an AI agent drives it. By Homebrew or a .dmg.',
  heading: 'Every simulator and phone in one Mac window',
  sub: 'Touch a device yourself while an agent drives it. See what your app costs as it runs, and every request it makes.',
  get: 'Get it',
  brew: 'Or by Homebrew:',
  dmg: 'Open it and drag the app to Applications.',
  download: 'Download for Mac',
  needs: 'Apple silicon, macOS 13.5 or newer. Node comes with it.',
  clients:
    'For an AI app to drive your devices too, open AI Clients in the sidebar, add the one you use and restart it.',
  hub: 'The hub in its dark look: an iPhone 17 Pro simulator live in the shop example’s list while an AI client scrolls it, AI client driving in its toolbar, and the Performance pane reading the picture at 59 frames a second, CPU at 37 % and memory at 56 MB.',
  hubSource: 'Taken on a live simulator, with appdyno 1.6.0, on 2026-12-19.',
  tour: {
    title: 'What is in the window',
    ask: 'Pick a part to look at it closely',
    whole: [
      'The whole window',
      'Devices on the left, the one you chose in the middle, what it is doing on the right.',
    ],
    parts: [
      [
        'Every device on this Mac',
        'Simulators, emulators and phones, with what each is doing. Start or make one here.',
      ],
      [
        'Who is driving',
        'The toolbar shows when an AI client is at work. Neither of you waits for the other.',
      ],
      ['The device itself', 'Click, type and scroll in it as you would on the phone.'],
      [
        'What the app is doing',
        'Frame rate, CPU and memory as they happen. The network, the logs and the app’s data are a tab away.',
      ],
    ],
  },
  network: {
    title: 'Read every request',
    text: 'Its headers, its body, and where its time went. Compare two, copy one as cURL, or change it and send it again.',
    shot: 'The Network window: four requests to example.test hosts, one chosen, its JSON body shown and its Actions menu open: Copy Address, Copy as cURL, Show Only This Host, Repeat, Edit and Repeat, Mock This Answer, Pause Requests Like This and more.',
  },
  rules: {
    title: 'Decide what the server answers',
    text: 'Answer with a 500, drop the connection, slow it to 3G, or hold a request and edit it by hand. An agent sets the same rules, and you see them here.',
    shot: 'The Network window’s Rules: a POST to pay.example.test answered 503 by a rule an agent made, open in its editor, and a rule that takes a feed request offline, turned off.',
  },
  selfTest: 'Example requests to example.test hosts, in the app’s own test: no real traffic.',
  docs: 'Everything the window does',
  end: {
    title: 'Put a shelf of phones on your Mac.',
    sub: 'Free and open source. It looks for updates by itself.',
  },
};

export type MacWords = typeof en;
