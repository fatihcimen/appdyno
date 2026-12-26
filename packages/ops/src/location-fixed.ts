import { heldElsewhere, type SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { conditions, keep, LOCATION } from './conditions-kept.js';
import { getting } from './past-lock.js';
import { routeNow, stopRoute } from './route.js';
import type { Session } from './session.js';
import { asSet, forget, putBack, writeDown } from './conditions-change.js';

const REAL_PLACE = 'the real one';

/**
 * What a fixed place turns on for itself, Android's, which stays through a reboot: the shell's right to mock a location
 * and the location switch. Written down before the place, so that the place goes back before them: its test providers
 * are taken away by that right.
 */
const FOR_A_PLACE: SettingName[] = ['mock_location', 'location_switch'];

/** A place as an answer says it. */
export const placeOf = (lat: number, lon: number) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

/** Each of FOR_A_PLACE written down where the device has it, and what this call wrote: its name and what it read. */
async function writeDownForPlace(s: Session) {
  const wrote: { name: SettingName; was: string }[] = [];
  for (const name of FOR_A_PLACE) {
    const held = await writeDown(s, s.device.settings, name).catch((e: unknown) => {
      if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return undefined;
      throw e;
    });
    if (held?.first) wrote.push({ name, was: held.now });
  }
  return wrote;
}

/** A place fixed, as `here` says it: a route's first point, or the place itself. Any route that plays stops first. */
export function fixLocation(s: Session, lat: number, lon: number, here = placeOf(lat, lon)) {
  return s.conditions.run(async () => {
    stopRoute(s);
    const wrote = await writeDownForPlace(s);
    await keep(s, (now = {}) =>
      now[LOCATION] ? now : { ...now, [LOCATION]: { was: REAL_PLACE, owner: s.owner } },
    );
    try {
      await s.device.setLocation(lat, lon);
    } finally {
      // what the place did not change is not left written down; what it did, with what it reads now
      for (const { name, was } of wrote) {
        const now = await getting(s, name).catch(() => undefined);
        if (now === undefined || asSet(now) === asSet(was)) await forget(s, name);
        else
          await keep(s, (all) => {
            const held = all?.[name];
            return held ? { ...all, [name]: { ...held, set: now } } : all;
          });
      }
    }
    await keep(s, (now = {}) => {
      const held = now[LOCATION];
      return held ? { ...now, [LOCATION]: { ...held, now: here } } : now;
    });
  });
}

/** A read of the location: the place this tool fixed, as a device does not tell its location back, or that it fixed none. */
export function locationNow(s: Session) {
  const held = conditions.read(s.device.serial)?.[LOCATION];
  if (!held)
    return 'location: the real one: none is fixed here, and a device does not tell where it is';
  const route = routeNow(s);
  return `location: ${held.now ?? 'fixed, at a place not kept'}${route ? `, ${route}` : ''}; none puts back the real one`;
}

/** The real place again, and what the fixed one turned on put back after it, where no other live process holds it. */
export function endLocation(s: Session) {
  return s.conditions.run(async () => {
    stopRoute(s);
    await s.device.clearLocation();
    await forget(s, LOCATION);
    for (const name of [...FOR_A_PLACE].reverse()) {
      const c = conditions.read(s.device.serial)?.[name];
      if (c && !heldElsewhere(c.owner)) await putBack(s, name, c);
    }
  });
}
