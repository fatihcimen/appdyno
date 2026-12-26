import { readFileSync } from 'node:fs';
import { connect, createServer, type AddressInfo, type Server } from 'node:net';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import {
  androidViews,
  HOLDS_COMPOSE,
  NOT_DEBUGGABLE,
  PLACED_BY_COMPOSE,
} from '../src/view-placing.js';

/**
 * fixtures/layout/*.txt are what VIEWS_READ printed on our API 36 emulator (Google APIs, arm64) for the fixture's
 * layouts and Compose screens, with only the lines it reads kept; each *.json is what the debug build's VM answered
 * the read of one view's layout parameters there, packet by packet as the socket carried them, base64: a command's
 * set, its number, its data, the answer's data and its error where it gave one. A Fields answer keeps only the fields
 * the read asks for.
 */
const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, 'fixtures/layout', name), 'utf8');
type Packet = [number, number, string, string, number?];
type Recorded = { at: number; packets: Packet[] }[];

/** What the read may ask of a VM: none of it holds a thread, sets an event or calls the app's code. */
const READS = new Set(['1/7', '1/2', '2/1', '2/4', '2/6', '3/1', '9/1', '9/2', '10/1', '13/2']);

let servers: Server[] = [];
afterEach(() => {
  for (const s of servers) s.close();
  servers = [];
});

/**
 * A VM that answers each connection with the recorded read of that turn, as the app's did; what it was never asked
 * it answers as an object gone (INVALID_OBJECT). What each connection asked, `set/cmd` in order.
 */
function replaying(reads: Recorded) {
  const asked: string[][] = [];
  let turn = 0;
  const server = createServer((s) => {
    const answers = new Map(
      (reads[turn++]?.packets ?? []).map(([set, cmd, data, reply, error]) => [
        `${String(set)}/${String(cmd)}/${data}`,
        { reply, error },
      ]),
    );
    const seen: string[] = [];
    asked.push(seen);
    let held = Buffer.alloc(0);
    let shaken = false;
    s.on('data', (d: Buffer) => {
      held = Buffer.concat([held, d]);
      if (!shaken) {
        if (held.length < 14) return;
        held = held.subarray(14);
        shaken = true;
        s.write('JDWP-Handshake');
      }
      while (held.length >= 11 && held.length >= held.readUInt32BE(0)) {
        const p = held.subarray(0, held.readUInt32BE(0));
        held = held.subarray(p.length);
        const command = `${String(p.readUInt8(9))}/${String(p.readUInt8(10))}`;
        seen.push(command);
        const a = answers.get(`${command}/${p.subarray(11).toString('base64')}`);
        const body = Buffer.from(a?.reply ?? '', 'base64');
        const head = Buffer.alloc(11);
        head.writeUInt32BE(11 + body.length, 0);
        head.writeUInt32BE(p.readUInt32BE(4), 4);
        head.writeUInt8(0x80, 8);
        head.writeUInt16BE(a ? (a.error ?? 0) : 20, 9);
        s.write(Buffer.concat([head, body]));
      }
    });
  });
  servers.push(server);
  const pids: number[] = [];
  const open = async (pid: number) => {
    pids.push(pid);
    if (!server.listening) await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const socket = connect((server.address() as AddressInfo).port, '127.0.0.1');
    await new Promise((r) => socket.once('connect', r));
    return { socket, rest: Buffer.alloc(0) };
  };
  return { open, asked, pids };
}

/** The device's shell: the views' read answered with `dump`, `run-as` with what it says of the app. */
const shell =
  (dump: string, runAs = '') =>
  (command: string) =>
    Promise.resolve(command.startsWith('run-as ') ? runAs : dump);

const LAYOUTS: Recorded = JSON.parse(fixture('layouts-36.json')) as Recorded;
const COMPOSE: Recorded = JSON.parse(fixture('compose-36.json')) as Recorded;

describe("a view's layout parameters, read from inside a debuggable build", () => {
  it('gives each view of the layouts screen as res/layout/layouts.xml writes it, and lets the app go', async () => {
    const vm = replaying(LAYOUTS);
    const lines = [];
    for (const { at } of LAYOUTS)
      lines.push((await androidViews(shell(fixture('layouts-36.txt')), vm.open, at)).views[at]);
    expect(lines.map((v) => [v?.id, ...(v?.constraints ?? [])])).toEqual([
      [
        'dev.appdyno.fixture:id/layouts_note',
        'in ConstraintLayout',
        'width = 0dp (match_constraint)',
        'height = wrap_content',
        'start = @id/layouts_title.start',
        'end = parent.end - 10dp',
        'top = @id/layouts_title.bottom + 8dp',
        'horizontal bias = 0.3',
        'padding = 12dp horizontal, 4dp vertical',
      ],
      [
        'dev.appdyno.fixture:id/layouts_right',
        'in ConstraintLayout',
        'width = wrap_content',
        'height = wrap_content',
        'start = @id/layouts_left.end',
        'end = parent.end - 16dp',
        'baseline = @id/layouts_left.baseline',
        'horizontal chain = @id/layouts_left, @id/layouts_right: spread_inside',
      ],
      [
        'dev.appdyno.fixture:id/layouts_fixed',
        'in LinearLayout, horizontal, gravity center_vertical, weightSum 3',
        'width = 0dp',
        'height = 40dp',
        'weight = 1',
        'layout_gravity = bottom',
        'marginStart = 4dp',
      ],
      [
        'dev.appdyno.fixture:id/layouts_beside',
        'in RelativeLayout',
        'width = wrap_content',
        'height = wrap_content',
        'start = @id/layouts_anchor.end + 8dp',
        'baseline = @id/layouts_anchor.baseline',
      ],
      [
        'dev.appdyno.fixture:id/layouts_corner',
        'in FrameLayout',
        'width = wrap_content',
        'height = wrap_content',
        'layout_gravity = end|bottom',
        'margin = 10dp',
      ],
    ]);
    // the process the dump read the activity in, each read on a connection of its own, let go at its end
    expect(new Set(vm.pids)).toEqual(new Set([10678]));
    expect(vm.asked).toHaveLength(LAYOUTS.length);
    for (const asked of vm.asked) {
      expect(asked.at(-1)).toBe('1/6');
      expect(asked.slice(0, -1).filter((c) => !READS.has(c))).toEqual([]);
    }
  });

  it('says of the view a Compose layout is in that Compose places what it holds', async () => {
    const vm = replaying(COMPOSE);
    const at = COMPOSE[0]?.at ?? -1;
    const view = (await androidViews(shell(fixture('compose-36.txt')), vm.open, at)).views[at];
    expect(view?.class).toBe('androidx.compose.ui.platform.AndroidComposeView');
    expect(view?.constraints).toEqual([
      'in ComposeView',
      'width = wrap_content',
      'height = wrap_content',
      HOLDS_COMPOSE,
    ]);
  });

  it('says that Compose places a view inside it, with no debugger asked for', async () => {
    const dump = fixture('compose-36.txt').replace(
      'android.view.View{d7f2cc V.ED..... ........ 0,0-0,0}',
      'androidx.compose.ui.viewinterop.ViewFactoryHolder{d7f2cc V.ED..... ........ 0,0-1080,600}',
    );
    const vm = replaying([]);
    const view = (await androidViews(shell(dump), vm.open, 6)).views[6];
    expect(view?.constraints).toEqual([PLACED_BY_COMPOSE]);
    expect(vm.pids).toEqual([]);
  });

  it('says plainly that an app that is no debuggable build has none to read, and asks it for none', async () => {
    const vm = replaying([]);
    const said = 'run-as: package not debuggable: dev.appdyno.fixture\n';
    const tree = await androidViews(shell(fixture('layouts-36.txt'), said), vm.open, 6);
    expect(tree.views[6]?.constraints).toEqual([NOT_DEBUGGABLE]);
    expect(tree.views.filter((v) => v.constraints)).toHaveLength(1);
    expect(vm.pids).toEqual([]);
  });

  it('refuses STALE where the view is no longer as the dump had it', async () => {
    const dump = fixture('layouts-36.txt').replace(
      'android.widget.TextView{fea0664 V.ED..... ........ 26,232-1054,305',
      'android.widget.TextView{fea0664 V.ED..... ........ 26,232-1054,333',
    );
    const vm = replaying(LAYOUTS);
    await expect(androidViews(shell(dump), vm.open, 6)).rejects.toMatchObject({
      code: 'STALE',
      message: 'the views changed as their layout parameters were read',
    });
    expect(vm.asked[0]?.at(-1)).toBe('1/6');
  });

  it('says what holds the app where it takes no debugger, as when another is attached', async () => {
    const shut = createServer((s) => s.destroy());
    servers.push(shut);
    await new Promise<void>((r) => shut.listen(0, '127.0.0.1', r));
    const open = async () => {
      const socket = connect((shut.address() as AddressInfo).port, '127.0.0.1');
      await new Promise((r) => socket.once('connect', r));
      return { socket, rest: Buffer.alloc(0) };
    };
    const read = androidViews(shell(fixture('layouts-36.txt')), open, 6);
    await expect(read).rejects.toThrow(DeviceError);
    await expect(read).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: 'dev.appdyno.fixture took no debugger: the app closed its debugger connection',
    });
  });
});
