import { sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Devicectl } from './devicectl.js';
import { on } from './manage.js';

/** On iOS 27.2 VoiceOver turned on by devicectl went off again by itself within 3 s in 6 turns of 13. */
const HOLDS_MS = 3_000;
const LOOK_MS = 1_000;

export async function voiceOver(ctl: Pick<Devicectl, 'udid' | 'json'>) {
  const j = await ctl.json(['device', 'info', 'voiceover', '--device', ctl.udid]);
  return (j.result as { enabled?: boolean } | undefined)?.enabled ? 'on' : 'off';
}

/** VoiceOver on or off by devicectl; on is watched for as long as it went off by itself, and refused if it does. */
export async function setVoiceOver(ctl: Pick<Devicectl, 'udid' | 'json'>, value: string) {
  const word = on(value, '--enable', '--disable');
  await ctl.json(['device', 'settings', 'voiceover', '--device', ctl.udid, word]);
  for (let left = word === '--enable' ? HOLDS_MS : 0; left > 0; left -= LOOK_MS) {
    await sleep(LOOK_MS);
    if ((await voiceOver(ctl)) === 'off')
      throw new DeviceError(
        'UNSUPPORTED',
        'VoiceOver went off again by itself within 3 s, as iOS 27.2 did in 6 turns of 13: set it again',
      );
  }
}
