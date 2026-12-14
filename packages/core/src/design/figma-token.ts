import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { hostName, onMac } from '../host.js';
import { keychain, systemTool } from '../passcode-store.js';
import { readState, stateDir, writeState } from '../state.js';
import { figmaGiven } from './figma-given.js';

/**
 * Figma's personal access token, which reads a frame by its link: in the login Keychain alone, under this service,
 * written and read by the system's `security` with the secret on its standard input and never in an argument. Only the
 * process that calls Figma reads it, and it goes nowhere but into the header of a call to Figma's API.
 */
export const FIGMA_SERVICE = 'dev.appdyno.figma-token';

/** The one item of the service. */
const ACCOUNT = 'figma';

/** Where what is kept of Figma lives: its last answer, each frame read, and the scopes the saved token was given. */
export const figmaDir = () => join(stateDir(), 'figma');

/**
 * The scopes of a token that appdyno uses: a frame read, its file's version, and a comment posted. Figma tells no one
 * which a token has: they are what the person ticked as they saved it.
 */
export const FIGMA_SCOPES = [
  'file_content:read',
  'file_metadata:read',
  'file_comments:write',
] as const;
export type FigmaScope = (typeof FIGMA_SCOPES)[number];

/** The scopes beside the token, which are no secret: none kept, as a save that named none leaves it, is none known. */
const Note = z
  .object({ scopes: z.array(z.enum(FIGMA_SCOPES)).max(FIGMA_SCOPES.length), at: z.number() })
  .strict();
const noteFile = () => join(figmaDir(), 'scopes.json');
/** The scopes kept, of those appdyno knows, in place of any before. */
const keepScopes = (scopes: readonly string[]) =>
  writeState(noteFile(), {
    scopes: FIGMA_SCOPES.filter((s) => scopes.includes(s)),
    at: Date.now(),
  });

/** One word of signs a header can carry: anything else was not pasted whole, and never becomes a header. */
const SHAPE = /^[\x21-\x7e]{20,256}$/;

/** What makes a new one, said wherever a token is missing or refused. */
export const NEW_FIGMA_TOKEN =
  'Figma › Settings › Security, a personal access token with file_content:read and file_metadata:read; tokens last at most 90 days';

const keychainOnly = () =>
  new DeviceError(
    'UNSUPPORTED',
    `a Figma token is kept in a Mac's login Keychain alone; this host is ${hostName()}`,
    "give check_screen the frame as a file: its nodes JSON or get_metadata's XML",
  );

/** The saved token: whether there is one, the token itself for a call to Figma, a save, a forget. */
export function figmaToken(tool = figmaGiven().tool ?? systemTool) {
  const item = keychain(tool, FIGMA_SERVICE, 'Figma token');
  const has = () => (onMac() ? item.has(ACCOUNT) : Promise.resolve(false));
  return {
    /** Whether one is saved, with nothing of it read. */
    has,
    /** The token, for the header of a call to Figma alone; none where none is saved. */
    async read(): Promise<string | undefined> {
      if (!(await has())) return undefined;
      // one line end is the tool's own
      const token = (await item.read(ACCOUNT)).replace(/\r?\n$/, '');
      if (!SHAPE.test(token))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          'the saved Figma token is no token',
          `make a new one in ${NEW_FIGMA_TOKEN}, and save it with appdyno figma token`,
        );
      return token;
    },
    /**
     * Saves it in place of the one before, with the scopes the person gave it where they say, else none known. Refused
     * in words of its own: none of them is the token.
     */
    async save(token: string, scopes?: readonly string[]) {
      if (!SHAPE.test(token))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          'a Figma token is one word of 20 to 256 letters, digits and signs: this is none, and nothing is saved',
        );
      if (!onMac()) throw keychainOnly();
      const not = await item.save(ACCOUNT, token);
      if (not) throw not.why;
      // the scopes of the token before are not this one's
      rmSync(noteFile(), { force: true });
      if (scopes)
        try {
          keepScopes(scopes);
        } catch {
          // a note not kept leaves the scopes unknown, and nothing offered that needs one
        }
    },
    /**
     * The scopes a person says the saved token has, in place of those said before: the token is looked for and never
     * read or written. Refused, with nothing written, where none is saved.
     */
    async setScopes(scopes: readonly string[]) {
      if (!(await has()))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          'no Figma token is saved: its scopes are kept only beside one',
          'save the token first, then its scopes',
        );
      keepScopes(scopes);
    },
    /** The scopes the saved token was given, as the person said; unknown where they did not say. */
    scopes: (): FigmaScope[] | undefined => readState(noteFile(), Note)?.scopes,
    /** Forgets it, and its scopes; whether one was saved. */
    async forget(): Promise<boolean> {
      rmSync(noteFile(), { force: true });
      if (!onMac()) return false;
      const had = await has();
      if (had) await item.forget(ACCOUNT);
      return had;
    },
  };
}
