import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assert, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { ERROR_CODES, RPC_CODES, codeOfRpc, rpcCode } from '../src/errors.js';
import {
  FRAME_BINARY,
  FRAME_JSON,
  FRAME_VIDEO,
  MAX_FRAME_BYTES,
  VIDEO_HEADER_BYTES,
} from '../src/frame.js';
import { keyOfUsage, KEYS } from '../src/keys.js';
import { METHODS, NOTIFICATIONS, PROTOCOL, type Notification } from '../src/messages.js';
import { NODE_FLAGS } from '../src/tree.js';

const read = (path: string) => readFileSync(join(import.meta.dirname, '../../..', path), 'utf8');

const AGENT = 'android/agent/src/main/kotlin/dev/appdyno/agent';
const CORE = 'ios/RunnerCore/Sources/RunnerCore';

/** The codes an agent may send: the host's own come after these. */
const WIRE_CODES = ERROR_CODES.slice(0, ERROR_CODES.indexOf('INTERNAL') + 1);

const inside = (text: string, open: RegExp, close: string) => {
  const m = open.exec(text);
  if (!m) throw new Error(`no ${open.source}`);
  const start = m.index + m[0].length;
  return text.slice(start, text.indexOf(close, start));
};

/** What a constant of a native file comes to, written as a number or as a product. */
const valueOf = (text: string, name: string) => {
  const [, value] = new RegExp(`\\b${name} = ([\\d *]+)`).exec(text) ?? [];
  if (!value) throw new Error(`no ${name}`);
  return value.split('*').reduce((all, n) => all * Number(n), 1);
};

/** The group of each match of `of`, which has one. */
const read$ = (text: string, of: RegExp) =>
  [...text.matchAll(of)].map(([, group]) => {
    assert(group !== undefined, `${of.source} has a group`);
    return group;
  });

const quoted = (text: string) => [...text.matchAll(/"(\w+)"/g)].map((m) => m[1]);

describe('what is written three times', () => {
  it('the Android agent has the wire error codes in their order', () => {
    expect(quoted(inside(read(`${AGENT}/Errors.kt`), /ERROR_CODES = listOf\(/, ')'))).toEqual(
      WIRE_CODES,
    );
  });

  it('the iOS runner has the wire error codes in their order', () => {
    expect(quoted(inside(read(`${CORE}/Errors.swift`), /errorCodes = \[/, ']'))).toEqual(
      WIRE_CODES,
    );
  });

  it('each error code keeps the number it has had on the wire, on the host and on both agents', () => {
    // as released: a number here changes only by a new line at the end
    expect(RPC_CODES).toEqual({
      TIMEOUT: -32000,
      CANCELLED: -32001,
      DEVICE_GONE: -32002,
      AGENT_UNAVAILABLE: -32003,
      AGENT_CONFLICT: -32004,
      AGENT_VERSION_MISMATCH: -32005,
      UNSUPPORTED: -32006,
      PERMISSION_REQUIRED: -32007,
      NOT_FOUND: -32008,
      NO_FOCUS: -32009,
      APP_NOT_RUNNING: -32010,
      POLICY_DENIED: -32011,
      INVALID_ARGUMENT: -32012,
      STALE: -32013,
      SCREEN_OFF: -32014,
      INTERNAL: -32015,
      AMBIGUOUS: -32016,
      CHECK_FAILED: -32017,
      BUILD_FAILED: -32018,
      DEVICE_CLAIMED: -32019,
      DEVICE_LOCKED: -32020,
      OFFLINE: -32021,
      APP_STOPPED: -32022,
    });
    expect(Object.keys(RPC_CODES)).toEqual([...ERROR_CODES]);
    expect(new Set(Object.values(RPC_CODES)).size).toBe(ERROR_CODES.length);
    for (const code of ERROR_CODES) expect(codeOfRpc(rpcCode(code))).toBe(code);
    expect(codeOfRpc(-31999)).toBe('INTERNAL');
    // an agent numbers a code by its place in its own list
    for (const [file, open, close] of [
      [`${AGENT}/Errors.kt`, /ERROR_CODES = listOf\(/, ')'],
      [`${CORE}/Errors.swift`, /errorCodes = \[/, ']'],
    ] as const)
      expect(quoted(inside(read(file), open, close)).map((_, i) => -32000 - i)).toEqual(
        WIRE_CODES.map(rpcCode),
      );
  });

  it('the Android agent numbers every node flag as the host does', () => {
    const block = inside(read(`${AGENT}/LayoutHash.kt`), /object Flags \{/, '}');
    const named = Object.fromEntries(
      [...block.matchAll(/const val (\w+) = (\d+)/g)].map(([, name, value]) => {
        assert(name !== undefined);
        return [
          name.toLowerCase().replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
          Number(value),
        ];
      }),
    );
    expect(named).toEqual(NODE_FLAGS);
  });

  it('the iOS runner numbers the node flags it uses as the host does', () => {
    const block = inside(read(`${CORE}/Layout.swift`), /enum Flag \{/, '}');
    const named = [...block.matchAll(/(\w+) = (\d+)/g)];
    expect(named.length).toBeGreaterThan(0);
    for (const [, name, value] of named)
      expect(NODE_FLAGS[name as keyof typeof NODE_FLAGS]).toBe(Number(value));
  });

  it('the Android agent has every key', () => {
    expect(quoted(inside(read(`${AGENT}/Input.kt`), /val KEYS = mapOf\(/, '\n        )'))).toEqual([
      ...KEYS,
    ]);
  });

  it('the iOS runner has every key but those a phone has no way to press', () => {
    const device = read('ios/Runner/DeviceActions.swift');
    const keyboard = quoted(inside(device, /keyboard: \[String: XCUIKeyboardKey\] = \[/, ']'));
    // the keyboard's keys, then the device's own buttons
    const cases = read$(
      inside(
        inside(device, /func press\(_ name: String\) throws/, '\n    }\n'),
        /switch name \{/,
        'default:',
      ),
      /case (.+):/g,
    ).flatMap((c) => quoted(c));
    expect([...new Set([...keyboard, ...cases])].sort()).toEqual(
      KEYS.filter((k) => k !== 'back' && k !== 'appSwitch').sort(),
    );
  });

  it('the Mac keyboard sends the usage of every key it has', () => {
    const table = inside(
      read('mac/Viewer/Input.m'),
      /MVUsageOfKeyCode\(uint16_t keyCode\) \{/,
      'default:',
    );
    const usages = [...table.matchAll(/return (0x[0-9a-f]+);/g)].map((m) => Number(m[1]));
    const named = [
      'enter',
      'escape',
      'delete',
      'tab',
      'arrowUp',
      'arrowDown',
      'arrowLeft',
      'arrowRight',
    ];
    expect(named.filter((k) => !usages.some((u) => keyOfUsage(u) === k))).toEqual([]);
  });

  it('the Android agent frames as the host does', () => {
    const frames = read(`${AGENT}/Frames.kt`);
    expect(valueOf(frames, 'FRAME_JSON')).toBe(FRAME_JSON);
    expect(valueOf(frames, 'FRAME_BINARY')).toBe(FRAME_BINARY);
    expect(valueOf(frames, 'FRAME_VIDEO')).toBe(FRAME_VIDEO);
    expect(valueOf(frames, 'VIDEO_HEADER_BYTES')).toBe(VIDEO_HEADER_BYTES);
    expect(valueOf(frames, 'MAX_FRAME_BYTES')).toBe(MAX_FRAME_BYTES);
  });

  it('the iOS runner frames as the host does', () => {
    const frames = read(`${CORE}/Frames.swift`);
    expect(valueOf(frames, 'maxFrameBytes')).toBe(MAX_FRAME_BYTES);
    expect(frames).toContain(`header(payload.count, ${FRAME_JSON})`);
    expect(frames).toContain(`header(data.count + 4, ${FRAME_BINARY})`);
  });

  it('the viewer reads frames as the host writes them', () => {
    const stream = read('mac/Viewer/SourceStream.m');
    expect(valueOf(stream, 'kFrameJson')).toBe(FRAME_JSON);
    expect(valueOf(stream, 'kFrameVideo')).toBe(FRAME_VIDEO);
    expect(valueOf(stream, 'kVideoHeader')).toBe(VIDEO_HEADER_BYTES);
    expect(valueOf(stream, 'kMaxFrame')).toBe(MAX_FRAME_BYTES);
  });

  it('an export to Maestro goes by the keys there are', () => {
    const table = inside(read('packages/flows/src/maestro.ts'), /MAESTRO_KEYS: .* = \{/, '}');
    const named = read$(table, /^\s*(\w+):/gm);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((k) => !(KEYS as readonly string[]).includes(k))).toEqual([]);
  });

  it('both agents wait alike after a touch that changed nothing', () => {
    const kotlin = /INERT_QUIET_MS = (\d+)L/.exec(read(`${AGENT}/Settling.kt`));
    const swift = /inertQuietMs = (\d+)/.exec(read(`${CORE}/Settler.swift`));
    expect(kotlin?.[1]).toBeDefined();
    expect(kotlin?.[1]).toBe(swift?.[1]);
  });

  it('the host calls a region cut at an edge by the tile the viewer looks in', () => {
    const [tile] = read$(read('mac/Viewer/Motion.m'), /MVTile = (\d+)/g);
    const [width] = read$(read('mac/Viewer/Watch.m'), /MVWatchWidth = (\d+)/g);
    const [edge] = read$(read('packages/ops/src/watch.ts'), /const EDGE = ([\d.]+)/g);
    assert(tile && width && edge);
    expect(Number(edge)).toBeCloseTo(Number(tile) / Number(width), 2);
  });

  it('all speak one version', () => {
    expect(read(`${AGENT}/Errors.kt`)).toContain(`PROTOCOL_MAJOR = ${PROTOCOL.major}\n`);
    expect(read(`${CORE}/Errors.swift`)).toContain(`protocolMajor = ${PROTOCOL.major}\n`);
    expect(read('mac/Viewer/SourceStream.m')).toContain(`@"protocol": @${PROTOCOL.major}}`);
  });
});

describe('the stream, which a viewer speaks to the agent with no host between them', () => {
  const VIEWER = 'mac/Viewer/SourceStream.m';
  const names = (path: string) => [...new Set(read$(read(path), /["'](stream\.\w+)["']/g))];
  const fields = (name: Notification) =>
    Object.keys((NOTIFICATIONS[name] as unknown as z.ZodObject).shape);

  // a phone's stream holds its own writer to these, in its own folder, which can go whole
  it.each([VIEWER, `${AGENT}/Stream.kt`, `${AGENT}/Server.kt`])(
    '%s says no name the protocol has not got',
    (path) => {
      const known = [...Object.keys(METHODS), ...Object.keys(NOTIFICATIONS)];
      expect(names(path).length).toBeGreaterThan(0);
      expect(names(path).filter((name) => !known.includes(name))).toEqual([]);
    },
  );

  it('the viewer asks by the names of the table, and hears every notification', () => {
    const asked = read$(read(VIEWER), /sendMethod:@"([\w.]+)"/g);
    expect(asked.filter((m) => !(m in METHODS))).toEqual([]);
    expect(asked).toEqual(expect.arrayContaining(['stream.start', 'stream.clock']));
    const heard = read$(read(VIEWER), /isEqual:@"(stream\.\w+)"/g);
    expect(heard.sort()).toEqual(Object.keys(NOTIFICATIONS).sort());
  });

  it('the viewer reads no field a notification has not got', () => {
    const viewer = read(VIEWER);
    expect(
      read$(viewer, /info\[@"(\w+)"\]/g).filter((f) => !fields('stream.info').includes(f)),
    ).toEqual([]);
    const [[turns], [end]] = [fields('stream.turns'), fields('stream.end')];
    assert(turns && end);
    expect(viewer).toContain(`[@"params"][@"${turns}"]`);
    expect(viewer).toContain(`[@"params"][@"${end}"]`);
  });

  it('the viewer reads its clock by the field the table has', () => {
    const clock = METHODS['stream.clock'].result as unknown as z.ZodObject;
    const [field] = Object.keys(clock.shape);
    assert(field);
    expect(read(VIEWER)).toContain(`[@"result"][@"${field}"]`);
  });

  it('the Android agent reads the whole of a start, and nothing else', () => {
    const from = inside(
      read(`${AGENT}/Stream.kt`),
      /fun from\(p: JSONObject\) = StreamRequest\(/,
      '\n        )',
    );
    const start = METHODS['stream.start'].params as unknown as z.ZodObject;
    expect(read$(from, /p\.opt\w+\("(\w+)"/g).sort()).toEqual(Object.keys(start.shape).sort());
  });
});

describe('a turn put back under the home screen, by the agent and by the host', () => {
  const held = read(`${AGENT}/HeldSettings.kt`);
  const dump = read('packages/driver-android/src/window-dump.ts');
  /** What each side reads what is in front by: a constant of its own, which the rest names. */
  const ofAgent = inside(held, /const val FOCUSED_APP =\s*"/, '"\n\n').replaceAll(/" \+\s*"/g, '');
  const filled = (text: string): string =>
    text.replaceAll(/\$\{([A-Z_]+)\}/g, (_, name: string) =>
      filled(inside(dump, new RegExp(`const ${name} = ['\`]`), ';\n').slice(0, -1)),
    );
  const ofHost = filled('${FOCUSED_APP_READ}');
  const agent = inside(held, /val UNDER_HOME = /, '\n    }').replaceAll('$FOCUSED_APP', ofAgent);
  const host = read('packages/driver-android/src/home-turn.ts').replaceAll(
    /\$\{FOCUSED_APP_READ\}|\bFOCUSED_APP_READ,/g,
    () => ofHost,
  );
  /** What each side writes of it, by what it is: one changed alone puts a turn back that the other's next app undoes. */
  const said = (text: string, sdk: RegExp) => ({
    from: read$(text, sdk),
    home: read$(text, /(cmd package resolve-activity [^)']*tail -n 1)/g),
    front: read$(text, /(dumpsys window displays [^)]*?mFocusedApp)/g),
    leave: read$(
      text.replaceAll(/" \+\s*"/g, ''),
      /(settings put system accelerometer_rotation 1; for n in 1 2; do timeout 5 am start .*?; done)/g,
    ),
    // from the page alone: an app that opened meanwhile stays in front
    back: read$(
      text.replaceAll('\\"', '"').replaceAll(/" \+\s*"/g, ''),
      /(\*" com\.android\.settings\/"\*\) input keyevent \w+;; esac)/g,
    ),
  });

  it('asks the same of the device, and leaves the home screen the same way', () => {
    const asked = said(agent, /ro\.build\.version\.sdk\).* -ge (\d+)/g);
    // what is in front is asked before the page and after it
    for (const [what, words] of Object.entries(asked))
      expect(words, what).toHaveLength(what === 'front' ? 2 : 1);
    expect(said(host, /KEEPS_FROM = (\d+)/g)).toEqual(asked);
  });
});

describe('a turn a host put back, which the agent hears of from the device', () => {
  it('is said and read by one name, the rotation before the lock', () => {
    const agent = read(`${AGENT}/HeldSettings.kt`);
    const host = read('packages/driver-android/src/rotation.ts');
    const [name] = read$(host, /PUT_BACK = '([\w.]+)'/g);
    expect(read$(agent, /PUT_BACK = "([\w.]+)"/g)).toEqual([name]);
    // a value of its own shape would never be the one the agent wrote down
    expect(host).toContain("setprop ${PUT_BACK} '${screen.turn} ${screen.lock}'");
    expect(read$(read(`${AGENT}/Turns.kt`), /ROTATION = listOf\((.*)\)/g)).toEqual([
      '"user_rotation", "accelerometer_rotation"',
    ]);
  });
});
