import { describe, expect, it, vi } from 'vitest';
import {
  displaysOf,
  hingeBy,
  onFoldSent,
  ShownDisplay,
  SimulatorFold,
  type SimDisplay,
} from '../src/sim-fold.js';
import { onSurface, turnsOf } from '../src/mirror-sim.js';
import type { HelperProcess } from '../src/simhelper.js';

/** What `devicectl device info displays` answered for an iPhone Duo simulator, iOS 27.2, closed: what is read of it. */
const answer = (open: boolean) => ({
  info: { outcome: 'success', jsonVersion: 5 },
  result: {
    displays: [
      {
        active: !open,
        backlightState: open ? 'off' : 'activeOn',
        currentOrientation: 'rot0',
        displayId: 1,
        name: 'LCD',
        nativeSize: [1398, 2034],
        pointScale: 3,
        primary: true,
        type: { integrated: {} },
      },
      {
        active: open,
        backlightState: open ? 'activeOn' : 'unknown',
        currentOrientation: 'rot90',
        displayId: 3,
        name: 'LCD-1',
        nativeSize: [2007, 2853],
        pointScale: 3,
        primary: false,
        type: { integrated: {} },
      },
    ],
  },
});

const COVER: SimDisplay = {
  id: 1,
  active: true,
  main: true,
  w: 466,
  h: 678,
  px: '1398x2034',
  scale: 3,
};
const INNER: SimDisplay = {
  id: 3,
  active: false,
  main: false,
  w: 669,
  h: 951,
  px: '2007x2853',
  scale: 3,
};

/**
 * A Duo whose display follows the hinge past half way; `stuck`: one that takes the angle and stays as it is. `moved`:
 * whether each angle was sent as one that changes the display shown.
 */
const duo = (stuck = false) => {
  let open = false;
  const angles: number[] = [];
  const moved: boolean[] = [];
  const fold = new SimulatorFold(
    'DUO',
    () => Promise.resolve(displaysOf(answer(open))),
    async (degrees, done, moves) => {
      angles.push(degrees);
      moved.push(moves);
      if (!stuck) open = degrees >= 90;
      await done();
    },
  );
  return { fold, angles, moved };
};

describe("a foldable simulator's fold", () => {
  it('reads its built-in displays, in points and pixels, and which is active', () => {
    expect(displaysOf(answer(false))).toEqual([COVER, INNER]);
    expect(displaysOf(answer(true)).map((d) => d.active)).toEqual([false, true]);
    expect(displaysOf({ result: { displays: [{ displayId: 9, nativeSize: [1, 1] }] } })).toEqual(
      [],
    );
    expect(displaysOf(undefined)).toEqual([]);
  });

  it('is closed, open or half by the angle sent, read by the active display, and half only as set here', async () => {
    const { fold, angles, moved } = duo();
    expect(await fold.poses()).toEqual(['closed', 'half', 'open']);
    expect(await fold.get()).toBe('closed');
    expect(await fold.set('open')).toBe(
      'display 2007x2853 at 3x; an app keeps its process, and its scene moves to this display',
    );
    expect(await fold.get()).toBe('open');
    await fold.set('half_opened');
    expect(await fold.get()).toBe('half');
    // put back as it was read
    expect(await fold.set('closed')).toContain('display 1398x2034 at 3x');
    expect(await fold.get()).toBe('closed');
    expect(angles).toEqual([180, 90, 0]);
    // half from open leaves the inner display shown, and a window has nothing to hold through
    expect(moved).toEqual([true, false, true]);
    await expect(fold.set('flat')).rejects.toThrow('fold: closed, half, open, not flat');
  });

  it('sends an angle the display did not follow once more, then says the simulator stayed', async () => {
    const { fold, angles, moved } = duo(true);
    await expect(fold.set('open')).rejects.toThrow(
      'asked for fold open and the simulator stays closed',
    );
    expect(angles).toEqual([180, 180]);
    expect(moved).toEqual([true, true]);
  }, 20_000);

  it("keeps the hinge's helper 1.5 s after an angle that leaves the display shown, as one ended at once lost its event", async () => {
    const kept: number[] = [];
    const fold = new SimulatorFold(
      'DUO',
      () => Promise.resolve(displaysOf(answer(true))),
      async (_degrees, done) => {
        const t = Date.now();
        await done();
        kept.push(Date.now() - t);
      },
    );
    // open, then half and open again: the inner display shown throughout, so nothing to follow
    await fold.set('half');
    await fold.set('open');
    expect(kept.map((ms) => ms >= 1_450)).toEqual([true, true]);
  }, 20_000);

  it("tells the simulator's windows of an angle that changes the display just before it goes, after the helper's first answer", async () => {
    const steps: string[] = [];
    const helper = {
      call: (q: { op: string }) => Promise.resolve({ ok: steps.push(q.op) > 0 }),
      close: () => steps.push('close'),
    } as unknown as HelperProcess;
    const ended = onFoldSent('DUO', () => steps.push('told'));
    const done = () => Promise.resolve(steps.push('done'));
    await hingeBy('DUO', 0, done, true, () => Promise.resolve(helper));
    await hingeBy('DUO', 90, done, false, () => Promise.resolve(helper));
    ended();
    await hingeBy('DUO', 180, done, true, () => Promise.resolve(helper));
    expect(steps).toEqual([
      ...['hingeReady', 'told', 'hinge', 'done', 'close'],
      ...['hingeReady', 'hinge', 'done', 'close'],
      ...['hingeReady', 'hinge', 'done', 'close'],
    ]);
  });

  it('refuses a simulator with one display in the words every simulator did', async () => {
    let asked = 0;
    const phone = new SimulatorFold(
      'PHONE',
      () => (asked++, Promise.resolve([COVER])),
      () => Promise.reject(new Error('never sent')),
    );
    await expect(phone.get()).rejects.toThrow(/^simctl has no fold pose/);
    await expect(phone.set('open')).rejects.toThrow(/^simctl has no fold pose/);
    await expect(phone.poses()).rejects.toThrow(/^simctl has no fold pose/);
    // asked once: a window reads this row each time its pane shows
    expect(asked).toBe(1);
  });

  it('says devicectl could not tell its displays, never that it has one, and asks again the next time', async () => {
    let answers: SimDisplay[] = [];
    const fold = new SimulatorFold(
      'DUO',
      () => Promise.resolve(answers),
      () => Promise.reject(new Error('never sent')),
    );
    const refused = {
      code: 'UNSUPPORTED',
      message: expect.stringMatching(/^devicectl listed no display/) as unknown,
    };
    await expect(fold.get()).rejects.toMatchObject(refused);
    await expect(fold.set('open')).rejects.toMatchObject(refused);
    answers = displaysOf(answer(true));
    expect(await fold.get()).toBe('open');
  });
});

describe('the display a foldable simulator shows', () => {
  /** A Duo as devicectl lists it, open or closed, counting the asks; each by a serial of its own, as a Mac holds what it learnt. */
  const listed = (serial: string) => {
    const duo = { open: false, asked: 0 };
    const shown = new ShownDisplay(serial, () => {
      duo.asked++;
      return Promise.resolve([
        { ...COVER, active: !duo.open },
        { ...INNER, active: duo.open },
      ]);
    });
    return { duo, shown };
  };

  it('is learnt as a window first looks, then the other one while the system frame is not the main display, with no ask', async () => {
    const { duo, shown } = listed('DUO-LOOKS');
    // closed, upright and turned: the main display's short side, and the cover named once devicectl has said
    expect(await shown.seen([466, 678], [466, 678])).toBe(false);
    expect(await shown.seen([678, 466], [466, 678])).toBe(false);
    expect([shown.display?.px, duo.asked]).toEqual(['1398x2034', 1]);
    // open, as the read helper gave the frame on iOS 27.2
    duo.open = true;
    expect(await shown.seen([155.33333333333334, 226], [466, 678])).toBe(true);
    expect(await shown.seen([951, 669], [466, 678])).toBe(true);
    expect([shown.inner?.id, shown.display?.px, duo.asked]).toEqual([3, '2007x2853', 1]);
    // a look with no sizes changes nothing; closed again, by a person or another process, it is the main one
    expect(await shown.seen(undefined, undefined)).toBe(true);
    duo.open = false;
    expect(await shown.seen([466, 678], [466, 678])).toBe(false);
    expect([shown.inner, shown.display?.px, duo.asked]).toEqual([undefined, '1398x2034', 1]);
    // a window of another session on the same simulator knows it at once
    const again = new ShownDisplay('DUO-LOOKS', () => Promise.reject(new Error('not asked')));
    duo.open = true;
    expect(await again.seen([951, 669], [466, 678])).toBe(true);
    expect(again.display?.px).toBe('2007x2853');
  });

  it('takes the moment an app lies on its side over the frame of the cover as opened, and asks devicectl after', async () => {
    const { duo, shown } = listed('DUO-BETWEEN');
    expect(await shown.seen([466, 678], [466, 678])).toBe(false);
    // just opened: the app lies on its side at once and the frame is still the cover's, for 0.6 to 0.8 s
    duo.open = true;
    expect(await shown.seen([466, 678], [466, 678], 4)).toBe(true);
    expect(shown.display?.px).toBe('2007x2853');
    await vi.waitFor(() => expect(duo.asked).toBe(2));
    // an app on the cover that read so, and stayed so: devicectl's word holds for as long as the look lasts
    const { duo: cover, shown: still } = listed('DUO-STILL');
    expect(await still.seen([466, 678], [466, 678])).toBe(false);
    expect(await still.seen([466, 678], [466, 678], 3)).toBe(true);
    await vi.waitFor(() => expect(cover.asked).toBe(2));
    expect(await still.seen([466, 678], [466, 678], 3)).toBe(false);
    expect(await still.seen([466, 678], [466, 678], 3)).toBe(false);
    expect([still.display?.px, cover.asked]).toEqual(['1398x2034', 2]);
  });

  it('asks a simulator with one display once, however its app lies', async () => {
    let asked = 0;
    const shown = new ShownDisplay('PHONE', () => (asked++, Promise.resolve([COVER])));
    expect(await shown.seen([466, 678], [466, 678], 4)).toBe(false);
    expect(await shown.seen([466, 678], [466, 678], 3)).toBe(false);
    expect([asked, shown.display]).toEqual([1, undefined]);
    // a devicectl with nothing to say, as an older Xcode's of a simulator, is not asked at every touch
    let silent = 0;
    const old = new ShownDisplay('OLD', () => (silent++, Promise.resolve([])));
    expect(await old.seen([320, 480], [466, 678])).toBe(false);
    expect(await old.seen([320, 480], [466, 678])).toBe(false);
    expect(silent).toBe(1);
  });

  it("turns a point of the open scene into the inner panel's own frame, as a tap that arrived was sent", () => {
    // the fixture's Dialog at 40,129 of the 951 x 669 scene, whose interface orientation is 4
    const at = onSurface(40 / 951, 129 / 669, turnsOf(4) ?? 0);
    expect([at.x.toFixed(3), at.y.toFixed(3)]).toEqual(['0.193', '0.958']);
  });
});
