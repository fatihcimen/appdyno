import type {
  CallScope,
  Device,
  ViewerControl,
  ViewerSaid,
  ViewerTold,
  WindowControl,
} from '@appdyno/core';
import { captures, leftCapture, redactNetwork, type ActivityLine, type Policy } from '@appdyno/ops';
import { actsBeside } from './window-network-acts.js';
import { apiControls } from './window-network-api.js';
import { cellControls, type Wholes } from './window-network-cells.js';
import { paneFind } from './window-network-find.js';
import { paneCapture } from './window-network-capture.js';
import { copyControls } from './window-network-copy.js';
import { paneHar } from './window-network-har.js';
import { keptRequests } from './window-network-keep.js';
import { settingChanges } from './window-network-change.js';
import { keptSettings, setAgain } from './window-network-kept.js';
import { paneList } from './window-network-list.js';
import { heldBy, keptTold, ruleControls, turnOf, type Named } from './window-network-rules.js';
import { heldControls } from './window-network-hold.js';
import { repeatControls } from './window-network-repeat.js';
import { runControls } from './window-network-runs.js';
import { listedOf, mockControls } from './window-network-mock.js';
import { networkTools } from './window-network-tools.js';
import { phoneCard } from './window-network-phone.js';
import { REQUESTS } from './window-network-ways.js';
import { paneScenarios } from './window-network-scenarios.js';
import type { WindowSession } from './controls.js';
import type { windowSends } from './window-sends.js';

type Call = ReturnType<typeof windowSends>['call'];

const MOST = 200;

/** A capture that runs is asked by the op; a file, a HAR or what a stopped one is kept in, is looked in here. */
const finding =
  (
    serial: string,
    har: ReturnType<typeof paneHar>,
    tools: ReturnType<typeof networkTools>,
    capture: ReturnType<typeof paneCapture>,
  ) =>
  (asked: ViewerControl<'networkFind'>) => {
    const kept =
      har.isOpen() || captures.read(serial) ? undefined : tools.keptSearch(capture.listed);
    return har.isOpen() || kept ? har.find(asked, kept) : capture.find(asked);
  };

/**
 * A window's Network pane: the capture `capture_network` keeps for the device, read by that op so an agent's and the pane's are
 * one, and the ways the device has. A proxy is offered only where the device already goes through one: no window sets one.
 */
export function windowNetwork(
  device: Device,
  policy: Policy,
  session: () => Pick<WindowSession, 'tell'>,
  call: Call,
  o: {
    recording(): boolean;
    measuring(): boolean;
    /** A change a recording writes, in turn with what it writes, as the same call of an agent's is. */
    inOrder?: <T>(work: () => Promise<T>) => Promise<T>;
    /** What a client calls itself, as a person knows it. */
    named?: Named;
    /** How the window asks its person what an op asks them, as for a request sent again by a method that may change things. */
    ask?: CallScope['ask'];
  },
) {
  const { serial } = device;
  let wanted = false;
  /** The timeline under the device shows: a capture that runs is read for it, the pane shown or not. */
  let timeline = false;
  const acts = actsBeside(serial);
  const tell = (m: ViewerTold<'network'>) => session().tell({ op: 'network', ...acts.beside(m) });
  const answer = (m: Record<string, unknown>) =>
    session().tell({ op: 'answer', name: 'network', ...m });
  const broke = (e: unknown, of: { turn?: number } = {}) =>
    answer({ ok: false, text: (e as Error).message, ...of });
  const read = (args: Record<string, unknown>, saved = false) =>
    call('network', 'capture_network', { ...args, limit: MOST }, undefined, false, saved && 'rule');
  // what changes the capture lands in a recording where the person made it; a read writes nothing, and waits on nothing,
  // and a release lets go what another call may be waiting on
  const op = (args: Record<string, unknown>, saved?: boolean) =>
    args.action === 'read' ||
    args.action === 'release' ||
    (args.action === 'mock' && Object.keys(args).length === 1) ||
    !o.inOrder
      ? read(args, saved)
      : o.inOrder(() => read(args, saved));

  const held = heldBy(serial, op, o.named);
  const kept = keptSettings(serial);
  const scenarios = paneScenarios(serial, policy, kept, op, answer);
  const tools = networkTools(device, policy, tell, answer, op);
  // a HAR a person opened holds the list while it is open: the capture goes on, and is told again once it closes
  const har = paneHar(policy, tell, answer, tools);
  const keeps = keptRequests(serial, tools.entries);
  const clean = (text: string) => redactNetwork(policy, text);
  const standing = () => keptTold(kept.now(), policy, tools.keptEntries() ?? []);
  const list = paneList(serial, tell, tools, har, keeps, scenarios, standing, clean);
  const finds = paneFind(device, clean);
  const capture = paneCapture(device, held, finds, keeps, list.live, answer, op, {
    wanted: () => wanted || timeline,
    heard: acts.mark,
    recording: () => o.recording(),
    measuring: () => o.measuring(),
    ...(o.named && { named: o.named }),
    begun: () => setAgain(kept.now(), captures.read(serial), op),
    left: async (was, after) => {
      const end = await leftCapture(device, policy, was, tools.keptFile, after);
      if (end) await tools.keep(end.data, end.data.entries, was);
      else tools.forget();
      return end;
    },
  });
  // a paired iPhone's requests fail while no capture takes them: one begins as it is paired, or the pane is told its ways
  const phone = phoneCard(device, tell, ({ on, bodies }) =>
    on && !captures.read(serial) ? capture.start('proxy', bodies) : capture.look(),
  );

  /** For the timeline alone: what runs is read on, and where nothing does, no way to capture is asked the device for. */
  const forTimeline = () => {
    if (wanted || har.isOpen()) return;
    if (timeline && captures.read(serial)) void capture.look().catch(broke);
    else capture.quiet();
  };

  /** What the window shows told again: the capture as it stands, or while none runs its list and what is kept. */
  const again = async () => {
    if (captures.read(serial)) await capture.read();
    else list.live({ capturing: false });
  };
  const {
    change,
    moved,
    controls: settings,
  } = settingChanges(serial, policy, kept, held, scenarios, op, answer, again);
  const send = (args: Record<string, unknown>, ask: CallScope['ask']) =>
    call('network', 'capture_network', args, undefined, ask);
  const since = () => captures.read(serial)?.since;
  const { wholes } = tools;
  /** Those of the file where one is open, else of the capture. */
  const listed: Wholes = (ids) => (har.isOpen() ? har : tools).wholes(ids);
  const runs = runControls({
    ...{ tell, answer, send, wholes, clean, since },
    refresh: capture.read,
    ask: o.ask,
  });
  const controls = {
    // those pinned of the capture before it leave the list with it, and can still be saved
    networkStart: (m: ViewerControl<'networkStart'>) =>
      capture.start(m.via, m.bodies, tools.setAside(keeps.said().pins)),
    // a capture that lists requests is kept past its stop, as the HAR the stop writes, for its card and Save HAR, until
    // another starts, the list is cleared or the window closes
    networkStop: async () => {
      const was = captures.read(serial);
      if (!was || !REQUESTS.includes(was.via)) {
        await capture.stop();
        return;
      }
      const data = await capture.stop(tools.keptFile, (d, entries) => tools.keep(d, entries, was));
      if (!data || data.unread) tools.forget();
      else answer({ ok: true, text: 'Capture stopped' });
    },
    networkRead: capture.read,
    networkPhone: (m: ViewerControl<'networkPhone'>) => phone.control(m),
    networkFind: finding(serial, har, tools, capture),
    networkDetail: (m: ViewerControl<'networkDetail'>) =>
      har.isOpen() ? har.detail(m.id, m.real) : tools.detail(m.id, m.real),
    networkMessages: (m: ViewerControl<'networkMessages'>) =>
      (har.isOpen() ? har : tools).messages(m.id, m.words),
    ...copyControls((id, form, real) => (har.isOpen() ? har : tools).copy(id, form, real)),
    ...cellControls(tell, listed, clean),
    ...apiControls(answer, listed, clean),
    networkCompare: (m: ViewerControl<'networkCompare'>) =>
      har.isOpen() ? har.compare(m) : tools.compare(m),
    ...list.controls(capture),
    networkHar: async ({ file }: ViewerControl<'networkHar'>) => {
      if (file === undefined) {
        har.close();
        await capture.look();
        return;
      }
      // a file refused leaves the capture's list as it was, read as often
      await har.show(file);
      if (har.isOpen()) capture.quiet();
    },
    ...ruleControls(serial, policy, kept, change, moved),
    ...mockControls(kept.lines, clean, tell, listedOf(device, har, tools, answer)),
    ...settings,
    ...heldControls(device, policy, tell, answer, op, { refresh: capture.read, rule: change }),
    ...repeatControls(device, policy, tell, answer, send, capture.read, o.ask),
    ...runs,
  };

  return {
    /** A person's input on the device, and a call on it: what the requests after it came after. */
    input: acts.input,
    heard: (line: ActivityLine) => {
      // a capture begun or ended while only the timeline shows, and no other act on one: this window's own reads are
      // heard here too, and each would begin the next
      const { action } = (line.args ?? {}) as { action?: unknown };
      if (line.tool === 'capture_network' && (action === 'start' || action === 'stop'))
        forTimeline();
      return acts.heard(line);
    },

    /** The pane shows or hides, or a person pressed one of its buttons; false: the message is another's. */
    onWindow(m: WindowControl): boolean {
      if (m.op === 'control') {
        // each takes the control of its own name, which is the one it is found by
        const pressed = (
          controls as Record<string, (m: ViewerSaid<'control'>) => Promise<unknown>>
        )[m.name];
        if (!pressed) return false;
        void pressed(m).catch((e: unknown) => broke(e, turnOf(m)));
        return true;
      }
      if (m.op === 'paneWatch' && m.pane === 'timeline') {
        if (timeline !== m.on) {
          timeline = m.on;
          forTimeline();
        }
        return false;
      }
      if (m.op !== 'paneWatch' || m.pane !== 'network') return false;
      wanted = m.on;
      if (wanted) void phone.show();
      if (wanted && !har.isOpen()) void capture.look().catch(broke);
      else if (!timeline || har.isOpen() || !captures.read(serial)) capture.quiet();
      return true;
    },

    /** The window closed: a capture it started ends with it, and why it did not stop is the hub's to log. */
    async end(): Promise<string | undefined> {
      wanted = timeline = false;
      capture.quiet();
      har.close();
      void runs.networkRepeatStop();
      tools.end();
      await phone.end();
      capture.leave();
      if (!capture.ours() || !captures.read(serial)) return undefined;
      const said = await op({ action: 'stop' }).then((r) => r.answer, String);
      return typeof said === 'string' ? said : said.ok ? undefined : said.text;
    },
  };
}
