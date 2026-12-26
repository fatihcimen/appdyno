import { z } from 'zod';
import type { Pieces } from '../catalog.js';
import { mergeOp } from '../merge.js';
import { AIM, MAX_WAIT_MS } from '../step-schemas.js';
import { READ } from '../tool.js';
import { checkStep } from '../touch.js';

export const readScreen = ({ screen, find }: Pick<Pieces, 'screen' | 'find'>) =>
  mergeOp({
    name: 'read_screen',
    title: 'Read screen',
    description:
      'Read the screen as text. Returns each element of the accessibility tree as ref role "label" x,y flags; views: the native view hierarchy instead, a Flutter debug build\'s widgets too, or with selector one view and its constraints. selector: only its matches, with state, value and bounds. Assert: check_element; pixels: take_screenshot; audits, visual diffs: check_screen; inside web views: inspect_app. Rows alike fold under a header; refs hold across scrolls. raw: every node as data.',
    words: {
      selector: `only these, ${AIM.selector}`,
      raw: 'every node as data',
      views: 'the native views, not the accessibility tree',
    },
    input: z.object({ ...find.input.shape, ...screen.input.shape }).strict(),
    annotations: READ,
    parts: [screen, find],
    // with views, a selector names one view, which the screen's part reads with its constraints
    pick: ({ selector, ...a }) =>
      selector && !a.views ? [find, { ...a, selector }] : [screen, { ...a, selector }],
  });

export const checkElement = ({ wait_for: wait, assert }: Pick<Pieces, 'wait_for' | 'assert'>) =>
  mergeOp({
    name: 'check_element',
    title: 'Check or wait for an element',
    description: `Assert or wait for one element, touching nothing: that it exists, is absent, has a text, is enabled, checked, selected or focused, or moves; expect: false turns it round. It looks once, or with timeoutMs waits until the check holds, at most ${MAX_WAIT_MS} ms, as after a tap that loads. A look alone is read_screen's, a whole screen check_screen's. Returns one line, the screen too after a wait or with read: full; else fails with CHECK_FAILED, saying what it found.`,
    words: {
      ref: AIM.ref,
      selector: AIM.selector,
      check: 'what must hold; text: with equals; moves: over timeoutMs',
      equals: 'check text: the whole text or value',
      expect: 'false: it must not hold',
      timeoutMs: 'ms to wait for it; 0 looks once',
    },
    input: z
      .object({ ...assert.input.omit({ full: true }).shape, read: wait.input.shape.read })
      .strict(),
    annotations: READ,
    parts: [wait, assert],
    step: checkStep,
    // a wait answers with the screen as it came to be, where the call asks to read it; a check made at once changes
    // nothing for a diff to say, and answers with the whole screen where `read` asks for all of it
    pick: ({ read, ...a }) => {
      const { action, ...st } = checkStep(a);
      return action === 'wait_for'
        ? [wait, { ...st, read }]
        : [assert, { ...st, full: read === 'full' || undefined }, { full: 'read' }];
    },
  });
