import { must, sleep, type WifiNow } from '@appdyno/core';
import { DeviceError, NODE_FLAGS, type Tree, type WireNode } from '@appdyno/protocol';
import {
  byId,
  centre,
  has,
  inRow,
  notOnPage,
  opens,
  said,
  seek,
  type InSettings,
  type SettingsHands,
} from './settings-app.js';
import { barButton } from './settings-language.js';

/**
 * An iPhone's proxy on the Wi-Fi network it is on, in Settings as a person sets it, read on iOS 27.2.1: the network's
 * row and what its page says of it have ids of their own; Configure Proxy is the row after DNS's, and on its page stand
 * three choices in the order Off, Manual, Automatic, then a manual one's server and port, and whether it wants a login.
 */
const NETWORK_ROW = 'wifiSettings.currentNetworkConnected';
const POWER = 'wifiSettings.powerToggle';
const DNS_ROW = 'networkDetails.configureDNSButton';
const ADDRESS_ROW = 'networkDetails.ipAddressCell';
const MASK_ROW = 'networkDetails.subnetMaskCell';
const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;

/** How long a page is read again until it shows what a touch brought. */
const COMES = 8;
const COMES_MS = 500;

/** What `find` takes on the page, once it is there. */
async function comes<T>(h: SettingsHands, find: (t: Tree) => T | undefined) {
  for (let look = 0; look < COMES; look++) {
    const t = await h.read();
    const found = find(t);
    if (found !== undefined) return { found, tree: t };
    await sleep(COMES_MS);
  }
  return undefined;
}

/** The page of the network the phone is on: its name, by its bar, and what `find` takes there. */
async function network(h: SettingsHands) {
  await h.open('wifi');
  // the list of networks a phone hears goes on for screens, and is not looked through for one that is not there
  // nor is its row enough: a phone just woken draws the button to its page after it
  const there = await comes(h, (t) => {
    const row = byId(NETWORK_ROW)(t);
    const info = row && t.nodes.find((n) => n.c === 'Button' && inRow(n, row));
    return info && { row, info };
  });
  if (!there) {
    const t = await h.read();
    if (byId(NETWORK_ROW)(t)) throw notOnPage('page of the network this iPhone is on', t);
    if (byId(POWER)(t))
      throw new DeviceError(
        'UNSUPPORTED',
        'this iPhone is on no Wi-Fi network',
        "join it to this Mac's network first",
      );
    throw notOnPage('network this iPhone is on', t);
  }
  const { row, info } = there.found;
  const { tree } = there;
  await opens(h, centre(info), tree.hash, 'page of the network this iPhone is on');
  const bar = await comes(h, (t) =>
    t.nodes.find((n) => n.c === 'NavigationBar' && n.id && (row.d ?? '').startsWith(n.id)),
  );
  if (!bar) throw notOnPage('name of the network this iPhone is on', await h.read());
  return must(bar.found.id, 'the name of a network');
}

/** Configure Proxy's row: the first button after DNS's, whatever its words. */
function proxyRow(t: Tree): WireNode | undefined {
  const dns = byId(DNS_ROW)(t);
  return (
    dns &&
    t.nodes
      .filter(
        (n) => n.c === 'Button' && n.b[1] >= dns.b[3] && n.b[2] - n.b[0] >= dns.b[2] - dns.b[0],
      )
      .sort((a, b) => a.b[1] - b.b[1])[0]
  );
}

const CHOICES = ['Off', 'Manual', 'Automatic'] as const;

/** Configure Proxy's page: its three choices, which one is on, and a manual one's fields and login. */
function choicesOn(t: Tree) {
  const bar = t.nodes.find((n) => n.c === 'NavigationBar');
  const rows = t.nodes
    .filter((n) => n.c === 'Button' && bar && n.b[1] >= bar.b[3])
    .sort((a, b) => a.b[1] - b.b[1]);
  const on = rows.findIndex((n) => has(n, NODE_FLAGS.selected));
  // three, and one of them on: any other page is not this one
  if (rows.length !== CHOICES.length || on < 0) return undefined;
  const fields = t.nodes.filter((n) => n.c === 'TextField').sort((a, b) => a.b[1] - b.b[1]);
  const login = t.nodes.some(
    (n) => has(n, NODE_FLAGS.checkable) && (has(n, NODE_FLAGS.checked) || n.t === '1'),
  );
  return { rows, on, fields, login };
}

/** The proxy the page shows, as `setWifiProxy` takes it; one that could not be put back as it is, is refused. */
function proxyOn({ on, fields, login }: NonNullable<ReturnType<typeof choicesOn>>) {
  if (on === 0) return 'off';
  const theirs = (what: string) =>
    new DeviceError(
      'UNSUPPORTED',
      `this iPhone's Wi-Fi proxy ${what}, which appdyno could not put back: it is left as it is`,
      'a person turns it Off in Settings, Wi-Fi, the network, Configure Proxy, and puts it back after',
    );
  if (on === 2) throw theirs('is Automatic, by a script');
  if (login) throw theirs('asks for a user and a password');
  const [server, port] = fields.map((n) => n.t ?? '');
  if (!server || !port) throw theirs('is Manual with no server or no port');
  return `${server}:${port}`;
}

/** Configure Proxy opened from the network's page, and what stood on the way there. */
async function openProxy(h: SettingsHands) {
  const on: { address?: string; mask?: string } = {};
  const { node, tree } = await seek(
    h,
    (t) => {
      const read = (id: string) => IPV4.exec(said(byId(id)(t) ?? ({} as WireNode)))?.[0];
      on.address ??= read(ADDRESS_ROW);
      on.mask ??= read(MASK_ROW);
      return proxyRow(t);
    },
    'Configure Proxy row',
  );
  await opens(h, centre(node), tree.hash, 'Configure Proxy');
  const page = await comes(h, choicesOn);
  if (!page) throw notOnPage('Off, Manual and Automatic under Configure Proxy', await h.read());
  return { ...on, page: page.found };
}

/** The network the phone is on, its address there and its proxy, each read as its pages show them. */
export async function readWifi(h: SettingsHands): Promise<WifiNow> {
  const name = await network(h);
  const { address, mask, page } = await openProxy(h);
  if (!address || !mask) throw notOnPage('address of this iPhone on its network', await h.read());
  return { network: name, address, mask, proxy: proxyOn(page) };
}

const onAnother = (now: string, name: string | undefined) =>
  new DeviceError(
    'UNSUPPORTED',
    `this iPhone is on the Wi-Fi ${now}, not ${String(name)}, whose proxy this is`,
    `once it is on ${String(name)}, the same call again does it`,
  );

/**
 * Sets the proxy of the network `name`, which the phone must be on: `off`, or a server and a port, saved as a person
 * saves it: what it reads then. What it reads already is left alone.
 */
export async function setWifiProxy(h: SettingsHands, value: string, name: string | undefined) {
  const [, server, port] = /^([^\s:]+):(\d{1,5})$/.exec(value) ?? [];
  if (value !== 'off' && (!server || !port))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `wifi_proxy: off or a server and a port, not ${value}`,
    );
  const now = await network(h);
  if (now !== name) throw onAnother(now, name);
  const { page } = await openProxy(h);
  if (proxyOn(page) === value) return value;
  const want = server ? 1 : 0;
  if (page.on !== want) await h.tap(centre(must(page.rows[want], CHOICES[want])));
  if (server && port) {
    const manual = await comes(h, (t) => {
      const p = choicesOn(t);
      return p?.on === 1 && p.fields.length === 2 ? p.fields : undefined;
    });
    if (!manual) throw notOnPage('Server and Port under Configure Proxy', await h.read());
    const [serverField, portField] = manual.found;
    await h.type(centre(must(serverField, 'the server')), server);
    await h.type(centre(must(portField, 'the port')), port);
  }
  // Save stands grey until what the page says is whole and other than what it saved
  const save = await comes(h, (t) => {
    const button = barButton(t);
    return button && has(button, NODE_FLAGS.enabled) ? button : undefined;
  });
  if (!save) throw notOnPage('Save it could touch under Configure Proxy', await h.read());
  await h.tap(centre(save.found));
  // saved, the page goes back to the network's by itself
  if (!(await comes(h, (t) => (choicesOn(t) ? undefined : true))))
    throw notOnPage('network after Save under Configure Proxy', await h.read());
  return proxyOn((await openProxy(h)).page);
}

/** How long a reading stands for the next one: a change reads what it finds, writes that down, and reads back. */
const STANDS_MS = 15_000;

/** The Wi-Fi proxy of one iPhone: each walk there takes some 10 seconds, so what was just read is not read again. */
export class PhoneWifi {
  private last: { network: string; proxy: string; at: number } | undefined;

  constructor(private readonly inSettings: InSettings) {}

  async now() {
    this.last = undefined;
    const now = await this.inSettings(readWifi);
    this.last = { network: now.network, proxy: now.proxy, at: Date.now() };
    return now;
  }

  /** The proxy of that network, as `set` takes it: the phone on another is not read for it. */
  async get(network: string | undefined) {
    const held = this.last;
    const stands = held && Date.now() - held.at < STANDS_MS;
    const now = stands ? held : await this.now();
    if (now.network !== network) throw onAnother(now.network, network);
    return now.proxy;
  }

  async set(value: string, network: string | undefined): Promise<undefined> {
    this.last = undefined;
    const proxy = await this.inSettings((h) => setWifiProxy(h, value, network));
    this.last = { network: String(network), proxy, at: Date.now() };
    return undefined;
  }
}
