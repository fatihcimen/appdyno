import {
  leanWords,
  type DeviceFeatures,
  type LeanAsk,
  type LeanFeature,
  type LeanState,
} from '@appdyno/core';

/** Whether a feature saves anything off, by appdyno's own measurements, and what they were. */
const saving = (f: LeanFeature) =>
  f.saves === 'unmeasured'
    ? 'what it saves was not measured by itself'
    : `saves ${f.saves}: ${f.measured ?? ''}`;

/** How a feature stands; one that waits says until when. */
const standing = (f: LeanState, next: string) =>
  `${f.state}${f.waits ? ` from its next ${next}` : ''}`;

const columns = (rows: string[][]) => {
  const wide = rows[0]?.map((_, i) => Math.max(...rows.map((r) => r[i]?.length ?? 0))) ?? [];
  return rows.map((r) =>
    `  ${r.map((cell, i) => (i < r.length - 1 ? cell.padEnd(wide[i] ?? 0) : cell)).join('  ')}`.trimEnd(),
  );
};

/** Each feature a new device of a kind may have off, with what stops then: what `--keep` names. */
export const featureLines = (features: readonly LeanFeature[]) =>
  columns(features.map((f) => [f.id, `${f.name}. When off, ${f.stops}; ${saving(f)}`]));

/** Each feature of one device, how it stands first. `next`: what it waits for, a simulator's boot or an emulator's start. */
function standingLines(device: DeviceFeatures, next: 'boot' | 'start') {
  const who = `${device.name}${device.system ? ` (${device.system})` : ''}`;
  return [
    `${who}, ${device.running ? 'running' : 'shut down'}:`,
    ...columns(
      device.features.map((f) => [
        f.id,
        standing(f, next),
        `${f.name}. When off, ${f.stops}${f.why ? `. It was turned off, and stays on as ${f.why}` : ''}`,
      ]),
    ),
  ];
}

type Say = (line: string) => void;

/** One device's features, in lines or as JSON; 1 where it can have none off, which says why. */
export function sayDevice(
  device: DeviceFeatures,
  next: 'boot' | 'start',
  json: boolean,
  { say, err }: { say: Say; err: Say },
) {
  if (json) say(JSON.stringify(device, null, 2));
  else if (device.why) err(`${device.name}: ${device.why}, so nothing of it can be off`);
  else for (const line of standingLines(device, next)) say(line);
  return device.why ? 1 : 0;
}

/** `--on` and `--off` as they are asked; undefined where neither was. */
export const changeAsked = (values: { on?: string; off?: string }): LeanAsk | undefined =>
  values.on === undefined && values.off === undefined
    ? undefined
    : { on: leanWords(values.on ?? ''), off: leanWords(values.off ?? '') };

/** `--keep` and `--undo` of `lean`: every feature off but those kept, or every one on; none where both are asked. */
export const leanAsked = (values: { keep?: string; undo?: boolean }): LeanAsk | undefined =>
  values.undo
    ? values.keep === undefined
      ? { undo: true }
      : undefined
    : { keep: leanWords(values.keep ?? '') };
