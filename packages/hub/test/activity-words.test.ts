import { DEFAULT_POLICY, listedSchemaOf, opsFor, ServerContext } from '@appdyno/ops';
import { describe, expect, it } from 'vitest';
import { CALL_WORDS, callOf } from '../src/activity-words.js';

const call = (tool: string, args: unknown, code?: string) => {
  const { said, on, failure } = callOf({
    at: 1,
    tool,
    ms: 3,
    ok: code === undefined,
    args,
    ...(code && { code }),
  });
  return [said, on, failure];
};

describe('a call that failed', () => {
  it('says what it could not do, at what a person knows it by, and why', () => {
    expect(call('tap_screen', { selector: { text: 'Pay' } }, 'NOT_FOUND')).toEqual([
      'Could not tap “%@”',
      'Pay',
      'Not on the screen',
    ]);
    expect(call('press_key', { key: 'back' }, 'TIMEOUT')).toEqual([
      'Could not press %@',
      'back',
      'Took too long',
    ]);
    // an app that is not there is not looked for on the screen
    expect(call('launch_app', { app: 'dev.acme.shop' }, 'NOT_FOUND')).toEqual([
      'Could not open %@',
      'dev.acme.shop',
      'Not found',
    ]);
    // a finger at a point has no name, and what was typed is said nowhere
    expect(call('tap_screen', { x: 10, y: 20 }, 'STALE').slice(0, 2)).toEqual([
      'Could not tap',
      undefined,
    ]);
    expect(call('type_text', { text: 'secret' }, 'NO_FOCUS').slice(0, 2)).toEqual([
      'Could not type',
      undefined,
    ]);
  });

  it('says what it did where the app died under it, as the touch itself went through', () => {
    const died = (done?: string) => {
      const { ok, said, on, failure } = callOf({
        at: 1,
        tool: 'tap_screen',
        ms: 3,
        ok: false,
        args: { selector: { text: 'Place order' } },
        code: 'APP_NOT_RUNNING',
        died: 'dev.acme.shop',
        ...(done && { done }),
      });
      return [ok, said, on, failure];
    };
    expect(died('tapped @k3f9 "Place order"')).toEqual([
      false,
      'Tapped Place order',
      undefined,
      'The app closed',
    ]);
    // what it did is not known, as where the device's answer was lost with the app
    expect(died()).toEqual([false, 'Could not tap “%@”', 'Place order', 'The app closed']);
  });

  it('names a tool this version does not have, as another one may drive the device', () => {
    expect(call('fold_device', { app: 'dev.acme.shop' }, 'UNSUPPORTED').slice(0, 2)).toEqual([
      'Could not run “%@”',
      'fold_device',
    ]);
  });

  it('has a place in its words for each thing its tool can be aimed at', () => {
    const ctx = new ServerContext(DEFAULT_POLICY, []);
    const aims = { selector: 'element', app: 'app', key: 'key' } as const;
    const missing = Object.values(opsFor(ctx)).flatMap((op) => {
      const words = (CALL_WORDS as Record<string, Partial<Record<string, string>> | undefined>)[
        op.name
      ];
      const { properties = {} } = JSON.parse(JSON.stringify(listedSchemaOf(op))) as {
        properties?: object;
      };
      return Object.entries(aims)
        .filter(([arg, aim]) => words && arg in properties && !words[aim]?.includes('%@'))
        .map(([arg]) => `${op.name} ${arg}`);
    });
    // beside what it could not do each says enough: the app a session is to use, a preference's name in its app, and what
    // is scrolled as an app is measured
    expect(missing).toEqual([
      'use_device app',
      'transfer_files key',
      'measure_performance selector',
    ]);
    ctx.close();
  });
});
