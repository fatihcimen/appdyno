import type {
  NetworkColumn,
  NetworkDetail,
  NetworkEntry,
  NetworkHandle,
  NetworkSource,
  NetworkWhere,
} from '@appdyno/core';
import { captures } from '@appdyno/ops';
import { expect } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

/** What the pane is told with a list. */
type Told = {
  entries?: { id: number }[];
  found?: { id: number; url?: string }[];
  matched?: number;
  others?: number;
  inside?: Record<string, string>[];
  partly?: number;
  unread?: boolean;
  sought?: { words?: string; failed?: boolean; where?: NetworkWhere };
  fits?: number[];
  cells?: { columns: NetworkColumn[]; of: Record<number, (string | null)[]> };
  safe?: unknown[];
  pins?: number[];
  marks?: Record<number, { color?: string; note?: string }>;
  past?: { id: number; url?: string }[];
  total?: number;
  counts?: Record<string, unknown>;
  capturing?: unknown;
  kept?: boolean;
  bodies?: boolean;
  endedBy?: string;
};

/** A window's Network pane on a device, as it is opened, and opened again. */
export function opened(
  t: ReturnType<typeof setup>,
  o: Pick<Parameters<typeof windowNetwork>[4], 'named'> = {},
) {
  const said: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const network = windowNetwork(
    t.device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    sends.call,
    { recording: t.flow.recording, measuring: () => false, inOrder: t.flow.inOrder, ...o },
  );
  const last = () => (said.filter((m) => m.op === 'network').at(-1) ?? {}) as Told;
  /** The list it was told last, which what is told of one request does not stand for. */
  const list = () => (said.filter((m) => m.op === 'network' && m.entries).at(-1) ?? {}) as Told;
  const answered = () => said.filter((m) => m.op === 'answer' && 'ok' in m).at(-1) ?? {};
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  /** What the pane is told of a search, once it is told of that one. */
  const find = async (words: string, failed?: boolean) => {
    control({ name: 'networkFind', words, ...(failed && { failed }) });
    const sought = () => last().sought && { words: '', ...last().sought };
    await expect.poll(sought).toEqual({ words, ...(failed && { failed }) });
    return last();
  };
  /** Runs `act`, and waits until the pane is told what it comes to: a list where `lists`. */
  const after = async (act: () => void, lists = false) => {
    const count = () => said.filter((m) => m.op === 'network' && (!lists || m.entries)).length;
    const was = count();
    act();
    await expect.poll(count).toBeGreaterThan(was);
    return lists ? list() : last();
  };
  return { network, last, list, answered, control, find, after };
}

/** A capture of `count` requests, each answered with its own trace and code, that runs as the pane looks in it. */
export function running(
  count: number,
  detailOf: (id: number) => Partial<NetworkDetail> | undefined = () => ({}),
  o: { bodies?: boolean; more?: (id: number) => Partial<NetworkEntry> } = {},
) {
  const entries = Array.from({ length: count }, (_, id): NetworkEntry => ({
    id,
    method: id % 50 ? 'GET' : 'POST',
    url: `https://a.test/item/${id}`,
    status: 200,
    ms: 1,
    ...o.more?.(id),
  }));
  const asked: number[][] = [];
  const whole = (id: number) => {
    const d = detailOf(id);
    return d && { requestHeaders: {}, responseHeaders: { 'X-Trace': `trace-${id}` }, ...d };
  };
  const source: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
    start: (via) => Promise.resolve<NetworkHandle>({ via }),
    read: () => Promise.resolve({ entries: [...entries] }),
    stop: () => Promise.resolve({ entries }),
    control: () => undefined,
    detail: (_, id) => Promise.resolve(whole(id)),
    detailMany: (_, ids) => {
      asked.push(ids);
      const kept = ids.flatMap((id) => {
        const d = whole(id);
        return d ? [[id, d] as const] : [];
      });
      return Promise.resolve(new Map<number, NetworkDetail>(kept));
    },
  };
  const t = setup(new FakeDevice());
  Object.assign(t.device, { network: source });
  captures.write(t.device.serial, {
    via: 'probe',
    since: Date.now(),
    bodies: o.bodies ?? true,
    handle: { via: 'probe', app: 'dev.app' },
  });
  return { t, source, entries, asked, ...opened(t) };
}
