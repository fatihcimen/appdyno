import { frameAudit, scanSummary, sizeUnitOf, type SizeUnit } from '@appdyno/core';
import type { Standard } from '@appdyno/protocol';
import type { ServerContext } from './context.js';
import { designOf, readDesign } from './design.js';
import { refuseGiven } from './tool.js';

/** The unit a frame is judged in: the device in use's, else the selected one's with nothing started on it; else pt. */
function unitOf(ctx: ServerContext): SizeUnit {
  const open = ctx.openSession;
  if (open) return sizeUnitOf(open.device).unit;
  try {
    const serial = ctx.selected;
    return serial ? ctx.deviceFor(serial).platformScreen.sizeUnit : 'pt';
  } catch {
    return 'pt';
  }
}

/**
 * A design's frame judged for its accessibility in place of the screen, by the screen audit's rules: the scan, and the
 * answer's lines, the first naming the frame. No device is read.
 */
export async function frameScan(
  ctx: ServerContext,
  design: string,
  node: string | undefined,
  o: { types?: readonly string[]; standard?: Standard; max: number },
) {
  const { frame } = await readDesign(await designOf(ctx, design, node));
  const unit = unitOf(ctx);
  const { scan, controls } = frameAudit(frame, {
    unit,
    ...(o.types && { types: o.types }),
    ...(o.standard && { standard: o.standard }),
  });
  const f = frame.frame;
  const [head = '', ...rest] = scanSummary(scan, {
    unit,
    max: o.max,
    frame: `design frame ${JSON.stringify(f.name)} ${Math.round(f.width)}×${Math.round(f.height)} ${unit}`,
  });
  // what kept a rule from running, where a frame could have told it
  const kept = [
    ...(frame.lacks.includes('fills') ? ['contrast: the frame gives no colours'] : []),
    ...(controls ? [] : ['target size: no layer is named as a control, as Button, Tab or Link']),
  ];
  return { scan, lines: [head, ...kept.map((k) => `not judged, ${k}`), ...rest] };
}

/**
 * `check_screen` `accessibility` with `design`: the frame judged, and what is a screen's refused, a setting to sweep it
 * under, a folder or a baseline, as a frame is judged as it is drawn.
 */
export function designScan(
  ctx: ServerContext,
  a: {
    design: string;
    node?: string | undefined;
    types?: string[] | undefined;
    standard?: Standard | undefined;
    maxIssues: number;
    settings?: unknown;
    dir?: string | undefined;
    baseline?: string | undefined;
  },
) {
  const { settings, dir, baseline, types, standard } = a;
  refuseGiven(
    { settings, dir, baseline },
    'design',
    "a frame's check takes types, standard and maxIssues",
  );
  return frameScan(ctx, a.design, a.node, {
    ...(types && { types }),
    ...(standard && { standard }),
    max: a.maxIssues,
  });
}
