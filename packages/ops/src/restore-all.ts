import { heldElsewhere, nextStep } from '@appdyno/core';
import { prefsBack } from './data-prefs.js';
import { mediaRestored } from './media.js';
import { capturingApp } from './network-capture.js';
import type { Session } from './session.js';
import { restoreConditions } from './conditions-change.js';
import { reply } from './tool.js';

/**
 * `restore`: the conditions this tool changed put back, the probes its launches hold let go, and the photos and videos
 * it added taken out, each where no other live process holds it.
 */
export async function restoreAll(s: Session) {
  const { restored, failed, left, reads } = await restoreConditions(
    s,
    (owner) => !heldElsewhere(owner),
  );
  const holds = s.device.holds;
  // a capture that runs on reads its probe in the app's next start too: its stop lets that one go
  const capturing = capturingApp(s.device.serial);
  const held = holds && !heldElsewhere(holds.holder()?.owner) ? holds.letGo(capturing) : [];
  const out = await mediaRestored(s.device.addedMedia, (owner) => !heldElsewhere(owner));
  const prefs = await prefsBack(s, (owner) => !heldElsewhere(owner));
  // the screen changes by it as by the change it takes back: no read or picture from before it still holds
  s.acted();
  const notRestored = [...failed, ...out.failed, ...prefs.failed];
  const t =
    [
      ...(restored.length > 0 ? [`restored ${restored.join('; ')}`] : []),
      ...out.done,
      ...prefs.restored,
      ...(held.length > 0
        ? [`let go of ${held.join('; ')}: a probe stays in its app until the app next starts`]
        : []),
      ...(capturing && holds?.holder()
        ? [
            `kept the network probe in ${capturing}, whose capture still runs: ${nextStep('capture_network', { action: 'stop' })} ends it`,
          ]
        : []),
      ...notRestored.map((f) => `could not restore ${f}`),
      ...left.map((l) => `left alone, as its process still runs: ${l}`),
    ].join('\n') || 'nothing was changed';
  return reply(t, {
    done: t,
    ...(notRestored.length > 0 && { notRestored }),
    ...(Object.keys(reads).length > 0 && { reads }),
  });
}
