import { repoFile } from './repo.ts';

/**
 * The shop example as the site shows it: a real run of it, and its own files, read at each build. Every line a page
 * shows of the bug comes from here.
 */

const shop = (file: string) => repoFile(`docs/examples/shop/${file}`);

/** A call as a recording's terminal shows it: the tool, what it was given, and the time the run measured. */
export type Call = { tool: string; args: string; ms: number };

/**
 * The calls of the run docs/images/checkout.webp records, as its terminal shows them. Read from its frames: an MCP
 * client on an iPhone 17 Pro simulator, iOS 27.2, with appdyno 1.2, whose tools were named screen and tap.
 */
export const RECORDED: { calls: Call[]; died: string } = {
  calls: [
    { tool: 'screen', args: '', ms: 153 },
    { tool: 'tap', args: '{"selector":{"text":"Coffee beans"}}', ms: 1378 },
    { tool: 'tap', args: '{"selector":{"text":"Add to cart"}}', ms: 1650 },
    { tool: 'tap', args: '{"selector":{"text":"Add to cart"}}', ms: 1771 },
    { tool: 'tap', args: '{"selector":{"text":"Add to cart"}}', ms: 1613 },
    { tool: 'tap', args: '{"selector":{"text":"Cart (3)"}}', ms: 654 },
    { tool: 'tap', args: '{"selector":{"text":"Checkout"}}', ms: 1096 },
    { tool: 'tap', args: '{"selector":{"text":"Place order"}}', ms: 6886 },
  ],
  died: 'APP_NOT_RUNNING: the app died: its process is gone · Fatal error: Index out of range',
};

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

/** A time as the recording writes it: 1,378 ms. */
export const msOf = (ms: number) => `${ms.toLocaleString('en-US')} ms`;

const app = shop('Shop/ShopApp.swift');

/** The app's catalog, as its source lists it: each product's name and price in cents. */
export const CATALOG = [
  ...app.matchAll(/Product\(id: \d+, name: "([^"]+)", cents: ([\d_]+)\)/g),
].map(([, name = '', cents = '0']) => ({ name, cents: Number(cents.replaceAll('_', '')) }));

/** Where the checkout delivers, the two lines its form shows. */
export const DELIVER = [
  ...(/Section\("Deliver to"\) \{([^}]+)\}/.exec(app)?.[1] ?? '').matchAll(/Text\("([^"]+)"\)/g),
].map(([, line = '']) => line);

/** A price as the app writes it, in dollars as the US writes them. */
export const priceOf = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
