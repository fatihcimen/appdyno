import type { ServerContext } from '@appdyno/ops';

/**
 * What `connect`'s `devices` holds beside its default, each by the name it gives it: held at the first call, in their
 * order, so that the first is the default where `device` names none. Calls sent at once hold them once, and a hold that
 * failed is tried again by the next call.
 */
export function holdingOf(ctx: ServerContext, devices: Record<string, string> = {}) {
  let held: Promise<void> | undefined;
  return () => {
    held ??= (async () => {
      for (const [as, asked] of Object.entries(devices)) await ctx.hold(as, asked);
    })().catch((e: unknown) => {
      held = undefined;
      throw e;
    });
    return held;
  };
}
