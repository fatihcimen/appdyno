import { describe, expect, it } from 'vitest';
import { NODE_FLAGS as F, type Tree } from '@appdyno/protocol';
import { typeOnWatch } from '../src/watch-keys.js';

type Node = Tree['nodes'][number];

/**
 * A watch's keyboard as it behaves: up once its field is touched, a first letter capitalized by itself, a shift for one
 * letter, digits on a plane of their own, Done putting the text in the field.
 */
function watch(start = '') {
  const s = {
    field: start,
    up: false,
    text: start,
    caps: start === '',
    plane: 'letters',
    taps: 0,
    /** Deletes the keyboard drops, as a loaded simulator did one of five. */
    lost: 0,
  };
  const node = (c: string, d: string, i: number, extra: Partial<Node> = {}): Node => ({
    p: 0,
    w: 0,
    c,
    b: [i * 10, 100, i * 10 + 10, 110],
    f: F.visible | F.clickable,
    d,
    ...extra,
  });
  const letters = 'qwertyuiopasdfghjklzxcvbnm'.split('');
  const keys = () =>
    s.plane === 'letters'
      ? [...letters.map((l) => (s.caps ? l.toUpperCase() : l)), 'shift', 'numbers']
      : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'letters'];
  const board = (): Tree => {
    const nodes = [
      node('Keyboard', '', 30),
      ...[...keys(), 'space', 'delete'].map((k, i) => node('Key', k, i)),
      node('Button', 'Done', 40),
      node('TextView', '', 41, { t: s.text }),
    ];
    return { windows: [], nodes, truncated: false, elapsedMs: 0, hash: '' };
  };
  const app = (): Tree => ({
    windows: [],
    nodes: [
      node('TextField', 'Name', 50, { f: F.visible | F.editable, ...(s.field && { t: s.field }) }),
    ],
    truncated: false,
    elapsedMs: 0,
    hash: '',
  });
  return {
    s,
    read: () => Promise.resolve(app()),
    keyboard: () => Promise.resolve(s.up ? board() : undefined),
    tap: ({ x }: { x: number }) => {
      s.taps++;
      if (!s.up) {
        s.up = x === 505;
        return Promise.resolve();
      }
      const all = [...keys(), 'space', 'delete'];
      const key = x === 405 ? 'Done' : all[Math.floor(x / 10)];
      if (key === 'Done') [s.up, s.field] = [false, s.text];
      else if (key === 'shift') s.caps = !s.caps;
      else if (key === 'numbers' || key === 'letters')
        s.plane = key === 'numbers' ? 'digits' : 'letters';
      else if (key === 'delete') s.text = s.lost-- > 0 ? s.text : s.text.slice(0, -1);
      else if (key) {
        s.text += key === 'space' ? ' ' : key;
        if (key !== 'space') s.caps = false;
      }
      return Promise.resolve();
    },
  };
}

describe('typing on a watch', () => {
  it('touches the field, then each key as the keyboard shows it, and reads the field back', async () => {
    const w = watch();
    const r = await typeOnWatch('ada Lo 7', { at: { x: 505, y: 105 } }, w);
    expect(w.s.field).toBe('ada Lo 7');
    expect(r).toMatchObject({ mode: 'keys', verified: true });
  });

  it('takes what the field held away first, where it is replaced, a lost delete again', async () => {
    const w = watch('old');
    w.s.up = true;
    w.s.lost = 1;
    expect(await typeOnWatch('new', { replace: true }, w)).toMatchObject({ verified: true });
    expect(w.s.field).toBe('new');
  });

  it('refuses what the keyboard has no key for, by name, before a key is touched', async () => {
    const w = watch();
    await expect(typeOnWatch('a!', { at: { x: 505, y: 105 } }, w)).rejects.toThrow(
      `the watch's keyboard has no key for "!"`,
    );
    expect(w.s.taps).toBe(0);
  });

  it('says where no field is to type into', async () => {
    await expect(typeOnWatch('a', { at: { x: 5, y: 5 } }, watch())).rejects.toThrow(
      'no text field there to type into',
    );
  });
});
