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
  hub: 'The hub in its dark look: an iPhone 17 Pro simulator live in the shop example’s list while an AI client scrolls it, AI client driving in its toolbar, and the Performance pane reading the picture at 42 frames a second, CPU at 57 % and memory at 61 MB.',
  hubSource: 'Taken on a live simulator, with appdyno 1.7.0, on 2026-12-27.',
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
    title: 'See which tap made each request',
    text: 'Each request stands under what was done just before it, by you or by an agent. What comes at regular intervals stands apart. Search the headers and the bodies while it records.',
    shot: 'The Network window grouped by action: two feed requests under Tapped Show more recommendations by Test Client, a video whose connection was lost under At Regular Intervals, and a picture that found no internet under On Its Own, each with its start, duration and size, and the hosts called in the sidebar.',
  },
  changes: {
    title: 'See what changed since the last try',
    text: 'Two requests side by side, value by value: the query, the headers and the body. A date or a request’s own ID always differs, so it does not count. Then edit one and send it again.',
    shot: 'Two feed requests chosen in the Network window, with Changes open beside them: page went from 2 to 3 in the query and in the response body, and a hidden value differs.',
  },
  rules: {
    title: 'Decide what the server answers',
    text: 'Answer with a 500, drop the connection, slow it to 3G, or hold a request and edit it by hand. An agent sets the same rules, and you see them here.',
    shot: 'The form of a rule an agent made, beside the list of requests: a POST to pay.example.test/v1/pay is answered 503 Service Unavailable, every time.',
  },
  selfTest: 'Example requests to example.test hosts, in the app’s own test: no real traffic.',
  docs: 'Everything the window does',
  end: {
    title: 'Put a shelf of phones on your Mac.',
    sub: 'Free and open source. It looks for updates by itself.',
  },
};

export type MacWords = typeof en;
