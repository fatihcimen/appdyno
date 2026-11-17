import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import {
  decodePng,
  encodePng,
  esc,
  osName,
  paintRects,
  PAGE_MARK,
  renderScreen,
  reportProgress,
  type PixelRect,
  type Rect,
  type Screen,
} from '@appdyno/core';
import type { ServerContext } from './context.js';
import { redactLog } from './policy.js';
import { reportPage as page } from './report-page.js';
import { stepsIn, type Step } from './report-state.js';
import type { Session } from './session.js';

const SHOT_PX = 720;
const MAX_LOG_LINES = 1_000;
const MAX_CRASHES = 20;

type Clean = (s: string) => string;

const pre = (s: string) => `<pre>${esc(s)}</pre>`;

/** The red an element is outlined in. */
const MARK: [number, number, number] = [255, 59, 48];

/** A rect's four edges, `t` wide, just outside it: what marks an element and hides none of it. */
const edgesOf = ({ x, y, w, h }: PixelRect, t: number): PixelRect[] => [
  { x: x - t, y: y - t, w: w + 2 * t, h: t },
  { x: x - t, y: y + h, w: w + 2 * t, h: t },
  { x: x - t, y, w: t, h },
  { x: x + w, y, w: t, h },
];

/**
 * An image of the screen, painted over where an element holds a secret or a password: a JPEG where nothing had to be,
 * a PNG where something was. None where it cannot be painted. With `outline`, also `marked`: that image with the rect
 * outlined in red, a PNG, painted alike.
 */
export async function paintedShot(
  ctx: ServerContext,
  s: Session,
  screen: Screen,
  {
    maxPx = SHOT_PX,
    quality = 60,
    outline,
  }: { maxPx?: number; quality?: number; outline?: Rect } = {},
): Promise<{ data: Buffer; ext: 'jpg' | 'png'; marked?: Buffer } | undefined> {
  const units = screen.window?.w ?? s.device.hello?.screen.w;
  const secret = (t?: string) => !!t && ctx.policy.secrets.some((x) => x && t.includes(x));
  const hiding = screen.elements.flatMap((e) =>
    e.rect && (e.password || [e.text, e.label, e.placeholder].some(secret)) ? [e.rect] : [],
  );
  const plain =
    hiding.length === 0
      ? {
          data: (await s.device.screenshot({ format: 'jpeg', quality, maxPx })).data,
          ext: 'jpg' as const,
        }
      : undefined;
  // a mark is drawn on a PNG: where nothing was painted, one picture more is taken for it
  if (plain && !outline) return plain;
  // a picture that cannot be had for the mark leaves the plain one as it was
  const png = await s.device
    .screenshot({ format: 'png', quality: 100, maxPx })
    .catch(() => undefined);
  const img = png && decodePng(png.data);
  if (!img || !units) return plain;
  const k = img.width / units;
  const px = (r: Rect): PixelRect => ({ x: r.x * k, y: r.y * k, w: r.width * k, h: r.height * k });
  paintRects(img, hiding.map(px));
  const shot = plain ?? { data: encodePng(img), ext: 'png' as const };
  if (!outline) return shot;
  paintRects(img, edgesOf(px(outline), Math.max(2, Math.round(img.width / 200))), MARK);
  return { ...shot, marked: encodePng(img) };
}

/** That image as a report's file, by its path in the report. */
export async function reportShot(
  ctx: ServerContext,
  s: Session,
  screen: Screen,
  dir: string,
  name: string,
) {
  mkdirSync(join(dir, 'shots'), { recursive: true });
  const shot = await paintedShot(ctx, s, screen);
  if (!shot) return undefined;
  writeFileSync(join(dir, 'shots', `${name}.${shot.ext}`), shot.data);
  return `shots/${name}.${shot.ext}`;
}

function headSection(s: Session, since: number | undefined) {
  const hello = s.device.hello;
  return [
    `<header class="bar"><h1>${PAGE_MARK}appdyno <span>report</span></h1></header>`,
    `<p class="who">${esc(s.appId ?? hello?.model ?? s.device.serial)}</p>`,
    `<p class="facts">${esc(
      [
        `${s.device.serial}${hello ? `: ${hello.model}, ${osName(s.device.platform, hello.osVersion)}` : ''}`,
        since ? `from ${new Date(since).toISOString()}` : undefined,
        `to ${new Date().toISOString()}`,
      ]
        .filter(Boolean)
        .join(' · '),
    )}</p>`,
    `<p class="note">Listed secrets and what looks like a credential are hidden in the text. Images are painted over where an element holds a secret or is a password field; text drawn with no element behind it cannot be told, and a video is not painted over.</p>`,
  ];
}

function stepsSection(steps: Step[], since: number | undefined) {
  const out = [`<h2>Steps (${steps.length})</h2>`];
  if (steps.length === 0)
    out.push(
      `<p class="note">${since ? 'no step ran' : 'none kept: record_session with kind report keeps them'}</p>`,
    );
  steps.forEach((st, i) => {
    const words = [
      `<h3 id="s${i + 1}"><span class="n">${i + 1}</span>${esc(st.op)} <span class="${st.ok ? 'note' : 'bad'}">${st.ok ? st.at : `failed, ${st.at}`}</span></h3>`,
      pre(JSON.stringify(st.args)),
      pre(st.answer),
      ...(st.screen
        ? [`<details><summary>the screen after it</summary>${pre(st.screen)}</details>`]
        : []),
    ].join('');
    const shot = st.shot ? `<img alt="the screen after step ${i + 1}" src="${esc(st.shot)}">` : '';
    out.push(
      `<article class="step card${st.ok ? '' : ' failed'}"><div>${words}</div>${shot}</article>`,
    );
  });
  return out;
}

async function screenNowSection(ctx: ServerContext, s: Session, dir: string, clean: Clean) {
  const screen = await s.read().catch(() => undefined);
  if (!screen) return [];
  const shot = await reportShot(ctx, s, screen, dir, 'now').catch(() => undefined);
  return [
    `<h2>The screen now</h2>`,
    ...(shot ? [`<img alt="the screen" src="${esc(shot)}">`] : []),
    pre(renderScreen(screen.list, clean)),
  ];
}

function videoSection(steps: Step[], dir: string) {
  const inFolder = join(dir, 'video');
  const videos = [
    ...new Set([
      ...steps.flatMap((st) => (st.op === 'record' ? (st.files ?? []) : [])),
      // a recording the session's end stopped was no step
      ...(existsSync(inFolder) ? readdirSync(inFolder).map((f) => join(inFolder, f)) : []),
    ]),
  ];
  if (videos.length === 0) return [];
  return [
    `<h2>Video</h2>`,
    ...videos.map((v) =>
      !relative(dir, v).startsWith('..') && existsSync(v)
        ? `<video controls src="${esc(relative(dir, v))}"></video>`
        : `<p>${esc(existsSync(v) ? v : `${v} (not there)`)}</p>`,
    ),
  ];
}

async function logSection(s: Session, since: number | undefined, clean: Clean) {
  const app = s.appId;
  if (!app) return [`<h2>Log</h2>`, `<p class="note">no app selected: no log</p>`];
  const logs = await s.device
    .logs({
      app,
      level: 'info',
      maxLines: MAX_LOG_LINES,
      ...(since !== undefined && { since }),
    })
    .catch((e: unknown) => ({
      lines: [] as string[],
      source: '',
      note: e instanceof Error ? e.message : String(e),
    }));
  return [
    `<h2>Log</h2>`,
    `<p class="note">${esc(`${logs.lines.length} lines${logs.source ? ` from ${logs.source}` : ''}${logs.note ? `: ${logs.note}` : ''}`)}</p>`,
    ...(logs.lines.length ? [pre(logs.lines.map(clean).join('\n'))] : []),
  ];
}

async function crashSection(s: Session, since: number | undefined, clean: Clean) {
  const app = s.appId;
  if (!app) return [`<h2>Crashes</h2>`, `<p class="note">no app selected: no crash reports</p>`];
  const c = await s.device
    .crashes({ app, limit: MAX_CRASHES, ...(since !== undefined && { since }) })
    .catch((e: unknown) => ({
      reports: [],
      source: '',
      note: e instanceof Error ? e.message : String(e),
    }));
  return [
    `<h2>Crashes</h2>`,
    `<p class="note">${esc(`${c.reports.length} reports${c.source ? ` from ${c.source}` : ''}${c.note ? `: ${c.note}` : ''}`)}</p>`,
    ...c.reports.map((r) => pre(clean(`${r.at} ${r.reason}${r.detail ? `\n${r.detail}` : ''}`))),
  ];
}

/** The device's measurements since `since`, as they were stored. */
function measurementsSince(ctx: ServerContext, since: number) {
  const dir = ctx.measurementsDir;
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, unknown>];
      } catch {
        return [];
      }
    })
    .filter((m) => Date.parse(String(m.at)) >= since)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** Writes the report in `dir`: every section says what it has, or why it has nothing. */
export async function writeReport(
  ctx: ServerContext,
  s: Session,
  dir: string,
  since: number | undefined,
) {
  const clean = (t: string) => redactLog(ctx.policy, t);
  reportProgress(`writing the report in ${dir}`);
  mkdirSync(dir, { recursive: true });
  const steps = stepsIn(dir);
  const measured = since !== undefined ? measurementsSince(ctx, since) : [];
  const out = [
    ...headSection(s, since),
    ...stepsSection(steps, since),
    ...(steps.length === 0 ? await screenNowSection(ctx, s, dir, clean) : []),
    ...videoSection(steps, dir),
    ...(await logSection(s, since, clean)),
    ...(await crashSection(s, since, clean)),
    `<h2>Measurements (${measured.length})</h2>`,
    ...measured.map((m) => pre(clean(JSON.stringify(m, null, 1)))),
  ];
  const file = join(dir, 'index.html');
  writeFileSync(file, page(`appdyno report ${basename(dir)}`, out.join('\n')));
  return { file, steps: steps.length, measurements: measured.length };
}
