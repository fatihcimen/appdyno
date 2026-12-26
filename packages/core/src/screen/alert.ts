import type { Rect, UiElement } from './elements.js';
import { must } from '../must.js';
import { fold } from './fold.js';

export type AlertAction = 'allow' | 'deny';

/**
 * The words of a system prompt's allow and deny buttons (the device's language), matched on the label
 * as `fold` gives it. Without a match a driver picks the button by its place in the prompt.
 */
export type AlertWords = { allow: RegExp; deny: RegExp };

export type AlertButton = { label: string; x: number; y: number };

export type SystemAlert = {
  /** Its title and message. */
  texts: string[];
  buttons: AlertButton[];
};

const centreOf = (r: Rect) => ({
  x: Math.round(r.x + r.width / 2),
  y: Math.round(r.y + r.height / 2),
});

/** A permission prompt's button, to tap. */
export const alertButtonOf = (e: UiElement | undefined): AlertButton | undefined =>
  e?.rect && { label: (e.label || e.text || e.name || '').trim(), ...centreOf(e.rect) };

/** Buttons with one given again at its own place as one: each of iOS 27.2's contacts prompt holds itself once more. */
export const eachOnce = (buttons: AlertButton[]) =>
  buttons.filter(
    (b, i) => i === buttons.findIndex((o) => o.label === b.label && o.x === b.x && o.y === b.y),
  );

/** An alert from the elements inside it: what can be pressed is its buttons, the rest its words. */
export function alertOf(
  inside: UiElement[],
  pressable: (e: UiElement) => boolean,
): SystemAlert | undefined {
  const words = (e: UiElement) => (e.label || e.text || '').trim();
  const buttons = eachOnce(
    inside.flatMap((e) =>
      e.rect && e.visible !== false && pressable(e) && words(e)
        ? [{ label: words(e), ...centreOf(e.rect) }]
        : [],
    ),
  );
  const texts = [
    ...new Set(inside.filter((e) => e.visible !== false && !pressable(e) && words(e)).map(words)),
  ];
  return buttons.length > 0 || texts.length > 0 ? { texts, buttons } : undefined;
}

/**
 * What only a person can give: by an id the system's own view of it has, in any language, else by the words of an alert
 * that asks it, in English and Turkish, as `fold` gives them (docs/reference/mirror.md says which is which).
 */
const FOR_A_PERSON: [string, { id?: RegExp; words?: RegExp }][] = [
  ['Face ID', { words: /face id/ }],
  ['Touch ID', { words: /touch id|parmak izi/ }],
  [
    'a passcode',
    {
      // Android's credential screens, and Android 17's inside the biometric prompt
      id: /^com\.android\.(systemui:id\/(lockPassword|lockPattern|lockPIN|compose_credential_view)|settings:id\/(password_entry|lockPattern))/,
      words: /passcode|password|sifre|parola/,
    },
  ],
  // Android's biometric prompt, for whichever the device has: a credential's page in it is the passcode's, above
  ['a fingerprint or a face', { id: /^com\.android\.systemui:id\/biometric_/ }],
  ['a fingerprint', { words: /fingerprint/ }],
  // iOS's sign-in, in Settings
  [
    'an Apple Account',
    {
      id: /^AUTH_(SIGN_IN_CHOICE_VIEW|MANUAL_SIGN_IN_CELL|PROX_SIGN_IN_CELL)$/,
      words: /apple (account|id|hesab)/,
    },
  ],
  // Google's sign-in, which adds an account to the device
  ['a Google Account', { id: /^com\.google\.android\.gms:id\/minute_maid$/ }],
  ['Allow Paste', { words: /allow paste|would like to paste/ }],
  ['a VPN', { words: /\bvpn\b/ }],
  ['a profile', { words: /configuration profile|install profile/ }],
  ['a purchase', { words: /purchase|satin al/ }],
];

/**
 * What the screen wants of a person, if it wants one: by `ids`, those of the system's own views on it, else by the words
 * of `alert`, the system's alert there.
 */
export function personNeeded(
  alert: SystemAlert | undefined,
  ids: string[] = [],
): string | undefined {
  const byId = FOR_A_PERSON.find(([, { id }]) => id && ids.some((x) => id.test(x)));
  if (byId) return byId[0];
  const words = fold(
    [...(alert?.texts ?? []), ...(alert?.buttons ?? []).map((b) => b.label)].join(' '),
  );
  return FOR_A_PERSON.find(([, { words: match }]) => match?.test(words))?.[0];
}

/** The button of an open alert an answer names: `allow`, `deny` (in the device's language) or its label. */
export function alertAnswer(
  alert: SystemAlert,
  promptButton: (action: AlertAction) => AlertButton | undefined,
  answer: string,
): { hit?: AlertButton; many?: string[] } {
  const asked = answer.toLowerCase();
  if (asked === 'allow' || asked === 'deny') {
    const hit = promptButton(asked);
    if (hit) return { hit };
  }
  const w = fold(answer);
  const exact = alert.buttons.filter((b) => fold(b.label) === w);
  const hits = exact.length > 0 ? exact : alert.buttons.filter((b) => fold(b.label).includes(w));
  if (hits.length === 1) return { hit: must(hits[0], 'a button') };
  return hits.length > 1 ? { many: hits.map((b) => b.label) } : {};
}
