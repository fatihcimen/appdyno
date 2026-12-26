import { CERTIFICATE, SETTINGS } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import type { Answers } from './answers.js';
import { certificateOp } from './certificate.js';
import { readCondition, setCondition, wordOf } from './conditions-change.js';
import type { ServerContext } from './context.js';
import { conditionApp, preset } from './presets.js';
import { restoreAll } from './restore-all.js';
import { SettingOut } from './schemas.js';
import { passcodeOp } from './passcode.js';
import { isOneShot, oneShot, ONE_SHOT } from './setting-events.js';
import { definePart, DESTRUCTIVE, reply } from './tool.js';

/** Said once, as the screen reader comes on, beside what the device says a touch now means: a flow's taps would too. */
const READER_ON = 'run_flow refuses a flow that does not set voiceover itself';

/**
 * A speed the whole device cannot make that its driver says an app's own throttle does: the tool that sets that, named,
 * as a driver names none.
 */
const appThrottle = (name: string, value: string, e: unknown) =>
  name === 'network' &&
  e instanceof DeviceError &&
  e.code === 'UNSUPPORTED' &&
  e.hint?.startsWith("an app's own throttle")
    ? Object.assign(
        new DeviceError(e.code, e.message, `capture_network throttle ${value.trim()}: ${e.hint}`, {
          cause: e,
        }),
        { sent: e.sent, unsent: e.unsent },
      )
    : e;

export function settingOps(ctx: ServerContext, { clean }: Answers) {
  const policy = ctx.policy;
  return [
    definePart({
      name: 'device_setting',
      input: z
        .object({
          name: z.enum([...SETTINGS, CERTIFICATE, 'restore', 'preset', 'passcode', ...ONE_SHOT]),
          value: z
            .string()
            .max(500)
            .describe(
              'Switch: on, off; status_bar: on (9:41), HH:MM, off; liquid_glass: 0-1; color_filter: grayscale, protanopia, deuteranopia, tritanopia, none; text_size: Android 1.3, iOS extra-large; locale: tr-TR (app "": the whole device; an iPhone restarts); network: slow, full; thermal: serious; proxy: host:port, none; certificate: a CA file, appdyno, none; battery: 0-100, unplugged, emulator also plugged, full, overheat, absent; sensor: light 250 (emulator); fold: closed, half, open; display: tablet; auto_lock (iPhone): never, 30s, 5m; preset: dark_mode=on locale=tr-TR or a saved name, title saves. One-shot: biometric (match, nomatch, enroll), call (number, accept number, end number), sms (value; title: number), keychain (reset), memory_warning (Android: trim level), shake, unlock. passcode: the device\'s own, saved and never read back; "" forgets it.',
            )
            .optional(),
          title: z.string().max(200).optional(),
          app: z.string().max(200).optional(),
        })
        .strict(),
      output: SettingOut,
      annotations: DESTRUCTIVE,
      run: async ({ name, value, title, app }) => {
        const s = await ctx.session();
        if (name === 'restore') return restoreAll(s);
        if (name === CERTIFICATE) return certificateOp(policy, s, value);
        if (name === 'passcode') return passcodeOp(policy, s.device, value);
        if (isOneShot(name))
          return oneShot(name, {
            policy,
            s,
            value,
            title,
            app,
            setUp: policy.allowHome
              ? async (n, v) => {
                  await setCondition(s, n, v);
                }
              : undefined,
          });
        if (name === 'preset') return preset(policy, s, value, title);
        const pkg = await conditionApp(policy, s, name, value, app);
        if (value === undefined) {
          const now = await readCondition(s, name, pkg);
          // an app's locale none holds it in reads as nothing
          const choices = await s.device.settings.choices?.(name);
          const t = `${name}: ${now || 'none set'}${choices ? `; of ${choices.join(', ')}` : ''}`;
          return reply(clean(t), { done: clean(t), value: now });
        }
        const { also, moved, now } = await setCondition(s, name, value, pkg).catch((e: unknown) => {
          throw appThrottle(name, value, e);
        });
        s.acted();
        // the read-back that tells whether it took, so that no one need read it again
        const reads = wordOf(name, now);
        if (!moved) {
          const t = clean(`${name} reads ${reads}, as before: nothing changed`);
          return reply(t, { done: t, value: reads, reads: { [name]: reads } });
        }
        const t = [`${name}: ${value}`, also, name === 'voiceover' && reads === 'on' && READER_ON]
          .filter(Boolean)
          .join('; ');
        return reply(t, { done: t, value, changed: { [name]: value }, reads: { [name]: reads } });
      },
    }),
  ];
}
