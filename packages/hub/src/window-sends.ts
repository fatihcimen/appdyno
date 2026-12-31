import {
  callSignal,
  deviceState,
  inCall,
  must,
  PUSH_TOKEN_KINDS,
  type CallScope,
  type Device,
  type ViewerControl,
  type ViewerSaid,
  type WindowControl,
} from '@appdyno/core';
import {
  argumentsFor,
  askInApp,
  checkApp,
  opsFor,
  ownReach,
  ToolError,
  type Op,
  type Policy,
  type ServerContext,
} from '@appdyno/ops';
import { z } from 'zod';
import { frontApp, type WindowSession } from './controls.js';
import { spokenDone } from './activity-words.js';
import { PERSON_HINTS, WINDOW, windowContext } from './measures.js';
import { certificateSends } from './window-certificate.js';
import { conditionSends, noneOfIt, personal } from './window-conditions.js';
import { installSends } from './window-install.js';

/** A device's links a person opened, newest first. */
const RECENT = 8;
const recentLinks = deviceState('links', z.array(z.string()));

/** What a person does through a pane that a recording writes, by the op's own step: in turn with the window's steps. */
const ACTS: ReadonlySet<string> = new Set([
  'openLink',
  'push',
  'deviceSet',
  'deviceLocation',
  'deviceRestore',
  'deviceCaTrust',
  'deviceCaBack',
]);

/** A goal's step whose op the person, asked in the window, did not allow. */
export const NOT_ALLOWED = 'Nothing was done: its question in the window got no yes';

/** What an op answered, as a pane shows it: what it did, or why not and what a person can do about it. */
type Answer = { ok: boolean; text: string; hint?: string; caution?: true };

/** A push that went to an app not allowed notifications: none shows, which is no success to a person. */
const NOT_ALLOWED_PUSH = 'not allowed notifications';
/** What a person reads of a link the device gave another app than the one chosen. */
const TAKEN = 'The device gave the link to another app, as the app chosen does not claim it here.';
const UNSHOWN: Answer = {
  ok: true,
  caution: true,
  text: 'Sent, but no notification shows: the app has not allowed notifications',
  hint: 'Its code still gets the push while it is in front. To see one, allow notifications when the app asks, then send again.',
};
/** What a person reads of a send that went but did not do what they chose, with a caution: no success to them. */
const cautioned = (answer: Answer): Answer =>
  !answer.ok
    ? answer
    : answer.text.includes(' in another app: ')
      ? { ...answer, caution: true, hint: TAKEN }
      : answer.text.includes(NOT_ALLOWED_PUSH)
        ? UNSHOWN
        : answer;

/**
 * A window's context over its device and its ops, made as first used: the first call opens a session, which starts the
 * device agent, as an agent's first call does. `end`: what it changed goes back; nothing where it opened none.
 */
function opened(make: () => ServerContext) {
  let at: ServerContext | undefined;
  let ops: Record<string, Op> | undefined;
  return {
    context: () => (at ??= make()),
    ops: () => (ops ??= opsFor((at ??= make()))),
    end: () => at?.end().catch((e: unknown) => [e instanceof Error ? e.message : String(e)]),
  };
}

/** The pane a send's answer goes to, by the send's name. */
const answering = (name: string) =>
  name.startsWith('app')
    ? 'apps'
    : name.startsWith('push')
      ? 'push'
      : name.startsWith('device')
        ? 'device'
        : 'openLink';

/** A field the pane sent, as text: the window sends each as a string, and what is none is empty. */
const field = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * What a call the window makes asks the person, by `theirs`: all answered yes, theirs to answer, or none; and a pane's
 * Stop, where the call is made under one, which ends it as a client's cancel does.
 */
function scopeOf(theirs: boolean | CallScope['ask']) {
  const signal = callSignal();
  const ask =
    theirs === true ? { ask: () => Promise.resolve(true) } : theirs ? { ask: theirs } : {};
  return { ...ask, ...(signal && { signal }) };
}

/**
 * What a rule its person saved in the window is held to: a file it answers with is read where they have it, and it
 * sends to the host they wrote. Only their own Save, and what puts back or sets again what they saved, is asked by it.
 */
export const savedReach = (policy: Policy): Policy => ({
  ...ownReach(policy),
  sendsAnywhere: true,
});

/** Questions asked as `ask` asks them, kept to say whether the person refused one, or it failed to be answered. */
function refusals(ask: NonNullable<CallScope['ask']>) {
  let no = false;
  const asked: CallScope['ask'] = (question, about) =>
    ask(question, about).then(
      (yes) => ((no ||= !yes), yes),
      (e: unknown) => {
        no = true;
        throw e;
      },
    );
  return { asked, refused: () => no };
}

/**
 * A token a person typed for the app in the pane, which the device keeps for this session for its pushes by APNs or
 * FCM. No op takes it, so no call, Activity or log of one sees it, and nothing here says it back: what it was kept as.
 */
function keepToken(ctx: ServerContext, device: Device, m: ViewerControl<'pushToken'>) {
  const app = field(m.app);
  const kind = PUSH_TOKEN_KINDS.find((k) => k === m.kind);
  if (!app) throw new ToolError('give the app the token is for', 'INVALID_ARGUMENT');
  checkApp(ctx.policy, app);
  if (!kind) throw new ToolError(`kind: ${PUSH_TOKEN_KINDS.join(', ')}`, 'INVALID_ARGUMENT');
  if (!device.events.pushToken)
    throw new ToolError('this device takes no token a person types', 'UNSUPPORTED');
  device.events.pushToken(app, field(m.token), kind);
  return `Kept ${app}'s ${kind} token for this session only`;
}

/**
 * What a window sends to its device by the ops an agent calls, with the same arguments: a link, a push and the device's
 * conditions. Each line of progress goes back as it comes, then what the op did, or its refusal with what a person can
 * do. A push token goes by no op. `inOrder` runs a person's action in turn with what a recording writes.
 */
export function windowSends(
  ctx: ServerContext,
  device: Device,
  session: () => Pick<WindowSession, 'tell'>,
  inOrder: (work: () => Promise<void>) => Promise<void> = (work) => work(),
  /** The device's name, as the window's title has it: a tool's progress names the device by its id. */
  named?: string,
) {
  const { serial } = device;
  const idOf = new RegExp(
    `(?<![\\w-])${serial.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`,
    'g',
  );
  const byName = (line: string) => (named ? line.replace(idOf, named) : line);
  const tell = (name: string, m: Record<string, unknown>) =>
    session().tell({ op: 'answer', name, ...m });
  const recent = () => recentLinks.read(serial) ?? [];
  const server = opened(() => windowContext(ctx, device));
  // a file the person gave the window, as a package dropped on it, is read where it is, as their own command line
  // reads it: all else the window sends, a goal's step among it, keeps to the server's folders
  const person = opened(() => windowContext(ctx, device, ownReach(ctx.policy)));
  const saved = opened(() => windowContext(ctx, device, savedReach(ctx.policy)));
  const context = server.context;

  /**
   * One op's call, by the pane it answers: its answer, and what it said whole where it said it. `app`, where given, is
   * the session's, as an agent's `use_device` sets it, through the same policy: an iPhone opens a link only in one.
   */
  const call = async (
    name: string,
    op: string,
    args: Record<string, unknown>,
    app?: string,
    /** The person asked for it, in the window: what the op would ask them is answered; or how they are asked. */
    theirs: boolean | CallScope['ask'] = false,
    /** A path in `args` is one the person gave the window, read where it is; or they are a rule the person saved. */
    pathTheirs: boolean | 'rule' = false,
  ) => {
    const by = pathTheirs === 'rule' ? saved : pathTheirs ? person : server;
    const tool = must(by.ops()[op], `the op ${op}`);
    try {
      // a call no pane answers says nothing to the window as it goes, and one that answered says no more: what it
      // began and goes on, as the iOS runner's start, would put its lines over the answer
      let answered = false;
      const progress = name
        ? (line: string) => {
            if (!answered) tell(name, { line: spokenDone(byName(line)) });
          }
        : undefined;
      const { data, blocks } = await inCall(
        { client: WINDOW, ...(progress && { progress }), ...scopeOf(theirs) },
        async () => {
          // in the call, so that what the session's opening waits for, as the iOS runner built first, is said to the pane
          if (app !== undefined)
            (await by.context().session()).select(app ? checkApp(ctx.policy, app) : undefined);
          return tool.handler(argumentsFor(tool, args));
        },
      ).finally(() => {
        answered = true;
      });
      // an op that says what it did in its answer alone, as compare_performance's verdict, says it by its first line
      const done =
        typeof data.done === 'string'
          ? data.done
          : blocks.find((b) => b.type === 'text')?.text.split('\n')[0];
      const answer: Answer = { ok: true, text: spokenDone(done) ?? op };
      return { answer, data };
    } catch (e) {
      const { message } = e as Error;
      // what to do is the person's here: said in their words, or not at all
      const hint = e instanceof ToolError && e.hint ? PERSON_HINTS.get(e.hint) : undefined;
      const answer: Answer = { ok: false, text: message, ...(hint && { hint }) };
      // which refusal it was, for the pane that acts on one: it is not told to the window
      return { answer, data: undefined, code: e instanceof ToolError ? e.code : undefined };
    }
  };

  /** The app in front, where it is a person's own: what a pane starts from; and their apps, which its field offers. */
  const ownFront = async () => {
    const front = await frontApp(device).catch(() => undefined);
    return { ...(front?.mine && { app: front.app }), apps: front?.apps ?? [] };
  };

  const openLink = async (url: string, app: string, restart: boolean) => {
    // a person's own link, typed or chosen in the pane: a call it places is theirs, as a touch in the window is
    const args = { url, ...(restart && { restart }) };
    const { answer } = await call('openLink', 'open_link', args, app, true);
    if (answer.ok)
      recentLinks.write(serial, [url, ...recent().filter((u) => u !== url)].slice(0, RECENT));
    tell('openLink', { ...cautioned(answer), recent: recent() });
  };

  /**
   * What this device takes, by the op with no type, for the app the pane names, else the one in front where it is a
   * person's own, as an app's build may take another route; that app in front, which the pane starts from; and the
   * person's own apps, which it offers first. `asked` is the app the pane named: it keeps only the answer for its own.
   */
  const pushes = async (named: string) => {
    const front = await frontApp(device).catch(() => undefined);
    const own = front?.mine ? front.app : undefined;
    const app = named || own;
    const { answer, data } = await call('push', 'send_push', app ? { app } : {});
    // why a type cannot go, in a person's words where the pane has them: the op's are an agent's. A type this platform
    // never has, as VoIP on Android, is no choice at all
    const types = (data?.types as { why?: string }[] | undefined)
      ?.filter((t) => !t.why || !noneOfIt(t.why))
      .map((t) => (t.why ? { ...t, why: personal(t.why) } : t));
    tell('push', {
      ...(types ? { types } : answer),
      // a type is named by the platform's own word: Android has no Live Activity
      platform: device.platform,
      ...(own && { app: own }),
      apps: front?.apps ?? [],
      asked: named,
    });
  };

  /** What the pane filled in, as the op takes it: the op refuses what does not fit. */
  const push = async (args: unknown) => {
    const given = args && typeof args === 'object' ? (args as Record<string, unknown>) : {};
    const { answer } = await call('push', 'send_push', given);
    tell('push', cautioned(answer));
  };

  const sends = {
    links: async (m: ViewerControl<'links'>) => {
      const front = await ownFront();
      // the app the pane names, else the one in front: what it opens, as `open_link` lists it
      const app = field(m.app) || front.app;
      const listed = app ? await call('openLink', 'open_link', { links: app }) : undefined;
      tell('openLink', {
        recent: recent(),
        ...front,
        ...(listed && { suggested: listed.data?.links ?? [] }),
        // a device that cannot tell an app's links says why, where they would stand
        ...(listed && !listed.answer.ok && { linksWhy: listed.answer.text }),
      });
    },
    openLink: (m: ViewerControl<'openLink'>) =>
      openLink(field(m.url), field(m.app), m.restart === true),
    pushes: (m: ViewerControl<'pushes'>) => pushes(field(m.app)),
    push: (m: ViewerControl<'push'>) => push(m.args),
    pushToken: (m: ViewerControl<'pushToken'>) =>
      Promise.resolve().then(() => tell('push', { ok: true, text: keepToken(ctx, device, m) })),
    // what a change asks of the person first, as the whole device's language, is asked in the window's own question
    ...conditionSends(
      device,
      () => context().session(),
      (pane, op, args, app) => call(pane, op, args, app, askInApp(ctx)),
      tell,
    ),
    ...certificateSends(device, call, tell),
    ...installSends(ctx, device, call, tell),
  };
  return {
    /** One op's call by a pane, on the session these sends open: a second would be a second session on the device. */
    call,

    /** `set_device restore` for another pane, as Restore All makes it, the Device pane's rows read again after. */
    restore: () => sends.deviceRestore(),

    /**
     * A call a goal's step makes from its button: what it said, or why it would not. A click on the button is no yes to
     * what its op may lose, as a flow's `fresh clear`: that is asked of the person in this window's own question.
     */
    stepCall: async (op: string, args: Record<string, unknown>, app?: string) => {
      const { asked, refused } = refusals(askInApp(ctx));
      const { answer } = await call('', op, args, app, asked);
      // a run refused what it would lose is no outcome of the step's: it stops there, and the person is told why
      return refused() ? { ok: false, text: NOT_ALLOWED, no: true as const } : answer;
    },

    /** What is a send of what the window says; false: it is another's. */
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'control') return false;
      const { name } = m;
      // each takes the control of its own name, which is the one it is found by
      const send = (sends as Record<string, (m: ViewerSaid<'control'>) => Promise<unknown>>)[name];
      if (!send) return false;
      void (ACTS.has(name) ? inOrder(() => send(m).then(() => undefined)) : send(m)).catch(
        (e: unknown) =>
          tell(answering(name), { ok: false, text: e instanceof Error ? e.message : String(e) }),
      );
      return true;
    },

    /**
     * The window closed: what it changed on the device goes back first, as a session's end puts it back. One that only
     * showed its picture opened no session, and its end leaves a phone with nothing of this tool all the same.
     */
    end: async () => {
      // one after the other: two ends at once would each put back what the device holds
      const ended = [await person.end(), await server.end()];
      if (ended.some(Boolean)) return ended.flatMap((e) => e ?? []);
      if (device.leaves) await device.leave?.().catch(() => undefined);
      return [];
    },
  };
}
