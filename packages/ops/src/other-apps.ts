import { join } from 'node:path';
import { readState, stateDir, writeState } from '@appdyno/core';
import { z } from 'zod';
import type { Policy } from './policy.js';

/** The Mac app's switch, for every server on this Mac, where no tool call writes. */
const switchFile = () => join(stateDir(), 'other-apps.json');
const Switch = z.object({ off: z.boolean() });

/**
 * Whether an AI may touch other apps than the one it selected, and the home screen: on, until a person turns it off in
 * Settings. Reading a screen is never held.
 */
export const setOtherApps = (on: boolean) => writeState(switchFile(), { off: !on });
export const otherAppsOn = () => readState(switchFile(), Switch)?.off !== true;

/** What the inputs of a server are held to: the apps, and the words of a refusal. None: every app may be touched. */
export type HeldTo = {
  apps: string[];
  /** What the place of a touch is not. */
  not: string;
  /** What leaves a screen outside them. */
  leave: string;
  /** What lets the app at that place be touched. */
  allow: (app: string | undefined) => string;
};

export function heldTo(policy: Policy, selected: string | undefined): HeldTo | undefined {
  if (policy.apps.length > 0)
    return {
      apps: policy.apps,
      not: `, not an allowed app (${policy.apps.join(', ')})`,
      leave: 'press_key back, or launch_app an allowed app, leaves this screen',
      allow: (app) =>
        app ? `by adding ${app} to --allow-apps` : 'by starting it without --allow-apps',
    };
  const { otherApps } = policy;
  if (typeof otherApps === 'function' ? otherApps() : otherApps !== false) return undefined;
  const off = 'and the use of other apps is turned off';
  return {
    apps: selected ? [selected] : [],
    not: selected ? `, not the selected app (${selected}), ${off}` : `: no app is selected, ${off}`,
    leave: selected
      ? `launch_app opens ${selected} again, and use_device with app selects another`
      : 'launch_app opens an app and selects it',
    allow: () =>
      otherApps === false
        ? 'by starting it without --no-other-apps'
        : "by turning on Use other apps in Appdyno's Settings, General",
  };
}
