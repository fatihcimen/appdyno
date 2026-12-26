import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  compareDesign,
  designHeadline,
  differenceLine,
  encodePng,
  figmaLink,
  figmaPicture,
  figmaToken,
  frameOfText,
  KEYBOARD_REF,
  onionPicture,
  overlayPicture,
  pictureOf,
  readContrast,
  readFigmaFrame,
  SAVE_FIGMA_TOKEN,
  sizeUnitOf,
  type DesignComparison,
  type DesignFrame,
  type DesignNode,
  type DesignScreen,
  type Image,
  type Picture,
  type ScreenElement,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import type { ServerContext } from './context.js';
import { looksStill } from './flow/still.js';
import { DesignOut } from './schemas.js';
import { definePart, reply, SAVES, ToolError } from './tool.js';
import { Mask, masked, shot } from './visual.js';
import { inside, readInside, textInside } from './writes.js';

/** A frame's file larger than this is a whole file's export, where one frame was meant. */
const MOST_BYTES = 20_000_000;
/** A frame's picture larger than this is not read: Figma draws none larger. */
const MOST_PICTURE_BYTES = 50_000_000;
/** Differences said in the answer, its text and its data alike: past them it says how many more. */
const MOST_LINES = 30;

/** How a frame is given as a file, said where a link is not read. */
const AS_FILE =
  "save the frame's nodes JSON (GET /v1/files/:key/nodes?ids=), get_metadata's XML or appdyno's frame JSON to a file";

/** A Figma link's file and frame. */
type Linked = { fileKey: string; nodeId: string; url: string };

/** A design as read: its frame, its picture's file where one is at hand, and the Figma frame and version read. */
export type ReadDesign = {
  frame: DesignFrame;
  picture?: string;
  figma?: { at: Linked; version: string };
  /** The file of a frame given as one, whose picture is the `.png` beside it. */
  file?: string;
};

/** A file frame's picture: a `.png` of the same name beside it, as an agent's own Figma tool saves one. */
const besideOf = (file: string) => `${file.replace(/\.[^./]*$/, '')}.png`;

/**
 * The design, from where a tool reads: a file's frame and the picture beside it now, or a Figma link's file and frame
 * where a token is saved, to read once the check is under way. Any other link is refused, as is a Figma one with no
 * token.
 */
export async function designOf(
  ctx: ServerContext,
  design: string,
  node?: string,
): Promise<ReadDesign | { link: Linked }> {
  const link = figmaLink(design);
  if (link) {
    const nodeId = node?.replace(/-/g, ':') ?? link.nodeId;
    if (!nodeId)
      throw new ToolError(
        'the link names no frame',
        'INVALID_ARGUMENT',
        "copy the frame's own link, whose node-id says which, or give node",
      );
    if (!(await figmaToken().has()))
      throw new ToolError(
        'a link is not read: no Figma token is saved',
        'INVALID_ARGUMENT',
        SAVE_FIGMA_TOKEN,
      );
    return { link: { fileKey: link.fileKey, nodeId, url: design } };
  }
  if (/^https?:/i.test(design))
    throw new ToolError(
      "a link is not read, but a Figma frame's: give the path of a file that holds the frame",
      'INVALID_ARGUMENT',
      AS_FILE,
    );
  const file = readInside(ctx.policy, design);
  if (statSync(file).size > MOST_BYTES)
    throw new ToolError(
      `${design} is over ${MOST_BYTES / 1e6} MB: give one frame`,
      'INVALID_ARGUMENT',
    );
  const frame = frameOfText(textInside(ctx.policy, design), node);
  return { frame, file, ...pictureBeside(ctx, file) };
}

/** The picture beside a frame's file, where there is one this server may read. */
function pictureBeside(ctx: ServerContext, file: string): { picture?: string } {
  const png = besideOf(file);
  try {
    return png !== file && statSync(png, { throwIfNoEntry: false })?.isFile()
      ? { picture: readInside(ctx.policy, png) }
      : {};
  } catch {
    // one that leads out of the folders it reads is none
    return {};
  }
}

/** A design given: a file's as it is, a link's frame read of Figma by the meta and, where none is kept, its nodes. */
export async function readDesign(given: ReadDesign | { link: Linked }): Promise<ReadDesign> {
  if (!('link' in given)) return given;
  const read = await readFigmaFrame(given.link);
  return {
    frame: read.frame,
    ...(read.picture && { picture: read.picture }),
    figma: { at: given.link, version: read.version },
  };
}

/** The frame's picture as read, and its PNG; or why there is none. */
export type Drawn = { picture?: Picture; png?: Buffer; refused?: string };

/**
 * The frame's picture where a check needs one: the one at hand, else Figma's drawn for the frame read, asked alone. A
 * refusal is said in its own words, and the check goes on without the picture.
 */
async function pictureFor(read: ReadDesign, scale: number): Promise<Drawn> {
  try {
    if (read.picture && statSync(read.picture).size > MOST_PICTURE_BYTES)
      return { refused: `${basename(read.picture)} is over 50 MB` };
    const png = read.picture
      ? readFileSync(read.picture)
      : read.figma && (await figmaPicture(read.figma.at, read.figma.version, scale));
    if (!png) return { refused: `no ${basename(besideOf(read.file ?? 'frame'))} beside the frame` };
    const picture = pictureOf(png);
    return picture ? { picture, png } : { refused: 'its PNG could not be read' };
  } catch (e) {
    if (e instanceof DeviceError)
      return { refused: e.hint ? `${e.message} (${e.hint})` : e.message };
    throw e;
  }
}

/** The colours a picture shows in a box of it, `#RRGGBB`: its ground, and its words' ink. */
function coloursIn(pic: Picture, r: { x: number; y: number; w: number; h: number }) {
  const seen = readContrast(pic, r, r);
  return typeof seen === 'string' ? undefined : { fill: seen.bg, ink: seen.fg };
}

/** Pixels of the device's screen to a unit of its design, as Figma draws a picture: Android's density, iOS's scale. */
function pixelsPerUnit(device: Parameters<typeof sizeUnitOf>[0]) {
  const { unit, scale } = sizeUnitOf(device);
  return unit === 'dp' ? scale : (device.hello?.screen.density ?? 3);
}

/**
 * What `dir` keeps of a comparison: the screen with each difference outlined and numbered as in `diff.json`, the frame
 * laid half over it where its picture is at hand, and every difference. The names written.
 */
function keep(
  ctx: ServerContext,
  folder: string,
  o: {
    image: Image;
    px: number;
    c: DesignComparison;
    frame: DesignFrame;
    unit: string;
    picture?: Picture;
  },
) {
  mkdirSync(folder, { recursive: true });
  const put = (name: string, bytes: Buffer | string) => {
    writeFileSync(inside(ctx.policy, join(folder, name)), bytes);
    return name;
  };
  const { image, px, c, frame, unit, picture } = o;
  return [
    put('overlay.png', encodePng(overlayPicture(image, c.differences, px))),
    ...(picture
      ? [
          put(
            'onion.png',
            encodePng(
              onionPicture(image, { picture: picture.img, width: frame.frame.width }, c, px),
            ),
          ),
        ]
      : []),
    put('diff.json', `${JSON.stringify({ frame: frame.frame, unit, ...c }, null, 2)}\n`),
  ];
}

/** A design compared with the screen shown, with what a picture of it needs. */
export type DesignCompared = {
  c: DesignComparison;
  frame: DesignFrame;
  read: ReadDesign;
  /** The answer's first line: the frame, the screen, how one was put on the other, and what was found. */
  headline: string;
  /** The device, as that line names it. */
  device: string;
  unit: 'pt' | 'dp';
  /** The screen's size in its units, which every box of a difference is in. */
  screen: { width: number; height: number };
  /** The screen's picture, and its pixels to a unit. */
  image: Image;
  px: number;
  /** The frame's own picture, its PNG with it, where one was asked for and is at hand; or why there is none. */
  drawn: Drawn;
};

/**
 * A design's frame against the screen shown: what stands apart, what is missing and what the screen adds, as
 * `check_screen` `design` finds them. The frame's own picture is read where `picture` asks for it, and where the frame
 * gives no colours of its own.
 */
export async function designCompared(
  ctx: ServerContext,
  o: { design: string; node?: string; masks?: z.infer<typeof Mask>[]; picture?: boolean },
): Promise<DesignCompared> {
  const given = await designOf(ctx, o.design, o.node);
  const s = await ctx.session();
  const read = await readDesign(given);
  const { frame } = read;
  await looksStill(s);
  const screen = await s.read();
  const { png, image } = await shot(s);
  const hello = s.device.hello;
  const taps = screen.window ?? {
    w: hello?.screen.w ?? image.width,
    h: hello?.screen.h ?? image.height,
  };
  // a screen is read in its tap units, its design in points or dp: on Android a dp is density/160 pixels
  const { unit, scale: per } = sizeUnitOf(s.device);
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
    ...masked(screen.list, o.masks),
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
  const coloursOf = (e: ScreenElement) =>
    pic
      ? coloursIn(pic, {
          x: e.rect.x * k,
          y: e.rect.y * k,
          w: e.rect.width * k,
          h: e.rect.height * k,
        })
      : undefined;
  // the frame's own picture, for what draws it and for the colours of a frame that gives none
  const lacks = frame.lacks.includes('fills');
  const drawn: Drawn = o.picture || lacks ? await pictureFor(read, pixelsPerUnit(s.device)) : {};
  const fp = drawn.picture;
  const fk = fp ? fp.img.width / frame.frame.width : 0;
  const ofFrame =
    fp && lacks
      ? (n: DesignNode) => coloursIn(fp, { x: n.x * fk, y: n.y * fk, w: n.w * fk, h: n.h * fk })
      : undefined;
  const [width, height] = [taps.w / per, taps.h / per];
  const on: DesignScreen = { width, height, unit, elements, skip, coloursOf };
  const c = compareDesign(frame, on, ofFrame);
  const device = hello?.model ?? s.device.serial;
  const headline = designHeadline(c, frame, {
    name: device,
    width: Math.round(width),
    height: Math.round(height),
    unit,
  });
  return { c, frame, read, headline, device, unit, screen: { width, height }, image, px: k, drawn };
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
          dir: z.string().max(1_000).optional(),
        })
        .strict(),
      output: DesignOut,
      // with dir, its pictures and differences are files on this Mac
      annotations: SAVES,
      run: async ({ design, node, masks, dir }) => {
        // a folder it may not write in is refused before anything is read
        const folder = dir === undefined ? undefined : inside(ctx.policy, dir);
        const { c, frame, headline, unit, image, px, drawn } = await designCompared(ctx, {
          design,
          ...(node !== undefined && { node }),
          ...(masks && { masks }),
          picture: folder !== undefined,
        });
        const fp = drawn.picture;
        const files = folder
          ? keep(ctx, folder, { image, px, c, frame, unit, ...(fp && { picture: fp }) })
          : undefined;
        const shown = c.differences.slice(0, MOST_LINES);
        const more = c.differences.length - shown.length;
        const text = [
          headline,
          ...shown.map(differenceLine),
          ...(more > 0 ? [`… ${more} more`] : []),
          ...(c.notCompared.length ? [`not compared: ${c.notCompared.join('; ')}`] : []),
          ...(frame.unread.length ? [`not read from the file: ${frame.unread.join(', ')}`] : []),
          ...(drawn.refused ? [`no picture of the frame: ${drawn.refused}`] : []),
          ...(files ? [`in ${String(folder)}: ${files.join(', ')}`] : []),
        ].join('\n');
        return reply(text, {
          done: headline,
          same: c.differences.length === 0,
          // where each stands is diff.json's, for a picture
          differences: shown.map(({ boxes: _boxes, ...d }) => d),
          ...(more > 0 && { more }),
          ...(files && { files }),
        });
      },
    }),
  ];
}
