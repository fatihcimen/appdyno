import { repoFile } from './repo.ts';

/**
 * The shop example as the site shows it: a real run of it, and its own files, read at each build. Every line a page
 * shows of the bug comes from here.
 */

const shop = (file: string) => repoFile(`docs/examples/shop/${file}`);

/** A call as the strip under a recording shows it: the tool, what it was given, and the time the run measured. */
export type Call = { tool: string; args: string; ms: number };

/**
 * The calls of the run docs/images/checkout.webp records, as the strip drawn under it shows them: an MCP client on an
 * iPhone 17 Pro simulator, iOS 27.2, with appdyno 1.7. `node scripts/readme-pictures.mjs <folder> checkout cut` records
 * it again and prints these.
 */
export const RECORDED: { calls: Call[]; died: string } = {
  calls: [
    { tool: 'read_screen', args: '', ms: 78 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Coffee beans"}}', ms: 1411 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Add to cart"}}', ms: 1624 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Add to cart"}}', ms: 1539 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Add to cart"}}', ms: 1535 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Cart (3)"}}', ms: 1033 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Checkout"}}', ms: 969 },
    { tool: 'tap_screen', args: '{"selector":{"text":"Place order"}}', ms: 5685 },
  ],
  died: 'APP_NOT_RUNNING: the app died: EXC_BREAKPOINT SIGTRAP Trace/BPT trap: 5 · Fatal error: Index out of range',
};

/** The run's calls as the clock takes them: what each tapped, in the screen's own words, or '' where it read, and its time. */
export const callsOf = ({ calls }: typeof RECORDED) =>
  calls.map(({ args, ms }) => [/"text":"([^"]+)"/.exec(args)?.[1] ?? '', ms] as const);

/** The first fenced block of a kind in a Markdown text, as its lines. */
export const blockIn = (text: string, kind: string) => {
  const found = new RegExp('```' + kind + '\\n([^]*?)\\n```').exec(text)?.[1];
  if (!found) throw new Error(`no ${kind} block`);
  return found.split('\n');
};

/** The answer the example's README quotes for the tap on Place order, line by line. */
export const DIED = blockIn(shop('README.md'), 'text');
/** The flow the example keeps: the same checkout, which fails until the bug is fixed. */
export const FLOW = shop('flows/checkout.flow').trimEnd().split('\n');
/** The command the README gives to replay it. */
export const REPLAY = /^npx -y appdyno test .+$/m.exec(shop('README.md'))?.[0] ?? '';

const app = shop('Shop/ShopApp.swift');

/** The app's catalog, as its source lists it: each product's name and price in cents. */
export const CATALOG = [
  ...app.matchAll(/Product\(id: \d+, name: "([^"]+)", cents: ([\d_]+)\)/g),
].map(([, name = '', cents = '0']) => ({ name, cents: Number(cents.replaceAll('_', '')) }));

/** The percent the app takes off a line by its quantity: a line of more has none, which is the example's bug. */
export const DISCOUNTS = (/let discounts = \[([\d, ]+)\]/.exec(app)?.[1] ?? '')
  .split(',')
  .map(Number);

/** Where the checkout delivers, the two lines its form shows. */
export const DELIVER = [
  ...(/Section\("Deliver to"\) \{([^}]+)\}/.exec(app)?.[1] ?? '').matchAll(/Text\("([^"]+)"\)/g),
].map(([, line = '']) => line);

export { msIn as msOf, priceIn as priceOf } from './components/shop/price.ts';
