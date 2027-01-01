import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, assert, beforeAll, describe, expect, it, vi } from 'vitest';
import { noAlertLeft, opsOn, SIM_FIXTURE } from './helpers.js';
import { Simctl, simulatorProvider, sleep, type Device, type Tree } from './workspace.js';

/**
 * No input answers a system alert it was not aimed at (APPDYNO_IOS_UDID): under iOS's location prompt over the fixture,
 * each kind of input the runner sends, aimed at the app's own text under the prompt, leaves the prompt up and the
 * permission unasked, 3 times each. Every input goes by the runner, as on an iPhone. XCTest's own handling of an alert
 * over the app, which taps its cancel button, else its last default one, before an XCUI input, answered "Don't Allow"
 * for each of these but the plain tap, which goes by XCTest's synthesizer, until the runner turned it off. Then the same
 * through the tools, which refuse such an input first, naming the alert and its buttons.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const REPEATS = 3;
const SPRINGBOARD = 'com.apple.springboard';

const alertUp = (t: Tree) =>
  t.nodes.some((n) => n.c === 'Alert' && t.windows[n.w]?.pkg === SPRINGBOARD);
const node = (t: Tree, id: string) => t.nodes.find((n) => n.id === id);
const middle = (b: [number, number, number, number]) => ({
  x: Math.round((b[0] + b[2]) / 2),
  y: Math.round((b[1] + b[3]) / 2),
});

describe.skipIf(!udid)('a system alert no input was aimed at, on a simulator', () => {
  const simctl = new Simctl();
  let device: Device;
  let state: string;

  beforeAll(async () => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-alert-'));
    vi.stubEnv('APPDYNO_STATE_DIR', state);
    // every touch, key and typing by the runner, as on a phone
    vi.stubEnv('APPDYNO_SIM_DIRECT', 'off');
    await simctl.install(udid, SIM_FIXTURE);
    device = simulatorProvider().open(udid);
    await device.open();
  }, 300_000);
  afterAll(async () => {
    // the last prompt answered: resetting the permission ends the app and leaves its prompt over the home screen
    await noAlertLeft(simulatorProvider(), udid);
    await simctl.privacy(udid, 'reset', 'location', APP).catch(() => undefined);
    device.close();
  });

  /** The fixture asking for the location, its prompt up, and where its own text under the prompt is. */
  async function prompted() {
    await simctl.privacy(udid, 'reset', 'location', APP);
    await device.terminate(APP).catch(() => undefined);
    await device.openUrl('appdyno-fixture://open/permission', APP);
    let t = await device.tree();
    for (let i = 0; i < 20 && !node(t, 'ask_location'); i++)
      t = await sleep(250).then(() => device.tree());
    const ask = node(t, 'ask_location');
    assert(ask, 'the permission screen');
    await device.tap(middle(ask.b));
    for (let i = 0; i < 20 && !alertUp(t); i++) t = await sleep(250).then(() => device.tree());
    expect(alertUp(t), 'the location prompt').toBe(true);
    const under = node(t, 'location_now');
    assert(under, "the app's text under the prompt");
    return middle(under.b);
  }

  /** What XCTest's log says it answered by itself, line by line. */
  const answered = () =>
    readFileSync(join(state, `ios-${udid}.log`), 'utf8')
      .split('\n')
      .filter((l) => l.includes('Default interruption handler'));

  /** The prompt still up, the permission still not asked and nothing answered by XCTest, a moment after the input. */
  async function unanswered(what: string, said: number) {
    await sleep(1_500);
    const t = await device.tree();
    const status = node(t, 'permission_status');
    expect(
      { alert: alertUp(t), status: status?.d ?? status?.t, said: answered().slice(said) },
      what,
    ).toEqual({
      alert: true,
      status: 'Not asked',
      said: [],
    });
  }

  const inputs: [string, (p: { x: number; y: number }) => Promise<unknown>][] = [
    ['tap', (p) => device.act({ kind: 'tap', ...p })],
    ['double tap', (p) => device.act({ kind: 'doubleTap', ...p })],
    ['long press', (p) => device.longPress(p, 600)],
    ['swipe', (p) => device.swipe(p, { x: p.x, y: p.y + 80 }, 300)],
    ['typing at it', (p) => device.typeText('x', { at: p }).catch(() => undefined)],
    ['a letter key', () => device.key('a')],
    ['enter', () => device.key('enter')],
    ['escape', () => device.key('escape')],
  ];

  for (const [what, send] of inputs)
    it(`${what}: the prompt stays, unanswered, ${String(REPEATS)} of ${String(REPEATS)}`, async () => {
      for (let i = 0; i < REPEATS; i++) {
        const p = await prompted();
        const said = answered().length;
        await send(p);
        await unanswered(`${what} ${String(i + 1)}`, said);
      }
    }, 180_000);

  it('the tools refuse an input under the prompt, naming it and its buttons, and touch nothing', async () => {
    const t = opsOn(simulatorProvider(), udid, APP);
    try {
      for (let i = 0; i < REPEATS; i++) {
        const p = await prompted();
        const said = answered().length;
        for (const [tool, args] of [
          ['tap_screen', { selector: { text: 'no location' } }],
          ['tap_screen', { ...p, count: 2 }],
          ['press_key', { key: 'enter' }],
          ['run_steps', { steps: [{ tool: 'tap_screen', ...p }] }],
        ] as const) {
          const r = await t.call(tool, args);
          expect(r.error, `${tool} ${JSON.stringify(args)}`).toBe(true);
          expect(r.text).toMatch(
            /would reach a system alert, not the app, so nothing was sent: the system asks: .*\(.*Allow.*\): answer it with appdyno answer-alert/,
          );
        }
        await unanswered(`the tools ${String(i + 1)}`, said);
      }
    } finally {
      t.ctx.close();
    }
  }, 240_000);
});
