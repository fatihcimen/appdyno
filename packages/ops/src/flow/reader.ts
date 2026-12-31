import { stepsInOrder, type Flow } from '@appdyno/flows';
import type { Session } from '../session.js';
import { conditions } from '../conditions-kept.js';
import { ToolError } from '../tool.js';
import { hintSaid } from '../listed.js';

/**
 * A flow's taps mean what they say only with the screen reader off: one this tool turned on and left on refuses the
 * run, unless the flow turns the reader itself. The device is asked only where this tool changed it.
 */
export async function readerAsTheFlowSays(s: Session, flow: Flow, platform: string) {
  if (!conditions.read(s.device.serial)?.voiceover) return;
  const sets = stepsInOrder(flow, 1, platform).some(
    (st) => st.action === 'setting' && st.args.name === 'voiceover',
  );
  if (sets || (await s.device.settings.get('voiceover').catch(() => 'off')) !== 'on') return;
  throw new ToolError(
    `voiceover is on, as ${hintSaid('set_device')} left it: every tap of this flow would be the screen reader's`,
    'INVALID_ARGUMENT',
    'set_device voiceover off first, or turn it in the flow with a setting voiceover line',
  );
}
