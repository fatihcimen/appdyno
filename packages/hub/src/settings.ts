import {
  figmaToken,
  forgetFigmaFrames,
  keptFigmaFrames,
  lastFigmaAnswer,
  type FigmaOutcome,
  type FigmaTold,
  type ViewerHubAsk,
  type ViewerOrder,
  type WindowControl,
} from '@appdyno/core';
import { noticesOn, setNotices } from '@appdyno/ops';

/** What an ask of the Settings window came to, as the window words it: none of it is ever the token. */
export const SETTINGS_SAY = {
  saved: 'Saved',
  forgotten: 'Forgotten',
  noneSaved: 'No token was saved',
  noneGiven: 'No token was given: none is saved.',
  cleared: 'Cleared',
} as const;

type SettingsAsked = ViewerHubAsk<'notices' | 'figma'>;

/** How Figma's token stands, and what the ask before came to. */
async function figmaNow(answer?: FigmaOutcome): Promise<FigmaTold> {
  const last = lastFigmaAnswer();
  return {
    saved: await figmaToken().has(),
    ...(last && { last }),
    cache: keptFigmaFrames(),
    ...(answer && { answer }),
  };
}

/** A save, a forget or a clear, in a person's words: a refusal in its own, which never hold the token. */
async function figmaDone(m: Extract<SettingsAsked, { action: 'figma' }>) {
  const said = (ok: boolean, words: string): FigmaOutcome => ({
    to: m.do as FigmaOutcome['to'],
    ok,
    said: words,
  });
  try {
    if (m.do === 'save') {
      const token = m.token?.trim();
      if (!token) return said(false, SETTINGS_SAY.noneGiven);
      await figmaToken().save(token);
      return said(true, SETTINGS_SAY.saved);
    }
    if (m.do === 'forget')
      return said(
        true,
        (await figmaToken().forget()) ? SETTINGS_SAY.forgotten : SETTINGS_SAY.noneSaved,
      );
    if (m.do === 'clear') {
      forgetFigmaFrames();
      return said(true, SETTINGS_SAY.cleared);
    }
  } catch (e) {
    return said(false, e instanceof Error ? e.message : String(e));
  }
  return undefined;
}

/**
 * The Settings window's asks for what its process keeps: the switch for notices, set where every server on this Mac
 * reads it, and Figma's token, which the system's secret tool takes on its standard input, as `appdyno figma token`
 * saves it. Each is answered with how things stand after it, and what was given is held no longer than the ask.
 */
export async function settingsAsked(m: SettingsAsked, tell: (m: ViewerOrder) => void) {
  if (m.action === 'notices') {
    if (m.on !== undefined) setNotices(m.on);
    tell({ op: 'hub', notices: noticesOn() });
    return;
  }
  tell({ op: 'hub', figma: await figmaNow(await figmaDone(m)) });
}

/** The same asks from a device's own window, which has no hub to ask: answered to that window, by the same hand. */
export function windowSettings(session: () => { tell(m: ViewerOrder): void }) {
  return {
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'hub' || (m.action !== 'notices' && m.action !== 'figma')) return false;
      // a keychain that fails as it is read is said on the window, as the hub's own notes are
      settingsAsked(m, (told) => session().tell(told)).catch((e: unknown) => {
        session().tell({ op: 'note', text: e instanceof Error ? e.message : String(e) });
      });
      return true;
    },
  };
}
