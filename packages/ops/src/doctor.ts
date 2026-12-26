import {
  compilerCheck,
  helpersCarried,
  hostName,
  onMac,
  type Check,
  type DeviceProvider,
} from '@appdyno/core';

/** What this machine needs: Node, then what each driver asks of it and, with `serial`, of that device. */
export async function doctor(opts: {
  providers: DeviceProvider[];
  serial?: string;
}): Promise<Check[]> {
  const major = Number(process.versions.node.split('.')[0]);
  const checks: Check[] = [
    {
      name: 'node',
      ok: major >= 22,
      detail: process.versions.node,
      ...(major < 22 && {
        fix: 'install Node 22 or newer, from nodejs.org or as you installed this one',
      }),
    },
  ];
  // elsewhere than a Mac nothing is compiled: what the host cannot do is said, in place of Xcode's advice
  if (!onMac())
    checks.push({
      name: 'host',
      ok: true,
      detail: `${hostName()}, for Android: iOS devices, the live window, the hub and reading a picture's words need a Mac`,
    });
  // the app's helpers, and those of a published package, are built already
  else if (!helpersCarried()) checks.push(await compilerCheck());
  // the driver that would open it, as any other has no such device to speak of
  const { serial } = opts;
  const owner =
    serial === undefined ? undefined : opts.providers.findLast((p) => p.handles(serial));
  const drivers: Check[][] = [];
  for (const p of opts.providers)
    if (p.doctor) drivers.push(await p.doctor(p === owner ? serial : undefined));
  checks.push(...drivers.flat());
  // each driver lacks what it cannot drive a device without: this machine drives none
  if (drivers.length > 0 && drivers.every((d) => d.some((c) => c.blocks && !c.ok)))
    checks.push({
      name: 'devices',
      ok: false,
      detail: 'no platform can be driven here',
      fix: 'install what a warning above names, for the platform you test',
    });
  return checks;
}

/** A check as `doctor` prints it, a line with its fix under it. */
export const checkLine = (c: Check) =>
  `${c.ok ? 'ok  ' : c.warn ? 'warn' : 'FAIL'} ${c.name}: ${c.detail}${c.fix ? `\n     fix: ${c.fix}` : ''}`;
