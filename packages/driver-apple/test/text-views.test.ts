import { describe, expect, it } from 'vitest';
import { buildScreen, renderFolded } from '@appdyno/core';
import { iosScreen } from '../src/platform-screen.js';
import { app, tree } from './sim-trees.js';

// the read helper's traits, iOS 27.2: a footer of Settings' Location Services (static text and three of the system's
// own), Reminders' notes (text entry), and its title while typed in (text entry, being edited)
const FOOTER = '140883517243456';
const NOTES = '146029150208';
const TITLE = '146031247360';

const roles = (...k: Parameters<typeof app>) =>
  buildScreen(tree(app(...k)).tree, { port: iosScreen, appId: 'a.b' }).list.map((e) => [
    e.role,
    e.label,
    e.flags,
  ]);

describe('a text view', () => {
  it('is a field only where it takes typing, not a footer that shows its words', () => {
    const footer = 'Location Services uses GPS and Bluetooth.';
    expect(
      roles(
        { a: 52, v: footer, f: [36, 248, 330, 64], t: FOOTER },
        { a: 52, l: 'Notes', h: 'Add Note', f: [54, 404, 332, 18], t: NOTES },
        { a: 52, l: 'Title', v: 'Probe', f: [54, 378, 298, 22], t: TITLE },
      ),
    ).toEqual([
      ['text', footer, []],
      ['textField', 'Notes', []],
      ['textField', 'Title', ['focused']],
    ]);
  });

  it('lists a footer once, as its text, where the answer read it as two fields', () => {
    const footer =
      'Location Services uses GPS, Bluetooth, and crowd-sourced Wi-Fi hotspot and cell tower locations to determine your location.';
    const text = renderFolded(
      buildScreen(
        tree(
          app({
            a: 52,
            v: footer,
            f: [36, 248, 330, 64],
            t: FOOTER,
            k: [{ a: 52, l: footer, f: [36, 248, 314, 64], t: FOOTER }],
          }),
        ).tree,
        { port: iosScreen, appId: 'a.b' },
      ).list,
    );
    expect(text).not.toContain('textField');
    expect(text.split('\n')).toHaveLength(2);
  });
});
