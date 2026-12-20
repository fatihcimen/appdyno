import {
  APP_SETTINGS,
  heldElsewhere,
  LANGUAGE_AT_START,
  SETTINGS,
  type Device,
  type DeviceEvent,
  type SettingName,
  type ViewerControl,
} from '@appdyno/core';
import {
  conditions,
  presetPairs,
  readCondition,
  savedPresets,
  withRouteKept,
  wordOf,
  type Session,
} from '@appdyno/ops';
import { certificateNow } from './window-certificate.js';

/** What a phone's way to this Mac may go through: its Wi-Fi, adb over Wi-Fi, a proxy between. */
const CUTS: readonly string[] = ['wifi', 'airplane', 'mobile_data', 'proxy'];
export const CUTS_WHY =
  'On a phone, this could cut its connection to this Mac. Change it on the phone.';
const EVENTS: readonly DeviceEvent[] = ['biometric', 'call', 'sms'];
const SWITCHES: readonly string[] = [
  'dark_mode',
  'reduce_motion',
  'increase_contrast',
  'bold_text',
  'reduce_transparency',
  'animations',
  'voiceover',
  'airplane',
  'wifi',
  'mobile_data',
  'status_bar',
  'show_borders',
  'standby',
  'doze',
  'battery_saver',
];
/** Why a row read in an iPhone's Settings app stands unread: that read drives the app, as a person's hands would. */
export const IN_SETTINGS_WHY =
  'On an iPhone, appdyno reads this in its Settings app, which it opens only when an agent asks.';
/** What the pane sets is the whole device's: an app's own conditions are an agent's, which names the app. */
const ROWS = SETTINGS.filter((n) => !APP_SETTINGS.includes(n));
/**
 * How many conditions are read at once: a simulator's read is a process or two each, and all of them at once kept every
 * core of a Mac busy, the hub's window among what waited.
 */
const READS_AT_ONCE = 4;

/**
 * A switch as it stands, where it reads as one: `default (now on)` is on, and Android's animations read as three scales,
 * reduce motion being all three still. None where it reads otherwise.
 */
export function switchOf(name: string, value: string) {
  // `off (now IDLE)` is off, with its state of the moment after it
  const head = /^(on|off) \(/.exec(value)?.[1];
  const now = head ?? /\(now (\w+)\)$/.exec(value)?.[1] ?? value;
  if (now === 'on' || now === 'off') return now === 'on';
  const scales = now.split(',');
  if (scales.length !== 3) return undefined;
  // a scale never set is `null`, the system's own 1
  const still = scales.every((x) => Number(x) === 0);
  return name === 'reduce_motion' ? still : !still;
}

/**
 * Why a device cannot change a condition, in a person's words: a driver says it to whoever calls its tool, and here that
 * is a person at a window. What none of these takes is said in the op's own words; an MCP answer is never changed.
 */
export const PERSON_REASONS: readonly (readonly [RegExp, string])[] = [
  [/^iOS has no animations setting/, 'iOS has no animation speed setting. Use Reduce Motion.'],
  [
    /^a simulator uses the Mac's network/,
    "A simulator uses the Mac's network. Slow one app's requests in the Network tab, or the whole Mac with Network Link Conditioner.",
  ],
  [/^a simulator has no battery/, 'A simulator has no battery to set.'],
  [/^a simulator has no sensors/, 'A simulator has no sensors to set.'],
  [/^a phone's sensors are its own/, 'Only an emulator takes sensor values from here.'],
  [/^a phone's charger, state and health/, 'A phone takes only a battery level from here.'],
  [/^a simulator has no radios/, "A simulator has no radios. It uses the Mac's network."],
  [/^simctl has no fold pose/, 'A simulator does not fold.'],
  [
    /^a simulator has no thermal state/,
    'A simulator has no thermal state. Only an iPhone has one.',
  ],
  [
    /^a simulator follows the Mac's proxy/,
    "A simulator uses the Mac's proxy. Change it on the Mac.",
  ],
  [/^a simulator has no telephony: it cannot take a call/, 'A simulator cannot take calls.'],
  [
    /^a simulator has no telephony: it cannot take an SMS/,
    'A simulator cannot take text messages.',
  ],
  [/^Android has no reduce_transparency switch/, 'Android has no Reduce Transparency setting.'],
  [/^Android has no \w+ switch: it is iOS's/, 'Only iOS has this.'],
  [/^\w+ is Android's: iOS has none/, 'Only Android has this.'],
  [/^\w+ is an iPhone's/, 'Only an iPhone has this.'],
  [/^a simulator has no (Web Inspector|Auto-Lock|AssistiveTouch)/, 'Only an iPhone has this.'],
  [/^this device has no TalkBack installed/, 'TalkBack is not installed on this device.'],
  [
    /^this tool sets no thermal state on Android/,
    'Android has no thermal state to set. Only an iPhone has one.',
  ],
  [/^this device (does not fold|has no fold states)/, 'This device does not fold.'],
  [/^this phone has Android below 13/, 'A phone needs Android 13 or later to slow its network.'],
  [/^bold text is Android 12's and later/, 'A device needs Android 12 or later for Bold Text.'],
  [/^a phone has no calls/, 'Only an emulator takes a call from here.'],
  [/^a phone has no SMS/, 'Only an emulator takes a text message from here.'],
  [
    /^an Android phone takes a fingerprint only from a person/,
    'Only an emulator takes a fingerprint from here. On a phone, use your own finger.',
  ],
  // none of it on an iPhone, or Bold Text, which an iPhone has and devicectl does not set
  [
    /^(an iPhone or iPad has no \w+ switch|no switch on this device: devicectl)/,
    "This can't be changed on an iPhone or iPad from here.",
  ],
  [
    /^an iPhone draws its own status bar/,
    "An iPhone draws its own status bar. Only a simulator's is drawn clean.",
  ],
  [/^an iPhone folds only/, 'An iPhone does not fold.'],
  [/^an iPhone's language is set on the phone/, "Set an iPhone's language on the phone itself."],
  [
    /^an iPhone takes biometrics only from a person/,
    'An iPhone takes Face ID or Touch ID only from a person.',
  ],
  [/^an iPhone takes calls only/, 'An iPhone takes calls only from its carrier.'],
  [/^an iPhone takes messages only/, 'An iPhone takes text messages only from its carrier.'],
  [/^this build has no phone stream/, "This build can't set an iPhone's network or thermal state."],
  [/^this iPhone offers no \w+ condition/, 'This iPhone does not offer this condition.'],
  [
    /^a real iPhone takes a push only from Apple's servers/,
    "An iPhone takes a push only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal. Until then, open the app's link in Links, or send the push to a simulator.",
  ],
  [
    /^nothing taps a push on an iPhone but a person/,
    'Only a person taps a push on an iPhone: send an alert, then tap it on the phone.',
  ],
  // why a push cannot go to a simulator's app or an emulator's, for the Push pane: the app is named above it
  [
    /^simctl (takes no push with nothing to see|push runs no Notification Service Extension|push makes a notification, which no|takes no VoIP push)/,
    "A simulator takes this only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal.",
  ],
  [/^simctl taps nothing/, 'A simulator taps no push itself: send an alert, then tap its banner.'],
  [
    /^[\w.]+ has no Firebase Messaging, which takes FCM's own message/,
    'This app has no Firebase Messaging, and an Android push reaches an app only through it.',
  ],
  // a window's question stands 2 minutes, and denied, closed or unanswered it is no yes
  [
    / was not allowed: its question got no yes, and nothing was done$/,
    'Nothing was changed: the question was denied, or not answered within 2 minutes.',
  ],
  [/^[\w.]+ is not installed on this device$/, 'This app is not installed on this device.'],
  [
    /^[\w.]+ is not a debuggable build and adbd does not run as root here/,
    'This build of the app is not debuggable, so no push can be handed to it here. Install a debug build, or set FCM up with appdyno push setup fcm in Terminal.',
  ],
];

/** What a person does to see a simulator's new language in an app already open. */
export const STARTS_AGAIN =
  'An app already open shows it once it starts again: quit it, then launch it, in the Apps pane.';

/** What a person does next once a change moved, where the device said an app takes it only as it starts. */
const thenOf = (said: string) => (said.includes(LANGUAGE_AT_START) ? { then: STARTS_AGAIN } : {});

/** A reason as a person reads it, where it is one of those; else as the op said it. */
export const personal = (why: string) =>
  PERSON_REASONS.find(([said]) => said.test(why))?.[1] ?? why;

/**
 * Reasons that say a device has none of a condition at all, its platform's or its kind's: the pane shows no row for it,
 * where a row it could have and cannot change from here stands with why.
 */
const NONE_OF_IT: readonly RegExp[] = [
  /^Android has no \w+ switch/,
  /^iOS has no animations setting/,
  /^\w+ is Android's: iOS has none/,
  /^\w+ is an iPhone's/,
  /^this tool sets no thermal state on Android/,
  /^a simulator has no (battery|sensors|radios|thermal state|telephony|Web Inspector|Auto-Lock|AssistiveTouch)/,
  /^simctl has no fold pose/,
  /^this device (does not fold|has no fold states)/,
  /^an iPhone folds only/,
  /^an iPhone or iPad has no \w+ switch/,
  /^an iPhone draws its own status bar/,
  /^(PushKit|WidgetKit)'s, an iOS push/,
];

/** Whether a reason says the device has none of the condition, so that its row is not shown. */
export const noneOfIt = (why: string) => NONE_OF_IT.some((said) => said.test(why));

/** What an op answered, and its data where it gave any. */
type Called = { answer: { ok: boolean; text: string; hint?: string }; data: unknown };
/** What a device read, by condition. */
type Reads = Partial<Record<string, string>>;

/** What a change of a condition reads again beside its own row: airplane mode takes Wi-Fi with it, and gives it back. */
const READ_WITH: Partial<Record<string, SettingName[]>> = { airplane: ['wifi'] };

/** What an op's answer read back, by condition: the rows it changed, which need no read of their own. */
const readBack = (data: unknown): Reads => (data as { reads?: Reads } | undefined)?.reads ?? {};

/** The events a device's pane offers, each with why it cannot send one where it cannot. */
const events = (device: Device) =>
  EVENTS.map((name) => {
    const why = device.events.cannot?.(name);
    return {
      name,
      ...(why && { why: personal(why) }),
      ...(why && noneOfIt(why) && { absent: true }),
    };
  });

const given = (m: ViewerControl<'deviceSet' | 'deviceLocation'>) => m.args;
/** A pane's place, or its clearing, as `set_device` takes a location. */
const placed = ({ lat, lon, clear }: Record<string, unknown>) => ({
  name: 'location',
  value: clear ? 'none' : `${String(lat)},${String(lon)}`,
});

/** The presets saved, each by its name and line, for the pane to offer. */
const presets = () => Object.entries(savedPresets()).map(([name, line]) => ({ name, line }));
/** A preset's conditions, by its line or the name of one saved. */
const presetNames = (value: unknown) => {
  const line = typeof value === 'string' ? (savedPresets()[value] ?? value) : '';
  return presetPairs(line).map(([name]) => name);
};
/** Those that could cut a phone's way to this Mac. */
const cutsIn = (value: unknown) => presetNames(value).filter((name) => CUTS.includes(name));

/**
 * The Device pane: each condition as the device reads it, or why it cannot be, and a change by `set_device`, the op
 * an agent calls, so that the one record of what to put back holds what a person changed here too.
 */
export function conditionSends(
  device: Device,
  session: () => Promise<Session>,
  call: (name: string, op: string, args: Record<string, unknown>, app?: string) => Promise<Called>,
  tell: (name: string, m: Record<string, unknown>) => void,
) {
  const phone = !device.virtual;
  /** What a restore here would put back: what this process, a command line or a process now gone changed. */
  const changed = (name: string) => {
    const held = conditions.read(device.serial)?.[name];
    return held && !heldElsewhere(held.owner) ? held : undefined;
  };
  /** What a changed row goes back to, a switch as on or off. */
  const changedRow = (name: string) => {
    const was = changed(name)?.was;
    if (was === undefined) return {};
    const on = SWITCHES.includes(name) ? switchOf(name, was) : undefined;
    return { changed: true, was: on === undefined ? was : on ? 'on' : 'off' };
  };

  /**
   * What the device reads of a condition. A simulator's and an emulator's are read by simctl, devicectl and adb, which
   * need no session: its opening starts the device's helper or agent, 1 to 9 s on a busy Mac, and the iOS runner, built
   * first, where a simulator's helper does not answer. A phone's go by the session, which opens its lock with a saved
   * passcode.
   */
  const readNow = async (name: SettingName) =>
    phone ? readCondition(await session(), name) : wordOf(name, await device.settings.get(name));

  /**
   * Each condition's changes asked here, counted as they start and as they end: a read begun before one ends, or while
   * one goes on, may have read what was before it and is stale, and the change's own answer says what the device reads.
   * A list read again as the pane showed set a switch back as it was.
   */
  const changes = new Map<string, number>();
  const changing = (names: readonly string[]) => {
    for (const name of names) changes.set(name, (changes.get(name) ?? 0) + 1);
  };

  /** A condition's row: as `read` says it where an op just read it back, else as the device reads it now. */
  const row = async (name: SettingName, read?: string) => {
    const also = {
      ...changedRow(name),
      ...(phone && CUTS.includes(name) && { why: CUTS_WHY }),
    };
    const settings = device.settings;
    const settingsApp = settings.inSettingsApp?.(name) === true;
    if (read === undefined && settingsApp) return { name, why: IN_SETTINGS_WHY, ...also };
    try {
      const value = read ?? (await readNow(name));
      const on = SWITCHES.includes(name) ? switchOf(name, value) : undefined;
      // read, and yet not set from here: a simulator follows the Mac's proxy
      const why = await settings.cannotSet?.(name);
      // a foldable's own poses, which no other device shares
      const choices = settingsApp ? undefined : await settings.choices?.(name);
      return {
        name,
        value,
        ...(choices && { choices }),
        ...(on !== undefined && { on }),
        ...(why && { why: personal(why) }),
        ...(why && noneOfIt(why) && { absent: true }),
        ...also,
      };
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      return { name, why: personal(why), ...(noneOfIt(why) && { absent: true }), ...also };
    }
  };
  type Row = Awaited<ReturnType<typeof row>>;

  /**
   * Every condition, a few at a time, each given to `each` as it is read where one is given; a read a change overtook is
   * left out. Then the events and a location, which have nothing to read.
   */
  const rows = async (
    names: readonly SettingName[] = ROWS,
    reads: Reads = {},
    each?: (r: Row) => void,
  ) => {
    const todo = [...names.entries()];
    const read: Row[] = [];
    const reader = async () => {
      for (let next = todo.shift(); next; next = todo.shift()) {
        const [at, name] = next;
        const begun = changes.get(name);
        const r = await row(name, reads[name]);
        if (changes.get(name) !== begun) continue;
        read[at] = r;
        each?.(r);
      }
    };
    await Promise.all(Array.from({ length: READS_AT_ONCE }, reader));
    return read.filter(Boolean);
  };
  /** A location has nothing to read: only whether one fixed here is written down to go back. */
  const location = () => ({ name: 'location', ...(changed('location') && { changed: true }) });

  return {
    deviceList: async () => {
      // what the pane's choices and rows follow, said before any row is read: a phone's rows it has none of fold under its
      // own word, a simulator's and an emulator's under theirs
      tell('device', { platform: device.platform, ...(phone && { phone: true }) });
      // the session a change needs opens beside the read, which waits for none of it; what fails is said by the change
      session().catch(() => undefined);
      // each row as it is read, those read in one pass of the loop together: the slowest held every row
      let pass: Row[] = [];
      const told = (r: Row) => {
        if (pass.push(r) > 1) return;
        setImmediate(() => {
          tell('device', { conditions: pass });
          pass = [];
        });
      };
      await rows(ROWS, {}, told);
      await new Promise((r) => setImmediate(r));
      tell('device', {
        platform: device.platform,
        conditions: [...events(device), location()],
        certificate: certificateNow(device.serial),
        presets: presets(),
        read: true,
      });
    },

    /** One condition or event, by the op's own arguments; a condition comes back as the device then reads it. */
    deviceSet: async (m: ViewerControl<'deviceSet'>) => {
      const args = given(m);
      const name = String(args.name);
      if (phone && (CUTS.includes(name) || (name === 'preset' && cutsIn(args.value).length > 0))) {
        tell('device', { ok: false, text: CUTS_WHY });
        return;
      }
      if (name === 'preset') {
        // each condition the preset set comes back as the op read it, and the presets as now saved
        const names = presetNames(args.value);
        changing(names);
        const { answer, data } = await call('device', 'set_device', args, '').finally(() =>
          changing(names),
        );
        const reads = readBack(data);
        tell('device', {
          ...answer,
          text: personal(answer.text),
          // a refusal read back nothing: its rows are read again, as a read it overtook was left out
          conditions: await rows(
            ROWS.filter((n) => n in reads || (!answer.ok && names.includes(n))),
            reads,
          ),
          presets: presets(),
        });
        return;
      }
      // the whole device's: the app another pane named is no app of this one
      changing([name]);
      const { answer, data } = await call('device', 'set_device', args, '').finally(() =>
        changing([name]),
      );
      const setting = SETTINGS.find((n) => n === name);
      // what reads as it did is no change, and the answer says so
      const moved = answer.ok && !!(data as { changed?: unknown } | undefined)?.changed;
      tell('device', {
        ...answer,
        // a refusal the pane has words for is said in them
        text: personal(answer.text),
        ...(moved && thenOf(answer.text)),
        ...(setting && {
          moved,
          conditions: await rows([setting, ...(READ_WITH[setting] ?? [])], readBack(data)),
        }),
      });
    },

    /** A place, its clearing, or a route a person picked, which is read from a copy for the time of the op. */
    deviceLocation: async (m: ViewerControl<'deviceLocation'>) => {
      const args = given(m);
      const set = (value: string) => call('device', 'set_device', { name: 'location', value });
      const { answer } = await (typeof args.route === 'string'
        ? withRouteKept(args.route, set)
        : call('device', 'set_device', placed(args)));
      tell('device', { ...answer, conditions: [location()] });
    },

    /**
     * Restore All: what `set_device restore` puts back, a location among them, and what it leaves to a process still
     * running. Another pane's put back is this too, so that the Device pane's rows read again: its answer is returned.
     */
    deviceRestore: async () => {
      const held = Object.keys(conditions.read(device.serial) ?? {});
      changing(held);
      const { answer, data } = await call('device', 'set_device', { name: 'restore' }, '').finally(
        () => changing(held),
      );
      // what went back is as the restore read it back, and nothing else moved: a refusal reads every row again
      const reads = readBack(data);
      const back = answer.ok ? ROWS.filter((n) => n in reads) : ROWS;
      tell('device', {
        ...answer,
        // what it answers, for a pane that did not ask: another pane's put back is this too
        restore: true,
        conditions: [...(await rows(back, reads)), location()],
        certificate: certificateNow(device.serial),
      });
      return answer;
    },
  };
}
