import type { Device } from '@appdyno/core';

/**
 * Closes the keyboard: by the system, `hide`, where it takes that, as no key reaches the app then. A read says the
 * keyboard is there as it was when the read began, half a second before its answer: an app that closed its own
 * meanwhile, as one does for a search it was given, took a Back meant for the keyboard and left its screen. On an
 * Android that cannot be asked it is Back, and only while the system says the keyboard is shown.
 */
export async function closeKeyboard(
  d: Pick<Device, 'key'>,
  sh: (command: string) => Promise<string>,
  hide: () => Promise<{ result: { asked: boolean } }>,
) {
  if ((await hide()).result.asked) return;
  const said = await sh('dumpsys input_method | grep -m 1 mInputShown');
  if (!said.includes('mInputShown=false')) await d.key('back', { settle: false, read: 'none' });
}
