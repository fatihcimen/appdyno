import { on, value, type Command } from './usage-flags.js';

/** What makes a simulator or an emulator lean, and turns one of its features, in the order help lists them. */
export const LEAN_COMMANDS = {
  'simulator lean': {
    takes: '<udid|name>',
    flags: { keep: value('a,b'), undo: on },
    what: "the services a test device does not use turned off on that simulator, a person's own too, from its next boot, as a simulator appdyno makes has them; --keep names the features that stay on, as siri,widgets; --undo turns exactly those on again; it says which jobs it changed",
  },
  'simulator features': {
    takes: '[udid|name]',
    flags: { on: value('a,b'), off: value('a,b'), json: on },
    what: 'what a lean simulator has off, each by its name, with what stops working then; of the simulator named, whether each is on, and --on and --off change those alone, from its next boot',
  },
  'emulator lean': {
    takes: '<avd>',
    flags: { keep: value('a,b'), undo: on },
    what: "that AVD, a person's own too, starts lean from its next start by appdyno, as an emulator appdyno makes does: the RAM it was made with, no sound, no window of its own; --keep names what it starts with all the same, as sound; --undo starts it as before; nothing on the device changes",
  },
  'emulator features': {
    takes: '[avd|serial]',
    flags: { on: value('a,b'), off: value('a,b'), json: on },
    what: 'what a lean emulator does without, each by its name; of the AVD named, whether each is on, and --on and --off change those alone, from its next start by appdyno',
  },
} as const satisfies Record<string, Command>;
