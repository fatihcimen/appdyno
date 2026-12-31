import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { PLATFORMS } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');
const packages = join(root, 'packages');

/**
 * Outside the drivers, the files that name a platform, and so all a new one can have to touch: a table keyed by
 * `Platform` fails to compile until it has the new one, and the driver's ports are each held whole by the compiler.
 */
const NAMES_A_PLATFORM = [
  // which of the sample's files a device takes: each platform's is its own build
  'packages/appdyno/src/demo-command.ts',
  // what is published needs no other package's types: it fails to compile until it names a device's new platform
  'packages/appdyno/src/device-types.ts',
  'packages/appdyno/src/main.ts',
  // a listed device's platform, by its serial, for the end of an install
  'packages/appdyno/src/setup.ts',
  // what the end of an install calls a phone: an iPhone, or an Android phone
  'packages/cli/src/install-end.ts',
  // whose API an element is set through, by what each tells: iOS's probe's views, Android's ids that no layout gave
  'packages/core/src/a11y/origin.ts',
  // a design frame is judged as the screen whose unit it is in: pt an iPhone's, dp an Android one's
  'packages/core/src/design/frame-a11y.ts',
  // the device's own types, as what is published
  'packages/core/src/device.ts',
  'packages/core/src/native.ts',
  // a flow's `only` keeps a step to one platform, by its name
  'packages/flows/src/format.ts',
  // the kinds of device the tested page records runs on, a phone's by its platform
  'packages/hub/src/path-verified.ts',
  // the text size nearest 200 %: iOS names its sizes and its own audit steps through them, Android gives a scale
  'packages/ops/src/a11y-sweep.ts',
  // what the probe's rules reach: the clients it sees are each platform's own
  'packages/ops/src/network-set.ts',
  // a simulator has no lock screen to save a passcode for, where an emulator has one
  'packages/ops/src/passcode.ts',
  // an Android phone times its own starts, so this Mac's load is not in them; an iPhone's are timed from here
  'packages/ops/src/perf/keep-run.ts',
  'packages/perf/src/dashboard/format.ts',
  'packages/perf/src/dashboard/measures.ts',
  'packages/perf/src/vitals.ts',
  // what an accessibility scan was of, by the wire's names: messages.ts imports this file, so it cannot import them
  'packages/protocol/src/a11y.ts',
  'packages/protocol/src/messages.ts',
];

const sourcesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sourcesIn(p);
    return p.endsWith('.ts') ? [p] : [];
  });

const inPackages = (keep: (name: string) => boolean) =>
  readdirSync(packages)
    .filter((p) => keep(p))
    .flatMap((p) => sourcesIn(join(packages, p, 'src')))
    .map((file) => ({ name: relative(root, file), text: readFileSync(file, 'utf8') }));

const words = PLATFORMS.join('|');
/** A platform as a value, as a key of a table, or leading a kind of device. */
const NAME = new RegExp(`['"](${words})['"-]|\\b(${words}):\\s*['"\`]`);
const named = (text: string) => NAME.test(text);

describe('a new platform', () => {
  // a fake is a device of one platform, as a driver's is
  const shared = inPackages((p) => !p.startsWith('driver-') && p !== 'testing');

  it('is named only by the files listed', () => {
    expect(shared.length).toBeGreaterThan(100);
    const naming = shared.filter((f) => named(f.text)).map((f) => f.name);
    expect(naming.sort()).toEqual(NAMES_A_PLATFORM);
  });

  it('is never told by what it is not', () => {
    const negated = shared.filter((f) => /platform\s*!==/.test(f.text)).map((f) => f.name);
    expect(negated).toEqual([]);
  });

  it('sees a name however it is written', () => {
    expect(named("x === 'ios'")).toBe(true);
    expect(named("'android-virtual': 'x'")).toBe(true);
    expect(named("{ android: 'Android' }")).toBe(true);
    expect(named('{\n  ios:\n    "only the app\'s"')).toBe(true);
    expect(named('android.widget.Button')).toBe(false);
  });
});

describe("a platform's tools", () => {
  /** What is no driver's, and may still name one: a kind of source, or what a person is told to run. */
  const NAMES_A_TOOL = [
    'packages/core/src/mirror/need.ts',
    'packages/core/src/mirror/port.ts',
    'packages/core/src/usb.ts',
  ];
  const TOOL = /\b(adb|simctl|devicectl)\b/;

  it('are named by a driver, and by the few listed', () => {
    const shared = inPackages((p) =>
      ['core', 'flows', 'mcp', 'ops', 'perf', 'protocol'].includes(p),
    );
    expect(shared.length).toBeGreaterThan(100);
    const naming = shared.filter((f) => TOOL.test(f.text)).map((f) => f.name);
    expect(naming.sort()).toEqual(NAMES_A_TOOL);
  });

  it('are seen however they are written', () => {
    expect(TOOL.test("source === 'adb'")).toBe(true);
    expect(TOOL.test('xcrun simctl delete x')).toBe(true);
    expect(TOOL.test('a shadow in the padding')).toBe(false);
  });
});

describe('a driver', () => {
  it('words no tool by its name: that is for the operations to say', () => {
    const ops = Object.keys(opsFor(new ServerContext(DEFAULT_POLICY, [])));
    const tools = ops.filter((o) => o.includes('_'));
    expect(tools.length).toBeGreaterThan(10);
    const said = inPackages((p) => p.startsWith('driver-')).flatMap((f) =>
      tools.filter((t) => new RegExp(`\\b${t}\\b`).test(f.text)).map((t) => `${f.name}: ${t}`),
    );
    expect(said).toEqual([]);
  });
});
