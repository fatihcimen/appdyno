import type { Device } from '@appdyno/core';

/**
 * Closes the keyboard by Back, which an app that has closed its keyboard itself takes for its own, and leaves its
 * screen: a read says the keyboard is there as it was when the read began, half a second before its answer. So the
 * agent, `hide`, looks and presses in one step. Where its Android does not tell it, before 14, the look is here, and
 * the key goes only while the system says the keyboard is shown.
 */
export async function closeKeyboard(
  d: Pick<Device, 'key'>,
  sh: (command: string) => Promise<string>,
  hide: () => Promise<{ result: { told: boolean } }>,
) {
  if ((await hide()).result.told) return;
  const said = await sh('dumpsys input_method | grep -m 1 mInputShown');
  if (!said.includes('mInputShown=false')) await d.key('back', { settle: false, read: 'none' });
}
