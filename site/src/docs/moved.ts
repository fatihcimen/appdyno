import { routeOf, sourceOf } from './transform.ts';

/** Where each section that left a page stands now, by the section's id. */
export type Moved = Readonly<Record<string, string>>;

/** `docs/moved.json`, a section's old place to its new one, as the site has them: by the address of the page it left. */
export const movedBy = (moved: Moved): ReadonlyMap<string, Moved> => {
  const pages = new Map<string, Record<string, string>>();
  for (const [from, to] of Object.entries(moved)) {
    const [page = '', section = ''] = from.split('#');
    const [now = '', under] = to.split('#');
    const at = routeOf(sourceOf(page));
    const sections = pages.get(at) ?? {};
    sections[section] = routeOf(sourceOf(now)) + (under ? `#${under}` : '');
    pages.set(at, sections);
  }
  return pages;
};

/**
 * The script of a page some sections left: a server never sees the section an address names, so the browser leads on.
 * A section that is on the page is never left.
 */
export const leadOn = (moved: Moved) =>
  `(() => {
const moved = ${JSON.stringify(moved).replaceAll('<', '\\u003c')};
const go = () => {
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(1)); } catch {}
  if (Object.hasOwn(moved, id) && !document.getElementById(id)) location.replace(moved[id]);
};
document.addEventListener('DOMContentLoaded', go);
addEventListener('hashchange', go);
})();`;
