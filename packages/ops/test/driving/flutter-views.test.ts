import {
  NoViewProbe,
  widgetsOf,
  type DartVmReach,
  type ScreenElement,
  type ViewTree,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { servedVm } from '@appdyno/testing/dart-vm.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree } from '@appdyno/testing/fake-screens.js';
import { placedWidgets } from '../../src/flutter-views.js';
import { connect } from './shared.js';

const SCREEN = { x: 0, y: 0, width: 1080, height: 2424 };

/** The emulator's views of the recorded app: Flutter draws on its own surface, in one view. */
const VIEWS: ViewTree = {
  truncated: false,
  views: [
    { class: 'com.android.internal.policy.DecorView', rect: SCREEN },
    { class: 'io.flutter.embedding.android.FlutterView', rect: SCREEN, parent: 0 },
    { class: 'io.flutter.embedding.android.FlutterSurfaceView', rect: SCREEN, parent: 1 },
  ],
};

/** Its second page as its accessibility tree read: "Back" twice, its own button's and the bar's. */
const SECOND_PAGE = tree([
  { c: 'android.widget.Button', d: 'Back', b: [432, 1294, 648, 1420], f: 19 },
  { c: 'android.widget.Button', d: 'Back', b: [11, 153, 137, 279], f: 19 },
  { c: 'android.view.View', d: 'Second page', b: [189, 179, 523, 252] },
]);

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

/** A Flutter app on the fake device, its VM service the recorded one, or `failing` for every call of it. */
async function flutterApp(failing?: DeviceError) {
  const served = await servedVm();
  close = served.close;
  const reached: string[] = [];
  const dartVm: DartVmReach = (app, f) => {
    reached.push(app);
    return failing ? Promise.reject(failing) : f(served.vm);
  };
  const web = { pages: () => Promise.resolve([]), evaluate: () => Promise.resolve(), dartVm };
  const d = Object.assign(new FakeDevice(), { views: () => Promise.resolve(VIEWS), web });
  d.fixture = SECOND_PAGE;
  return { d, reached };
}

describe('the element that shows a widget', () => {
  const element = (ref: string, label: string): ScreenElement => ({
    ref,
    role: 'button',
    label,
    name: label,
    nameKind: 'label',
    rect: { x: 0, y: 0, width: 10, height: 10 },
    x: 5,
    y: 5,
    flags: [],
  });

  it('is named where one widget alone has its words, whose own element is not taken by a widget of fewer', () => {
    const widgets = [
      { type: 'Text', text: 'Pay' },
      { type: 'Text', text: 'Pay now' },
      { type: 'Text', text: 'Total' },
    ];
    const list = [element('@a', 'Pay now'), element('@b', 'Total: 12'), element('@c', 'Pay')];
    expect(placedWidgets(widgets, list).map((w) => w.ref)).toEqual(['@c', '@a', '@b']);
    // "Pay" is in "Pay now" alone where no element is "Pay": that one, as no other widget has those words
    expect(placedWidgets(widgets.slice(0, 1), list.slice(0, 1))[0]?.ref).toBe('@a');
  });

  it('is none for words two widgets have, as a page under another, though the screen shows one', () => {
    const widgets = [
      { type: 'Text', text: 'Save' },
      { type: 'Text', text: 'Save' },
    ];
    expect(placedWidgets(widgets, [element('@s', 'Save')]).map((w) => w.ref)).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("a Flutter app's widgets in read_screen views", () => {
  it('follow its native views, each with where its code made it and the element that shows its words', async () => {
    const { d, reached } = await flutterApp();
    const { call } = await connect(d);
    const r = await call('read_screen', { views: true });
    const lines = r.text.split('\n');
    expect(lines.slice(0, 4)).toEqual([
      'framework: Flutter',
      'com.android.internal.policy.DecorView > io.flutter.embedding.android.FlutterView > io.flutter.embedding.android.FlutterSurfaceView 0,0 1080x2424',
      'Flutter widgets the app made, as built, a covered page\'s too (type file:line "text" @ref of the element that shows it):',
      'FixtureApp main.dart:13 > MaterialApp main.dart:20',
    ]);
    expect(reached).toEqual(['dev.app']);
    const shown = (words: string) => lines.find((l) => l.includes(`"${words}"`));
    // the second page's title is its one element; "Back" is two, so neither is named
    expect(shown('Second page')).toMatch(
      /^ {2}AppBar main\.dart:117 > Text main\.dart:117 "Second page" @\w+$/,
    );
    expect(shown('Back')).toBe(
      '  Center main.dart:118 > ElevatedButton main.dart:119 > Text main.dart:121 "Back"',
    );
    // the page under it is built, and shows nothing
    expect(shown('Send')).toBe('    ElevatedButton main.dart:71 > Text main.dart:73 "Send"');
    expect(r.data.widgets).toBeUndefined();
  });

  it('come as data with raw, each with its element and place, a secret kept off', async () => {
    const { d } = await flutterApp();
    const { call } = await connect(d, { policy: { secrets: ['Item 7'] } });
    const r = await call('read_screen', { views: true, raw: true });
    const title = r.data.widgets?.find((w) => w.text === 'Second page');
    expect(title).toMatchObject({ type: 'Text', source: 'main.dart:117' });
    expect(title?.ref).toMatch(/^@\w+$/);
    expect(title?.rect).toEqual({ x: 189, y: 179, width: 334, height: 73 });
    expect(r.data.widgets?.[0]).toEqual({ type: 'FixtureApp', source: 'main.dart:13' });
    expect(r.data.widgets?.filter((w) => w.text === '•••')).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain('Item 7');
  });

  it('are said not read, once a session, where the build has no VM service, and the views stand', async () => {
    const release = new DeviceError(
      'UNSUPPORTED',
      'dev.app is not debuggable, so it is no Flutter debug or profile build and has no Dart VM service: a release build has none',
    );
    const { d } = await flutterApp(release);
    const { call } = await connect(d);
    const first = (await call('read_screen', { views: true })).text.split('\n');
    expect(first).toHaveLength(3);
    expect(first[2]).toBe(`Flutter widgets not read: ${release.message}`);
    expect((await call('read_screen', { views: true })).text.split('\n')).toHaveLength(2);
  });

  it('leave the native views standing where the service answers what is not JSON, or no file a URL', async () => {
    const served = await servedVm();
    const garbled: DartVmReach = (_app, f) =>
      f({
        about: () => served.vm.about(),
        call: (method: string, params?: Record<string, string>) =>
          method === 'ext.flutter.inspector.getRootWidgetTree'
            ? Promise.reject(new SyntaxError('Unexpected token < in JSON'))
            : served.vm.call(method, params),
      } as unknown as Parameters<Parameters<DartVmReach>[1]>[0]);
    const { d } = await flutterApp();
    Object.assign(d.web, { dartVm: garbled });
    const { call } = await connect(d);
    const lines = (await call('read_screen', { views: true })).text.split('\n');
    expect(lines).toEqual([
      'framework: Flutter',
      'com.android.internal.policy.DecorView > io.flutter.embedding.android.FlutterView > io.flutter.embedding.android.FlutterSurfaceView 0,0 1080x2424',
      'Flutter widgets not read: Unexpected token < in JSON',
    ]);
    await served.close();
    // a creation location that is a bare path is said as it is
    const tree = {
      createdByLocalProject: true,
      widgetRuntimeType: 'Shop',
      creationLocation: { file: '/Users/dev/shop/lib/main.dart', line: 3 },
    };
    expect(widgetsOf(tree, ['/Users/dev/shop']).widgets).toEqual([
      { type: 'Shop', source: 'main.dart:3' },
    ]);
  });

  it("are read with no view probe in a simulator's Flutter app, which the probe's refusal says", async () => {
    const { d } = await flutterApp();
    const probe = new NoViewProbe(
      'dev.app runs without the view probe; app-level, by its bundle: Flutter. Which framework draws this screen, the probe tells',
      'Flutter',
    );
    Object.assign(d, { views: () => Promise.reject(probe) });
    const { call } = await connect(d);
    const r = await call('read_screen', { views: true });
    expect(r.text.split('\n').slice(0, 3)).toEqual([
      'framework: Flutter',
      'Flutter widgets the app made, as built, a covered page\'s too (type file:line "text" @ref of the element that shows it):',
      'FixtureApp main.dart:13 > MaterialApp main.dart:20',
    ]);
    expect(r.text.split('\n').at(-1)).toBe('native views: the view probe reads them');
    // one that gives none is refused as before, with why its widgets are not read beside
    const none: DartVmReach = () =>
      Promise.reject(new DeviceError('NOT_FOUND', "dev.app's log names no Dart VM service"));
    Object.assign(d.web, { dartVm: none });
    expect((await call('read_screen', { views: true })).text).toBe(
      `UNSUPPORTED: ${probe.message}; Flutter widgets not read: dev.app's log names no Dart VM service\nhint: launch_app restart:true probe:true puts it in`,
    );
  });

  it('are not read where the views are not Flutter, nor for one view by its selector', async () => {
    const { d, reached } = await flutterApp();
    Object.assign(d, {
      views: () =>
        Promise.resolve({
          truncated: false,
          views: [{ class: 'android.widget.FrameLayout', rect: SCREEN }],
        }),
    });
    const { call } = await connect(d);
    await call('read_screen', { views: true });
    expect(reached).toEqual([]);
  });
});
