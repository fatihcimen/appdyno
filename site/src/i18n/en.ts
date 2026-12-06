/** Every word of the site in English. `tr.ts` has the same keys, held to them by `Words`. */
export const en = {
  meta: {
    title: 'appdyno: MCP server for iOS simulators, Android emulators and phones',
    description:
      'An open-source MCP server, command line and Mac app that lets an AI agent drive, test and measure your app on iOS simulators, Android emulators and real phones.',
    locale: 'en_US',
    other: 'Türkçe',
  },
  // a share's image for each part of the site: the lines on it, and what it shows
  share: {
    landing: {
      kind: '',
      lines: ['Let an AI agent drive, test and', 'measure your iOS and Android app.'],
      alt: 'The appdyno dragon and name beside the hub: an iPhone simulator live in Settings, with the Performance pane reading frames, CPU and memory',
    },
    guides: {
      kind: 'Guides',
      lines: ['Connect a client, drive a device,', 'replay flows and gate in CI.'],
      alt: 'The appdyno dragon and name over the word Guides, beside the hub: an iPhone simulator live in Settings, with the Performance pane reading frames, CPU and memory',
    },
    reference: {
      kind: 'Reference',
      lines: ['Every tool, command and call,', 'and what each device can do.'],
      alt: 'The appdyno dragon and name over the word Reference, beside the hub: an iPhone simulator live in Settings, with the Performance pane reading frames, CPU and memory',
    },
  },
  nav: {
    label: 'Site',
    skip: 'Skip to content',
    agent: 'What it does',
    console: 'Try it',
    mac: 'Mac app',
    docs: 'Docs',
    github: 'GitHub',
  },
  hero: {
    kicker: 'Open-source MCP server, command line and Mac app',
    title: 'Let an AI agent drive, test and measure your iOS and Android app.',
    sub: 'Reproduce a mobile bug, find its cause with measurements, and turn the same flow into a test that runs again. On simulators, emulators and real phones, from your Mac.',
    copy: 'Copy',
    copied: 'Copied',
    needs:
      'On a Mac with Node 22 or newer. It adds appdyno to the MCP clients on this Mac, asking which.',
    start: 'Get started',
    clients:
      'Works with any MCP client that starts a local server. Tested with Claude Code, Gemini CLI and opencode.',
    shot: 'A real run: a terminal of MCP tool calls goes through the checkout of the shop example on an iPhone simulator in the appdyno hub, three bags of coffee beans into the cart and on to Place order, which takes the app down, and the answer says it died, with its last log line: Fatal error: Index out of range',
  },
  mascot: {
    picture: 'A small navy dragon with a cyan belly and magenta wings',
    tap: 'The dragon. Press it for a small puff of fire.',
    rest: 'Rest the dragon',
    wake: 'Wake the dragon',
  },
  console: {
    title: 'Ask. Watch it drive.',
    sub: 'Pick a job. The agent makes the same calls on your simulator, emulator or phone.',
    jobs: 'Jobs to try',
    phone: 'An example coffee shop app on an iPhone simulator',
    client: 'agent → appdyno',
    ready: 'ready',
    running: 'running',
    done: 'done',
    idle: 'Pick a job above. The calls and answers show here.',
    you: 'you',
    tools: 'See all 28 tools',
    example: 'An example session: its numbers are examples.',
    app: {
      name: 'Beans',
      cart: 'Cart',
      add: 'Add',
      place: 'Place order',
      products: ['Ethiopia Guji', 'Colombia Huila', 'Kenya Nyeri'],
      prices: ['250 g · €14', '250 g · €12', '250 g · €15'],
      pushBody: 'Your order shipped. It arrives Thursday.',
      stopped: 'Beans stopped',
      stoppedAt: 'The app ended at Place order.',
    },
    checkout: {
      chip: 'Test the checkout',
      ask: 'test the checkout with three bags',
      tapped: 'tapped "Add"',
      ended: 'the app ended at this tap',
      crashed: 'Beans crashed at 09:41:07:',
    },
    push: {
      chip: 'Send a push',
      ask: 'send a shipping push',
      sent: 'sent by simctl push · the banner shows on the screen',
    },
    link: {
      chip: 'Open a deep link',
      ask: 'open the Kenya product page by its link',
      opened: 'opened in dev.beans',
      header: 'header',
    },
    perf: {
      chip: 'Measure the launch',
      ask: 'how fast does it start cold?',
      launch: 'cold launch, 5 runs: p50',
      scroll: '59 fps p50, 2 slow frames of 300 · memory 182 MB, no growth',
    },
    views: {
      chip: 'What draws this screen?',
      ask: 'what draws this screen?',
      framework: 'framework:',
    },
    flow: {
      chip: 'Replay it as a test',
      ask: 'save the checkout as a flow and run it again',
      saved: 'saved 4 steps as flows/checkout.flow',
      replayed: '4 steps, no model · fails at Place order, as before',
    },
  },
  agent: {
    title: 'What an agent can do',
    sub: 'Every action answers with the screen once it has settled, so the agent sees what it did in the same call.',
    items: {
      act: {
        name: 'See and act',
        text: 'Reads the screen as elements and acts on one by text, id or ref: tap, type, swipe, scroll to it, long press, drag, pinch. Up to 30 steps in one call.',
        tools: ['read_screen', 'tap_screen', 'type_text', 'swipe_screen', 'run_steps'],
      },
      inside: {
        name: 'Inside the app',
        text: 'The view tree on a simulator and on Android, headed by the framework that draws it: SwiftUI, UIKit, Compose, Flutter, React Native or a web view. A web view’s pages and elements, and an app’s files, preferences and databases.',
        tools: ['read_screen', 'inspect_app', 'transfer_files'],
      },
      push: {
        name: 'Push and links',
        text: 'Sends a push of each type the device takes, and opens a deep link, a universal link or an App Link.',
        tools: ['send_push', 'open_link'],
      },
      conditions: {
        name: 'Device conditions',
        text: 'Dark mode, text size, language, a slow network, airplane mode and biometrics, each put back when the session ends. A location or a GPX route, too.',
        tools: ['set_device'],
      },
      perf: {
        name: 'Performance',
        text: 'Launch time, frames, memory, CPU, network bytes and energy, read from the platform’s own tools. A gate fails a change that made the app slower.',
        tools: ['measure_performance', 'compare_performance'],
      },
      network: {
        name: 'Network',
        text: 'An app’s HTTP traffic on a simulator, Android and an iPhone, with requests mocked, held, sent again or made to fail.',
        tools: ['capture_network'],
      },
      a11y: {
        name: 'Accessibility',
        text: 'A screen judged by WCAG 2.2. Each finding names the criterion it fails, how sure it is and what was measured, and no answer claims conformance.',
        tools: ['check_screen'],
      },
      evidence: {
        name: 'Evidence',
        text: 'A video, a report of each step, the app’s logs and crashes, and a visual diff against a saved image.',
        tools: ['record_session', 'read_logs', 'check_screen'],
      },
      flows: {
        name: 'Flows',
        text: 'What an agent did once runs again with no model, on another device, on several at once, and in CI.',
        tools: ['run_flow'],
      },
    },
    cli: 'The command line',
    library: 'The TypeScript library',
  },
  devices: {
    title: 'On iOS simulators, Android emulators and real phones',
    sub: 'What each one needs, with a guide that gets it ready:',
    items: {
      simulator: { name: 'iOS simulator', needs: 'Xcode. No account and no signing.' },
      iphone: {
        name: 'iPhone',
        needs:
          'Xcode and Developer Mode. To measure, and on iOS 26 and earlier, a development signing identity with a profile for it.',
      },
      emulator: {
        name: 'Android emulator',
        needs: 'adb, from Android Studio or Google’s platform tools.',
      },
      phone: { name: 'Android phone', needs: 'adb, and USB debugging. Wi-Fi once paired.' },
    },
    versions: 'iOS 17 or newer, and Android 8.0 or newer.',
    stepsTitle: 'Start in three steps',
    steps: [
      'On a Mac with Node 22 or newer, run <code>npx -y appdyno install</code> and restart your MCP client.',
      'Start a simulator or an emulator, or connect a phone.',
      'Ask your agent: “Open my app, go through checkout, and tell me what breaks.”',
    ],
  },
  cases: {
    title: 'Three bugs, from report to regression test',
    problem: 'Problem',
    evidence: 'Evidence',
    test: 'Regression test',
    note: 'The numbers are an example.',
    items: [
      {
        name: 'A list that got slow',
        problem: 'Frames drop as the product list scrolls.',
        evidence: '<code>measure_performance scroll</code>: 41 fps before the fix, 59 after.',
        test: 'A flow with a <code>compare_performance</code> gate.',
      },
      {
        name: 'A checkout crash',
        problem: 'The app dies at Place order.',
        evidence: 'Its last log line, and the stack from <code>read_logs</code>.',
        test: 'A flow that fails in CI until the fix.',
      },
      {
        name: 'A value lost in a web view',
        problem: 'A value is lost between a native screen and a web view.',
        evidence: '<code>inspect_app</code> reads the page inside the web view.',
        test: 'A flow up to the switch, then <code>inspect_app</code> reads the value.',
      },
    ],
  },
  mac: {
    title: 'A Mac app, for the person in the room',
    sub: 'Watch what the agent does, and use the same device while it drives.',
    points: [
      {
        name: 'Every device in one window',
        text: '<code>appdyno hub</code> shows each one live, driven by mouse and keyboard.',
      },
      {
        name: 'Performance as it happens',
        text: 'Frames, CPU and memory, read live.',
      },
      {
        name: 'Your AI clients',
        text: 'It adds appdyno to each MCP client on this Mac.',
      },
      {
        name: 'The app’s network',
        text: 'Each request with its headers and body. Mock an answer, hold a request or slow the network.',
      },
      {
        name: 'Accessibility by WCAG',
        text: 'Each finding marked on the screen, with the criterion it fails and what was measured.',
      },
    ],
    download: 'Download the Mac app',
    after:
      'Apple silicon, macOS 13.5 or newer: the .dmg file of the release. The app updates itself once you say so.',
    shot: 'The hub in its dark look: an iPhone simulator live in Settings while an AI client scrolls it, and the Performance pane reading the picture at 84 frames a second, CPU and memory',
  },
  source: {
    title: 'Open source',
    local: 'appdyno sends no telemetry and needs no cloud: it runs on your Mac.',
    license: 'MIT license',
    star: 'Star on GitHub',
    registry: 'On the MCP registry as',
    contribute: 'Contributing',
  },
  faq: {
    title: 'Questions',
    items: [
      {
        q: 'What is appdyno?',
        a: 'An open-source MCP server, command line, TypeScript library and Mac app that lets an AI agent drive, test and measure iOS and Android apps on simulators, emulators and real phones.',
      },
      {
        q: 'Which devices does it work with?',
        a: 'iOS simulators and iPhones with iOS 17 or newer, through Xcode, and Android emulators and phones with Android 8.0 or newer, through adb.',
      },
      {
        q: 'Which AI clients can use it?',
        a: 'Any MCP client that starts a local server, and one in a browser through a tunnel you run. One command, npx -y appdyno install, finds the clients on your Mac and adds appdyno to the ones you pick.',
      },
      {
        q: 'What do I need to run it?',
        a: 'A Mac, or Linux for Android alone, and Node 22 or newer. The Mac app carries its own Node, and runs on Apple silicon with macOS 13.5 or newer. iOS takes Xcode, and Android takes adb.',
      },
      {
        q: 'Does it check accessibility?',
        a: 'Yes. It judges a screen by WCAG 2.2, says how sure each finding is and what was measured, and names the API to change. A baseline kept in the repository fails CI only on a new finding. No answer claims conformance.',
      },
      {
        q: 'Can it read my app’s network?',
        a: 'Yes. It lists an app’s requests on a simulator, an Android device and an iPhone. Through its own proxy or probe it answers a request with a mock, holds one and slows the network.',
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
  footer: {
    npm: 'npm',
    github: 'GitHub',
    changelog: 'Changelog',
    docs: 'Docs',
    start: 'Start',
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
    security: 'Security',
    analytics: 'This site counts visits with Cloudflare Web Analytics, without cookies.',
  },
  notFound: {
    title: 'Page not found',
    text: 'There is no page at this address.',
    home: 'Home',
    docs: 'Docs',
  },
  docs: {
    guides: 'Guides',
    reference: 'Reference',
    examples: 'Examples',
    architecture: 'How it works',
  },
};

export type Words = typeof en;
