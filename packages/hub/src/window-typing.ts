import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Screen, UiElement } from '@appdyno/core';
import type { Recording } from '@appdyno/flows';
import { KEY_USAGES } from '@appdyno/protocol';
import type { StepWriter, WindowStepsPort } from './window-writer.js';
import { fieldName, stepOf } from '@appdyno/ops';

/** As `type_text` takes it. */
const MOST_TEXT = 500;
/** A secret with no name of its own: typed, with nothing on the screen to say into what. */
const UNKNOWN_FIELD = 'TYPED';

const DELETE = KEY_USAGES.delete.usage;
const ENTER = KEY_USAGES.enter.usage;

/** `at`: when its last key was typed, which is when the step was done, however much later something ends it. */
type Typing = { text: string; submit: boolean; before: Promise<Screen | undefined>; at: number };

const focusOf = (screen: Screen | undefined) => screen?.elements.find((e) => e.focused);

/** A field that holds nothing yet may still say its placeholder. */
const isEmpty = (f: UiElement) => !f.text || f.text === f.placeholder;

/**
 * The field `was` of the screen `on`, in a later read: by its id or its placeholder where it alone has that in both, else
 * as the one like it in the same place. Not by its ref, which changes as it fills where it has no name of its own, and
 * goes to the other of two alike.
 */
function again(was: UiElement, on: Screen, after: Screen | undefined) {
  const alike = (s: Screen | undefined, whole: boolean) =>
    (s?.elements ?? []).filter(
      (e) =>
        e.editable &&
        e.identifier === was.identifier &&
        (!whole || e.placeholder === was.placeholder),
    );
  for (const whole of [false, true]) {
    const [found, ...others] = alike(after, whole);
    const named = whole ? was.placeholder : was.identifier;
    if (named && found && !others.length && alike(on, whole).length <= 1) return found;
  }
  return alike(after, true).find((e) => isDeepStrictEqual(e.rect, was.rect));
}

/** What a person types: from the Mac's keyboard as it is held back and written at its end, from the device's own as it is read back. */
export class TypingSteps {
  private typing: Typing | undefined;
  /** On-screen keys were tapped, into this field of this screen. */
  private keyed: { field: UiElement | undefined; on: Screen; at: number } | undefined;
  /** The field the last tap landed on. */
  field: UiElement | undefined;

  constructor(
    private readonly o: WindowStepsPort,
    private readonly steps: StepWriter,
  ) {}

  /** Anything is held that a read has yet to say. */
  get holding() {
    return !!(this.typing ?? this.keyed);
  }

  text(s: string, now: number) {
    this.typing ??= { text: '', submit: false, before: this.o.seen(), at: now };
    this.typing.text += s;
    this.typing.at = now;
  }

  /** A key that belongs to what is being typed; true when it did. */
  key(usage: number, now: number) {
    if (!this.typing) return false;
    if (usage === DELETE) {
      this.typing.text = Array.from(this.typing.text).slice(0, -1).join('');
      this.typing.at = now;
      return true;
    }
    if (usage !== ENTER) return false;
    this.typing.submit = true;
    this.typing.at = now;
    this.end(this.o.seen());
    return true;
  }

  /** A tap on the device's own keyboard. */
  keyTapped(screen: Screen, when: number) {
    this.keyed ??= { field: this.field ?? focusOf(screen), on: screen, at: when };
    this.keyed.at = when;
  }

  /** The typing so far is a step, however it ended: `after` is what the screen came to. */
  end(after: Promise<Screen | undefined>) {
    const t = this.typing;
    this.typing = undefined;
    if (t) this.steps.inTurn((r) => this.written(r, t, after));
  }

  private async written(r: Recording, t: Typing, after: Promise<Screen | undefined>) {
    if (!t.text) return;
    const seen = [this.field, focusOf(await t.before), focusOf(await after)];
    const secure = seen.find((f) => f?.password);
    if (secure) r.learnSecret(t.text, fieldName(secure));
    else if (!seen.some(Boolean)) {
      // a field no read shows may be a password's: the file holds a name, and a run is given the text
      r.learnSecret(t.text, UNKNOWN_FIELD);
      this.o.say(
        `Typed into nothing the screen names: written as \${${UNKNOWN_FIELD}}, not as its text`,
      );
    }
    const parts = Array.from({ length: Math.ceil(t.text.length / MOST_TEXT) }, (_, i) =>
      t.text.slice(i * MOST_TEXT, (i + 1) * MOST_TEXT),
    );
    // into an empty field, what a person meant is that it says this: a replay finds it as a last run left it
    const known = seen.find(Boolean);
    const emptied = !!known && isEmpty(known);
    this.steps.write(
      r,
      (secure ? [t.text] : parts).map((text, i, all) =>
        stepOf(
          'type',
          {},
          {
            text,
            replace: (emptied && i === 0) || undefined,
            submit: (t.submit && i === all.length - 1) || undefined,
          },
        ),
      ),
      t.at,
    );
  }

  /** Keys tapped on the device's own keyboard are no taps: what they typed is read from the field afterwards. */
  endKeyed(r: Recording, after: Screen | undefined) {
    const k = this.keyed;
    this.keyed = undefined;
    if (!k) return;
    // a field that went with its screen holds nothing a read gives: as it stood at the tap, it has what was there before,
    // and what has the focus now is another. A password's is its name alone, which it had then
    const gone = k.field?.password ? k.field : undefined;
    const el = k.field ? (again(k.field, k.on, after) ?? gone) : focusOf(after);
    if (!el) {
      this.steps.told(r, "typing on the device's keyboard, into nothing the screen names");
      return;
    }
    // what a secure field holds no read gives: the step needs its name, and the flow's run its value
    const secret = el.password ? randomUUID() : undefined;
    const text = secret ?? el.text;
    if (secret) r.learnSecret(secret, fieldName(el));
    if (text) this.steps.write(r, stepOf('type', {}, { text, replace: true }), k.at);
    this.o.say("Typed on the device's keyboard: read from the field. Its Return key is not seen.");
  }
}
