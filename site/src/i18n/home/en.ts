/** The home page's words in English. `tr.ts` has the same keys, held to them by `HomeWords`. */
export const en = {
  hero: {
    title: 'Give your AI agent a phone.',
    sub: 'In the example shop it buys three bags of coffee, finds the crash in discount(forQuantity:), and once that is fixed proves that the order goes through: $41.33.',
    where:
      'It drives real iOS and Android apps on simulators, emulators and real phones, from your Mac. Open source.',
    broke: {
      what: 'Three bags in the cart, then Place order. Its cause:',
      proof: 'discount(forQuantity:)',
    },
    fixed: { what: 'After the fix, the same taps as a test:', proof: 'Order placed: $41.33' },
    route: 'For your AI client, in a terminal:',
    mac: 'Download for Mac',
    macNeeds: 'Apple silicon, macOS 13.5 or newer',
    demo: 'Watch the run',
    pause: 'Pause the run',
    play: 'Play the run',
    shot: 'A real run: an MCP client taps through the checkout of the shop example on an iPhone simulator in the appdyno hub, three bags of coffee beans into the cart and on to Place order, which takes the app down. A strip under it, drawn from the calls, lists each with its time, and the last answer: APP_NOT_RUNNING, Fatal error: Index out of range.',
    caption:
      'A real run, not a mock-up: an MCP client drives the shop example on an iPhone 17 Pro simulator (iOS 27.2) in the hub. Each call’s time is the one the run measured.',
    recorded: 'Recorded with appdyno 1.6.0.',
  },
  loop: {
    title: 'From one prompt to a test that keeps the bug out.',
    sub: 'The shop example’s checkout bug, as an agent meets it. Every line is from the real run or the example’s own files.',
    play: 'Play it in the playground',
    example: 'Read the shop example',
    steps: [
      { name: 'Open', what: 'You ask; the agent opens the app on the simulator.' },
      { name: 'Act', what: 'Three bags into the cart. Each tap answers with the settled screen.' },
      { name: 'Break', what: 'Place order takes the app down, and the same answer says so.' },
      { name: 'Evidence', what: 'The app’s last log lines come with the answer.' },
      { name: 'Cause', what: 'The crash report names the function.' },
      { name: 'Flow', what: 'The same taps, saved as a file you commit.' },
      { name: 'Replay', what: 'It runs again with no model, here or in CI.' },
      { name: 'Verdict', what: 'Fails until the fix, then passes.' },
    ],
    prompt: 'Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.',
    cause: 'discount(forQuantity:), called from total(of:)',
    fix: 'The fix: discounts[min(quantity, discounts.count - 1)]',
    placed: 'Order placed: $41.33',
    times:
      'Call times as the strip under the README’s recording shows them: appdyno 1.6.0, an iPhone 17 Pro simulator on iOS 27.2, 2026-12-18. Timed in that run, not on this page.',
  },
  outcomes: {
    title: 'Debug, test, measure, automate.',
    sub: 'One server and its {tools} tools: the same calls from an agent, the command line and the library.',
    debug: {
      name: 'Debug',
      title: 'See why it broke, in the answer that broke it.',
      text: 'A tap that takes the app down answers with the crash and its last log lines. The rest of the evidence is one call away.',
      points: [
        ['read_logs', 'the app’s log and its crash reports, by source'],
        [
          'capture_network',
          'requests on a simulator, Android and an iPhone: mocked, held, sent again or made to fail',
        ],
        [
          'read_screen views',
          'the view tree, headed by SwiftUI, UIKit, Compose, Flutter, React Native or a web view',
        ],
        ['inspect_app', 'a web view’s elements and computed style, a React Native app’s dev menu'],
      ],
      link: 'Evidence',
    },
    test: {
      name: 'Test',
      title: 'What the agent did once is a test you keep.',
      text: 'A flow is a plain file of steps. It replays with no model, on another device or on several at once, and fails where the app does.',
      notes: [
        ['stop, launch', 'a clean start, every run'],
        ['tap text=', 'the taps the agent made, by what the screen says'],
        ['assert', 'what passing means: the order placed, at its price'],
        ['audit', 'a screen judged by WCAG 2.2; a baseline fails CI only on a new finding'],
      ],
      exports:
        'Each run leaves a verdict, a page to read, JUnit, a pull request’s summary and, on a failure, the screen, the view tree and the log.',
      link: 'Flows',
      a11y: 'Accessibility baseline',
    },
    measure: {
      name: 'Measure',
      title: 'Numbers from the platform’s own tools, kept with their raw output.',
      text: 'Launch, frames, memory, CPU, network bytes and energy. A baseline is kept in the repository, and a gate says one of three things.',
      gate: [
        ['PASS', 'exit 0', 'no slower than its baseline, within its budget'],
        ['REGRESSION', 'exit 1', 'slower than its baseline, or over its budget'],
        ['INCONCLUSIVE', 'exit 3', 'could not decide, and says what would'],
      ],
      table: 'Open-source apps, each as its repository builds it',
      link: 'Measuring performance',
      more: 'Every figure and how it was measured',
    },
    automate: {
      name: 'Automate',
      title: 'The same flows in CI, on a pool of devices.',
      text: 'appdyno test runs a folder of flows in lanes, retries what is flaky, and writes what a pipeline reads.',
      outputs: [
        ['verdict.txt', 'the verdict and its counts on the first line'],
        ['index.html', 'one page for the run, failures first'],
        ['junit.xml', 'a suite per device, a case per file'],
        ['pr.md', 'the summary for a pull request'],
      ],
      link: 'CI and releases',
    },
  },
  devices: {
    title: 'On the devices you already have.',
    sub: 'What each one needs, and a guide that gets it ready.',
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
    limits: 'Limits, said plainly',
    limitItems: [
      'An iPhone’s live picture is experimental and rests on undocumented Apple services.',
      'A real iPhone takes no push until APNs is set up, and no push has yet gone through Apple’s or Google’s own servers in testing.',
      'iOS devices, the live window and the Mac app need a Mac.',
    ],
  },
  mac: {
    title: 'A Mac app for the person in the room.',
    sub: 'Every device on this Mac in one window you can touch while the agent drives it.',
    points: [
      ['Every device, live', 'Simulators, emulators and phones, driven by mouse and keyboard.'],
      ['Performance as it happens', 'Frames, CPU and memory, read live.'],
      ['The app’s network', 'Each request with its headers and body; mock, hold or slow it.'],
      ['Your AI clients', 'It adds appdyno to each MCP client on this Mac.'],
    ],
    more: 'See the Mac app',
    shot: 'The hub in its dark look: an iPhone 17 Pro simulator live in the shop example’s list while an AI client scrolls it, AI client driving in its toolbar, and the Performance pane reading the picture at 59 frames a second, CPU at 37 % and memory at 56 MB',
  },
  trust: {
    title: 'Measured, local, open.',
    measured: {
      name: 'Measured',
      text: 'Every figure says what it was run on, and when.',
      link: 'All the benchmarks',
    },
    local: {
      name: 'Local',
      items: [
        'Runs on your Mac: no cloud, no telemetry, no network listener by default.',
        'You decide which devices, apps and links it may touch.',
        'A person approves anything that loses data. No tool erases a device.',
      ],
      link: 'Security policy',
    },
    open: {
      name: 'Open',
      text: 'MIT licensed. Every release lists each change.',
      link: 'Changelog',
    },
  },
  close: {
    title: 'One command to a first real answer.',
    sub: 'Restart your client, start a simulator or plug in a phone, and ask.',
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
        q: 'Which AI clients can use it?',
        a: 'Any MCP client that starts a local server. {tested} were each connected and tested; {untried} and others should work and were not tried. npx -y appdyno install finds the clients on your Mac and adds appdyno to the ones you pick.',
      },
      {
        q: 'What do I need to run it?',
        a: 'A Mac, or Linux for Android alone, and Node 22 or newer. The Mac app carries its own Node, and runs on Apple silicon with macOS 13.5 or newer. iOS takes Xcode, and Android takes adb.',
      },
      {
        q: 'Does a replayed test need the model?',
        a: 'No. A flow is a file of steps: appdyno test runs it with no model, on any device, and in CI.',
      },
      {
        q: 'Does it check accessibility?',
        a: 'Yes. It judges a screen by WCAG 2.2, says how sure each finding is and what was measured, and names the API to change. A baseline kept in the repository fails CI only on a new finding. No answer claims conformance.',
      },
      {
        q: 'Is it free, and where does my data go?',
        a: 'appdyno is free and open source under the MIT license. It runs on your Mac, with no cloud and no telemetry.',
      },
      {
        q: 'Can an agent erase my phone?',
        a: 'No. No tool erases or resets a device, and a person approves anything that loses data before it is done.',
      },
    ],
  },
};

export type HomeWords = typeof en;
