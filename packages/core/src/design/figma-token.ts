import { DeviceError } from '@appdyno/protocol';
import { hostName, onMac } from '../host.js';
import { keychain, systemTool } from '../passcode-store.js';
import { figmaGiven } from './figma-given.js';

/**
 * Figma's personal access token, which reads a frame by its link: in the login Keychain alone, under this service,
 * written and read by the system's `security` with the secret on its standard input and never in an argument. Only the
 * process that calls Figma reads it, and it goes nowhere but into the header of a call to Figma's API.
 */
export const FIGMA_SERVICE = 'dev.appdyno.figma-token';

/** The one item of the service. */
const ACCOUNT = 'figma';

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
    /** Saves it in place of the one before. Refused in words of its own: none of them is the token. */
    async save(token: string) {
      if (!SHAPE.test(token))
        throw new DeviceError(
          'INVALID_ARGUMENT',
          'a Figma token is one word of 20 to 256 letters, digits and signs: this is none, and nothing is saved',
        );
      if (!onMac()) throw keychainOnly();
      const not = await item.save(ACCOUNT, token);
      if (not) throw not.why;
    },
    /** Forgets it; whether one was saved. */
    async forget(): Promise<boolean> {
      if (!onMac()) return false;
      const had = await has();
      if (had) await item.forget(ACCOUNT);
      return had;
    },
  };
}
