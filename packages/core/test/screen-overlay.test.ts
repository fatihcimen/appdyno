import { describe, expect, it } from 'vitest';
import { buildScreen } from '../src/screen/index.js';
import type { Tree } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { plainScreen } from './plain-screen.js';

/** The app with a bar and a banner of the system over it, windows 1 and 2. */
const read = (): Tree => {
  const t = wireTree([{ t: 'Send', b: [100, 300, 400, 400] }]);
  const system = (layer: number, b: Tree['windows'][number]['b']) => ({
    type: 3,
    pkg: 'com.example.system',
    layer,
    b,
    active: false,
    focused: false,
  });
  t.windows.push(system(2, [0, 0, 1080, 128]), system(3, [0, 0, 1080, 420]));
  return t;
};

describe('what comes and goes over the app', () => {
  it("is said on the screen's read where the platform tells a window so, and on no other", () => {
    const port = { ...plainScreen, systemOverlay: (_t: Tree, i: number) => i === 2 };
    const given = read();
    const s = buildScreen(given, { port });
    expect(s.tree.windows.map((w) => w.overlay)).toEqual([undefined, undefined, true]);
    // what the device gave is left as it came
    expect(given.windows.map((w) => w.overlay)).toEqual([undefined, undefined, undefined]);
  });

  it('is the read itself where the platform tells none, or has no say', () => {
    const given = read();
    expect(buildScreen(given, { port: plainScreen }).tree).toBe(given);
    const none = { ...plainScreen, systemOverlay: () => false };
    expect(buildScreen(given, { port: none }).tree).toBe(given);
  });

  it('keeps an overlay the read already says', () => {
    const given = read();
    given.windows[1] = { ...given.windows[1], overlay: true } as Tree['windows'][number];
    expect(buildScreen(given, { port: plainScreen }).tree.windows[1]?.overlay).toBe(true);
  });
});
