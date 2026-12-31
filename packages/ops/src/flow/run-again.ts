import { again, callsTools, nextStep } from '@appdyno/core';
import { askedNames, NoValue, type Flow, type RunCase, type RunResult } from '@appdyno/flows';

/** The call that runs a flow, from its first step or a later one, each value it is to be given left for whoever makes it. */
export const runIt = (file: string, names: string[] = [], from?: number) =>
  nextStep('run_flow', { action: 'run', file, from, ...(names.length > 0 && paramsFor(names)) });

const paramsFor = (names: string[]) => ({ params: names.map((n) => `${n}=…`) });

/** The call that tests a file of a test's cases again by itself: on the device it ran on, where the test had several. */
export const testIt = (c: RunCase, several: boolean) =>
  nextStep('run_flow', {
    action: 'test',
    file: c.file,
    ...(c.needs?.length && paramsFor(c.needs)),
    ...(several && { device: c.device }),
  });

/** A run's words where it lacks values, and how whoever asked gives them. */
export function howGiven(e: Error, noParams: boolean | undefined) {
  if (!(e instanceof NoValue)) return e.message;
  if (noParams) return `${e.message}: this replay takes it only from the environment of a terminal`;
  const params = again(paramsFor(e.names));
  // a server's own environment is never read for one
  return callsTools()
    ? `${e.message}: ${params}, or envFile`
    : `${e.message}: ${params} or --env-file, or set it in the environment`;
}

/** A run that failed, with the names it was given a value for: one that goes on from there is to be given them again. */
export function toGiveAgain(r: RunResult, flow: Flow, given: Record<string, string>) {
  const names = askedNames(flow).filter((n) => given[n] !== undefined);
  if (r.failure && names.length > 0) r.failure.given = names;
  return r;
}
