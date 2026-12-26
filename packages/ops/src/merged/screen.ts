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
      'Read the screen as text: the accessibility tree, or with views the native view hierarchy. Actions already answer with it: read only what none has shown. Assert or wait: check_element; looks: take_screenshot; a web view: inspect_app. Returns ref role "label" x,y flags, a line each.',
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
    description: `Assert or wait for one element, touching nothing: that it exists, is absent, enabled, has a text, moves. Looks once, or with timeoutMs until it holds, at most ${MAX_WAIT_MS}. Only to look: read_screen; the whole screen: check_screen. Returns a line, after a wait the screen too; fails with CHECK_FAILED and what it found.`,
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
