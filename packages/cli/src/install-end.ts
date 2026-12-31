import { hostCan, kindOf, type ListedDevice } from '@appdyno/core';

/** A device as a driver lists it, and whose it is. */
export type Found = ListedDevice & { platform: 'ios' | 'android' };

/** `Cursor`, `Cursor and Zed`, `Cursor, Zed and Cline CLI`. */
const listed = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;

/** The device a first prompt is for: one that runs on this computer before a phone, as it holds nothing of a person's. */
function firstOf(found: Found[]) {
  const ready = found.filter((d) => d.ready);
  const device = ready.find((d) => kindOf(d) !== 'phone') ?? ready[0];
  if (!device) return undefined;
  const { platform } = device;
  const kind = kindOf(device);
  const { now, plain } = {
    simulator: { now: `${device.name ?? 'A simulator'} is running`, plain: 'the simulator' },
    emulator: { now: 'An Android emulator is running', plain: 'the emulator' },
    phone:
      platform === 'ios'
        ? { now: 'An iPhone is connected', plain: 'the iPhone' }
        : { now: 'An Android phone is connected', plain: 'the phone' },
  }[kind];
  // two of a kind are told apart by name, as an agent would ask which is meant
  const alone = ready.filter((d) => kindOf(d) === kind && d.platform === platform).length === 1;
  return {
    now,
    on: alone ? plain : (device.name ?? device.serial),
    system: platform === 'ios' ? 'iOS' : 'Android',
  };
}

const START = "an emulator in Android Studio's Device Manager";

/** Step two: a prompt to paste that fits the device running now, or how to start one. */
function firstPrompt(found: Found[]) {
  const device = firstOf(found);
  const ios = hostCan('iOS');
  const { now, on, system } = device ?? {
    now: `No device is running. Start one: ${ios ? `\`open -a Simulator\`, or ${START}` : START}`,
    on: 'the device',
    system: ios ? 'iOS or Android' : 'Android',
  };
  return [
    `2. ${now}. ${device ? 'Ask' : 'Then ask'}:`,
    `   Open Settings on ${on} and tell me its ${system} version.`,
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
    ...firstPrompt(found),
    ...(o.app
      ? ['See it happen in the Appdyno app.']
      : hostCan('hub')
        ? ['See it happen: npx -y appdyno hub']
        : []),
  ];
}
