import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must, type LogsAnswer } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { SPAN_ID, spanId, spansOf, type ReadLine, type SpansFrom } from '../src/watch/spans.js';

const FROM = 1_795_000_000_000;
const CLOCK = { offsetMs: 40, boundMs: 3 };

const transcript = (name: string) =>
  readFileSync(join(import.meta.dirname, 'fixtures/runner-output', name), 'utf8').split('\n');

/** A command's output as read on this Mac: a line every `stepMs`, from the run's start. */
const readEvery = (lines: string[], stepMs: number): ReadLine[] =>
  lines.map((text, i) => ({ at: FROM - CLOCK.offsetMs + i * stepMs, text }));

const run = (over: Partial<SpansFrom>): SpansFrom => ({
  from: FROM,
  to: FROM + 60_000,
  name: 'checkout',
  clock: CLOCK,
  ...over,
});

describe('a span id', () => {
  it('is any name in the step form: lowercase words joined by dots', () => {
    expect(spanId('MarkedTests.ListTests.test_Open_2Times')).toBe(
      'markedtests.listtests.test_open_2times',
    );
    expect(spanId('com.example.list.ListTest.opens_2Times[0]')).toBe(
      'com.example.list.listtest.opens_2times_0',
    );
    expect(spanId('Checkout Pay..Now!')).toBe('checkout_pay.now');
    for (const id of ['markedtests.listtests.test_open_2times', 'checkout_pay.now'])
      expect(SPAN_ID.test(id)).toBe(true);
    expect(spanId('...')).toBe('');
  });
});

describe('marks', () => {
  it("in the app's log are on the device's clock, to the ms", () => {
    const spans = spansOf(
      run({
        log: {
          source: 'fake',
          lines: [
            'D/App: APPDYNO_MARK checkout.pay begin',
            'I/App: something else',
            'D/App: APPDYNO_MARK checkout.pay end',
          ],
          marks: [{ at: FROM + 1_000 }, { at: FROM + 1_500 }, { at: FROM + 2_000 }],
        },
      }),
    );
    expect(spans).toEqual([
      { id: 'checkout.pay', at: FROM + 1_000, ms: 1_000, withinMs: 1, by: 'log' },
    ]);
  });

  it("on the command's output are read on this Mac and moved by the clock, as far as it is known", () => {
    const spans = spansOf(
      run({
        output: [
          { at: FROM + 1_000, text: 'APPDYNO_MARK list.load begin' },
          { at: FROM + 1_700, text: 'APPDYNO_MARK list.load end' },
        ],
      }),
    );
    expect(spans).toEqual([
      { id: 'list.load', at: FROM + 1_040, ms: 700, withinMs: 3, by: 'stdout' },
    ]);
  });

  it("are the log's where a mark is in both, as a runner prints what the app logs", () => {
    const spans = spansOf(
      run({
        log: {
          source: 'fake',
          lines: ['APPDYNO_MARK a begin', 'APPDYNO_MARK a end'],
          marks: [{ at: FROM + 100 }, { at: FROM + 300 }],
        },
        output: [
          { at: FROM + 150, text: 'xctest[1:2] APPDYNO_MARK a begin' },
          { at: FROM + 380, text: 'xctest[1:2] APPDYNO_MARK a end' },
        ],
      }),
    );
    expect(spans.map((s) => [s.id, s.by, s.ms])).toEqual([['a', 'log', 200]]);
  });

  it('that come again are a span each time, and one begun inside another of its id closes first', () => {
    const lines = ['a begin', 'a end', 'a begin', 'a begin', 'a end', 'a end'];
    const spans = spansOf(
      run({ output: lines.map((l, i) => ({ at: FROM + i * 100, text: `APPDYNO_MARK ${l}` })) }),
    );
    expect(spans.map((s) => [s.at - FROM - CLOCK.offsetMs, s.ms])).toEqual([
      [0, 100],
      [200, 300],
      [300, 100],
    ]);
  });

  it('with no end are closed at the end of the run, and say so; an end with no begin is no span', () => {
    const spans = spansOf(
      run({
        output: [
          { at: FROM + 500, text: 'APPDYNO_MARK late end' },
          { at: FROM + 1_000, text: 'APPDYNO_MARK cart.open begin' },
        ],
      }),
    );
    expect(spans).toEqual([
      {
        id: 'cart.open',
        at: FROM + 1_040,
        ms: 60_000 - 1_040,
        withinMs: 3,
        by: 'stdout',
        open: 'no end was written: closed at the end of the run',
      },
    ]);
  });
});

describe("a runner's cases", () => {
  // `xcodebuild test` of a Swift package on an iOS 26.5 simulator (Xcode 26.5, 17F42), each line with when this Mac read
  // it, and the app's log read beside it: a case that crashed, then three, one failing with marks in its log, one with
  // marks on its output. Only the project's folder is renamed.
  const recorded = JSON.parse(
    readFileSync(join(import.meta.dirname, 'fixtures/runner-output/xcodebuild-test.json'), 'utf8'),
  ) as { output: ReadLine[]; log: LogsAnswer };
  const first = must(recorded.output[0], 'a line').at;
  // a simulator's clock is this Mac's
  const xcodebuild = spansOf({
    from: first,
    to: first + 60_000,
    name: 'marked',
    clock: { offsetMs: 0, boundMs: 1 },
    ...recorded,
  });
  const at = (id: string) =>
    must(
      xcodebuild.find((s) => s.id === id),
      id,
    );

  it("are XCTest's, by class and method, as long as the runner counted them, with the marks inside them", () => {
    expect(xcodebuild.map((s) => [s.id, s.by, s.ms])).toEqual([
      ['markedtests.crashtests.testcrashesonpurpose', 'xctest', 3_134],
      ['markedtests.listtests.test_open_2times', 'xctest', 304],
      // the app logged these, and the runner printed them too: they are the log's
      ['list.load', 'log', 501],
      ['markedtests.listtests.testfailsonpurpose', 'xctest', 746],
      ['list.scroll', 'stdout', 1_009],
      ['markedtests.listtests.testscrollslist', 'xctest', 1_008],
    ]);
    const passed = at('markedtests.listtests.testscrollslist');
    // its two lines were read 1011 ms apart where the runner counted 1008: that far off at least
    expect(passed.withinMs).toBe(1 + 3);
    expect(passed.at + passed.ms).toBe(first + 5_214);
    // the mark printed inside the case lies inside it, as far as either can be placed
    const scrolled = at('list.scroll');
    expect(scrolled.at).toBeGreaterThanOrEqual(passed.at - passed.withinMs);
    expect(scrolled.at + scrolled.ms).toBeLessThanOrEqual(passed.at + passed.ms);
  });

  it('that crashed end where the runner says its process stopped, and say so', () => {
    expect(at('markedtests.crashtests.testcrashesonpurpose')).toMatchObject({
      at: first,
      open: 'its test process stopped first, by a crash or a time-out: closed there',
    });
  });

  // written from the format `am instrument -r` prints (AndroidJUnitRunner), not captured: no emulator was free for it
  const instrumentation = transcript('am-instrument-r.txt');

  it("are an instrumentation's, by class and test, from its begin and end statuses", () => {
    const spans = spansOf(run({ output: readEvery(instrumentation, 10) }));
    expect(spans.map((s) => [s.id, s.by, s.ms, s.open])).toEqual([
      ['com.example.list.listtest.scrollslist', 'instrumentation', 70, undefined],
      ['com.example.list.listtest.opens_2times_0', 'instrumentation', 160, undefined],
      [
        'com.example.list.crashtest.crashesonpurpose',
        'instrumentation',
        10,
        'its test process stopped first, by a crash or a time-out: closed there',
      ],
    ]);
  });

  it('take a status of a test still under way for no end', () => {
    const status = (test: string, code: number) => [
      'INSTRUMENTATION_STATUS: class=com.example.list.ListTest',
      `INSTRUMENTATION_STATUS: test=${test}`,
      `INSTRUMENTATION_STATUS_CODE: ${code}`,
    ];
    const lines = [...status('loads', 1), ...status('loads', 2), ...status('loads', 0)];
    expect(spansOf(run({ output: readEvery(lines, 10) })).map((s) => [s.id, s.ms])).toEqual([
      ['com.example.list.listtest.loads', 60],
    ]);
  });

  it('are not read from any other output: the run is one span, named as asked', () => {
    const other = [
      '> Task :app:connectedDebugAndroidTest',
      'Starting 3 tests on emulator-5554',
      'BUILD SUCCESSFUL',
    ];
    expect(spansOf(run({ output: readEvery(other, 10) }))).toEqual([
      { id: 'checkout', at: FROM, ms: 60_000, withinMs: 0, by: 'run' },
    ]);
    expect(spansOf(run({ name: '' }))[0]?.id).toBe('run');
  });
});
