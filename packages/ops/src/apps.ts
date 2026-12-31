import { fold, INSTALLED_APPS, must, onLine, type AppLink, type Screen } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { changedBeside } from './answer-summary.js';
import { verifyLinks } from './app-answers.js';
import { coldStart } from './app-process.js';
import { type Answers, type ReadMode } from './answers.js';
import { systemAsks } from './noticed.js';
import { appFor } from './app-meant.js';
import type { ServerContext } from './context.js';
import { approvePower } from './approval.js';
import { askOfScheme } from './link-asks.js';
import {
  byPerson,
  CALL_LINK,
  checkApp,
  checkSettings,
  checkUrl,
  noSettings,
  SETTINGS_LINK,
} from './policy.js';
import { ActionOut, DoneOut } from './schemas.js';
import type { Session } from './session.js';
import { App, Read } from './step-schemas.js';
import { launchOp } from './app-launch.js';
import type { Steps } from './steps.js';
import { beyond, defineOp, definePart, DESTRUCTIVE, reply, ToolError } from './tool.js';
import { webViewRect } from './web.js';

/** A link an app says it opens, as a line: an app wrote its filters, so they stay on that line. */
const linkLine = (l: AppLink) =>
  `${l.kind} ${onLine(l.url)}${l.state ? `: ${onLine(l.state)}` : ''}`;

/** With `links`, each link the app opens, as its lines say. */
const LinkOut = ActionOut.extend({
  links: z
    .array(
      z.object({
        url: z.string(),
        kind: z.enum(['scheme', 'domain', 'filter']),
        state: z.string().optional(),
      }),
    )
    .optional(),
});

/** How long the page an app's row is on has to come, and how far down a long list of apps it may be. */
const APPS_PAGE_MS = 5_000;
const APPS_SWIPES = 20;

/** How long a link's screen has to hold still: an app it starts, as an action's settle allows 3 s. */
const LINK_SETTLE_MS = 5_000;
/** Android's answer to a link equal to the one that started the app's task: the task comes to the front, and that is all. */
const TO_FRONT =
  ": Android gave it to the screen in front with no new start, as it does a link equal to the one that started the app's task; restart: true sends it to a fresh start";
/** The same answer where no screen is read after it. */
const TO_FRONT_UNREAD =
  ': Android gave it to the screen in front with no new start; read the screen to see whether that opened it';

/**
 * What a link did, by the screen it left: iOS asks before a scheme first opens an app, and nothing opens until then.
 * `said.answered`: the app whose "Open in …?" the device answered on the way. `before`: the screen before a link held
 * to the app, where one that changed nothing on it is not said opened, answered or not. A part the settle found moving
 * by itself, as a carousel, changes with no link taken: only a change beside it counts. `said.toFront` with a screen
 * that did not change: the link reached no activity, and a fresh start is how it reaches one.
 */
const linkSaid =
  (
    s: Session,
    href: string,
    said: { answered?: string; toFront?: true } = {},
    notIn?: string,
    before?: Screen,
    fresh = '',
    app?: string,
  ) =>
  (screen: Screen | undefined) => {
    const asks = screen && s.device.platformScreen.systemAlert(screen.tree, screen.elements);
    if (asks) return `sent ${href}, and ${systemAsks(asks)}`;
    const same = before && screen && !changedBeside(before.list, screen.list, s.lastSettle.band);
    // a device may give a link held to an app to another all the same, as a simulator a web link to a browser
    const other =
      notIn ??
      (before && !same && screen?.foreground && screen.foreground !== app ? app : undefined);
    const front = said.toFront && (!screen ? TO_FRONT_UNREAD : same && TO_FRONT);
    return `${same || front ? 'sent' : 'opened'} ${href}${other ? ` in another app: ${other} does not open it` : ''}${said.answered ? `, answering the system's "Open in …?" for ${said.answered} on the way` : ''}${fresh}${front || ''}`;
  };

/** What open_link's inputs are. */
const LINK_WORDS = {
  url: 'https://… or myapp://cart/3',
  settings: "a page, as privacy; app or an app's id: its page",
  links: "an app's id: list its links",
  verify: 'links, Android: check its App Links again',
  restart: 'url: end the app first, for a cold start',
};

export function appOps(ctx: ServerContext, { changing, afterChange }: Answers, { one }: Steps) {
  const policy = ctx.policy;

  const appNamed = async (s: Session, name: string) => {
    const same = (await s.device.apps.listApps(true)).filter(
      (a) => a.name && fold(a.name) === fold(name),
    );
    const [only, other] = same;
    if (only && !other) return only.id;
    if (!only)
      throw new ToolError(`no app named ${name} here`, 'NOT_FOUND', 'manage_app list names them');
    throw new ToolError(
      `several apps are named ${name}: ${same.map((a) => a.id).join(', ')}`,
      'INVALID_ARGUMENT',
      'give its id',
    );
  };

  /** A launch that failed for an app the device does not have says so, by the same code on every platform. */
  const notThere = (s: Session, pkg: string) => async (e: unknown) => {
    if ((await s.device.apps.appState(pkg).catch(() => undefined)) === 'not_installed')
      throw new ToolError(
        `${pkg} is not installed on ${s.device.serial}`,
        'NOT_FOUND',
        INSTALLED_APPS,
      );
    // it may have come to the front all the same
    if (pkg !== s.watchedApp) s.leftTheApp();
    throw e;
  };

  /**
   * A link sent held to `app`; with no allowlist, a web link the app does not open goes to whatever does, a browser,
   * and the app is left on purpose. `notIn`: the app it was not held to then.
   */
  const openIn = async (s: Session, href: string, app: string | undefined) => {
    try {
      return { result: await s.device.openUrl(href, app) };
    } catch (e) {
      // an iPhone opens a link of no web page only in an app named for it: the one launched here
      if (!app && s.meantApp && e instanceof DeviceError && e.code === 'UNSUPPORTED')
        return { result: await s.device.openUrl(href, s.meantApp) };
      if (!(e instanceof DeviceError) || e.code !== 'NOT_FOUND') throw e;
      const held = new DeviceError(
        e.code,
        e.message,
        e.hint ?? `open_link with links: ${app ?? "an app's id"} lists the links it opens`,
      );
      if (!app || !/^https?:/i.test(href) || policy.apps.length > 0) throw held;
      // what no app opens is said as the app's refusal
      const result = await s.device.openUrl(href).catch(() => Promise.reject(held));
      s.leftTheApp();
      return { result, notIn: app };
    }
  };

  /** Under --allow-apps a link opens in an allowed app, as the device tells before it is sent, or not at all. */
  const linkApp = async (s: Session, href: string) => {
    // Settings' own links are Settings', which checkUrl has held to the list
    if (policy.apps.length === 0 || SETTINGS_LINK.test(href)) return s.appId;
    const held = s.appId ?? (policy.apps.length === 1 ? policy.apps[0] : undefined);
    const told = await s.device.apps.opener(href, held);
    const opener = told ?? (held ? undefined : await s.device.apps.opener(href, s.meantApp));
    if (opener && policy.apps.includes(opener)) return opener;
    throw new ToolError(
      opener
        ? `the link opens in ${opener}, not an allowed app (${policy.apps.join(', ')})`
        : held
          ? `${held} declares no link like this (open_link links: lists its links), so it may open in another app`
          : `this device cannot tell that the link opens in an allowed app (${policy.apps.join(', ')})`,
      'POLICY_DENIED',
      `${held ? '' : 'use_device with app selects the allowed app it is for; '}${byPerson(
        opener ? `by adding ${opener} to --allow-apps` : 'by --allow-apps',
      )}`,
    );
  };

  const openSettings = async (s: Session, settings: string, read: ReadMode) => {
    if (!policy.allowHome) throw noSettings();
    const page = s.device.settingsPages.find((p) => p === settings);
    if (!page && settings !== 'app' && !settings.includes('.'))
      throw new ToolError(
        `settings: an app's id, app, or a page of this device's Settings: ${s.device.settingsPages.join(', ')}`,
        'INVALID_ARGUMENT',
      );
    const app = page
      ? undefined
      : await appFor(policy, s, settings === 'app' ? undefined : settings);
    checkSettings(policy, s.device.platform);
    s.leftTheApp();
    const {
      result: { row },
      was,
    } = await changing(s, () =>
      s.device.openSettings(page ? { page } : { app: must(app, "the app's id") }),
    );
    if (!row) return afterChange(s, was, `opened Settings: ${settings}`, read);
    s.acted();
    const selector = { text: row };
    await s.until((x) => x.list.length > 0, APPS_PAGE_MS);
    await one(
      s,
      { action: 'scroll_to', selector, direction: 'up', maxSwipes: APPS_SWIPES },
      'none',
    );
    return one(s, { action: 'tap', selector }, read);
  };

  return [
    defineOp({
      name: 'open_link',
      title: 'Open link',
      description:
        "Open a deep link, universal link, App Link or web URL, or a page of Settings, to reach a screen without tapping there; an app's first screen: launch_app. A link that installs an app or runs a shortcut acts at once; a call on a phone is the person's. Returns the screen after.",
      words: LINK_WORDS,
      input: z
        .object({
          url: z.string().min(3).max(2_000).optional(),
          settings: z.string().min(1).max(200).optional(),
          links: z.string().min(1).max(200).optional(),
          verify: z.boolean().optional(),
          restart: z.boolean().optional(),
          read: Read,
        })
        .strict(),
      output: LinkOut,
      // a link may be a page on the web, or one that acts at once: it installs an app, or runs a shortcut
      annotations: beyond(DESTRUCTIVE),
      run: async ({ url, settings, links, verify, restart, read }) => {
        if ([url, settings, links].filter(Boolean).length !== 1)
          throw new ToolError('give url, settings or links', 'INVALID_ARGUMENT');
        const s = await ctx.session();
        if (links) {
          const pkg = checkApp(policy, links);
          const verified = verify ? [await verifyLinks(s, pkg)] : [];
          const found = await s.device.apps.links(pkg);
          const t = [...verified, found.map(linkLine).join('\n') || `${links} opens no links`].join(
            '\n',
          );
          return reply(t, { done: t, screen: 'none', warnings: [], links: found });
        }
        if (settings) return openSettings(s, settings, read);
        const href = checkUrl(policy, must(url, 'url'), s.device.platform);
        const app = (await linkApp(s, href)) ?? (restart ? s.meantApp : undefined);
        await askOfScheme(policy, s, href, app);
        if (CALL_LINK.test(href))
          await approvePower(policy, s, `the link ${href}, which places a call`);
        const fresh = restart ? await coldStart(s, app) : '';
        // a web link that no app holds goes to a browser, which the device puts in front a moment after it took the
        // link: the screen the link left is no answer yet, nor is that screen changed by itself, as by a keyboard going.
        // A link held to an app is told by its screen too: one that changed nothing may not have reached it
        const from =
          /^https?:/i.test(href) || (app && read !== 'none')
            ? await s.current().catch(() => undefined)
            : undefined;
        const {
          result: { result, notIn },
          was,
        } = await changing(s, () => openIn(s, href, app));
        const said = typeof result === 'object' ? result : undefined;
        const arrived = {
          // an app that takes the site's links comes in front with no page to show
          met: (x: Screen) =>
            x.hash !== from?.hash && (!!webViewRect(x) || x.foreground !== from?.foreground),
          otherwise:
            'neither a web page nor another app came on the screen in 3 s: it may still be the one the link was sent from',
        };
        // a link may start its app, which goes on drawing for seconds after it is in front: 3 s left it moving, at load
        const held = app && !notIn ? from : undefined;
        return afterChange(
          s,
          held ? { ...was, base: held.list } : was,
          linkSaid(s, href, said, notIn, held, fresh, app),
          read,
          undefined,
          from !== undefined && (!app || notIn) ? arrived : undefined,
          LINK_SETTLE_MS,
        );
      },
    }),
    launchOp(ctx, { changing, afterChange }, { appNamed, notThere }),
    definePart({
      name: 'terminate_app',
      input: z.object({ app: App, background: z.boolean().optional() }).strict(),
      output: DoneOut,
      annotations: DESTRUCTIVE,
      run: async ({ app, background }) => {
        const s = await ctx.session();
        const pkg = await appFor(policy, s, app);
        if (background) return endInBackground(s, pkg);
        await s.device.terminate(pkg);
        s.acted();
        s.forgetProcess(pkg);
        return reply(`stopped ${pkg}`, { done: `stopped ${pkg}` });
      },
    }),
  ];
}

/** manage_app stop with background: home, then the app's end as the system makes one, where the device can make it. */
async function endInBackground(s: Session, pkg: string) {
  if (!s.device.endInBackground)
    throw new ToolError(
      'this device cannot end an app in the background as the system does',
      'UNSUPPORTED',
      'manage_app stop without background stops it, as a person does',
    );
  const said = await s.device.endInBackground(pkg);
  s.leftTheApp();
  s.acted();
  s.forgetProcess();
  const t = [`ended ${pkg} in the background, as the system does for memory`, said]
    .filter(Boolean)
    .join('; ');
  return reply(t, { done: t });
}
