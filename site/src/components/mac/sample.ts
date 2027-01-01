import { CAPTURE, FAILED, span } from '../../capture.ts';

/**
 * What the drawn window of the Mac page shows: the requests of the repository's sample capture, and made-up steps and
 * log lines around them. The page says so beside it.
 */
export type Event = {
  t: number;
  ms: number;
  kind: 'agent' | 'you' | 'asked' | 'logged';
  /** What was tapped, asked or logged, as an app would have it. */
  name: string;
  /** An answer's status, or '' where none came or none is due. */
  came: string;
  bad: boolean;
};

const step = (kind: 'agent' | 'you', t: number, name: string): Event => ({
  t,
  ms: 120,
  kind,
  name,
  came: '',
  bad: false,
});
const line = (t: number, name: string, bad = false): Event => ({
  t,
  ms: 0,
  kind: 'logged',
  name,
  came: '',
  bad,
});

/** The moment shown: when the checkout that failed was answered. */
export const NOW = FAILED.at + FAILED.ms;

export const EVENTS: Event[] = [
  step('you', 300, 'Shop'),
  step('you', 740, 'Cart'),
  line(1790, 'Cart loaded'),
  step('agent', 2780, 'Checkout'),
  line(3002, 'Session renewed'),
  step('agent', 3190, 'Checkout'),
  step('agent', 4060, 'Delivery'),
  step('agent', 4480, 'Search'),
  line(NOW, 'Payment failed: 500', true),
  step('you', 6120, 'Cart'),
  line(span, 'Delivery: timed out', true),
  ...CAPTURE.map(({ at, ms, method, path, status, is }): Event => ({
    t: at,
    ms,
    kind: 'asked',
    name: `${method} ${path}`,
    came: status ? String(status) : '',
    bad: is.includes('bad'),
  })),
].sort((a, b) => a.t - b.t);

/** The app's CPU and memory over the same time, made up: as points of a box of 100 by 20, the time along it. */
export const CURVES = {
  cpu: [13, 12, 14, 9, 13, 14, 12, 6, 4, 7, 5, 9, 12, 8, 12, 14, 13, 14, 12, 13],
  memory: [12, 12, 11, 11, 11, 10, 10, 10, 9, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7],
};
