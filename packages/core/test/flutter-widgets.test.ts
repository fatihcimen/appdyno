import { afterEach, describe, expect, it } from 'vitest';
import { servedVm, WIDGET_ANSWERS as RECORDED } from '@appdyno/testing/dart-vm.js';
import { DartVm, flutterWidgets, noVmService, vmAddressIn, widgetsOf } from '../src/index.js';

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

/** The recorded service, closed after the test. */
async function serve(answers?: Record<string, unknown>) {
  const served = await servedVm(answers);
  close = served.close;
  return served;
}

describe("a Flutter app's Dart VM service", () => {
  it('is found by the line the app logged as it started, the last one of an app started again', () => {
    const android =
      '11-21 23:11:50.676  3139  3330 I flutter : The Dart VM service is listening on http://127.0.0.1:34979/38Lc5vlKOSg=/';
    const simulator =
      '2026-11-21 23:28:36.112 Df Runner[42653:527a1da] (Flutter) flutter: The Dart VM service is listening on http://127.0.0.1:59673/_ZdXxjdKhOY=/';
    expect(vmAddressIn(android)).toEqual({ port: 34979, code: '38Lc5vlKOSg=' });
    expect(vmAddressIn(simulator)).toEqual({ port: 59673, code: '_ZdXxjdKhOY=' });
    expect(vmAddressIn(`${android}\n${simulator}`)).toEqual({ port: 59673, code: '_ZdXxjdKhOY=' });
    // a line that names another host is none: the service listens on the device's loopback alone
    expect(vmAddressIn(android.replace('127.0.0.1', '10.0.2.2'))).toBeUndefined();
    expect(vmAddressIn('I flutter : Using the Impeller rendering backend')).toBeUndefined();
  });

  it('is said missing as a release build, or as a line gone from the log, each with its own way on', () => {
    expect(noVmService('dev.shop', false)).toMatchObject({
      code: 'UNSUPPORTED',
      message:
        'dev.shop is not debuggable, so it is no Flutter debug or profile build and has no Dart VM service: a release build has none',
    });
    expect(noVmService('dev.shop', true)).toMatchObject({
      code: 'NOT_FOUND',
      hint: 'if it is a Flutter build, launch_app restart:true starts it again',
    });
  });

  it('refuses a call without the code its address holds', async () => {
    const { port } = await serve();
    await expect(DartVm.at({ port, code: 'wrong=' }).call('getVM')).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'the Dart VM service answered getVM 403',
    });
  });
});

describe("a Flutter app's own widgets", () => {
  it("are the summary tree of the app's package, which the inspector is told once, each with where it was made", async () => {
    const { vm, asked } = await serve();
    const { widgets, left } = await flutterWidgets(vm);
    expect(asked).toEqual([
      'getVM',
      'ext.flutter.inspector.isWidgetCreationTracked',
      'ext.flutter.inspector.getPubRootDirectories',
      'ext.flutter.inspector.getRootWidget',
      'ext.flutter.inspector.getChildrenSummaryTree',
      'ext.flutter.inspector.addPubRootDirectories',
      'ext.flutter.inspector.getRootWidgetTree',
      'ext.flutter.inspector.disposeGroup',
    ]);
    expect(left).toBe(0);
    expect(widgets.slice(0, 4)).toEqual([
      { type: 'FixtureApp', source: 'main.dart:13' },
      { type: 'MaterialApp', source: 'main.dart:20', parent: 0 },
      { type: 'HomePage', source: 'main.dart:20', parent: 1 },
      { type: 'Scaffold', source: 'main.dart:57', parent: 2 },
    ]);
    // the page under the second stays built, beside it
    const second = widgets.findIndex((w) => w.type === 'SecondPage');
    expect(widgets[second]).toEqual({ type: 'SecondPage', source: 'main.dart:79', parent: 1 });
    expect(widgets.filter((w) => w.text === 'Back')).toEqual([
      { type: 'Text', source: 'main.dart:121', text: 'Back', parent: second + 3 },
    ]);
    expect(widgets.map((w) => w.type)).not.toContain('RootWidget');
  });

  it('skip finding the package where the inspector has been told it', async () => {
    const { vm, asked } = await serve({
      ...RECORDED,
      getPubRootDirectories: { jsonrpc: '2.0', result: { result: ['/Users/dev/shop'] }, id: '' },
    });
    expect((await flutterWidgets(vm)).widgets).toHaveLength(61);
    expect(asked).not.toContain('ext.flutter.inspector.getRootWidget');
  });

  it('are refused by a build that records not where they are made, and by one with no inspector', async () => {
    const untracked = await serve({
      ...RECORDED,
      // as the simulator's build of flutter build ios --debug answered
      isWidgetCreationTracked: { jsonrpc: '2.0', result: { result: false }, id: '' },
    });
    await expect(flutterWidgets(untracked.vm)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message:
        "this debug build does not record where its widgets are made: flutter run's builds do; flutter build ios --debug's do not",
    });
    await close?.();
    const { isWidgetCreationTracked: _, ...profile } = RECORDED;
    await expect(flutterWidgets((await serve(profile)).vm)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message:
        "this build has no widget inspector, as a profile build has not: the widget tree is a debug build's",
    });
  });

  it('past a count, are the last built, the page on top, with the widgets they are in, and say how many are left', () => {
    const tree = (RECORDED.getRootWidgetTree as { result: { result: object } }).result.result;
    const all = widgetsOf(tree, ['/Users/dev/shop']).widgets;
    const { widgets, left } = widgetsOf(tree, ['/Users/dev/shop'], 3);
    // the second page is built after the first: its last three, each in the same widgets as in the whole
    const own = (ws: typeof all) => ws.map(({ parent: _, ...w }) => w);
    expect(own(widgets.slice(-3))).toEqual(own(all.slice(-3)));
    const chain = (ws: typeof all, i: number): string[] => {
      const w = ws[i];
      return w ? [w.type, ...(w.parent === undefined ? [] : chain(ws, w.parent))] : [];
    };
    expect(chain(widgets, widgets.length - 1)).toEqual(chain(all, all.length - 1));
    expect(widgets.every((w, i) => w.parent === undefined || w.parent < i)).toBe(true);
    expect(left).toBe(all.length - widgets.length);
  });
});
