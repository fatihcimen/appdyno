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
import { noticesOn, otherAppsOn, setNotices, setOtherApps } from '@appdyno/ops';

/** What an ask of the Settings window came to, as the window words it: none of it is ever the token. */
export const SETTINGS_SAY = {
  saved: 'Saved',
  forgotten: 'Forgotten',
  noneSaved: 'No token was saved',
  noneGiven: 'No token was given: none is saved.',
  cleared: 'Cleared',
} as const;

type SettingsAsked = ViewerHubAsk<'notices' | 'otherApps' | 'figma'>;

/** How Figma's token stands, and what the ask before came to. */
async function figmaNow(answer?: FigmaOutcome): Promise<FigmaTold> {
  return { ...(await figmaStatus()), ...(answer && { answer }) };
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
    if (m.do === 'forget')
      return said(true, (await token.forget()) ? SETTINGS_SAY.forgotten : SETTINGS_SAY.noneSaved);
    // what Figma answered, and nothing more: a refusal in the words a read of a frame gives it
    if (m.do === 'test') return said(true, await tryFigmaToken(m.link ?? ''));
    forgetFigmaFrames();
    return said(true, SETTINGS_SAY.cleared);
  } catch (e) {
    return said(false, e instanceof Error ? e.message : String(e));
  }
}

/**
 * The Settings window's asks for what its process keeps: the switches for notices and for other apps, set where every server on
 * this Mac reads them, and Figma's token, which the system's secret tool takes on its standard input, as `appdyno figma token`
 * saves it. Each is answered with how things stand after it, and what was given is held no longer than the ask.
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
  tell({ op: 'hub', figma: await figmaNow(await figmaDone(m)) });
}

/** The same asks from a device's own window, which has no hub to ask: answered to that window, by the same hand. */
export function windowSettings(session: () => { tell(m: ViewerOrder): void }) {
  return {
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'hub') return false;
      if (m.action !== 'notices' && m.action !== 'otherApps' && m.action !== 'figma') return false;
      // a keychain that fails as it is read is said on the window, as the hub's own notes are
      settingsAsked(m, (told) => session().tell(told)).catch((e: unknown) => {
        session().tell({ op: 'note', text: e instanceof Error ? e.message : String(e) });
      });
      return true;
    },
  };
}
