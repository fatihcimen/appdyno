import { motionText, takeStrip, watchScreen } from './watch.js';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  attributesOf,
  diffScreens,
  imageSize,
  must,
  safeName,
  selectOn,
  shownLabel,
  UNCHANGED,
  type UiElement,
} from '@appdyno/core';
import { z } from 'zod';
import type { Answers } from './answers.js';
import { unlisted } from './between.js';
import { selectorOf } from './checks.js';
import type { ServerContext } from './context.js';
import { PAGE_LOADING } from './answer-summary.js';
import { pageRead } from './noticed.js';
import { picturesHideNothing, redact, type Policy } from './policy.js';
import { FindOut, ScreenOut, ScreenshotOut, WaitOut } from './schemas.js';
import type { Session } from './session.js';
import { NAME_AN_ELEMENT, Read, Ref, Selector, showSelector, WaitStep } from './step-schemas.js';
import { byScale, markedShot, SHOT_PX } from './shot-marks.js';
import { wordsOf } from './targets.js';
import { hintWithScreen, type Steps } from './steps.js';
import { defineOp, definePart, READ, refuseGiven, reply, SAVES, ToolError } from './tool.js';
import { readViews } from './views.js';
import { webLines } from './web.js';
import { inside } from './writes.js';
import { hintSaid } from './listed.js';

/** At most this many matches of a selector are said with their whole words. */
const WHOLE_MATCHES = 3;

/** The fixtures' and Settings' smallest text still reads at this quality, and an answer costs half as much. */
const SHOT_QUALITY = 60;
const MAX_SHOT_PX = 8_192;

/** Where an image's pixel is tapped: by its scale to tap units, said as a division where that is a whole one. */
const tapAt = (scale: number) =>
  scale === 1
    ? 'a pixel of it is a tap unit'
    : `its pixel x,y is tapped at x${byScale(scale)}, y${byScale(scale)}`;

/**
 * Where an image `w` by `h` of the screen as it stands is tapped: tap units per pixel, to 3 places, and how that is said.
 * A picture that stands otherwise is of the screen as it was built, whose pixels no tap reaches by a scale.
 */
const placed = (screen: { w: number; h: number }, w: number, h: number) => {
  const scale = w && screen.w > screen.h === w > h ? Math.round((screen.w / w) * 1000) / 1000 : 0;
  return scale
    ? { scale, said: tapAt(scale) }
    : { said: `the screen stands turned from it, ${screen.w}x${screen.h} in tap units` };
};

/** The long side of a picture `width` pixels wide, or a pixel to a tap unit: a device's limit is on the long side. */
const maxPxOf = (size: { w: number; h: number }, width?: number, points?: boolean) => {
  const wide = width ?? (points ? size.w : undefined);
  return wide && Math.min(MAX_SHOT_PX, Math.round((wide * Math.max(size.w, size.h)) / size.w));
};

/** The whole picture in a file: a folder gets a new name, and what is there stays unless asked. */
/**
 * The screen into a file, at full size unless asked narrower, and the image as `take_screenshot` gives one beside it unless
 * `inline` is false: a model that only has the file reads it back with a call of its own, where the image is a few tens
 * of kB.
 */
async function saveShot(
  policy: Policy,
  s: Session,
  file: string,
  asked: {
    overwrite?: boolean | undefined;
    inline?: boolean | undefined;
    width?: number | undefined;
    points?: boolean | undefined;
  },
) {
  const overwrite = asked.overwrite === true;
  const inline = asked.inline !== false;
  const given = inside(policy, file);
  const folder = existsSync(given) && statSync(given).isDirectory();
  const to = folder
    ? join(given, `${safeName(s.device.serial)}-${new Date().toISOString().replace(/\W/g, '')}.png`)
    : given;
  if (!/\.(png|jpe?g)$/i.test(to))
    throw new ToolError(`${to}: a .png, .jpg or .jpeg, or a folder`, 'INVALID_ARGUMENT');
  if (existsSync(to) && !overwrite)
    throw new ToolError(`${to} is there already`, 'INVALID_ARGUMENT', 'overwrite replaces it');
  const format = /\.png$/i.test(to) ? 'png' : 'jpeg';
  const now = await s.standing();
  const maxPx = maxPxOf(now, asked.width, asked.points);
  // the mirror's own picture comes at one size
  const own = maxPx ? undefined : await s.device.mirror.screenshot?.(format);
  const { data } =
    own ?? (await s.device.screenshot({ format, quality: 100, ...(maxPx && { maxPx }) }));
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, data, { flag: overwrite ? 'w' : 'wx' });
  const size = imageSize(data);
  if (!inline) {
    const at = size && placed(now, size.w, size.h);
    const where = size && at ? ` (${size.w}x${size.h} px; ${at.said})` : '';
    return reply(`saved ${to}${where}${picturesHideNothing(policy)}`, {
      width: size?.w ?? 0,
      height: size?.h ?? 0,
      ...(at?.scale && { scale: at.scale }),
      warnings: [],
      file: to,
    });
  }
  const shown = await s.device.screenshot({
    format: 'jpeg',
    quality: SHOT_QUALITY,
    maxPx: SHOT_PX,
  });
  const at = placed(now, shown.meta.w, shown.meta.h);
  return reply(
    `saved ${to}${size ? ` (${size.w}x${size.h} px)` : ''}; the image here: ${shown.meta.w}x${shown.meta.h} px; ${at.said}`,
    {
      width: shown.meta.w,
      height: shown.meta.h,
      ...(at.scale && { scale: at.scale }),
      warnings: [],
      file: to,
    },
    [imageOf(shown)],
  );
}

/** A picture as an answer has it, in the format the device gave: a phone of a device service gives PNG alone. */
const imageOf = ({ meta, data }: Awaited<ReturnType<Session['device']['screenshot']>>) => ({
  type: 'image' as const,
  data: data.toString('base64'),
  mimeType: `image/${meta.format}`,
});

const RAW_FLAGS = [
  'clickable',
  'focusable',
  'enabled',
  'visible',
  'checked',
  'focused',
  'selected',
  'editable',
  'password',
  'scrollable',
  'heading',
] as const;

/** take_screenshot's inputs for a watch alone, or for an image alone, refused where given with the other. */
function refuseShotMix(a: {
  watchMs?: number;
  strip?: boolean;
  file?: string;
  overwrite?: boolean;
  inline?: boolean;
  points?: boolean;
  width?: number;
}) {
  const { watchMs, strip, file, overwrite, inline, points, width } = a;
  if (strip && !watchMs)
    refuseGiven({ strip }, 'an image', 'strip gives the frames of a watch, with watchMs');
  if (watchMs)
    refuseGiven(
      { file, overwrite, inline, points, width },
      'watchMs',
      'a watch says what moved and gives no image but its strip',
    );
}

/** An element as `read_screen raw` gives it: its words as cleaned as the list's, and no password field's text. */
function rawNode(e: UiElement, clean: (s: string) => string) {
  return {
    ...(e.ref && { ref: e.ref }),
    type: e.type,
    ...(e.label !== undefined && { label: clean(e.label) }),
    ...(e.text !== undefined && !e.password && { text: clean(e.text) }),
    ...(e.identifier !== undefined && { identifier: clean(e.identifier) }),
    ...(e.placeholder !== undefined && { placeholder: clean(e.placeholder) }),
    ...(e.rect && { rect: e.rect }),
    ...(e.parent !== undefined && { parent: e.parent }),
    flags: RAW_FLAGS.filter((f) => e[f]),
  };
}

/**
 * The tree of the screen a call left, as `read_screen` with `raw` gives it: the one the call's own answer read, and a read
 * of its own only where an action came after that.
 */
export async function rawNodes(ctx: ServerContext) {
  const screen = await (await ctx.session()).current();
  return screen.elements.map((e) => rawNode(e, (s) => redact(ctx.policy, s)));
}

const ScreenIn = z
  .object({
    raw: z.boolean().optional(),
    views: z.boolean().optional(),
    /** With `views`, the one view it names, with its constraints. */
    selector: Selector.optional(),
  })
  .strict();

const ShotIn = z
  .object({
    points: z.boolean().optional(),
    width: z.number().int().min(64).max(8_192).optional(),
    watchMs: z.number().int().min(200).max(10_000).optional(),
    strip: z.boolean().optional(),
    file: z.string().max(1_000).optional(),
    overwrite: z.boolean().optional(),
    inline: z.boolean().optional(),
    ref: Ref.optional(),
    marks: z.boolean().optional(),
  })
  .strict();

/** What take_screenshot's inputs are. */
const SHOT_WORDS = {
  points: '1 pixel is 1 tap unit',
  width: 'pixels, 64 to 8192',
  watchMs: 'ms, 200 to 10000: says what moves, no image',
  strip: 'with watchMs: up to 8 frames',
  file: 'save full size: .png, .jpg or a folder',
  overwrite: 'replace an existing file',
  inline: 'false, with file: leave the image out',
  ref: 'crop to it, a ref of read_screen',
  marks: 'draw the refs on it',
};

export function readOps(
  ctx: ServerContext,
  { clean, noticed, header, show, shorter }: Answers,
  { waitFor, missing }: Steps,
) {
  return [
    definePart({
      name: 'screen',
      input: ScreenIn,
      output: ScreenOut,
      annotations: READ,
      run: async ({ raw, views, selector }) => {
        if (selector && !views)
          throw new ToolError('selector reads one view only with views', 'INVALID_ARGUMENT');
        const s = await ctx.session();
        if (views) return readViews(s, clean, raw === true, selector);
        const { screen, loading } = await pageRead(s);
        s.show(screen.list);
        const fg = await noticed(s, screen);
        const rest = [...unlisted(s, screen, clean), ...(loading ? [hintSaid(PAGE_LOADING)] : [])];
        const web = await webLines(s, screen, clean);
        return reply([`${header(screen)}${web ? `\n${web}` : ''}${fg}`, ...rest].join('\n'), {
          elements: screen.list.length,
          ...(screen.foreground && { foreground: screen.foreground }),
          warnings: [...(fg ? [fg.trim()] : []), ...rest],
          ...(raw && { nodes: screen.elements.map((e) => rawNode(e, clean)) }),
        });
      },
    }),
    definePart({
      name: 'find',
      input: z.object({ selector: Selector.optional() }).strict(),
      output: FindOut,
      annotations: READ,
      run: async ({ selector: { index, ...sel } = {} }) => {
        if (!sel.text && !sel.id && !sel.role)
          throw new ToolError(
            'give the selector text, id or role',
            'INVALID_ARGUMENT',
            NAME_AN_ELEMENT,
          );
        const s = await ctx.session();
        const { screen, loading } = await pageRead(s);
        const all = selectOn(screen, sel);
        const hits = index === undefined ? all : all.slice(index, index + 1);
        const matches = hits.map((e) => {
          const { text: _whole, value, ...at } = attributesOf(screen.elements, e);
          return {
            ref: e.ref,
            role: e.role,
            // a few matches' whole words, which a read cuts: a native app's paragraph is read here
            label: hits.length <= WHOLE_MATCHES ? clean(e.whole ?? e.label) : shownLabel(e, clean),
            ...(e.id && { id: clean(e.id) }),
            x: e.x,
            y: e.y,
            ...at,
            ...(value !== undefined && { value: clean(value) }),
          };
        });
        if (hits.length === 0)
          return reply(
            `not found (${screen.list.length} elements)${loading ? `: ${hintSaid(PAGE_LOADING)}` : ''}`,
            { matches },
          );
        return reply(
          matches
            .map(
              (m) =>
                `${m.ref} ${m.role} ${JSON.stringify(m.label)} ${m.x},${m.y} ${m.bounds.w}x${m.bounds.h}` +
                `${m.enabled ? '' : ' disabled'}${m.checked ? ' checked' : ''}${m.selected ? ' selected' : ''}${m.focused ? ' focused' : ''}` +
                (m.value !== undefined ? ` value=${JSON.stringify(m.value)}` : ''),
            )
            .join('\n'),
          { matches },
        );
      },
    }),
    definePart({
      name: 'wait_for',
      input: z.object({ ...WaitStep.omit({ action: true }).shape, read: Read }).strict(),
      output: WaitOut,
      annotations: READ,
      run: async ({ read, ...a }) => {
        const s = await ctx.session();
        const before = s.shown;
        const { screen: last, met, found, seen } = await waitFor(s, a);
        const { gone, timeoutMs } = a;
        show(s, last);
        const hit = met && !gone ? must(found, 'what was found') : undefined;
        // a wait that ran out says what it waited for, as one in steps does
        const what = a.ref ?? showSelector(selectorOf(a.selector) ?? {});
        const head = hit
          ? `found: ${hit.ref} ${JSON.stringify(shownLabel(hit, clean))}`
          : met
            ? 'gone'
            : `${what} ${gone ? 'still there' : 'not shown'} after ${timeoutMs} ms`;
        const out = {
          met,
          gone,
          ...(found && !gone && { found: { ref: found.ref, label: shownLabel(found, clean) } }),
        };
        const diff =
          read === 'diff' && before ? shorter(diffScreens(before, last.list), last) : undefined;
        const why = met ? undefined : missing(s, last, { ...a, seen: !!seen });
        const told = `${why?.over ?? ''}${head}${why?.said ?? ''}`;
        const said = read === 'none' ? told : `${told}\n${diff ?? header(last)}`;
        // the screen is in the answer: its hint sends nobody to read it
        if (why)
          throw new ToolError(
            said,
            'CHECK_FAILED',
            read === 'none' ? why.hint : hintWithScreen(why.hint, s, last),
          );
        if (read === 'none') return reply(said, { ...out, screen: 'none' });
        return reply(said, {
          ...out,
          screen: diff === undefined ? 'full' : diff.startsWith(UNCHANGED) ? 'unchanged' : 'diff',
        });
      },
    }),
    defineOp({
      name: 'take_screenshot',
      title: 'Screenshot',
      description: `Take an image of the screen, only to judge looks: read_screen is cheaper and gives refs. An unchanged screen is not sent again. Against a saved image: check_screen; video: record_session. Returns it, to ${SHOT_PX} px, with its scale to tap units.`,
      words: SHOT_WORDS,
      input: ShotIn,
      output: ScreenshotOut,
      annotations: SAVES,
      run: async (asked) => {
        const { points, width, watchMs, strip, file, overwrite, inline } = asked;
        const s = await ctx.session();
        // an element's picture, or one with refs drawn, is never a second image of the screen
        if (asked.ref || asked.marks)
          return markedShot(s, asked, ctx.policy, wordsOf(clean), width);
        refuseShotMix(asked);
        if (watchMs) {
          const m = await watchScreen(ctx, s, watchMs, strip === true);
          const shown = takeStrip(m);
          const text = motionText(m, await s.standing());
          const at = shown
            ? `\nframes at ${shown.at.map((t) => (t / 1_000).toFixed(1)).join(', ')} s`
            : '';
          return reply(
            text + at + (shown ? picturesHideNothing(ctx.policy) : ''),
            {
              width: 0,
              height: 0,
              warnings: [],
              motion: {
                frames: m.summary?.frames ?? 0,
                noisy: m.summary?.noisy ?? false,
                regions: m.summary?.regions.length ?? 0,
              },
            },
            shown ? [{ type: 'image', data: shown.data, mimeType: 'image/png' }] : [],
          );
        }
        if (file) return saveShot(ctx.policy, s, file, { overwrite, inline, width, points });
        const size = await s.standing();
        const { meta, data } = await s.device.screenshot({
          format: 'jpeg',
          quality: SHOT_QUALITY,
          maxPx: maxPxOf(size, width, points) ?? SHOT_PX,
        });
        // by the picture, as an app changes it with no action of ours and no element of another name: a player's time
        if (s.shot?.at === s.version && !s.shot.told && s.shot.data.equals(data)) {
          const seconds = Math.round((Date.now() - s.shot.when) / 1000);
          // the image sent is this server's memory, not the caller's: a client that shortened its conversation has it no
          // more, and asks once more
          s.shot.told = true;
          return reply(
            `the screen has not changed since the last image, ${seconds} s ago: nothing new to see; asked once more, it is sent`,
            { unchanged: true, width: meta.w, height: meta.h, warnings: [] },
          );
        }
        const look = await s.current().catch(() => undefined);
        // a sheet over the app is in the picture: no look past the app on a phone, which took 4.5 s of an iPhone's after
        // typing. A simulator's is quick, and its reads by the helper have no sheet in them: a Face ID sheet went unsaid
        const fg = look ? await noticed(s, look, s.device.virtual) : '';
        s.pictured(data);
        const at = placed(size, meta.w, meta.h);
        return reply(
          `image ${meta.w}x${meta.h} px; ${at.said}${fg}${picturesHideNothing(ctx.policy)}`,
          {
            width: meta.w,
            height: meta.h,
            ...(at.scale && { scale: at.scale }),
            warnings: fg ? [fg.trim()] : [],
          },
          [imageOf({ meta, data })],
        );
      },
    }),
  ];
}
