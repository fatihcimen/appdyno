import { must } from '@appdyno/core';
import { approveLink } from './approval.js';
import { ACTING_LINK, schemeOf, type Policy } from './policy.js';
import type { Session } from './session.js';

/** The app the device says the link opens in, held to `app`; none where it cannot tell. */
const openerOf = async (s: Session, href: string, app: string) => {
  try {
    return await s.device.apps.opener(href, app);
  } catch {
    return undefined;
  }
};

/** What the app says it opens; none where the device cannot tell, which asks as an app that declares none does. */
const linksOf = async (s: Session, app: string) => {
  try {
    return await s.device.apps.links(app);
  } catch {
    return [];
  }
};

/**
 * A deep link opens unasked, whatever app has its scheme: it brings an app to a screen, as a tap on it would. One that
 * acts by itself (`ACTING_LINK`) asks the person, but where their own list has it, where an allowed app is what the
 * device says opens it, and where it is the selected app's own scheme. A link that places a call is `approvePower`'s.
 */
export async function askOfScheme(
  policy: Policy,
  s: Session,
  href: string,
  app: string | undefined,
) {
  const listed = policy.urls !== undefined || policy.apps.length > 0;
  if (listed || !ACTING_LINK.test(href)) return;
  const scheme = must(schemeOf(href), 'its scheme');
  if (!app) return approveLink(policy, s, href, scheme, app);
  // a device that sends a link to the app it names and to no other, as an iPhone, has said what takes it
  const held = await openerOf(s, href, app);
  const declared = held === app ? [] : await linksOf(s, app);
  if (held === app || declared.some((l) => schemeOf(l.url) === scheme)) return;
  await approveLink(policy, s, href, scheme, app);
}
