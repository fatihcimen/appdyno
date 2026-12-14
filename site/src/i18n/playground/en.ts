/** The playground's words in English. `tr.ts` has the same keys, held to them by `PlaygroundWords`. */
export const en = {
  title: 'Playground: eight jobs an agent does with appdyno',
  crumb: 'Playground',
  description:
    'Watch an agent work step by step: a recorded crash on the shop example, the test that keeps it out, the replay after the fix, and five illustrative jobs, each ending in a plain verdict.',
  heading: 'Playground',
  sub: 'Pick a job and press Play. Each one ends in a verdict, never in “done”.',
  jobs: 'Jobs',
  controls: {
    label: 'Playback',
    play: 'Play',
    pause: 'Pause',
    resume: 'Resume',
    step: 'Next step',
    again: 'Start over',
    replay: 'Play again',
    copy: 'Copy the prompt',
    copied: 'Copied',
    test: 'See the test',
  },
  stages: {
    label: 'Where the job is',
    open: 'Open',
    act: 'Act',
    break: 'Problem',
    evidence: 'Evidence',
    cause: 'Cause',
    flow: 'Flow',
    replay: 'Replay',
    verdict: 'Result',
  },
  transcript: 'What the agent sent, and what came back',
  phone: 'The device’s screen',
  prompt: 'The prompt',
  kinds: {
    recording: 'Recorded',
    example: 'From the example’s files',
    illustrative: 'Illustrative',
  },
  sources: {
    recording:
      'A recording. Call times are as the terminal in docs/images/checkout.webp shows them, read from its frames, not timed on this page: appdyno 1.2, whose tools were named screen and tap, on an iPhone 17 Pro simulator with iOS 27.2, 2026-11-13.',
    example:
      'Played from the shop example’s own files: its flow, its fix and the total the flow checks. Not a recording, and no time is shown.',
    illustrative:
      'Illustrative. An app of yours stands in, as the shop example has no links, push or network of its own. The calls are appdyno’s, the answers are shortened from the docs, and no time is shown.',
  },
  legend: 'What a job can come to',
  meaning: {
    running: 'still going: no verdict yet',
    passed: 'every check held',
    crash: 'the app died where the steps say, and the evidence came with it',
    expected: 'a test failed where the bug is, as it must until the fix',
    regression: 'worse than the baseline the repository keeps',
    inconclusive: 'could not decide, and says what would',
    unsupported: 'the device or the app cannot do this, and the answer says what it needs',
  },
  next: 'Next',
  shop: { title: 'Shop', cart: 'Cart', checkout: 'Checkout', deliver: 'Deliver to' },
  yours: {
    app: 'Your app',
    product: 'Product 7',
    list: 'Items',
    item: 'Item',
    failed: 'Couldn’t load the list.',
    retry: 'Try again',
    banner: { title: 'Your order', body: 'On its way' },
    now: 'now',
  },
  jobsOf: {
    checkout: {
      name: 'Checkout crash',
      prompt: 'Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.',
      why: 'The tap on Place order took the app down, and the crash report names the function.',
    },
    record: {
      name: 'Record the test',
      prompt: 'Keep what you did as a flow, and run it on this build.',
      kept: 'flows/checkout.flow keeps the same taps, and what passing means',
      fails: 'fails at the tap on “Place order”: the app died, as it must until the fix',
      why: 'The flow fails where the bug is. On this build, it should.',
    },
    replay: {
      name: 'Replay after the fix',
      prompt: 'I fixed the discount. Run the checkout flow again.',
      why: 'With no model, the same taps reach the order, at the total the flow checks.',
    },
    link: {
      name: 'Deep link',
      prompt: 'Open the link to product 7 and check that its page shows.',
      opened: 'opened, with the screen after the link',
      found: 'holds: “Product 7” is on the screen',
      why: 'The link reached the page it names.',
    },
    push: {
      name: 'Push',
      prompt: 'Send the app a push and check that it shows.',
      sent: 'sent by simctl push, with the screen after it',
      found: 'holds: “On its way” is on the screen',
      why: 'The push came, under the app’s own name.',
    },
    launch: {
      name: 'Cold launch',
      prompt: 'Measure the cold launch and gate it against the baseline.',
      kept: 'three cold launches, kept as one run',
      rule: 'the gate calls nothing under 5 samples a side',
      why: 'Three launches are too few to call it slower or not, and the gate says so rather than guess.',
    },
    network: {
      name: 'Network failure',
      prompt: 'Make the list request time out once, and check that the app recovers.',
      kept: 'flows/list.flow: one timeout, then the request goes through',
      why: 'The request failed once, the app offered to try again, and the list came.',
    },
    a11y: {
      name: 'Accessibility audit',
      prompt: 'Audit this screen against our accessibility baseline.',
      why: 'One finding is new against the baseline the repository keeps. CI fails on it, and on nothing the team already accepted.',
    },
  },
};

export type PlaygroundWords = typeof en;
