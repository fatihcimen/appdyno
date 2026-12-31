import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseFlow } from '@appdyno/flows';
import { flowRecordings } from '@appdyno/ops';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closePath, openPath } from '../src/path-state.js';
import { FORM_BUTTON, setup } from './window-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-window-tests-'));
mkdirSync(join(home, 'Desktop'));

vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));

afterAll(() => rmSync(home, { recursive: true, force: true }));

/** Where the recording is to go, as the pane is told it. */
const where = (t: ReturnType<typeof setup>) => {
  const { saves, folder } = t.told.filter((m) => m.op === 'flow').at(-1) as {
    saves?: string;
    folder?: string;
  };
  return { saves, folder };
};

/** Record a Test, pressed in Tests: the recording begins there, for the folder of a person's tests. */
const begin = async (t: ReturnType<typeof setup>, folder: string) => {
  t.flow.onWindow({ op: 'control', name: 'recordFlow', folder });
  await t.settle();
};

describe('a test recorded from Tests', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('is saved in the folder of the tests, made then, and said so before and after', async () => {
    const t = setup();
    const folder = join(home, 'Desktop', 'Appdyno Tests');
    await begin(t, folder);
    expect(existsSync(folder)).toBe(true);
    expect(where(t)).toEqual({ saves: 'in the folder of your tests', folder });
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    await t.toggle();
    const { file, text } = t.saved();
    expect(dirname(file)).toBe(folder);
    expect(parseFlow(text).steps).toHaveLength(2);
    expect(where(t).folder).toBe(folder);
    expect(t.toasts().at(-1)).toEqual({
      op: 'toast',
      text: 'Saved in the folder of your tests: 2 steps, 1 to look at',
      file,
    });
    // the next one, begun at the device, is no test of theirs
    await t.toggle();
    expect(where(t)).toEqual({ saves: 'to the Desktop', folder: undefined });
    await t.toggle();
    expect(readdirSync(folder)).toHaveLength(1);
  });

  it('is saved there though a goal is open on the device, and as its window closes', async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', join(home, 'state'));
    const t = setup();
    const [dir, folder] = [join(home, 'appdyno-repro', '1'), join(home, 'flows')];
    await openPath(t.device.serial, { path: 'reproduce_bug', dir });
    await begin(t, folder);
    await t.click(FORM_BUTTON.x, FORM_BUTTON.y);
    await t.flow.end();
    expect(existsSync(join(dir, 'repro.flow'))).toBe(false);
    expect(readdirSync(folder).filter((f) => f.endsWith('.flow'))).toHaveLength(1);
    closePath(t.device.serial);
  });

  it('is begun once: pressed again it goes on, and stops nothing', async () => {
    const t = setup();
    const folder = join(home, 'twice');
    await begin(t, folder);
    await begin(t, folder);
    expect(t.flow.recording()).toBe(true);
    // ended elsewhere, what is recorded next is not for that folder
    flowRecordings.remove(t.device.serial);
    t.flow.follow();
    expect(t.flow.recording()).toBe(false);
    await t.toggle();
    expect(where(t)).toEqual({ saves: 'to the Desktop', folder: undefined });
    await t.toggle();
  });

  it('is not begun where the folder cannot be written in, and says what to do', async () => {
    const t = setup();
    const held = join(home, 'held');
    mkdirSync(held);
    chmodSync(held, 0o500);
    for (const folder of [held, join(held, 'inside')]) {
      await begin(t, folder);
      expect(t.flow.recording()).toBe(false);
      expect(t.notes().at(-1)).toBe(
        'No recording: nothing can be saved in the folder of your tests. Choose another in Tests.',
      );
    }
    chmodSync(held, 0o700);
  });
});
