import { readFileSync } from 'node:fs';
import { deviceStateFile, startOf, type MotionWatch } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { removeMirrorFile, writeMirrorFile } from '../../src/mirror-state.js';
import { answerWatches } from '../../src/watch.js';
import { connect } from './shared.js';

/** A phone laid on its side after its agent said hello, which it did upright, at 1080 by 2400. */
class Turned extends FakeDevice {
  screenNow() {
    return Promise.resolve({ w: 2400, h: 1080, density: 420, rotation: 1 });
  }
}

/** A line of text a third of the way down, running left by a tenth of the screen a second. */
const line: MotionWatch = {
  summary: {
    frames: 60,
    ms: 1_000,
    noisy: false,
    regions: [
      { kind: 'moves', x: 0, y: 0.3, w: 1, h: 0.1, axis: 'x', sign: -1, speed: 0.1, events: [] },
    ],
  },
};

describe('a watch of a screen turned since the hello', () => {
  const d = new Turned();
  let answering: NodeJS.Timeout;
  beforeEach(() => {
    writeMirrorFile({
      pid: process.pid,
      started: startOf(process.pid),
      session: 'w',
      serial: d.serial,
      status: { state: 'live', since: 0, inputDropped: 0, inputFailed: 0 },
    });
    answering = setInterval(answerWatches(d.serial, { watch: () => Promise.resolve(line) }), 10);
  });
  afterEach(() => {
    clearInterval(answering);
    removeMirrorFile(d.serial);
  });

  it('says where and how fast in the units of the screen as it stands', async () => {
    const { call } = await connect(d);
    expect((await call('take_screenshot', { watchMs: 500 })).text).toContain(
      'y 324-432: moves left at 240/s, smoothly',
    );
  });

  it("looks for an element's move where the element is", async () => {
    const { call } = await connect(d);
    // the button is 1080 by 100 at 0,300: the line runs over it on this screen, and far under it on an upright one
    const moves = { check: 'moves', selector: { text: 'Form' }, timeoutMs: 500 };
    expect((await call('check_element', moves)).text).toContain('check passed: watched 1.0 s');
    expect((await call('check_element', { ...moves, expect: false })).text).toMatch(
      /^CHECK_FAILED: watched 1\.0 s/,
    );
  });
});

describe('a touch on a screen turned since the hello', () => {
  it("is marked in the device's window where it was, by the screen as it stands", async () => {
    const d = new Turned();
    const wide: [number, number, number, number] = [0, 0, 2400, 1080];
    const { windows, nodes, ...rest } = d.current();
    d.fixture = {
      ...rest,
      windows: windows.map((w) => ({ ...w, b: wide })),
      nodes: nodes.map((n) => (n.p === -1 ? { ...n, b: wide } : n)),
    };
    const { call } = await connect(d);
    expect((await call('tap_screen', { x: 1_800, y: 540 })).text).toContain('tapped');
    const lines = readFileSync(
      deviceStateFile('activity', d.serial).replace(/\.json$/, '.jsonl'),
      'utf8',
    );
    expect(lines).toContain('"touched":{"x":0.75,"y":0.5}');
  });
});
