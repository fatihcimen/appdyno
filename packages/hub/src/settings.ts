import {
  figmaStatus,
  figmaToken,
  forgetFigmaFrames,
  tryFigmaToken,
  type FigmaOutcome,
  type FigmaTold,
  type ViewerHubAsk,
  type ViewerOrder,
  type WindowControl,
} from '@appdyno/core';
import {
  askFirstOn,
  noticesOn,
  otherAppsOn,
  setAskFirst,
  setNotices,
  setOtherApps,
} from '@appdyno/ops';
import { takeBack, undoable } from './window-undo.js';

/** What an ask of the Settings window came to, as the window words it: none of it is ever the token. */
export const SETTINGS_SAY = {
  saved: 'Saved',
  forgotten: 'Forgotten',
  noneSaved: 'No token was saved',
  noneGiven: 'No token was given: none is saved.',
  cleared: 'Cleared',
} as const;

type SettingsAsked = ViewerHubAsk<'notices' | 'otherApps' | 'askFirst' | 'figma'>;

/** How Figma's token stands, and what the ask before came to. */
async function figmaNow(answer?: FigmaOutcome): Promise<FigmaTold> {
  return { ...(await figmaStatus()), ...(answer && { answer }) };
}

/** How long a token a person forgot is held here, for their Undo alone. */
const UNDO_MS = 60_000;

/**
 * The token forgotten at once, with no question first, and held in this process alone for a minute, so that an Undo puts
 * it back with its scopes; nothing where none was saved. One that cannot be read is forgotten all the same.
 */
async function forgotten() {
  const token = figmaToken();
  const scopes = token.scopes();
  const was = await token.read().catch(() => undefined);
  if (!(await token.forget())) return undefined;
  const back = was && undoable('figma', () => token.save(was, scopes), UNDO_MS);
  return { said: SETTINGS_SAY.forgotten, ...(back && { undo: back.undo }) };
}

/** Each ask of more than how things stand, in a person's words: a refusal in its own, none of which is the token. */
async function figmaDone(
  m: Extract<SettingsAsked, { action: 'figma' }>,
): Promise<FigmaOutcome | undefined> {
  const to = m.do;
  if (to === 'status') return undefined;
  const said = (ok: boolean, words: string): FigmaOutcome => ({ to, ok, said: words });
  const token = figmaToken();
  try {
    if (m.do === 'save') {
      const given = m.token?.trim();
      if (!given) return said(false, SETTINGS_SAY.noneGiven);
      await token.save(given, m.scopes);
      return said(true, SETTINGS_SAY.saved);
    }
    // kept beside the token, which is looked for and never read
    if (m.do === 'scopes') {
      await token.setScopes(m.scopes ?? []);
      return said(true, SETTINGS_SAY.saved);
    }
    if (m.do === 'forget') return { ...said(true, SETTINGS_SAY.noneSaved), ...(await forgotten()) };
    if (m.do === 'undo') {
      await takeBack(m.id);
      return said(true, SETTINGS_SAY.saved);
    }
    // what Figma answered, and nothing more: a refusal in the words a read of a frame gives it
    if (m.do === 'test') return said(true, await tryFigmaToken(m.link ?? ''));
    forgetFigmaFrames();
    return said(true, SETTINGS_SAY.cleared);
  } catch (e) {
    return said(false, e instanceof Error ? e.message : String(e));
  }
}

/**
 * The Settings window's asks for what its process keeps: the switches for notices, for other apps and for asking first, set
 * where every server on this Mac reads them, and Figma's token, which the system's secret tool takes on its standard input, as `appdyno figma token`
 * saves it. Each is answered with how things stand after it, and what was given is held no longer than the ask, but a token
 * forgotten, which an Undo puts back.
 */
export async function settingsAsked(m: SettingsAsked, tell: (m: ViewerOrder) => void) {
  if (m.action === 'notices') {
    if (m.on !== undefined) setNotices(m.on);
    tell({ op: 'hub', notices: noticesOn() });
    return;
  }
  if (m.action === 'otherApps') {
    if (m.on !== undefined) setOtherApps(m.on);
    tell({ op: 'hub', otherApps: otherAppsOn() });
    return;
  }
  if (m.action === 'askFirst') {
    if (m.on !== undefined) setAskFirst(m.on);
    tell({ op: 'hub', askFirst: askFirstOn() });
    return;
  }
  tell({ op: 'hub', figma: await figmaNow(await figmaDone(m)) });
}

const forSettings = (m: Extract<WindowControl, { op: 'hub' }>): m is SettingsAsked =>
  ['notices', 'otherApps', 'askFirst', 'figma'].includes(m.action);

/** The same asks from a device's own window, which has no hub to ask: answered to that window, by the same hand. */
export function windowSettings(session: () => { tell(m: ViewerOrder): void }) {
  return {
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'hub' || !forSettings(m)) return false;
      // a keychain that fails as it is read is said on the window, as the hub's own notes are
      settingsAsked(m, (told) => session().tell(told)).catch((e: unknown) => {
        session().tell({ op: 'note', text: e instanceof Error ? e.message : String(e) });
      });
      return true;
    },
  };
}
