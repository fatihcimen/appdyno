import type { Check, DeviceProvider, ListedPhone, PhoneLook, PhoneSteps } from '@appdyno/core';

export type Guide = Partial<PhoneSteps> & {
  steps: PhoneSteps['steps'];
  /** Nothing but a person's word is left. */
  ready: boolean;
  serial?: string;
  name?: string;
  /** With no phone there, what each kind of one will ask: a person sees it all before the cable is in. */
  plans?: Pick<PhoneSteps, 'hand' | 'steps'>[];
};

/** A serial as the bus and a driver both write it: a UDID has a dash in one alone. */
const bare = (serial: string) => serial.replace(/\W/g, '').toLowerCase();

/** The phones on the cable that no driver hears of; one that shows no serial is taken for a phone that is listed. */
const unheard = (usb: PhoneLook['usb'], phones: ListedPhone[]) =>
  usb.filter(({ serial }) =>
    serial ? !phones.some((p) => bare(p.serial) === bare(serial)) : !phones.length,
  );

/** The phone's one current step, from what the Mac can read of it. Pure, for each state a phone can stand in. */
export function guideFor(
  providers: DeviceProvider[],
  o: { usb: PhoneLook['usb']; phones: ListedPhone[]; has: PhoneLook['has'] },
): Guide {
  // a phone this server may not drive is no one's to guide
  const phones = o.phones.filter((p) => p.allowed !== false);
  const waits = phones.find((p) => p.need || !p.ready);
  // an Android phone whose USB debugging is off is on the cable and in no list: a phone that is ready beside it needs
  // no guide, and took the page from it
  const silent = waits ? [] : unheard(o.usb, o.phones);
  const phone = waits ?? (silent.length ? undefined : phones[0]);
  const usb = silent.length ? silent : o.usb;
  const owner = phone && providers.findLast((p) => p.handles(phone.serial));
  for (const provider of owner ? [owner] : providers) {
    const made = provider.guide?.({ ...o, usb, ...(phone && { phone }) });
    if (!made) continue;
    const name = phone?.model ?? usb[0]?.name;
    return {
      ...made,
      ready: !made.need && made.steps.every((s) => s.done || !s.sees),
      ...(phone && { serial: phone.serial }),
      ...(name && { name }),
    };
  }
  const plans = providers
    .flatMap((p) => p.guide?.({ usb: [], has: o.has, ahead: true }) ?? [])
    .map(({ hand, steps }) => ({ hand, steps }))
    // the phone of this Mac's own maker first
    .toReversed();
  return { steps: [], ready: false, ...(plans.length > 0 && { plans }) };
}

/** Phones in a person's hand: a simulator or an emulator needs none of this, and one away on Wi-Fi is the list's. */
const isPhone = (d: { serial: string; state: string }) =>
  !['booted', 'network'].includes(d.state) && !d.serial.startsWith('emulator-');

/** Each phone a driver hears of, with what stands in its way. */
export async function listedPhones(
  providers: DeviceProvider[],
  switches: (serial: string) => Promise<ListedPhone['switches']>,
  allowed: (serial: string) => boolean = () => true,
): Promise<ListedPhone[]> {
  const listed = (await Promise.all(providers.map((p) => p.list().catch(() => [])))).flat();
  const twins = new Set(listed.flatMap((d) => d.sameAs ?? []));
  return Promise.all(
    listed
      .filter(isPhone)
      // the phone is its row on a cable, and what is on the network says so of it
      .filter((d) => !(d.sameAs && listed.some((other) => other.serial === d.sameAs)))
      .map(async (d) => {
        // what the allow list leaves out is asked nothing, as list_devices asks it nothing
        if (!allowed(d.serial)) return { ...d, allowed: false as const };
        const provider = providers.findLast((p) => p.handles(d.serial));
        const need = await provider?.need?.(d).catch(() => undefined);
        const own =
          d.state === 'device' ? await switches(d.serial).catch(() => undefined) : undefined;
        return {
          ...d,
          ...(need && { need }),
          ...(own && { switches: own }),
          ...(twins.has(d.serial) && { onWifi: true }),
        };
      }),
  );
}

/** What a phone's runner asks of this Mac, as `doctor` says it: only for one who wants a runner. */
export const runnerChecks = (checks: Check[]) =>
  checks.filter((c) => /^(xcode$|ios runner \(iPhone\)|iPhone )/.test(c.name));
