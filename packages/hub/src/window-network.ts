import type {
  CallScope,
  Device,
  ViewerControl,
  ViewerSaid,
  ViewerTold,
  WindowControl,
} from '@appdyno/core';
import { captures, redactNetwork, ruleId, takesRules, type Policy } from '@appdyno/ops';
import { actsBeside } from './window-network-acts.js';
import { paneFind } from './window-network-find.js';
import { paneCapture } from './window-network-capture.js';
import { copyControls } from './window-network-copy.js';
import { paneHar } from './window-network-har.js';
import { keptRequests } from './window-network-keep.js';
import { paneList } from './window-network-list.js';
import { stampNow } from './window-network-save.js';
import { heldBy, RULE_MOVED, ruleControls, turnOf, type Named } from './window-network-rules.js';
import { heldControls } from './window-network-hold.js';
import { repeatControls } from './window-network-repeat.js';
import { listedOf, mockControls } from './window-network-mock.js';
import { networkTools } from './window-network-tools.js';
import { phoneCard } from './window-network-phone.js';
import { paneScenarios } from './window-network-scenarios.js';
import type { WindowSession } from './controls.js';
import type { windowSends } from './window-sends.js';

type Call = ReturnType<typeof windowSends>['call'];

const MOST = 200;
export const NO_PROBE = 'Start an in-app capture first';

/** A capture that runs is asked by the op; a file, a HAR or what a stopped one is kept in, is looked in here. */
const finding =
  (
    serial: string,
    har: ReturnType<typeof paneHar>,
    tools: ReturnType<typeof networkTools>,
    capture: ReturnType<typeof paneCapture>,
  ) =>
  ({ words, failed }: ViewerControl<'networkFind'>) => {
    const kept =
      har.isOpen() || captures.read(serial) ? undefined : tools.keptSearch(capture.listed, failed);
    return har.isOpen() || kept ? har.find(words, kept) : capture.find(words, failed);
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
  const acts = actsBeside(serial);
  const tell = (m: ViewerTold<'network'>) => session().tell({ op: 'network', ...acts.beside(m) });
  const answer = (m: Record<string, unknown>) =>
    session().tell({ op: 'answer', name: 'network', ...m });
  const broke = (e: unknown, of: { turn?: number } = {}) =>
    answer({ ok: false, text: (e as Error).message, ...of });
  const read = (args: Record<string, unknown>, picked = false) =>
    call('network', 'capture_network', { ...args, limit: MOST }, undefined, false, picked);
  // what changes the capture lands in a recording where the person made it; a read writes nothing, and waits on nothing,
  // and a release lets go what another call may be waiting on
  const op = (args: Record<string, unknown>, picked?: boolean) =>
    args.action === 'read' ||
    args.action === 'release' ||
    (args.action === 'mock' && Object.keys(args).length === 1) ||
    !o.inOrder
      ? read(args, picked)
      : o.inOrder(() => read(args, picked));

  const held = heldBy(serial, op, o.named);
  const scenarios = paneScenarios(serial, policy, op, answer);
  const tools = networkTools(device, policy, tell, answer, op);
  // a HAR a person opened holds the list while it is open: the capture goes on, and is told again once it closes
  const har = paneHar(policy, tell, answer, tools);
  const keeps = keptRequests(serial, tools.entries);
  const list = paneList(serial, tell, tools, har, keeps, scenarios);
  const clean = (text: string) => redactNetwork(policy, text);
  const finds = paneFind(device, clean);
  const capture = paneCapture(device, held, finds, keeps, list.live, answer, op, {
    wanted: () => wanted,
    heard: acts.mark,
    recording: () => o.recording(),
    measuring: () => o.measuring(),
    ...(o.named && { named: o.named }),
  });
  // a paired iPhone has appdyno's own proxy among its ways: the pane is told them again. Its requests fail while no
  // capture takes them, so that one begins as it is paired, and only where none runs
  const phone = phoneCard(device, tell, ({ on, bodies }) =>
    on && !captures.read(serial) ? capture.start('proxy', bodies) : capture.look(),
  );

  /** Whether the capture holds the rule of that id now. */
  const holds = (id: unknown) =>
    captures.read(serial)?.rules?.some((line) => ruleId(line) === id) === true;
  /** The rule a person changed is no longer in the list: nothing is set, and the list as it stands is told again. */
  const moved = async (of: { turn?: number } = {}) => {
    answer({ ok: false, text: RULE_MOVED, ...of });
    await capture.read();
  };
  /**
   * A change of the rules or throttle of the probe or appdyno's proxy, by the op an agent makes it with; then what holds
   * now. Its answer carries `of`, the turn of the Save it is for.
   */
  const change = async (
    args: Record<string, unknown>,
    done: string,
    picked?: boolean,
    of: { turn?: number } = {},
  ) => {
    // no capture: the op would start one, and restart the app under a person who asked for a rule
    if (!takesRules(captures.read(serial))) {
      answer({ ok: false, text: NO_PROBE, ...of });
      return;
    }
    const set = await held.changing(async () => {
      const { answer: said, code } = await op(args, picked);
      // the rule named went a moment before: nothing was set. What else is not found, a rule's file, is said as it is
      if (code === 'NOT_FOUND' && args.rule !== undefined && !holds(args.rule)) return false;
      answer({ ...(said.ok ? { ok: true, text: done } : said), ...of });
      await capture.read();
      return true;
    });
    if (!set) await moved(of);
  };
  const controls = {
    networkStart: (m: ViewerControl<'networkStart'>) => capture.start(m.via, m.bodies),
    // saved first, where a person asked, as its bodies end with it: in the file they chose, else on their Desktop. A
    // capture read whole here is kept past its stop, as the HAR the stop writes, for its card and Save HAR, until
    // another starts, the list is cleared or the window closes
    networkStop: async ({ save, file }: ViewerControl<'networkStop'>) => {
      const was = captures.read(serial);
      // each capture whose requests the pane lists: the probe's, appdyno's proxy's and a Flutter app's own profile
      if (takesRules(was) || was?.via === 'dart') {
        const data = await capture.stop(tools.keptFile, (d, entries) =>
          tools.keep(d, entries, was?.bodies === true),
        );
        if (!data || data.unread) {
          tools.forget();
          return;
        }
        if (save && tools.kept())
          await tools.save({ stamp: stampNow(), file }, 'Capture stopped. Saved to the Desktop');
        else answer({ ok: true, text: 'Capture stopped' });
        return;
      }
      const har = save ? tools.har(stampNow(), file) : undefined;
      const data = await capture.stop(har?.made);
      if (har && data && !data.unread && !har.keep(data, 'Capture stopped. Saved to the Desktop'))
        answer({ ok: true, text: 'Capture stopped' });
    },
    networkRead: capture.read,
    networkPhone: (m: ViewerControl<'networkPhone'>) => phone.control(m),
    networkFind: finding(serial, har, tools, capture),
    networkDetail: (m: ViewerControl<'networkDetail'>) =>
      har.isOpen() ? har.detail(m.id, m.real) : tools.detail(m.id, m.real),
    networkMessages: (m: ViewerControl<'networkMessages'>) =>
      (har.isOpen() ? har : tools).messages(m.id, m.words),
    ...copyControls((id, form, real) => (har.isOpen() ? har : tools).copy(id, form, real)),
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
    ...ruleControls(serial, change, moved),
    ...mockControls(serial, clean, tell, listedOf(device, har, tools, answer)),
    // a scenario's rules in place of the last one's, by the op as a flow's `mock from=` sets them
    networkScenario: async ({ scenario }: ViewerControl<'networkScenario'>) => {
      if (!takesRules(captures.read(serial))) {
        answer({ ok: false, text: NO_PROBE });
        return;
      }
      await held.changing(async () => {
        await scenarios.choose(scenario);
        return true;
      });
      await capture.read();
    },
    ...heldControls(device, policy, tell, answer, op, { refresh: capture.read, rule: change }),
    ...repeatControls(
      device,
      policy,
      tell,
      answer,
      (args, ask) => call('network', 'capture_network', args, undefined, ask),
      capture.read,
      o.ask,
    ),
  };

  return {
    /** A person's input on the device, and a call on it: what the requests after it came after. */
    input: acts.input,
    heard: acts.heard,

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
      if (m.op !== 'paneWatch' || m.pane !== 'network') return false;
      wanted = m.on;
      if (wanted) void phone.show();
      if (wanted && !har.isOpen()) void capture.look().catch(broke);
      else capture.quiet();
      return true;
    },

    /** The window closed: a capture it started ends with it, and why it did not stop is the hub's to log. */
    async end(): Promise<string | undefined> {
      wanted = false;
      capture.quiet();
      har.close();
      tools.forget();
      await phone.end();
      if (!capture.ours() || !captures.read(serial)) return undefined;
      const said = await op({ action: 'stop' }).then((r) => r.answer, String);
      return typeof said === 'string' ? said : said.ok ? undefined : said.text;
    },
  };
}
