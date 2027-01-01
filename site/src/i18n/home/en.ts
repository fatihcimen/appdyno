/** The home page's words in English. `tr.ts` has the same keys, held to them by `HomeWords`. */
export const en = {
  hero: {
    title: 'Go back to the tap that broke it.',
    sub: 'Run your iOS or Android app on a simulator or a real phone. Every tap, request and log line lands on one timeline, yours and your AI agent’s alike.',
    route: 'Using {names}? Paste this in a terminal:',
    mac: 'Download the Mac app',
    needs: 'It asks which of your AI apps to connect. A Mac with Node 22 or newer.',
    macNeeds: 'Free and open source. Apple silicon, macOS 13.5 or newer.',
  },
  // the run at the top of the page: a phone, the clock under it and the slip that lists its steps
  clock: {
    name: 'A run of the example shop, on one timeline',
    phone: 'The example shop’s phone',
    back: 'Back',
    open: 'Open Shop again',
    play: 'Play',
    pause: 'Pause',
    prev: 'Previous step',
    next: 'Next step',
    crash: 'Go to the crash',
    take: 'Take the phone',
    live: 'Live: the phone is yours',
    moment: 'The moment shown',
    who: { agent: 'Agent', you: 'You' },
    requests: 'Network',
    log: 'Log',
    read: 'Read the screen',
    tapped: 'Tap {name}',
    died: 'The app died',
    request: 'Request',
    noRequest: 'None went out',
    quiet: 'Nothing new',
    slips: {
      past: ['Drag the line.', 'The phone, the request and the log go back with it.'],
      start: [
        'Go on, break it.',
        'Put three bags of coffee beans in the cart and place the order.',
      ],
      cart: ['{count} in the cart.', 'Three of the same thing is where it gets interesting.'],
      ready: ['That makes three.', 'Now open the cart, check out and place the order.'],
      placed: ['{price}. That one works.', 'Now try three bags of the same thing.'],
      dead: ['You broke it!', 'Drag the line back and see what you did just before.'],
      mended: [
        'Fixed. Try it again.',
        'The same three bags of coffee beans, all the way to the order.',
      ],
      fixed: ['{price}, and still standing.', 'The same three bags, with the fix in.'],
    },
    source:
      'The agent’s calls, their times and the crash are from a recorded run: appdyno 1.8.0, an iPhone 17 Pro simulator, iOS 27.2, 2027-01-01. The waits between the calls are left out. The requests are drawn in: the example shop has no server.',
  },
  // the two who use the device: the person in the Mac app, and the agent by a sentence
  both: {
    title: 'You have a hand on it. So does your agent.',
    you: [
      'By hand, in the Mac app',
      'Every simulator, emulator and phone in one window. Click, type and scroll in it, and go back along its timeline to see the screen as it was.',
    ],
    agent: [
      'By a sentence, in your AI app',
      'No script to write. The agent reads the screen, works out the taps, and each answer brings the screen it led to.',
    ],
    prompt: 'Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.',
    asked: 'You asked',
    did: 'It did',
    sum: '{calls} calls to the crash',
    found: 'It found',
    cause: 'discount(forQuantity:), called from total(of:)',
    after:
      'The crash comes back with the tap that caused it, and the report names the function. That is enough for the agent to open your code and fix it.',
    more: 'Tour the Mac app',
    shot: 'The hub in its dark look: the shop example’s checkout on an iPhone 17 Pro simulator, as its screen was when an AI client tapped Place order. A strip under it names the client and that step, and the timeline has the client’s steps, the crash, CPU and memory one under the other. Events, on the right, begins with Shop crashed, Fatal error: Index out of range',
  },
  network: {
    title: 'What did the app ask, and what came back?',
    sub: 'The Network window lists every request, with the tap just before it. Keep the ones that matter, open one, change it and send it again.',
    show: 'Show',
    filters: ['Everything', 'Problems', 'Slower than 500 ms', 'Checkout'],
    left: 'When each request went out',
    columns: ['Request', 'Status', 'Time'],
    unanswered: 'none',
    worked: 'Against the checkout that worked',
    nothing: 'nothing',
    copy: 'Copy as',
    example:
      'This is the sample capture in our repository: a checkout that fails twice, then works. The guide lists and compares it with one command, no device needed.',
    more: 'Finding a network fault',
    also: [
      [
        'Stand in for the server',
        'Answer with a 500, an empty list or a slow reply, by a rule of your own.',
      ],
      [
        'Conditions you keep',
        'By host, status, time, size, a header or a value in the JSON. Save the set under a name.',
      ],
      ['Columns of your own', 'Put a header or a JSON value beside every request.'],
      ['A colour and a note', 'Mark a request. Both go with it into the HAR you save.'],
      ['Start from a cURL', 'Paste one, and it opens as a request to change and send.'],
      ['Send it several times', 'See how the answers differed and how long each one took.'],
      ['Bodies you can read', 'JSON as a tree, XML and HTML laid out, the rest as bytes.'],
      [
        'An OpenAPI file',
        'Pick endpoints and write down the types of what they really answer, never the values.',
      ],
    ],
    hidden: 'Tokens and passwords are hidden from the agent, even while you look at them.',
  },
  keep: {
    title: 'What the agent did once is a test you keep.',
    sub: 'The same taps, saved as a text file in your repository. It runs again with no AI, on your Mac or in CI, and fails until the bug is gone.',
    switch: 'Put the fix in',
    fix: 'The fix: discounts[min(quantity, discounts.count - 1)]',
    placed: 'Order placed: $41.33',
    before: 'The app still dies at Place order. That is the test doing its job.',
    after: 'Three bags, $41.33. If the bug ever comes back, this is what tells you.',
    again: 'Buy three bags again, with the fix in',
    more: 'How flows work',
  },
  asks: {
    title: 'What would you ask it?',
    sub: 'These all work today. Copy one and try it on your own app.',
    items: [
      {
        ask: 'Why did it crash?',
        answer:
          'You get the crash, the log lines around it and the name of the function it died in.',
        tools: ['read_logs', 'read_screen'],
        link: ['Collecting evidence', '/docs/guides/evidence/'],
      },
      {
        ask: 'Checkout failed. What did the server say?',
        answer:
          'It records the app’s requests, shows what changed since the last try, and can stand in for the server: a 500, a slow reply, an empty list.',
        tools: ['capture_network'],
        link: ['Collecting evidence', '/docs/guides/evidence/'],
      },
      {
        ask: 'Why is this total wrong?',
        answer:
          'On an iOS simulator, or on an iPhone with a development build, it stops the app at your line of code, reads the variables there and lets it go on. Android has no breakpoints yet, only what each thread is doing.',
        tools: ['debug_app'],
        link: ['The debugger', '/docs/reference/debugger/'],
      },
      {
        ask: 'Did launch get slower?',
        answer:
          'It measures launch, scrolling, memory and energy with Apple’s and Google’s own tools, then compares them with a baseline you keep. Too few samples to judge? Then the answer is inconclusive, never a guess.',
        tools: ['measure_performance', 'compare_performance'],
        link: ['Measuring performance', '/docs/guides/performance/'],
      },
      {
        ask: 'Could someone using VoiceOver buy this?',
        answer:
          'It checks the screen against WCAG 2.2, points at the element, and names the API to change.',
        tools: ['check_screen'],
        link: ['Accessibility baseline', '/docs/guides/accessibility-baseline/'],
      },
      {
        ask: 'Run checkout on every device I have.',
        answer:
          'Saved tests run side by side with no AI. You get one page with the failures first, plus JUnit and a summary for the pull request.',
        tools: ['appdyno test'],
        link: ['CI and releases', '/docs/reference/ci/'],
      },
    ],
    all: 'See all {tools} tools',
  },
  devices: {
    title: 'It runs on the devices you already have.',
    sub: 'Each name leads to the guide that gets it ready.',
    read: 'Reading the screen',
    tap: 'A tap',
    kinds: [
      ['iOS simulator', 'Xcode. No account and no signing.', '/docs/guides/ios-simulator/'],
      [
        'iPhone',
        'Xcode and Developer Mode. To measure, and on iOS 26 and earlier, a development signing identity.',
        '/docs/guides/iphone/',
      ],
      [
        'Android emulator',
        'adb, from Android Studio or Google’s platform tools.',
        '/docs/guides/android-emulator/',
      ],
      ['Android phone', 'adb and USB debugging. Wi-Fi once paired.', '/docs/guides/android-phone/'],
    ],
    versions: 'iOS 17 or newer, Android 8.0 (API 26) or newer.',
    linux: 'On Linux, the server, the command line and the library drive Android.',
    cloud: {
      title: 'A phone you do not have?',
      text: 'With your own account, flows and the agent also run on the real phones of BrowserStack and TestMu.',
      more: 'Phones in the cloud',
      guide: '/docs/guides/cloud-phones/',
    },
    benchmarks: 'All the benchmarks',
    limits: 'What it cannot do yet',
    limitItems: [
      'An iPhone’s live picture is experimental and rests on undocumented Apple services.',
      'A real iPhone takes no push until APNs is set up, and no push has yet gone through Apple’s or Google’s own servers in testing.',
      'iOS devices, the live window and the Mac app need a Mac.',
    ],
  },
  trust: {
    title: 'appdyno sends nothing of yours anywhere by itself.',
    items: [
      'No cloud of its own, no account and no telemetry. What the agent reads goes to the AI app you use, as anything you show it does.',
      'Only if you set it up with BrowserStack or TestMu and name one of their phones does your build go to that company.',
      'You decide which devices, apps and links it may touch.',
      'It does what you ask without stopping to ask you. It leaves erasing, restarting and calling on a real phone to you.',
    ],
    security: 'Security policy',
    news: 'What is new',
    changelog: 'Changelog',
  },
  close: {
    title: 'Your turn.',
    sub: 'Paste this, restart your AI app, start a simulator or plug in a phone, and ask:',
    ask: 'Open my app, go through checkout, and tell me what breaks.',
  },
  faq: {
    title: 'Questions',
    items: [
      {
        q: 'What is appdyno?',
        a: 'An open-source MCP server, command line, TypeScript library and Mac app that lets an AI agent drive, test and measure iOS and Android apps on simulators, emulators and real phones.',
      },
      {
        q: 'What is MCP, and which AI apps can use appdyno?',
        a: 'MCP is the open standard AI apps use to reach tools on your computer. Any app that can start a local MCP server can use appdyno. {tested} were each connected and tested; {untried} and others should work and were not tried. npx -y appdyno install finds the ones on your Mac and adds appdyno to those you pick.',
      },
      {
        q: 'What do I need to run it?',
        a: 'A Mac, or Linux for Android alone, and Node 22 or newer. The Mac app has Node in it, and runs on Apple silicon with macOS 13.5 or newer. iOS takes Xcode, and Android takes adb.',
      },
      {
        q: 'Do I have to change my app?',
        a: 'No. appdyno drives the app as it is installed, by what is on the screen. A few things, such as reading an Android app’s requests from inside it, take a debuggable build.',
      },
      {
        q: 'Does a saved test need the AI?',
        a: 'No. A flow is a file of steps: appdyno test runs it with no model, on any device, and in CI.',
      },
      {
        q: 'We already have tests in another tool’s YAML. Do we start again?',
        a: 'No. appdyno run-flow import reads a folder of them and writes a flow for each test; the docs name the format it takes. A command with no step here becomes a line at which the run fails and says what to write there, so nothing is dropped in silence.',
      },
      {
        q: 'Does it check accessibility?',
        a: 'Yes. It judges a screen by WCAG 2.2, says how sure each finding is and what was measured, and names the API to change. A baseline kept in the repository fails CI only on a new finding. No answer claims conformance.',
      },
      {
        q: 'Is it free, and where does my data go?',
        a: 'appdyno is free and open source under the MIT license. It runs on your Mac and sends nothing of yours anywhere by itself. What the agent reads, such as the text on the screen or a log, goes to the AI app you use, as anything you show it does. If you choose to run on a phone of BrowserStack or TestMu, your build goes to that company.',
      },
      {
        q: 'Can an agent erase my phone?',
        a: 'No tool erases or resets a device, and on a real phone a touch on the phone’s own erase button is refused, unless you allow it when you start the server. On an iPhone in a language other than English or Turkish, appdyno may not know that button. An agent can clear an app’s data or uninstall an app without asking you, and the answer says so.',
      },
    ],
  },
};

export type HomeWords = typeof en;
