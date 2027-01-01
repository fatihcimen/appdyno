import { hostCan, kindOf, type ListedDevice } from '@appdyno/core';

/** A device as a driver lists it, and whose it is. */
export type Found = ListedDevice & { platform: 'ios' | 'android' };

/** `A`, `A and B`, `A, B and C`. */
export const listed = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;

/** The device the first prompts are for: one that runs on this computer before a phone, as it holds nothing of a person's. */
function firstOf(found: Found[]) {
  const ready = found.filter((d) => d.ready);
  const device = ready.find((d) => kindOf(d) !== 'phone') ?? ready[0];
  if (!device) return undefined;
  const { platform, name, serial } = device;
  const kind = kindOf(device);
  const { now, plain } = {
    simulator: { now: `${name ?? 'A simulator'} is running`, plain: name ?? 'the simulator' },
    emulator: { now: 'An Android emulator is running', plain: 'the emulator' },
    phone:
      platform === 'ios'
        ? { now: 'An iPhone is connected', plain: 'the iPhone' }
        : { now: 'An Android phone is connected', plain: 'the phone' },
  }[kind];
  // two of a kind are told apart, as an agent would ask which is meant
  const alone = ready.filter((d) => kindOf(d) === kind && d.platform === platform).length === 1;
  return {
    now,
    on: alone ? plain : (name ?? serial),
    iphone: kind === 'phone' && platform === 'ios',
  };
}

const START = "an emulator in Android Studio's Device Manager";

/**
 * Step two: what to ask first, to paste one by one, of the device running now, or how to start one. The three are those
 * the Mac app opens its AI Clients page with, in its words: a person who has both reads the same.
 */
function firstPrompts(found: Found[], app: boolean) {
  const device = firstOf(found);
  const ios = hostCan('iOS');
  const { now, on } = device ?? {
    now: `No device is running. Start one: ${ios ? `\`open -a Simulator\`, or ${START}` : START}`,
    on: 'my device',
  };
  return [
    `2. ${now}. ${device ? 'Ask' : 'Then ask'}:`,
    `   On ${on}, open my app, go through its main screens and tell me what breaks.`,
    `   On ${on}, sign in and watch the requests of my app. If one fails, tell me what the server said.`,
    '   Record what you just did as a test, and run it once.',
    // an iPhone takes only an app its owner's own team signed, and the Mac app has the sample beside these
    ...(app || device?.iphone
      ? []
      : [
          '   No app at hand? npx -y appdyno demo installs a small shop with a bug left in, and says what to ask.',
        ]),
  ];
}

/** The clients an install wrote for, by name: those whose entry it wrote, and those with only their setting changed. */
export type Wrote = { entries: Set<string>; settings: Set<string> };

/**
 * The last lines of an install that wrote something: which clients to reopen, and after one that added the entry, what
 * to ask first and where to watch it. `app`: the Mac app's own copy, whose person has its window.
 */
export async function lastLines(
  { entries, settings }: Wrote,
  o: {
    did: 'added' | 'removed' | 'changed';
    app: boolean;
    devices?: (() => Promise<Found[]>) | undefined;
  },
): Promise<string[]> {
  const changed = [...settings].filter((name) => !entries.has(name));
  const reopen = `Quit and reopen ${new Set([...entries, ...changed]).size === 1 ? 'it' : 'them'}.`;
  const head = { added: 'Added to', removed: 'Removed from', changed: 'Changed for' }[o.did];
  const what = [
    ...(entries.size > 0 ? [`${head} ${listed([...entries])}.`] : []),
    ...(changed.length > 0
      ? [`${o.did === 'removed' ? head : 'Changed for'} ${listed(changed)}.`]
      : []),
  ].join(' ');
  if (o.did !== 'added') return [`${what} ${reopen}`];
  const found = (await o.devices?.().catch(() => undefined)) ?? [];
  return [
    what,
    `1. ${reopen}`,
    ...firstPrompts(found, o.app),
    ...(o.app
      ? ['See it happen in the Appdyno app.']
      : hostCan('hub')
        ? ['See it happen: npx -y appdyno hub']
        : []),
  ];
}
