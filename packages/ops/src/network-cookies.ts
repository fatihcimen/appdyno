import type { NetworkCookie } from '@appdyno/core';

const HIDDEN = '•••';
/** Where one cookie set ends and the next begins: on a line of its own, or after the comma headers are put together with. */
const NEXT = /\r?\n|,\s+(?=[^\s;,=]+=)/;
/** What a server says of a cookie beside its value, as browsers know it. */
const SAID =
  /^(?:path|domain|expires|max-age|samesite|priority)=|^(?:secure|httponly|partitioned)$/i;
/** What a cookie is named, as far as one is read: anything else may be a value that stands alone. */
const NAME = /^[\w!#$%&'*+.^`|~-]{1,64}$/;

const ofName = (headers: Record<string, string>, name: RegExp) =>
  Object.entries(headers).flatMap(([key, value]) => (name.test(key) ? [value] : []));

/** One cookie, its value hidden where `show` hides the header it came in; of its name and the rest only what is no value. */
function cookie(pair: string, said: string[], show: (text: string) => string): NetworkCookie {
  const at = pair.indexOf('=');
  const [name, value] = at < 0 ? ['', pair] : [pair.slice(0, at).trim(), pair.slice(at + 1).trim()];
  const line = `Cookie: ${pair}`;
  if (show(line) === line)
    return { name, value, ...(said.length > 0 && { about: said.join('; ') }) };
  const about = said.map((one) => (SAID.test(one) ? show(one) : HIDDEN)).join('; ');
  return {
    name: name === '' || NAME.test(name) ? show(name) : HIDDEN,
    value: HIDDEN,
    ...(about && { about }),
  };
}

const partsOf = (text: string) =>
  text
    .split(';')
    .map((one) => one.trim())
    .filter((one) => one !== '');

/** The cookies a request's headers sent, or an answer's set, in their order, as `show` shows their headers. */
export const cookiesOf = (
  headers: Record<string, string>,
  show: (text: string) => string,
): NetworkCookie[] => [
  ...ofName(headers, /^cookie$/i).flatMap((line) =>
    partsOf(line.replaceAll(/\r?\n/g, ';')).map((pair) => cookie(pair, [], show)),
  ),
  ...ofName(headers, /^set-cookie$/i).flatMap((all) =>
    all.split(NEXT).flatMap((line) => {
      const [pair, ...said] = partsOf(line);
      return pair === undefined ? [] : [cookie(pair, said, show)];
    }),
  ),
];
