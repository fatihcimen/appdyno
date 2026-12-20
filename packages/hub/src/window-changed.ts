import { heldElsewhere } from '@appdyno/core';
import { conditions } from '@appdyno/ops';

/** The conditions a pane shows as switches. */
export const SWITCHES: readonly string[] = [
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

/** What a restore here would put back of a condition: what this process, a command line or a process now gone changed. */
export const wasHere = (serial: string, name: string) => {
  const held = conditions.read(serial)?.[name];
  return held && !heldElsewhere(held.owner) ? held.was : undefined;
};
/** That a row was changed here, and what it goes back to, a switch as on or off. */
export const changedRow = (serial: string, name: string) => {
  const was = wasHere(serial, name);
  if (was === undefined) return {};
  const on = SWITCHES.includes(name) ? switchOf(name, was) : undefined;
  return { changed: true, was: on === undefined ? was : on ? 'on' : 'off' };
};
