import { describe, expect, it } from 'vitest';
import { buildScreen, oneOf, selectIn } from '../src/screen/index.js';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { plainScreen } from './plain-screen.js';

describe('a control inside another on its very box', () => {
  it('says a button inside a named one on its very box by the named one, its count as the value', () => {
    // SwiftUI's Button holding a Label: the app names the outer one, the symbol and the count name the inner
    const at = (x: number): [number, number, number, number] => [x, 480, x + 60, 520];
    const tree = wireTree([
      { c: 'Other', b: [0, 400, 400, 520], f: 1 | 16 },
      { p: 1, c: 'Button', d: 'Repost', b: at(20), f: 1 | 2 | 16 },
      { p: 2, c: 'Button', d: 'Arrow Loop 12', b: at(20), f: 1 | 2 | 16 },
      { p: 1, c: 'Button', d: 'menu.more', b: at(100), f: 1 | 2 | 16 },
      { p: 4, c: 'Button', d: 'More', b: at(100), f: 1 | 2 | 16 },
      // beside it in the tree, not inside it: it may do something else
      { p: 1, c: 'Button', d: 'Share', b: at(180), f: 1 | 2 | 16 },
      { p: 1, c: 'Button', d: 'Like 4', b: at(180), f: 1 | 2 | 16 },
      // one with an id of its own, which a flow may name it by
      { p: 1, c: 'Button', d: 'Save', b: at(260), f: 1 | 2 | 16 },
      { p: 8, c: 'Button', d: 'Bookmark', id: 'save_icon', b: at(260), f: 1 | 2 | 16 },
    ]);
    const { list } = buildScreen(tree, { port: plainScreen });
    expect(list.map((e) => `${e.role} ${e.label}${e.value ? ` =${e.value}` : ''}`)).toEqual([
      'button Repost =12',
      'button menu.more',
      'button Share',
      'button Like 4',
      'button Save',
      'button Bookmark',
    ]);
    // what it folded is still reached by the outer one's words
    expect(oneOf(selectIn(list, { text: 'Repost' }))?.value).toBe('12');
  });
});
