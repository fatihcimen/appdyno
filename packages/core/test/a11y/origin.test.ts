import type { AuditIssue, AuditResult } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  familyOf,
  must,
  NoViewProbe,
  originEvidence,
  originOf,
  scanSummary,
  toolkitsOf,
  type OriginEvidence,
  type UiElement,
  type ViewTree,
} from '../../src/index.js';
import { labelled, recorded } from '../view-fixtures.js';
import { CONTEXT, el } from './screen.js';

/** The origin of the last element of `els`, read with `ev`. */
const last = (els: UiElement[], platform: 'ios' | 'android', ev: OriginEvidence = {}) =>
  originOf(els, els.length - 1, familyOf(els).ancestors, platform, ev);
const ROOT: UiElement = {
  type: 'android.widget.FrameLayout',
  rect: { x: 0, y: 0, width: 1080, height: 2400 },
};

// synthetic: the shapes a read of each gives, written here, not recorded
describe('the origin of an Android element', () => {
  it("is Compose by the flag on Compose's own node, whatever its class or the app", () => {
    const els = [
      ROOT,
      el('android.widget.Button', [0, 0, 100, 100], { compose: true, identifier: 'pay' }),
    ];
    expect(last(els, 'android', { app: 'React Native' })).toEqual({
      framework: 'Compose',
      by: 'semantics-id',
    });
  });

  it("is an engine's by a class of its own on the element or above it, and a web view's by its view", () => {
    const rn = [ROOT, el('com.facebook.react.views.view.ReactViewGroup', [0, 0, 100, 100])];
    expect(last(rn, 'android')).toEqual({ framework: 'React Native', by: 'class' });
    const flutter = [
      ROOT,
      el('io.flutter.embedding.android.FlutterView', [0, 0, 1080, 2400]),
      el('android.widget.Button', [0, 0, 100, 100], { parent: 1 }),
    ];
    expect(last(flutter, 'android')).toEqual({ framework: 'Flutter', by: 'class' });
    const web = [
      ROOT,
      el('android.webkit.WebView', [0, 0, 1080, 2400]),
      el('android.view.View', [0, 0, 100, 100], { parent: 1, clickable: true }),
    ];
    expect(last(web, 'android')).toEqual({ framework: 'web view', by: 'class' });
  });

  it("is the engine the app ships where a role's class tells nothing, as React Native's and Flutter's give", () => {
    const els = [ROOT, el('android.widget.Button', [0, 0, 100, 100], { identifier: 'add' })];
    expect(last(els, 'android', { app: 'React Native' })).toEqual({
      framework: 'React Native',
      by: 'app',
    });
    expect(last(els, 'android', { app: 'Flutter' })).toEqual({ framework: 'Flutter', by: 'app' });
  });

  it('is a view where Compose did not flag it and the app ships no engine, unless its id is bare', () => {
    const view = [
      ROOT,
      el('android.widget.ImageButton', [0, 0, 100, 100], { identifier: 'dev.app:id/pay' }),
    ];
    expect(last(view, 'android')).toEqual({ framework: 'Android views', by: 'class' });
    const nameless = [ROOT, el('android.widget.ImageButton', [0, 0, 100, 100])];
    expect(last(nameless, 'android')).toEqual({ framework: 'Android views', by: 'class' });
    // no layout file gives a bare id: a testID or a Flutter identifier, with no package read to say which
    const bare = [ROOT, el('android.widget.Button', [0, 0, 100, 100], { identifier: 'add' })];
    expect(last(bare, 'android')).toEqual({ framework: 'unknown', by: 'none' });
    expect(toolkitsOf('android', 'add')).toEqual(['React Native', 'Flutter']);
    expect(toolkitsOf('android', 'dev.app:id/pay')).toEqual(['Android views', 'Compose']);
  });

  it('of a finding with no element is what draws most of the screen, else unknown', () => {
    const none = (ev: OriginEvidence) => originOf([ROOT], undefined, () => [], 'android', ev);
    expect(none({ screen: 'Compose' })).toEqual({ framework: 'Compose', by: 'screen' });
    expect(none({ app: 'Flutter', screen: 'Compose' })).toEqual({
      framework: 'Flutter',
      by: 'app',
    });
    expect(none({})).toEqual({ framework: 'unknown', by: 'none' });
  });
});

describe('the origin of an iOS element', () => {
  const button = (x: number, y: number, width: number, height: number): UiElement[] => [
    { type: 'Application', rect: { x: 0, y: 0, width: 402, height: 874 } },
    el('Button', [x, y, width, height]),
  ];

  it('is unknown with no probe and no engine in the bundle: no tree tells SwiftUI from UIKit', () => {
    expect(last(button(16, 116, 370, 20.3), 'ios')).toEqual({ framework: 'unknown', by: 'none' });
    expect(toolkitsOf('ios', 'pay')).toEqual(['SwiftUI', 'UIKit']);
    expect(last(button(16, 116, 370, 20.3), 'ios', { app: 'Flutter' })).toEqual({
      framework: 'Flutter',
      by: 'app',
    });
  });

  it("is the probe's view under it, by the root it hangs from, on the fixture's UIKit screen as a probe read it", () => {
    // packages/core/test/fixtures/views-uikit.json, recorded on a simulator: no view there has an origin
    const views: ViewTree = { views: recorded(), truncated: false };
    const at = (id: string) =>
      must(
        views.views.find((v) => v.id === id),
        id,
      ).rect;
    const of = (id: string) => {
      const { x, y, width, height } = at(id);
      return last(button(x, y, width, height), 'ios', { views });
    };
    // in the app's own representable, under SwiftUI's navigation stack
    expect(of('uikit_label')).toEqual({ framework: 'UIKit', by: 'view-probe' });
    expect(of('uikit_badge')).toEqual({ framework: 'UIKit', by: 'view-probe' });
    // the back button SwiftUI's navigation stack made
    expect(of('BackButton')).toEqual({ framework: 'SwiftUI', by: 'view-probe' });
    // a probe that gives each view's origin is taken at its word
    const told = labelled();
    const { x, y, width, height } = at('uikit_label');
    expect(last(button(x, y, width, height), 'ios', { views: told })).toEqual({
      framework: 'UIKit',
      by: 'view-probe',
    });
  });
});

describe('what a device tells of whose views they are', () => {
  const ios = (views: () => Promise<ViewTree>) => ({ platform: 'ios' as const, views });

  it("reads a simulator's probe views, or the bundle's engine a refusal for want of a probe names", async () => {
    const tree: ViewTree = { views: [], truncated: false };
    expect(
      await originEvidence(
        ios(() => Promise.resolve(tree)),
        'app',
      ),
    ).toEqual({ views: tree });
    const refused = () => Promise.reject(new NoViewProbe('no probe', 'Flutter'));
    expect(await originEvidence(ios(refused), 'app')).toEqual({ app: 'Flutter' });
    const failed = () => Promise.reject(new Error('hung'));
    expect(await originEvidence(ios(failed), 'app')).toEqual({});
    // an iPhone has no views to read
    expect(await originEvidence({ platform: 'ios' }, 'app')).toEqual({});
  });

  it('asks an Android device what the app ships, and never fails the scan', async () => {
    const asked: string[] = [];
    const android = (answer: () => Promise<'React Native' | undefined>) => ({
      platform: 'android' as const,
      appFramework: (app: string) => {
        asked.push(app);
        return answer();
      },
    });
    expect(
      await originEvidence(
        android(() => Promise.resolve('React Native')),
        'dev.rn',
      ),
    ).toEqual({
      app: 'React Native',
    });
    expect(
      await originEvidence(
        android(() => Promise.reject(new Error('adb'))),
        'dev.rn',
      ),
    ).toEqual({});
    expect(
      await originEvidence(
        android(() => Promise.resolve(undefined)),
        undefined,
      ),
    ).toEqual({});
    expect(asked).toEqual(['dev.rn', 'dev.rn']);
  });
});

describe('a finding carries its key, origin and fix', () => {
  const nameless = (els: UiElement[], i: number): AuditIssue => {
    const r = must(els[i]?.rect, 'a rect');
    return {
      type: 'sufficientElementDescription',
      rule: 'name',
      message: 'clickable element without any text or content description',
      b: [r.x, r.y, r.x + r.width, r.y + r.height],
      element: {
        c: must(els[i], 'an element').type,
        ...(els[i]?.identifier && { id: els[i].identifier }),
      },
      source: 'appdyno',
    };
  };
  const observed = (issues: AuditIssue[]): AuditResult => ({
    engine: 'rules',
    truncated: false,
    elapsedMs: 1,
    issues,
  });

  it("in a React Native app on Android: its testID, the app's engine, accessibilityLabel, one hint line for both", () => {
    const els = [
      ROOT,
      el('android.view.ViewGroup', [40, 200, 120, 120], { identifier: 'add', clickable: true }),
      el('android.view.ViewGroup', [200, 200, 120, 120], { identifier: 'remove', clickable: true }),
    ];
    const { scan } = evaluate(observed([nameless(els, 1), nameless(els, 2)]), {
      ...CONTEXT,
      elements: els,
      app: { id: 'dev.appdyno.rnfixture' },
      origin: { app: 'React Native' },
    });
    expect(scan.issues.map((f) => [f.key, f.origin, f.fix])).toEqual([
      [
        { kind: 'id', value: 'add' },
        { framework: 'React Native', by: 'app' },
        { api: 'accessibilityLabel', framework: 'React Native', grep: 'testID="add"' },
      ],
      [
        { kind: 'id', value: 'remove' },
        { framework: 'React Native', by: 'app' },
        { api: 'accessibilityLabel', framework: 'React Native', grep: 'testID="remove"' },
      ],
    ]);
    const text = scanSummary(scan, { unit: 'dp' });
    expect(text.filter((l) => l.startsWith('fix '))).toEqual([
      'fix name: React Native accessibilityLabel',
    ]);
    // the finding's line keeps its key and says no API of its own
    expect(text.filter((l) => l.startsWith('F '))).toEqual([
      expect.stringMatching(/^F \w+ 4\.1\.2 certain control, no name id\/add$/) as unknown,
      expect.stringMatching(/^F \w+ 4\.1\.2 certain control, no name id\/remove$/) as unknown,
    ]);
  });

  it("in Compose: its test tag as a tag, testTag's words, and the same id as before", () => {
    const els = [
      ROOT,
      el('android.widget.Button', [40, 200, 120, 120], {
        identifier: 'pay',
        clickable: true,
        compose: true,
      }),
    ];
    const scanOf = (elements: UiElement[]) =>
      evaluate(observed([nameless(els, 1)]), { ...CONTEXT, elements }).scan;
    const scan = scanOf(els);
    const tagged = must(scan.issues[0], 'a finding');
    expect([tagged.key, tagged.origin, tagged.fix?.grep]).toEqual([
      { kind: 'testTag', value: 'pay' },
      { framework: 'Compose', by: 'semantics-id' },
      'testTag("pay")',
    ]);
    const text = scanSummary(scan, { unit: 'dp' });
    expect(text.filter((l) => /^[F?] /.test(l))).toEqual([
      expect.stringMatching(/ tag\/pay$/) as unknown,
    ]);
    expect(text).toContain(
      'fix name: Compose contentDescription of Icon or Image, or Modifier.semantics { contentDescription }',
    );
    // the key's kind is no part of the id
    const plain = els.map((e) => ({ ...e, compose: false }));
    expect(tagged.id).toBe(scanOf(plain).issues[0]?.id);
  });

  it("in Compose: a faint text's line keeps its words beside its tag, as an id's does", () => {
    const els = [
      ROOT,
      el('android.widget.TextView', [40, 200, 400, 40], {
        identifier: 'faint',
        text: 'Faint',
        compose: true,
      }),
    ];
    const { scan } = evaluate(
      observed([
        {
          type: 'contrast',
          rule: 'text-contrast',
          message: 'text contrast',
          b: [40, 200, 440, 240],
          element: { c: 'android.widget.TextView', t: 'Faint', id: 'faint' },
          source: 'appdyno',
          measured: {
            kind: 'contrast',
            ratio: 2.1,
            fg: '#999999',
            bg: '#FFFFFF',
            colours: 'pixels',
          },
        },
      ]),
      { ...CONTEXT, elements: els },
    );
    expect(scan.issues[0]?.key).toEqual({ kind: 'testTag', value: 'faint' });
    expect(scanSummary(scan, { unit: 'dp' }).filter((l) => l.startsWith('F '))).toEqual([
      expect.stringMatching(/ tag\/faint "Faint"$/) as unknown,
    ]);
  });

  it('on an iPhone, whose tree tells no toolkit: both, each named, in one line', () => {
    const els: UiElement[] = [
      { type: 'Application', rect: { x: 0, y: 0, width: 402, height: 874 } },
      el('Button', [16, 100, 20, 20], { identifier: 'close', clickable: true }),
    ];
    const { scan } = evaluate(observed([nameless(els, 1)]), {
      ...CONTEXT,
      platform: 'ios',
      unit: 'pt',
      elements: els,
    });
    expect(scan.issues[0]?.fix).toEqual({
      api: 'SwiftUI .accessibilityLabel(_:)',
      framework: 'unknown',
      alt: 'UIKit accessibilityLabel',
      grep: '.accessibilityIdentifier("close") or accessibilityIdentifier = "close"',
    });
    expect(scanSummary(scan, { unit: 'pt' })).toContain(
      'fix name: SwiftUI .accessibilityLabel(_:), or UIKit accessibilityLabel',
    );
  });
});
