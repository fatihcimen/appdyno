import { domainToASCII, domainToUnicode } from 'node:url';

/** The port of each scheme's own, which an address need not say. */
const OWN_PORT: Record<string, string> = {
  'http://': '80',
  'ws://': '80',
  'https://': '443',
  'wss://': '443',
};
/** The port of a host a proxy is asked to connect to, by its name alone. */
const TUNNEL = '443';

const PAST_ASCII = /[^\x21-\x7e]/;
/** What an address may have written in two ways. */
const BY_BYTES = /%|[^\x21-\x7e]/;

/**
 * An address, or words that may be the start of one, by its parts. `whole`: its host does not go on past what is given
 * of it; it is then as DNS has it, in small letters, an international one in ASCII, with no dot at its end.
 */
type Address = {
  scheme: string;
  user: string | undefined;
  name: string;
  port: string | undefined;
  whole: boolean;
  /** From its path on, as `spelled` has it once asked: a list looks at the hosts of thousands, and at few of their paths. */
  rest: () => string;
};

/** A part of an address in one spelling: what may stand as itself or by its bytes by those, in capitals. */
const spelled = (text: string) =>
  BY_BYTES.test(text)
    ? text
        .replace(/%[0-9a-f]{2}/gi, (byte) => byte.toUpperCase())
        // half of a pair of code units alone has no bytes to spell it by
        .replace(/[^\x21-\x7e]+/g, (some) => encodeURIComponent(some.replace(/\p{Cs}/gu, '\ufffd')))
    : text;

/** `all`: the text is an address, and no words that may be the start of one. */
function addressOf(text: string, all = false): Address {
  const [, scheme = '', authority = '', rest = ''] =
    /^([a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(text) ?? [];
  const at = authority.lastIndexOf('@');
  const [, host = '', port] = /^(.*?)(?::(\d*))?$/s.exec(authority.slice(at + 1)) ?? [];
  const whole = all || rest !== '' || port !== undefined;
  const small = (whole ? host.replace(/\.$/, '') : host).toLowerCase();
  // one that a proxy is asked to connect to has no scheme, and no path to speak of
  const path = rest === '' ? all && scheme !== '' : !rest.startsWith('/');
  return {
    scheme: scheme.toLowerCase(),
    user: at < 0 ? undefined : authority.slice(0, at),
    name: (whole && PAST_ASCII.test(small) && domainToASCII(small)) || small,
    port,
    whole,
    rest: () => spelled(path ? `/${rest}` : rest),
  };
}

/** Whether a host's name is one that words name: from its start where they have a scheme, else by its end or a part. */
function named(name: string, asked: Address) {
  const its = PAST_ASCII.test(asked.name) ? domainToUnicode(name) || name : name;
  if (asked.scheme) return asked.whole ? its === asked.name : its.startsWith(asked.name);
  return asked.whole ? its.endsWith(asked.name) : its.includes(asked.name);
}

/** Whether a host's port is the one words name, or may go on to be; words that name none mean the scheme's own. */
function atPort(port: string, own: string | undefined, asked: Address) {
  if (asked.port === undefined) return !asked.whole || port === (OWN_PORT[asked.scheme] ?? own);
  return asked.rest() === '' ? port.startsWith(asked.port) : port === asked.port;
}

/** Words that begin with the name of a host: one of several labels, or one with its port. */
const NAMES_HOST =
  /^(?:[^\s/?#@]*@)?(?:[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\.?(?::\d*)?|(?:[\p{L}\p{N}-]+|\[[\da-f:.]+\]):\d*)(?:[/?#]|$)/iu;

/** Words as they are looked for: read once, as a list of thousands is asked for the same ones. */
const askedFor = (contains: string) => {
  if (asked?.contains !== contains)
    asked = {
      contains,
      at: addressOf(contains),
      host: /^[a-z][a-z0-9+.-]*:\/\//i.test(contains) || NAMES_HOST.test(contains),
      spelled: BY_BYTES.test(contains) ? spelled(contains) : undefined,
    };
  return asked;
};
let asked:
  { contains: string; at: Address; host: boolean; spelled: string | undefined } | undefined;

/**
 * Whether a request's address has `contains`: as it is written, or as the same address written otherwise, as with its
 * host in other letters, at the port that is its scheme's own, or with a letter by its bytes. A path's letters count,
 * and so do those of words that name no host. `tunnel`: it is one to connect to a host, which has no path.
 */
export function hasAddress(written: string, contains: string, tunnel = false) {
  const url = tunnel ? written.replace(/(?<![:/])[/?#].*$/s, '') : written;
  if (url.includes(contains)) return true;
  const { at: of, host, spelled: words } = askedFor(contains);
  if (host) {
    const { scheme, user, name, port, rest } = addressOf(url, true);
    const own = OWN_PORT[scheme];
    const same =
      (!of.scheme || of.scheme === scheme) &&
      (of.user === undefined || of.user === user) &&
      named(name, of) &&
      atPort(port ?? own ?? '', own, of) &&
      (tunnel ? of.rest() === '' : rest().startsWith(of.rest()));
    if (same) return true;
  }
  return words !== undefined && spelled(url).includes(words);
}

/** Whether two addresses are one written in two ways. */
export function sameAddress(a: string, b: string) {
  if (a === b) return true;
  const [x, y] = [addressOf(a, true), addressOf(b, true)];
  const port = ({ scheme, port: its }: Address) => its ?? OWN_PORT[scheme];
  return (
    x.scheme === y.scheme &&
    x.user === y.user &&
    x.name === y.name &&
    port(x) === port(y) &&
    x.rest() === y.rest()
  );
}

/**
 * A host by its name and its port: of an address, or, with `tunnel`, of what a proxy was asked to connect to, which
 * another program may write as an address of plain http. None where it names no host.
 */
export function hostAt(address: string, tunnel = false) {
  const { scheme, name, port } = addressOf(address, true);
  return name && `${name}:${port || (tunnel ? TUNNEL : (OWN_PORT[scheme] ?? TUNNEL))}`;
}

/** Such a host as an answer names it: its port only where it is not the one of every tunnel. */
export const hostSaid = (host: string) => host.replace(/:443$/, '');

/**
 * Whether a request to `host`, of which nothing but that name was read, may have `contains` in its address. Its path is
 * not known, so any words may be in it, but for two kinds that name another host: an address from its scheme on, and
 * one that begins with the name of a host the list has `read`.
 */
export function mayHave(host: string, contains: string | undefined, read: ReadonlySet<string>) {
  if (!contains) return true;
  const asked = addressOf(contains);
  const of = (at: string) => {
    const colon = at.lastIndexOf(':');
    return named(at.slice(0, colon), asked) && atPort(at.slice(colon + 1), TUNNEL, asked);
  };
  if (asked.scheme || of(host)) return of(host);
  const ports = asked.port === undefined ? ['443', '80'] : [asked.port];
  return !ports.some((port) => read.has(`${asked.name}:${port}`));
}
