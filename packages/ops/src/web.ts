import {
  asName,
  fold,
  onLine,
  paragraphText,
  quoted,
  sleep,
  type Rect,
  type Screen,
  type WebPage,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from './context.js';
import { checkApp, checkLocked, redactLog } from './policy.js';
import { WebOut } from './schemas.js';
import { MEASURE, measureAnswer, type Measured } from './web-measure.js';
import type { Session } from './session.js';
import { NO_MATCH_WAIT_MS } from './targets.js';
import { definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';
import { hintSaid } from './listed.js';

const MAX_ELEMENTS = 200;
const MAX_ANSWER = 20_000;
/** How far a page's element may stand from the tree's box of the same, in tap units. */
const NEAR = 2;
/** How long a screen waits for its web view's page: what it adds is beside what the screen already holds. */
const WEB_LINES_MS = 3_000;
/** An inspector that did not answer in that time is not asked again for this long: each read of the screen would wait for it. */
const WEB_LINES_REST_MS = 30_000;
const UNREAD = `a web view's page not read within ${WEB_LINES_MS / 1000} s, and not asked again for ${WEB_LINES_REST_MS / 1000} s: inspect_app reads it`;
/** Until when a session's screens leave their web view's page unasked. */
const rests = new WeakMap<Session, number>();
/** Why no page is listed: a page between two loads is not, as Safari's was not just after a click that navigated. */
const UNLISTED =
  "one that is loading shows here once it has loaded, and an app's web view only while it is on the screen and the app is debuggable, or set its debugging on";

export type WebElement = {
  tag: string;
  text: string;
  selector?: string;
  role?: string;
  x: number;
  y: number;
  w: number;
  h: number;
};
/** `more`: the page holds others than these. */
type Dom = { title: string; url: string; width: number; elements: WebElement[]; more?: boolean };

/** What a person or a script can use on the page: controls, and text with no element under it. */
const readDom = (onScreen: boolean) => `(() => {
  const controls = /^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/;
  const out = [];
  let more = false;
  for (const e of document.querySelectorAll('a,button,input,select,textarea,[role],[onclick],h1,h2,h3,h4,h5,h6,p,li,label,span,td,th,img[alt]')) {
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;${onScreen ? '\n    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;' : ''}
    const s = getComputedStyle(e);
    if (s.visibility === 'hidden' || s.display === 'none') continue;
    const control = controls.test(e.tagName) || e.hasAttribute('role') || e.hasAttribute('onclick');
    if (!control && e.children.length > 0) continue;
    const value = e.type === 'password' ? '' : e.value;
    const name = e.getAttribute('aria-label');
    // a cell named by its column shows a number, which is what is asked for; a button goes by its name
    const text = ((control && name) || e.innerText || name || value || e.placeholder || e.alt || '').trim().slice(0, 80);
    if (!text && !control) continue;
    if (out.length >= ${MAX_ELEMENTS}) { more = true; break; }
    // no key at all for what it lacks: WebKit's inspector sends an undefined as null
    const role = e.getAttribute('role');
    out.push({ tag: e.tagName.toLowerCase(), text, ...(role && { role }),
      ...(e.id && { selector: '#' + CSS.escape(e.id) }), x: r.left, y: r.top, w: r.width, h: r.height });
  }
  return { title: document.title, url: location.href, width: innerWidth, elements: out, more };
})()`;
const READ_DOM = readDom(false);
/** The same of what is on the screen alone: a page scrolled down has more than that above it. */
const READ_SHOWN = readDom(true);

const CLICK = (selector: string) => `(() => {
  const e = document.querySelector(${JSON.stringify(selector)});
  if (!e) return null;
  e.scrollIntoView({ block: 'center' });
  e.click();
  return { tag: e.tagName.toLowerCase(), text: (e.innerText || e.value || '').trim().slice(0, 80) };
})()`;

const endsInWebView = (type: string) => /web.?view$/i.test(type.slice(type.lastIndexOf('.') + 1));

/** Where a web view stands on the screen, for a page's coordinates in tap units: none where the screen shows no page. */
export function webViewRect(screen: Screen): Rect | undefined {
  return screen.elements.find((e) => e.rect && endsInWebView(e.type))?.rect;
}

/**
 * Where on the screen a page begins: with its web view, or below the bars one on iOS runs on under. Told by the words the
 * page and the web view's own part of the tree have at one place each: the middle of what they say. What a page has
 * scrolled past lies in Android's tree with no height, at the web view's edge, which is no place of it.
 */
export function pageRect(dom: Dom, screen: Screen): Rect | undefined {
  const view = webViewRect(screen);
  if (!view || dom.width <= 0) return view;
  /** The middles of what has the same words, by them: many on one line are one, as a heading and the text in it. */
  const byWords = (all: { words: string; y: number }[]) => {
    const places = new Map<string, number[]>();
    for (const { words, y } of all) {
      const had = places.get(words) ?? [];
      if (words && !had.some((o) => Math.abs(o - y) <= 2)) places.set(words, [...had, y]);
    }
    return places;
  };
  const inPage = new Set<number>();
  const tree = screen.elements.flatMap(({ parent, type, label, text, rect: r }, i) => {
    const within = parent !== undefined && (inPage.has(parent) || holdsPage(screen, parent));
    if (within) inPage.add(i);
    return within && r?.height && !endsInWebView(type)
      ? [{ words: fold(label || text || ''), y: r.y + r.height / 2 }]
      : [];
  });
  const k = view.width / dom.width;
  const drawn = byWords(tree);
  const tops = [...byWords(dom.elements.map((e) => ({ words: fold(e.text), y: e.y + e.h / 2 })))]
    .flatMap(([words, [y = 0, ...more]]) => {
      const [on, ...others] = drawn.get(words) ?? [];
      return on === undefined || more.length || others.length ? [] : [on - y * k - view.y];
    })
    .sort((a, b) => a - b);
  const top = Math.round(tops[tops.length >> 1] ?? 0);
  // a bar's height, not a word that the page says elsewhere than the tree
  return top > 0 && top < view.height / 3 ? { ...view, y: view.y + top } : view;
}

const holdsPage = (screen: Screen, at: number) => endsInWebView(screen.elements[at]?.type ?? '');

/** A page's elements in tap units: on the screen, when the web view shows on it. */
function placed(dom: Dom, view: Rect | undefined) {
  const k = view && dom.width > 0 ? view.width / dom.width : undefined;
  return dom.elements.map((e) => ({
    ...e,
    ...(k && view
      ? { x: Math.round(view.x + (e.x + e.w / 2) * k), y: Math.round(view.y + (e.y + e.h / 2) * k) }
      : { x: Math.round(e.x + e.w / 2), y: Math.round(e.y + e.h / 2) }),
  }));
}

/** Whether `said` holds the number `text` as one of its own: 2026 says no 26. */
function saysNumber(said: string, text: string) {
  const digit = (c = '') => /\p{N}/u.test(c);
  for (let i = said.indexOf(text); i >= 0; i = said.indexOf(text, i + 1))
    if (!digit(said[i - 1]) && !digit(said[i + text.length])) return true;
  return false;
}

/**
 * Whether the screen's list says an element of the page: its words anywhere, and a number at its place alone, as a
 * table has one in many cells and the tree may lack those of a whole column.
 */
function saidOn(screen: Screen) {
  const byRef = new Map(screen.list.map((e) => [e.ref, e] as const));
  // the page's words are whole, or cut elsewhere than the list cuts its own
  const listed = screen.list.map((e) => ({ e, words: fold(e.whole ?? e.label) }));
  const known = [
    ...listed.map((l) => l.words),
    // a paragraph says the words the page holds across its texts and links as one
    ...(screen.prose?.paragraphs ?? []).map((p) => fold(paragraphText(p, byRef))),
  ];
  return (e: WebElement) => {
    const text = fold(e.text);
    // what holds several, as a list by its role, is said where each of its lines is
    const lines = e.text
      .split('\n')
      .map(fold)
      .filter((l) => /\p{L}/u.test(l));
    if (lines.length > 0) return lines.every((l) => known.some((k) => k.includes(l)));
    return listed.some(
      ({ e: { rect }, words }) =>
        e.x >= rect.x - NEAR &&
        e.x <= rect.x + rect.width + NEAR &&
        e.y >= rect.y - NEAR &&
        e.y <= rect.y + rect.height + NEAR &&
        saysNumber(words, text),
    );
  };
}

/**
 * A screen with a web view gets what its page holds and the accessibility tree does not show, marked as
 * web: tap goes by x,y, and `inspect_app` by selector. Undefined when it cannot be read: not debuggable.
 */
export async function webLines(
  s: Session,
  screen: Screen,
  clean: (t: string) => string,
): Promise<string | undefined> {
  const web = s.device.web;
  const view = webViewRect(screen);
  if (!web || !view) return undefined;
  if (Date.now() < (rests.get(s) ?? 0)) return UNREAD;
  const read = async () => {
    // with no app selected, the app in front holds the web view: every app's inspector was asked, and one in the
    // background the system has frozen answers none
    const pages = await web.pages(s.appId ?? screen.foreground).catch(() => [] as WebPage[]);
    const page = pages.find((p) => p.visible) ?? pages[0];
    return (
      page && ((await web.evaluate(page, READ_SHOWN).catch(() => undefined)) as Dom | undefined)
    );
  };
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>(
    (done) => (timer = setTimeout(() => done('late'), WEB_LINES_MS)),
  );
  // a simulator's inspector serves a new connection some 10 s after the last closed: the screen does not wait for it
  const dom = await Promise.race([read(), late]).finally(() => clearTimeout(timer));
  if (dom === 'late') {
    rests.set(s, Date.now() + WEB_LINES_REST_MS);
    return UNREAD;
  }
  if (!dom) return undefined;
  const said = saidOn(screen);
  const ids = new Set(screen.list.flatMap((e) => (e.id ? [`#${e.id}`] : [])));
  // what the page holds past the web view's edges is not on the screen, and a touch at its place lands elsewhere
  const shown = (e: { x: number; y: number }) =>
    e.x >= view.x && e.x <= view.x + view.width && e.y >= view.y && e.y <= view.y + view.height;
  // a picture's link has no words on the page: the tree has it, by its title, where one of the page's stands there
  const named = (e: { x: number; y: number }) =>
    screen.list.some(
      (o) => o.flags.includes('web') && Math.abs(o.x - e.x) <= NEAR && Math.abs(o.y - e.y) <= NEAR,
    );
  const more = placed(dom, pageRect(dom, screen))
    .filter(
      (e) => shown(e) && !(e.selector && ids.has(e.selector)) && !(e.text ? said(e) : named(e)),
    )
    .map(
      (e) =>
        `web ${asName(e.role ?? e.tag)} ${quoted(clean(e.text))} ${e.x},${e.y}${e.selector ? ` ${onLine(e.selector)}` : ''}`,
    );
  const rest = dom.more
    ? [`the page shows more: these are of its first ${MAX_ELEMENTS} elements on the screen`]
    : [];
  const lines = [...more, ...rest];
  return lines.length > 0 ? `not in the accessibility tree:\n${lines.join('\n')}` : undefined;
}

export function webOps(ctx: ServerContext) {
  const clean = (t: string) => redactLog(ctx.policy, t);

  const inspector = (s: Session) => {
    if (!s.device.web)
      throw new ToolError(
        `this device's web views cannot be inspected from here: read them with ${hintSaid('read_screen')}`,
        'UNSUPPORTED',
      );
    return s.device.web;
  };

  /** The page asked for, else the one showing; an app that has none says what that means. */
  const pageOf = async (s: Session, app: string | undefined, wanted: string | undefined) => {
    const pages = await inspector(s).pages(app);
    const hits = wanted
      ? pages.filter((p) => p.id === wanted || p.title.includes(wanted) || p.url.includes(wanted))
      : pages;
    const page = hits.find((p) => p.visible) ?? hits[0];
    if (!page && pages.length > 0)
      throw new ToolError(
        `no page${app ? ` in ${app}` : ''} matches ${wanted ?? ''}: one that has loaded another since goes by its new title and URL`,
        'NOT_FOUND',
        'inspect_app web_pages lists them as they are now',
      );
    if (!page)
      throw new ToolError(
        `no web page to inspect${app ? ` in ${app}` : ''}: ${UNLISTED}`,
        'NOT_FOUND',
        'ask again in a moment',
      );
    return page;
  };

  return [
    definePart({
      name: 'webview',
      input: z
        .object({
          action: z.enum(['pages', 'elements', 'click', 'eval', 'measure']),
          page: z.string().max(500).optional(),
          selector: z.string().max(500).optional(),
          js: z.string().max(10_000).optional(),
          app: z.string().max(200).optional(),
        })
        .strict(),
      output: WebOut,
      annotations: DESTRUCTIVE,
      run: async ({ action, page, selector, js, app }) => {
        // a script of the caller's runs in the page with all it holds, a signed-in session's among it
        if (action === 'eval') checkLocked(ctx.policy, 'inspect_app web_eval');
        const s = await ctx.session();
        const target = checkApp(ctx.policy, app ?? s.appId ?? '') || undefined;
        if (action === 'pages') {
          const pages = await inspector(s).pages(target);
          const t =
            pages
              .map(
                (p) =>
                  `${p.id} ${quoted(clean(p.title))} ${onLine(clean(p.url))}${p.app ? ` in ${p.app}` : ''}${p.visible ? ' (showing)' : ''}`,
              )
              .join('\n') || `no web page to inspect${target ? ` in ${target}` : ''}: ${UNLISTED}`;
          return reply(t, { done: t, pages });
        }
        const on = await pageOf(s, target, page);
        const web = inspector(s);
        if (action === 'elements') {
          const dom = (await web.evaluate(on, READ_DOM)) as Dom;
          const list = placed(dom, pageRect(dom, await s.current())).map((e) => ({
            ...e,
            text: clean(e.text),
          }));
          const head = `${quoted(clean(dom.title))} ${onLine(clean(dom.url))}: ${list.length} elements (${dom.more ? 'more not shown; ' : ''}tag or role "label" x,y selector)`;
          const lines = list.map(
            (e) =>
              `${asName(e.role ?? e.tag)} ${quoted(e.text)} ${e.x},${e.y}${e.selector ? ` ${onLine(e.selector)}` : ''}`,
          );
          return reply([head, ...lines].join('\n'), {
            page: on.id,
            elements: list,
          });
        }
        if (action === 'click' || action === 'measure') {
          if (!selector)
            throw new ToolError(`web_${action} needs selector: a CSS selector`, 'INVALID_ARGUMENT');
          // waited for as a selector on the screen is: a web view just shown lists its page while it is still
          // about:blank (iOS 27.2), and a click at once found nothing on it
          const end = Date.now() + NO_MATCH_WAIT_MS;
          const found = async <T>(ask: () => Promise<T | undefined>) => {
            let hit = await ask();
            while (!hit && Date.now() < end) {
              await sleep(100);
              hit = await ask();
            }
            if (!hit)
              throw new ToolError(
                `nothing on the page matches ${selector} after ${NO_MATCH_WAIT_MS} ms`,
                'NOT_FOUND',
                'inspect_app web_elements lists what the page holds',
              );
            return hit;
          };
          if (action === 'measure') {
            const dom = await found(async () => {
              const m = (await web.evaluate(on, MEASURE(selector))) as Measured;
              if ('bad' in m)
                throw new ToolError(`${selector} is no CSS selector: ${m.bad}`, 'INVALID_ARGUMENT');
              return m.count > 0 ? m : undefined;
            });
            const at = pageRect((await web.evaluate(on, READ_SHOWN)) as Dom, await s.current());
            const { text, ...data } = measureAnswer(dom, at, clean);
            return reply(text, { page: on.id, ...data });
          }
          const hit = await found(
            async () =>
              ((await web.evaluate(on, CLICK(selector))) as { tag: string; text: string } | null) ??
              undefined,
          );
          s.acted();
          const t = `clicked ${hit.tag} ${quoted(clean(hit.text))}`;
          return reply(t, { done: t, page: on.id });
        }
        if (!js) throw new ToolError('web_eval needs js', 'INVALID_ARGUMENT');
        const value = await web.evaluate(on, js);
        s.acted();
        const t = clean(value === undefined ? 'undefined' : JSON.stringify(value)).slice(
          0,
          MAX_ANSWER,
        );
        return reply(t, { done: t, page: on.id });
      },
    }),
  ];
}
