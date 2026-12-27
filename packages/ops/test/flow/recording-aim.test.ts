import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Tree } from '@appdyno/protocol';
import { asHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree, type Node } from '@appdyno/testing/fake-screens.js';
import { act } from '../driving/shared.js';
import { callerOf, flowHelpers } from './harness.js';

asHost('darwin');

// as an encyclopedia app's search on Android: a clickable panel named by every result in it, and a result's title
// that comes a read later, once the results are in
const panel: Node = {
  c: 'android.widget.FrameLayout',
  id: 'dev.app:id/results_panel',
  d: 'Lindenmoor Ashgrove Fernbank',
  b: [0, 300, 1080, 1700],
  f: 19,
};
const title: Node = {
  c: 'android.widget.TextView',
  id: 'dev.app:id/result_title',
  t: 'Lindenmoor',
  b: [40, 320, 1040, 420],
  f: 19,
};
const field: Node = {
  c: 'android.widget.EditText',
  id: 'dev.app:id/query_field',
  t: 'Search',
  b: [40, 120, 1040, 220],
  f: 149,
};
const label: Node = { t: 'Search', b: [40, 40, 400, 100] };
/** A search bar whose hint is another dish at every read, as a food shop's home has. */
const hint = (n: number): Node => ({
  c: 'android.view.View',
  d: `Find ${['tacos', 'soup', 'pizza'][n % 3] ?? ''} nearby`,
  b: [40, 1800, 1040, 1900],
  f: 19,
});

/** The fake app's search: the results' titles are in every read from `titlesFrom` on, by the count of reads. */
class Search extends FakeDevice {
  reads = 0;
  titlesFrom = 0;
  override current(): Tree {
    this.reads++;
    return tree([
      label,
      field,
      panel,
      ...(this.reads >= this.titlesFrom ? [title] : []),
      hint(this.reads),
    ]);
  }
}

describe('a recording of a touch by a selector', () => {
  let dir: string;
  let device: Search;
  const { context, recorded } = flowHelpers(
    () => device,
    () => dir,
  );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new Search();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('names what the tap went to, though a read before it named the panel the title came into', async () => {
    const call = callerOf(context());
    const { text } = await recorded(call, async () => {
      await call('read_screen');
      await call('type_text', { selector: { text: 'Search' }, text: 'Lindenmoor', read: 'none' });
      // the next read has no title yet; every one after has it
      device.titlesFrom = device.reads + 2;
      await call('tap_screen', { selector: { text: 'Lindenmoor' } });
    });
    const tap = act(device).at(-1);
    expect(tap).toMatchObject({ kind: 'tap' });
    // the title's middle, inside the panel too: the touch went to the title
    expect(tap).toMatchObject({ x: 540, y: 370 });
    expect(text).toContain('tap id=result_title');
    expect(text).not.toContain('results_panel');
  });

  it('keeps the words a tap was asked for by, where the rest of the label changes by itself', async () => {
    // the whole label of the moment was written, and no replay found it
    const call = callerOf(context());
    const { text } = await recorded(call, async () => {
      await call('tap_screen', { selector: { text: 'nearby' } });
      await call('swipe_screen', { selector: { text: 'nearby' }, direction: 'left' });
    });
    expect(text).toContain('tap text="nearby"');
    expect(text).toMatch(/swipe left .*text="nearby"/);
    expect(text).not.toMatch(/tacos|soup|pizza/);
  });

  it('names the field typing went into, of a label and a field alike', async () => {
    const call = callerOf(context());
    const { text } = await recorded(call, async () => {
      await call('read_screen');
      await call('type_text', { selector: { text: 'Search' }, text: 'Lindenmoor' });
    });
    expect(text).toContain('type "Lindenmoor" id=query_field');
  });
});
