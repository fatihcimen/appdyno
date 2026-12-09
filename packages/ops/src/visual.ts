import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  decodePng,
  diffImages,
  encodePng,
  selectIn,
  type Image,
  type PixelRect,
  type ScreenElement,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from './context.js';
import { looksStill } from './flow/still.js';
import { VisualOut } from './schemas.js';
import type { Session } from './session.js';
import { definePart, reply, SAVES, ToolError } from './tool.js';
import { inside } from './writes.js';

const DEFAULT_DIR = 'appdyno-baselines';
/** Percent of the pixels compared. */
export const DEFAULT_TOLERANCE = 0.1;

export const Mask = z
  .object({
    x: z.number().optional(),
    y: z.number().optional(),
    w: z.number().optional(),
    h: z.number().optional(),
    text: z.string().max(200).optional(),
    id: z.string().max(200).optional(),
    role: z.string().max(80).optional(),
  })
  .strict();

export async function shot(s: Session): Promise<{ png: Buffer; image: Image }> {
  const { data } = await s.device.screenshot({ format: 'png', quality: 100 });
  const image = decodePng(data);
  if (!image)
    throw new ToolError('the screenshot is a kind of PNG this tool cannot read', 'INTERNAL');
  return { png: data, image };
}

/** The boxes, in the screen's units, that `masks` leave out: each element a text, id or role names, or a box given. */
export function masked(list: ScreenElement[], masks: z.infer<typeof Mask>[] = []) {
  return masks.flatMap((m): ScreenElement['rect'][] => {
    if (m.text || m.id || m.role) {
      const hits = selectIn(list, {
        ...(m.text && { text: m.text }),
        ...(m.id && { id: m.id }),
        ...(m.role && { role: m.role }),
      });
      if (hits.length === 0)
        throw new ToolError(
          `no element is ${String(m.text ?? m.id ?? m.role)}, so nothing to mask`,
          'NOT_FOUND',
        );
      return hits.map((e) => e.rect);
    }
    if (m.x === undefined || m.y === undefined || !m.w || !m.h)
      throw new ToolError('a mask is x, y, w and h, or text, id or role', 'INVALID_ARGUMENT');
    return [{ x: m.x, y: m.y, width: m.w, height: m.h }];
  });
}

/** Screenshots against a saved image of the same screen, pixel by pixel. */
export function visualOps(ctx: ServerContext) {
  return [
    definePart({
      name: 'visual',
      input: z
        .object({
          action: z.enum(['baseline', 'compare']),
          name: z.string().regex(/^[\w.-]{1,100}$/, 'letters, digits, dot, dash and underscore'),
          dir: z.string().max(1_000).optional(),
          tolerance: z.number().min(0).max(100).default(DEFAULT_TOLERANCE),
          masks: z.array(Mask).max(50).optional().describe('not compared'),
        })
        .strict(),
      output: VisualOut,
      annotations: SAVES,
      run: async ({ action, name, dir, tolerance, masks }) => {
        const s = await ctx.session();
        const folder = inside(ctx.policy, dir ?? DEFAULT_DIR);
        // each file by its own path too: a link of that name in the folder leads nowhere else
        const file = inside(ctx.policy, join(folder, `${name}.png`));
        // a fade a setting began is on a picture taken at once, as a baseline a recording saved, which its replay is not
        await looksStill(s);
        const screen = await s.read();
        const { png, image } = await shot(s);
        if (action === 'baseline') {
          mkdirSync(folder, { recursive: true });
          writeFileSync(file, png);
          const t = `saved ${file} (${image.width}x${image.height})`;
          return reply(t, { done: t, file });
        }
        if (!existsSync(file))
          throw new ToolError(
            `no baseline ${file}: save one with check visual_baseline`,
            'NOT_FOUND',
          );
        const baseline = decodePng(readFileSync(file));
        if (!baseline)
          throw new ToolError(`${file} is a kind of PNG this tool cannot read`, 'UNSUPPORTED');
        const units = screen.window?.w ?? s.device.hello?.screen.w ?? image.width;
        const k = image.width / units;
        const rect = (r: { x: number; y: number; width: number; height: number }): PixelRect => ({
          x: r.x * k,
          y: r.y * k,
          w: r.width * k,
          h: r.height * k,
        });
        const left = masked(screen.list, masks).map(rect);
        const band = s.device.platformScreen.statusBand(
          screen.tree,
          s.device.hello?.screen.density,
        );
        const all = [
          ...left,
          ...(band > 0 ? [rect({ x: 0, y: 0, width: units, height: band })] : []),
        ];
        if (baseline.width !== image.width || baseline.height !== image.height)
          throw new ToolError(
            `the baseline is ${baseline.width}x${baseline.height}, the screen ${image.width}x${image.height}: not the same device or orientation`,
            'CHECK_FAILED',
            'turn the device as the baseline was taken, or check_screen visual_baseline saves one of this screen',
          );
        const diff = diffImages(baseline, image, all);
        const diffFile = inside(ctx.policy, join(folder, `${name}.diff.png`));
        const actualFile = inside(ctx.policy, join(folder, `${name}.actual.png`));
        const percent = Math.round(diff.percent * 1000) / 1000;
        if (diff.percent <= tolerance) {
          rmSync(diffFile, { force: true });
          rmSync(actualFile, { force: true });
          const t = `the same as ${file}: ${percent} percent of pixels differ, tolerance ${tolerance}`;
          return reply(t, { done: t, file, percent, differing: diff.differing, same: true });
        }
        writeFileSync(diffFile, encodePng(diff.image));
        writeFileSync(actualFile, png);
        throw new ToolError(
          `${percent} percent of pixels differ from ${file}, tolerance ${tolerance}: diff ${diffFile}, now ${actualFile}`,
          'CHECK_FAILED',
          `open ${diffFile}: what differs is red, masks blue; if the change is meant, save it with check visual_baseline`,
        );
      },
    }),
  ];
}
