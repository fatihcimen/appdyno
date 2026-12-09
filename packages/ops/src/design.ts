import { statSync } from 'node:fs';
import {
  compareDesign,
  designHeadline,
  differenceLine,
  figmaLink,
  frameOfText,
  KEYBOARD_REF,
  pictureOf,
  readContrast,
  type DesignScreen,
  type ScreenElement,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from './context.js';
import { looksStill } from './flow/still.js';
import { DesignOut } from './schemas.js';
import { definePart, READ, reply, ToolError } from './tool.js';
import { Mask, masked, shot } from './visual.js';
import { readInside, textInside } from './writes.js';

/** A frame's file larger than this is a whole file's export, where one frame was meant. */
const MOST_BYTES = 20_000_000;
/** Differences said in the answer, its text and its data alike: past them it says how many more. */
const MOST_LINES = 30;

/** The design's file, read where a tool reads: a Figma link is refused, as reading one needs Figma's own token. */
function designOf(ctx: ServerContext, design: string, node?: string) {
  if (figmaLink(design) || /^https?:/i.test(design))
    throw new ToolError(
      'a link is not read: give the path of a file that holds the frame',
      'INVALID_ARGUMENT',
      "save the frame's nodes JSON (GET /v1/files/:key/nodes?ids=), get_metadata's XML or appdyno's frame JSON to a file",
    );
  if (statSync(readInside(ctx.policy, design)).size > MOST_BYTES)
    throw new ToolError(
      `${design} is over ${MOST_BYTES / 1e6} MB: give one frame`,
      'INVALID_ARGUMENT',
    );
  return frameOfText(textInside(ctx.policy, design), node);
}

/** A design's frame against the screen: what stands apart, what is missing and what the screen adds. */
export function designOps(ctx: ServerContext) {
  return [
    definePart({
      name: 'design',
      input: z
        .object({
          design: z.string().max(1_000),
          node: z.string().max(200).optional(),
          masks: z.array(Mask).max(50).optional(),
        })
        .strict(),
      output: DesignOut,
      annotations: READ,
      run: async ({ design, node, masks }) => {
        const frame = designOf(ctx, design, node);
        const s = await ctx.session();
        await looksStill(s);
        const screen = await s.read();
        const { png, image } = await shot(s);
        const hello = s.device.hello;
        const taps = screen.window ?? {
          w: hello?.screen.w ?? image.width,
          h: hello?.screen.h ?? image.height,
        };
        const ios = s.device.platform === 'ios';
        // an Android screen is read in pixels, its design in dp: a dp is density/160 of them
        const per = ios || !hello?.screen.density ? 1 : hello.screen.density / 160;
        // the picture's pixels to a unit of the design
        const k = (image.width / taps.w) * per;
        const inUnits = (r: ScreenElement['rect']) => ({
          x: r.x / per,
          y: r.y / per,
          width: r.width / per,
          height: r.height / per,
        });
        const band = s.device.platformScreen.statusBand(screen.tree, hello?.screen.density);
        // what the keyboard covers is the system's on the screen, and hidden of the design
        const keyboard = screen.list.find((e) => e.ref === KEYBOARD_REF && e.rect.height > 0);
        const skip = [
          ...masked(screen.list, masks),
          ...(keyboard ? [keyboard.rect] : []),
          ...(band > 0 ? [{ x: 0, y: 0, width: taps.w, height: band }] : []),
        ]
          .map(inUnits)
          .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
        const elements = screen.list.map((e) => ({
          ...e,
          rect: inUnits(e.rect),
          x: e.x / per,
          y: e.y / per,
        }));
        const pic = pictureOf(png);
        // the ground and the ink as the picture shows them, read only for what was paired
        const coloursOf = (e: ScreenElement) => {
          if (!pic) return undefined;
          const r = { x: e.rect.x * k, y: e.rect.y * k, w: e.rect.width * k, h: e.rect.height * k };
          const seen = readContrast(pic, r, r);
          return typeof seen === 'string' ? undefined : { fill: seen.bg, ink: seen.fg };
        };
        const [width, height] = [taps.w / per, taps.h / per];
        const unit = ios ? 'pt' : 'dp';
        const on: DesignScreen = { width, height, unit, elements, skip, coloursOf };
        const c = compareDesign(frame, on);
        const headline = designHeadline(c, frame, {
          name: hello?.model ?? s.device.serial,
          width: Math.round(width),
          height: Math.round(height),
          unit,
        });
        const shown = c.differences.slice(0, MOST_LINES);
        const more = c.differences.length - shown.length;
        const text = [
          headline,
          ...shown.map(differenceLine),
          ...(more > 0 ? [`… ${more} more`] : []),
          ...(c.notCompared.length ? [`not compared: ${c.notCompared.join('; ')}`] : []),
          ...(frame.unread.length ? [`not read from the file: ${frame.unread.join(', ')}`] : []),
        ].join('\n');
        return reply(text, {
          done: headline,
          same: c.differences.length === 0,
          differences: shown,
          ...(more > 0 && { more }),
        });
      },
    }),
  ];
}
