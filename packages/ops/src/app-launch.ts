import { reportProgress, type Screen } from '@appdyno/core';
import { z } from 'zod';
import type { Answers } from './answers.js';
import { setCondition } from './conditions-change.js';
import type { ServerContext } from './context.js';
import { appFor, laterCalls } from './app-meant.js';
import { APP_ID, checkLaunch } from './policy.js';
import { askLanguage } from './power.js';
import { ActionOut } from './schemas.js';
import type { Session } from './session.js';
import { App, Read } from './step-schemas.js';
import { defineOp, DESTRUCTIVE, ToolError } from './tool.js';
import { hintSaid } from './listed.js';

/**
 * What a launch did, by whether the app ran before it (undefined: not known). `restarts`: the launch stops a running
 * app first, where another brings it to the front as it was.
 */
const launchSaid = (pkg: string, ran: boolean | undefined, restarts = false) =>
  ran === undefined
    ? `launched ${pkg}`
    : !ran
      ? `started ${pkg}`
      : restarts
        ? `restarted ${pkg}, which was running`
        : `brought ${pkg} to the front, on the screen it was on`;

/** A language as the systems take it: `tr`, `pt-BR`, `zh-Hans`. */
const Language = z
  .string()
  .refine((v) => /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v), 'a language such as tr or pt-BR');

/** How long a probe stays in an app's launches: a command line's hold is no session's, and ends by another's hand. */
const probeStays = (s: Session) =>
  s.owner
    ? 'until the session ends'
    : 'until restore, or until a server that holds probes on this device ends';

/** launch_app: a launch, to the front where the app runs, or a fresh start with what it is to start with. */
export function launchOp(
  ctx: ServerContext,
  { changing, afterChange }: Pick<Answers, 'changing' | 'afterChange'>,
  {
    appNamed,
    notThere,
  }: {
    appNamed: (s: Session, name: string) => Promise<string>;
    notThere: (s: Session, pkg: string) => (e: unknown) => Promise<never>;
  },
) {
  const policy = ctx.policy;
  return defineOp({
    name: 'launch_app',
    title: 'Launch app',
    description:
      'Launch an app by id or name. One that runs comes to the front as it was; restart, args, env and language end it first, and only what was in memory is lost. A screen by its link: open_link; stop, install, reset: manage_app. Returns the screen once still.',
    words: {
      restart: 'end it first if it runs, start it fresh',
      args: 'launch arguments; Android: key=value extras',
      env: 'iOS: environment, { NAME: value }',
      language: 'tr, pt-BR; en-XA: long words, ar-XB: right to left',
      probe: 'put in the view probe of read_screen views',
    },
    input: z
      .object({
        app: App,
        restart: z.boolean().optional(),
        args: z.array(z.string().max(500)).max(50).optional(),
        env: z.record(z.string(), z.string().max(1_000)).optional(),
        language: Language.optional(),
        probe: z.boolean().optional(),
        read: Read,
      })
      .strict(),
    output: ActionOut,
    annotations: DESTRUCTIVE,
    run: async ({ app, restart, args, env, language, probe, read }) => {
      const named = app !== undefined && !APP_ID.test(app);
      const s = await ctx.sessionToLaunch(app, { restart, args, env, language, probe });
      const pkg = checkLaunch(
        policy,
        await appFor(policy, s, named ? await appNamed(s, app) : app),
        env,
      );
      const { apps } = s.device;
      // a device that reads its views with no probe launches as asked, so that one call serves either platform
      const unneeded = probe && !apps.viewProbe && !!s.device.views;
      if (probe && !apps.viewProbe && !unneeded)
        throw new ToolError(
          'this device puts no view probe in an app',
          'UNSUPPORTED',
          'read_screen views reads the views where a device gives them without one; read_screen reads the accessibility tree',
        );
      const withProbe = probe && !unneeded;
      const noProbe =
        unneeded &&
        `this device reads its views without a probe: ${hintSaid('read_screen with views')} needs none`;
      if (language) await askLanguage(policy, s, language, pkg);
      reportProgress(`launching ${pkg}`);
      const ran = await ctx.ranBeforeLaunch(s, pkg);
      if (!restart && !args && !env && !language && !withProbe) {
        const { was } = await changing(s, () => s.device.launch(pkg).catch(notThere(s, pkg)));
        const later = laterCalls(ctx, s, pkg, 'launched');
        const said = [launchSaid(pkg, ran), noProbe].filter(Boolean).join('; ') + later;
        const out = await afterChange(
          s,
          { ...was, started: ran === undefined ? undefined : !ran },
          said,
          read,
          pkg,
        );
        // a recording writes a start as a start, so that its replay starts where this did
        return ran === undefined ? out : { ...out, data: { ...out.data, wasRunning: ran } };
      }
      const held =
        language && apps.languageStays
          ? (await setCondition(s, 'locale', language, pkg)).also
          : undefined;
      // every platform's launch with these stops a running app first
      const { was } = await changing(s, () =>
        apps
          .launchWith(pkg, {
            ...(args && { args }),
            ...(env && { env }),
            ...(language && { language }),
            ...(withProbe && { probe }),
          })
          .catch(notThere(s, pkg)),
      );
      const done = [
        language ? `started ${pkg} in ${language}` : launchSaid(pkg, ran, true),
        held,
        withProbe && `with the view probe in it, kept in its launches ${probeStays(s)}`,
        noProbe,
      ].filter(Boolean);
      const later = laterCalls(ctx, s, pkg, 'launched');
      // the system's launch returns as the app starts, and the screen shows its switcher's picture of it a while
      const front = {
        met: (x: Screen) => x.foreground === pkg,
        otherwise: `${pkg} is not in front yet`,
      };
      return afterChange(s, { ...was, started: true }, done.join('; ') + later, read, pkg, front);
    },
  });
}
