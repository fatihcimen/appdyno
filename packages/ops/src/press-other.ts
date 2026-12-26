import { CROWN_WORDS, must, throwIfCancelled, type CrownWord, type Device } from '@appdyno/core';
import type { Answers } from './answers.js';
import { byPerson, type Policy } from './policy.js';
import type { Session } from './session.js';
import { viewNamed } from './step-schemas.js';
import { ToolError } from './tool.js';

export const crownNamed = (words: string) =>
  CROWN_WORDS.find((w): w is CrownWord => w === words.toLowerCase());

/** A press that leaves the app: refused where the server keeps the app in front, else the session is told. */
export function mayLeave(policy: Policy, s: Session, words: string) {
  if (!policy.allowHome)
    throw new ToolError(
      `${words} is off on this server: the app may not be left`,
      'POLICY_DENIED',
      byPerson('by starting it without --no-home'),
    );
  s.leftTheApp();
}

/** A watch's crown pressed, or turned `count` times; refused on a device with none. */
async function turnCrown(device: Device, word: CrownWord, count = 1) {
  if (!device.crown)
    throw new ToolError(
      `${word} is a watch's: this device has no crown`,
      'UNSUPPORTED',
      'swipe_screen scrolls, press_key home goes home',
    );
  for (let i = 0; i < count; i++) {
    await device.crown(word);
    throwIfCancelled('press_key');
  }
  const times = count > 1 ? ` ${count} times` : '';
  return word === 'crown'
    ? `pressed the crown${times}`
    : `turned the crown ${word === 'crown_up' ? 'up' : 'down'}${times}`;
}

/**
 * The words press_key takes that are no key: the system's views, and a watch's crown. A turn of the crown scrolls the
 * app; its press, as a view, leaves it. Undefined for a key.
 */
export async function pressOther(
  policy: Policy,
  settleRead: Answers['settleRead'],
  s: Session,
  st: { key: string; count?: number | undefined },
) {
  const view = viewNamed(st.key);
  const crown = crownNamed(st.key);
  if (!view && !crown) return undefined;
  if (view || crown === 'crown') mayLeave(policy, s, st.key);
  if (view) await s.device.openView(view);
  const done = view
    ? `opened ${view}`
    : await turnCrown(s.device, must(crown, 'a crown word'), st.count);
  const { screen } = await settleRead(s);
  // what the answer compares with is what was on the screen before, not this read
  s.acted();
  return { screen, done };
}
