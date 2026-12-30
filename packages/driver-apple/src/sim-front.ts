import { sleep } from '@appdyno/core';

/** How long the runner is asked again for what came in front of an app that stopped, where no helper tells it. */
const STOPPED_MS = 5_000;

/**
 * What is in front by the runner, which was given `app` and names it a moment after it stopped: it is under an alert
 * only while its process `runs`. `helper` is what the simulator's helper saw in front, undefined where none answers, as
 * on a Mac with no input service for a simulator: nothing was said to be in front there, though the home screen was.
 */
export async function frontByRunner(
  app: string,
  helper: string | undefined,
  runner: () => Promise<string | undefined>,
  runs: () => Promise<boolean>,
) {
  const end = Date.now() + STOPPED_MS;
  for (;;) {
    const front = await runner();
    if (front !== app || (await runs().catch(() => true))) return front;
    if (helper !== undefined || Date.now() >= end) return helper;
    await sleep(50);
  }
}
