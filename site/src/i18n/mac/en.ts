/** The Mac app page's words in English. `tr.ts` has the same keys, held to them by `MacWords`. */
export const en = {
  title: 'appdyno for Mac: every simulator and phone in one window',
  crumb: 'Mac app',
  description:
    'Every simulator, emulator and phone live in one window, its performance and network beside it, while an AI agent drives it. By Homebrew or a .dmg.',
  heading: 'Every simulator and phone in one Mac window',
  sub: 'Touch a device yourself while an agent drives it. A timeline under it keeps what happened: every tap, request and log line, with the app’s CPU and memory.',
  get: 'Get it',
  brew: 'Or by Homebrew:',
  dmg: 'Open it and drag the app to Applications.',
  download: 'Download for Mac',
  needs: 'Apple silicon, macOS 13.5 or newer. Node comes with it.',
  clients:
    'For an AI app to drive your devices too, open AI Clients in the sidebar, add the one you use and restart it.',
  // the drawn window the page opens with
  line: {
    name: 'A device with its timeline and its events, drawn',
    past: 'Past screen: {time}',
    open: 'Show Timeline',
    events: 'Events',
    chips: ['All', 'Problems'],
    lanes: ['Steps', 'Network', 'Logs', 'CPU', 'Memory'],
    none: 'no answer',
    source:
      'A drawing with sample data: the requests are those of the sample capture in our repository, the rest is made up.',
  },
  moment: {
    title: 'Click a moment, and the screen goes back to it.',
    rows: [
      [
        'Click',
        'See the screen as it was',
        'The device shows its past screen. A touch or a key brings it back to live.',
      ],
      [
        '⇧⌘Y',
        'Open the line into lanes',
        'What you and the agent did, the network, the logs, CPU and memory, one under the other. It stays as tall as you leave it, and folds away when you need the room.',
      ],
      ['← →', 'Go from event to event', 'Hold Shift to go from problem to problem.'],
    ],
    kept: 'Past screens stay in memory. They are never written to disk, no agent gets them, and they go when you close the window.',
  },
  hub: 'The hub in its dark look: the shop example’s checkout on an iPhone 17 Pro simulator, as its screen was when an AI client tapped Place order. A strip under it names the client and that step, and the timeline has the client’s steps, the crash, CPU and memory one under the other. Events, on the right, begins with Shop crashed, Fatal error: Index out of range.',
  hubSource: 'Taken on a live simulator, with appdyno 1.8.0, on 2027-01-01.',
  tour: {
    title: 'What is in the window',
    ask: 'Pick a part to look at it closely',
    whole: [
      'The whole window',
      'Devices on the left, the one you chose over its timeline in the middle, what happened on the right.',
    ],
    parts: [
      [
        'Every device on this Mac',
        'Simulators, emulators and phones, with what each is doing. Start or make one here.',
      ],
      [
        'The device itself',
        'Click, type and scroll in it as you would on the phone. Here it shows its screen as it was at the tap.',
      ],
      [
        'Who is driving',
        'The agent by its name, and its last step. Take Over has it wait while you use the device.',
      ],
      [
        'The timeline',
        'Steps, network, logs, CPU and memory, one under the other. Click a mark and the screen goes back to it.',
      ],
      [
        'What happened, in order',
        'Each step, request and crash by its name, the newest on top. The network, the logs and the app’s data are a tab away.',
      ],
    ],
  },
  traffic: {
    title: 'Read the traffic, then change it.',
    ask: 'Pick what to see in the Network window',
    also: [
      [
        'Conditions',
        'By address, host, path, method, status, type, time, size, a header, the body or a JSON value. All of them or any, kept under a name.',
      ],
      [
        'The busy seconds',
        'A line over the list shows how many went out when, problems in red. Draw a range on it and the list follows.',
      ],
      ['Columns of your own', 'A header or a JSON value, beside every request.'],
      [
        'A colour and a note',
        'For the request you will come back to. A HAR you save keeps them both.',
      ],
      ['New Request from a cURL', 'Paste the command, change it and send it.'],
      ['Copy as code', 'cURL, fetch, URLSession, Kotlin or Python.'],
      [
        'Bodies you can read',
        'JSON as a tree, XML and HTML laid out, anything else as bytes. Find a value by its JSON path.',
      ],
      [
        'Cookies and tokens',
        'Each cookie by its name. Let values show, and a token is read by its parts too.',
      ],
      ['Send it several times', 'How the answers differed, and how long each one took.'],
      ['An OpenAPI file', 'Written from the endpoints you pick.'],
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
