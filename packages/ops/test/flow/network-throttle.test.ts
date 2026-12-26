import { inCall, LOSSES, must, throttleOf } from '@appdyno/core';
import { parseFlow, throttleWords } from '@appdyno/flows';
import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { captures } from '../../src/network-capture.js';
import { Link } from '../../src/proxy/link.js';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

describe('a throttle as a step of a flow', () => {
  const at = probeSetup();
  const { context, refusal, recorded } = at.helpers;
  const now = () => captures.read(at.device.serial);

  it('reads network throttle and a name, and refuses one it does not know before anything runs', async () => {
    const [step] = parseFlow('network throttle lossy').steps;
    expect(step?.args).toEqual({ name: 'throttle', value: 'lossy' });
    const parts = parseFlow('network throttle "delayMs=300 loss=5"').steps[0];
    expect(parts?.args.value).toBe('delayMs=300 loss=5');
    // its parts as the words of the line, or quoted as one
    const [loss, quoted] = parseFlow(
      'network throttle loss=100\nnetwork throttle "loss=100"',
    ).steps;
    expect(throttleWords(must(loss, 'its parts').args)).toBe('loss=100');
    expect(throttleWords(must(quoted, 'its parts quoted').args)).toBe('loss=100');
    expect(
      throttleWords(must(parseFlow('network throttle delayMs=300 loss=5').steps[0], 'a step').args),
    ).toBe('delayMs=300 loss=5');
    // a name a run fills in is read when it runs
    expect(parseFlow('param SPEED\nnetwork throttle ${SPEED}').steps).toHaveLength(1);
    expect(() => parseFlow('network throttle')).toThrow(
      /line 1: network throttle needs a name: full, slow, gsm, gprs, edge, umts, 3g, hsdpa, lte, offline, lossy, flaky/,
    );
    expect(() => parseFlow('network throttle warp')).toThrow(
      /line 1: network throttle is full, slow, .*, not warp/,
    );
    expect(() => parseFlow('network slow')).toThrow(
      'line 1: network: strict, strict on, strict off, or throttle and its name',
    );
    expect(() => parseFlow('network strict loss=5')).toThrow(/line 1: network: strict, strict on/);
    expect(() => parseFlow('network throttle slow loss=5')).toThrow(
      'line 1: network throttle: a name or its parts, not both: slow',
    );
    expect(() => parseFlow('network throttle loss=101')).toThrow(/not loss=101/);
    const e = await refusal(flowsFor(context()).replay(at.flowFile('network throttle warp')));
    expect(e.message).toMatch(/network throttle is full, slow/);
    expect(at.probe.controls).toEqual([]);
  });

  it('slows the app by the name while its file runs, as the flow, and puts back what was there at its end', async () => {
    const ctx = context();
    await inCall({ client: 'acme-agent' }, () =>
      callerOf(ctx)('capture_network', { action: 'throttle', app: 'dev.app', throttle: 'edge' }),
    );
    expect(now()).toMatchObject({ throttle: 'edge', throttleBy: 'acme-agent' });
    const during: unknown[] = [];
    const seen: (string | undefined)[] = [];
    const file = at.flowFile(
      'network throttle lossy\nnetwork throttle flaky\nnetwork throttle delayMs=300 loss=5',
    );
    at.probe.control = (_, c) => {
      at.probe.controls.push(c);
      during.push(c.throttle);
      seen.push(now()?.throttleBy);
    };
    expect((await flowsFor(ctx).replay(file)).passed).toBe(true);
    expect(during).toEqual([
      LOSSES.lossy,
      LOSSES.flaky,
      { delayMs: [300, 300], down: 0, up: 0, loss: 5 },
      throttleOf('edge'),
    ]);
    // told before it is written: what is written is what came before each change
    expect(seen).toEqual(['acme-agent', 'flow a.flow', 'flow a.flow', 'flow a.flow']);
    // a person's, by whom it was
    expect(now()).toMatchObject({ throttle: 'edge', throttleBy: 'acme-agent' });
  });

  it('takes a throttle out at the end of the file where none was there, on a failure too', async () => {
    const ctx = context();
    const file = at.flowFile('network throttle 3g\nassert text="nowhere" timeoutMs=0');
    expect((await flowsFor(ctx).replay(file)).passed).toBe(false);
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: false }]);
    expect(at.probe.controls.map((c) => c.throttle)).toEqual([throttleOf('3g'), undefined]);
    expect(now()?.throttle).toBeUndefined();
  });

  it('records a throttle as the step that sets it again, its parts quoted', async () => {
    const call = callerOf(context());
    const { text } = await recorded(call, async () => {
      await call('capture_network', { action: 'throttle', app: 'dev.app', throttle: 'lossy' });
      await call('capture_network', { action: 'throttle', throttle: 'delayMs=300 loss=5' });
      await call('capture_network', { action: 'throttle', throttle: 'loss=100' });
      // a listing of what holds changes nothing
      await call('capture_network', { action: 'throttle' });
      await call('capture_network', { action: 'throttle', throttle: 'full' });
    });
    expect(text).toContain(
      'network throttle lossy\nnetwork throttle "delayMs=300 loss=5"\nnetwork throttle "loss=100"\nnetwork throttle full\n',
    );
    const read = parseFlow(text).steps.filter((s) => s.action === 'network');
    expect(read.map((s) => throttleWords(s.args))).toEqual([
      'lossy',
      'delayMs=300 loss=5',
      'loss=100',
      'full',
    ]);
  });

  it("slows the whole device by the same names through setting network, and fails on one the device cannot make, with the device's words", async () => {
    const set: string[] = [];
    Object.assign(at.device, {
      settings: {
        get: () => Promise.resolve('full'),
        set: (name: string, value: string) => {
          if (value === 'flaky')
            return Promise.reject(
              new DeviceError(
                'UNSUPPORTED',
                "network flaky: no profile of an iPhone's resets a request now and then",
                "an app's own throttle makes it for that app, by the probe or appdyno's proxy",
              ),
            );
          set.push(`${name} ${value}`);
          return Promise.resolve(undefined);
        },
      },
    });
    const ctx = context();
    expect(
      (await flowsFor(ctx).replay(at.flowFile('setting network 3g\nsetting network lossy'))).passed,
    ).toBe(true);
    expect(set.slice(0, 2)).toEqual(['network 3g', 'network lossy']);
    const failed = await flowsFor(ctx).replay(at.flowFile('setting network flaky'));
    expect(failed.failure?.message).toMatch(
      /network flaky: no profile of an iPhone's resets a request/,
    );
    // the driver names no tool, and the call names the one that slows an app
    const told = await refusal(callerOf(ctx)('set_device', { name: 'network', value: 'flaky' }));
    expect(told.hint).toBe(
      "capture_network throttle flaky: an app's own throttle makes it for that app, by the probe or appdyno's proxy",
    );
    // the whole device is no capture's: no probe was started for it
    expect(at.probe.started).toEqual([]);
  });

  it('gives the probe each name as its numbers: a wait drawn between two, and a part of the requests lost', () => {
    expect(throttleOf('lossy')).toEqual({ delayMs: [50, 500], down: 0, up: 0, loss: 10 });
    expect(throttleOf('flaky')).toEqual({ delayMs: [0, 0], down: 0, up: 0, loss: 20 });
    expect(throttleOf(' LOSSY ')).toEqual(throttleOf('lossy'));
    // a wait is drawn in whole milliseconds, which no part of one is
    const part = throttleOf('delayMs=12.5');
    expect(part?.delayMs).toEqual([13, 13]);
    expect(new Link().waitMs(part, 0)).toBeGreaterThan(0);
  });
});
