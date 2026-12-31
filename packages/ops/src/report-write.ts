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
import { holdsLines, type Contents } from '@appdyno/flows';
import type { ServerContext } from './context.js';
import { contentsOf, filesUnder } from './flow/test-record.js';
import {
  everyOf,
  stepOfAction,
  tiesOf,
  timedOf,
  type Named,
  type Tie,
  type Timed,
} from './network-ties.js';
import { redactLog } from './policy.js';
import { reportPage as page } from './report-page.js';
import { reproOf } from './repro-page.js';
import { stepsIn, type Step } from './report-state.js';
import type { Session } from './session.js';

const SHOT_PX = 720;
const MAX_LOG_LINES = 1_000;
const MAX_CRASHES = 20;

type Clean = (s: string) => string;

const pre = (s: string) => `<pre>${esc(s)}</pre>`;

/** The red an element is outlined in. */
const MARK: [number, number, number] = [255, 59, 48];

/** The ending of a PNG nothing was painted on: a phone of a device service gives no JPEG, which else says so. */
const PLAIN_PNG = 'plain.png' as const;

/** Whether a picture of a report's was painted over, by its name. */
export const isPainted = (file: string) => file.endsWith('.png') && !file.endsWith(PLAIN_PNG);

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
): Promise<{ data: Buffer; ext: 'jpg' | 'png' | typeof PLAIN_PNG; marked?: Buffer } | undefined> {
  const units = screen.window?.w ?? s.device.hello?.screen.w;
  const secret = (t?: string) => !!t && ctx.policy.secrets.some((x) => x && t.includes(x));
  const hiding = screen.elements.flatMap((e) =>
    e.rect && (e.password || [e.text, e.label, e.placeholder].some(secret)) ? [e.rect] : [],
  );
  const shown =
    hiding.length === 0 ? await s.device.screenshot({ format: 'jpeg', quality, maxPx }) : undefined;
  const plain = shown && {
    data: shown.data,
    ext: shown.meta.format === 'png' ? PLAIN_PNG : ('jpg' as const),
  };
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

function headSection(
  s: Session,
  since: number | undefined,
  contents: Contents,
  repro: string[] | undefined,
) {
  const hello = s.device.hello;
  return [
    `<header class="bar"><h1>${PAGE_MARK}appdyno <span>${repro ? 'reproduction' : 'report'}</span></h1></header>`,
    ...(repro ?? [`<p class="who">${esc(s.meantApp ?? hello?.model ?? s.device.serial)}</p>`]),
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
    '<h2>What this folder holds</h2>',
    `<ul class="note">${holdsLines(contents)
      .map((l) => `<li>${esc(l)}</li>`)
      .join('')}</ul>`,
  ];
}

/** A request as a step's card lists it: its id, what it asked of where, and how it ended once that was seen. */
const requestLine = (r: Named) =>
  `${r.id} ${r.method} ${r.place}${r.inFlight ? ' in flight' : r.failed ? ' failed' : r.status ? ` ${r.status}` : ''}`;

/**
 * The requests the actions of each step began, those this process kept: an action begins while its step's call runs,
 * and is under one step alone.
 */
function requestsOf(steps: Step[], ties: readonly Tie[]) {
  const spans = steps.map((st) => ({ began: st.began, at: Date.parse(st.at) }));
  const each = steps.map((): Named[] => []);
  for (const t of ties) each[stepOfAction(spans, t.at)]?.push(...t.requests);
  return each;
}

/** What came at regular intervals while the steps ran, said once: it is under no step, as none began it. */
function timedNote(steps: Step[], timed: readonly Timed[], clean: Clean) {
  const [from, to] = [steps[0]?.began ?? 0, Date.parse(steps.at(-1)?.at ?? '')];
  const during = timed.filter((t) => t.last >= from && t.first <= to);
  if (during.length === 0) return [];
  const said = during.map(
    (t) =>
      `${[t.method, t.place, t.operation].filter(Boolean).join(' ')} ${everyOf(t.everyMs)}, ${t.ids.length} ${t.ids.length === 1 ? 'request' : 'requests'}`,
  );
  return [
    `<p class="note">${esc(clean(`asked by the app at regular intervals, by no step: ${said.join('; ')}`))}</p>`,
  ];
}

function stepsSection(
  steps: Step[],
  since: number | undefined,
  { ties, timed }: { ties: readonly Tie[]; timed: readonly Timed[] },
  clean: Clean,
) {
  const out = [
    `<h2>Steps (${steps.length})</h2>`,
    ...(steps.length > 0 ? timedNote(steps, timed, clean) : []),
  ];
  if (steps.length === 0)
    out.push(
      `<p class="note">${since ? 'no step ran' : 'none kept: record_session with kind report keeps them'}</p>`,
    );
  const requests = requestsOf(steps, ties);
  steps.forEach((st, i) => {
    const requested = requests[i] ?? [];
    const words = [
      `<h3 id="s${i + 1}"><span class="n">${i + 1}</span>${esc(st.op)} <span class="${st.ok ? 'note' : 'bad'}">${st.ok ? st.at : `failed, ${st.at}`}</span></h3>`,
      pre(JSON.stringify(st.args)),
      pre(st.answer),
      ...(requested.length > 0
        ? [
            `<p class="note">${esc(clean(`requests: ${requested.map(requestLine).join(', ')}`))}</p>`,
          ]
        : []),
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
  const app = s.meantApp;
  if (!app) return { n: 0, html: [`<h2>Log</h2>`, `<p class="note">no app selected: no log</p>`] };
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
  return {
    n: logs.lines.length,
    html: [
      `<h2>Log</h2>`,
      `<p class="note">${esc(`${logs.lines.length} lines${logs.source ? ` from ${logs.source}` : ''}${logs.note ? `: ${logs.note}` : ''}`)}</p>`,
      ...(logs.lines.length ? [pre(logs.lines.map(clean).join('\n'))] : []),
    ],
  };
}

async function crashSection(s: Session, since: number | undefined, clean: Clean) {
  const app = s.meantApp;
  if (!app)
    return {
      n: 0,
      first: undefined,
      html: [`<h2>Crashes</h2>`, `<p class="note">no app selected: no crash reports</p>`],
    };
  const c = await s.device
    .crashes({ app, limit: MAX_CRASHES, ...(since !== undefined && { since }) })
    .catch((e: unknown) => ({
      reports: [],
      source: '',
      note: e instanceof Error ? e.message : String(e),
    }));
  return {
    n: c.reports.length,
    first: c.reports.at(-1)?.reason,
    html: [
      `<h2>Crashes</h2>`,
      `<p class="note">${esc(`${c.reports.length} reports${c.source ? ` from ${c.source}` : ''}${c.note ? `: ${c.note}` : ''}`)}</p>`,
      ...c.reports.map((r) => pre(clean(`${r.at} ${r.reason}${r.detail ? `\n${r.detail}` : ''}`))),
    ],
  };
}

/** The reason of the app's newest crash since `since`, where there was one. */
const crashSince = async (s: Session, since: number | undefined) =>
  since === undefined || !s.meantApp
    ? undefined
    : (await s.device.crashes({ app: s.meantApp, since, limit: 1 }).catch(() => undefined))
        ?.reports[0]?.reason;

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

/**
 * Writes the report in `dir`: every section says what it has, or why it has nothing, and its head what the folder holds,
 * counted as a test run's is. The screens, the log and the crash reports are text in the page, and counted as such.
 * In a reproduction's folder it is the reproduction's page, from when the folder began, with its record beside it.
 */
export async function writeReport(
  ctx: ServerContext,
  s: Session,
  dir: string,
  asked: number | undefined,
) {
  const clean = (t: string) => redactLog(ctx.policy, t);
  reportProgress(`writing the report in ${dir}`);
  mkdirSync(dir, { recursive: true });
  const repro = reproOf(dir, clean, ctx.policy.secrets.length);
  const since = asked ?? repro?.since;
  const steps = stepsIn(dir);
  const measured = since !== undefined ? measurementsSince(ctx, since) : [];
  const now = steps.length === 0 ? await screenNowSection(ctx, s, dir, clean) : [];
  const log = await logSection(s, since, clean);
  const crashes = await crashSection(s, since, clean);
  const contents: Contents = {
    ...contentsOf(dir, [], ctx.policy.secrets.length),
    // each of its pictures is a PNG where it was painted over
    painted: filesUnder(join(dir, 'shots')).filter(isPainted).length,
    trees: steps.filter((st) => st.screen).length + (now.length > 0 ? 1 : 0),
    logs: log.n > 0 ? 1 : 0,
    crashes: crashes.n,
  };
  const told = repro?.told(crashes.first, await crashSince(s, repro.replayed));
  const out = [
    ...headSection(s, since, contents, told?.head),
    ...stepsSection(
      steps,
      since,
      { ties: tiesOf(s.device.serial), timed: timedOf(s.device.serial) },
      clean,
    ),
    ...now,
    ...videoSection(steps, dir),
    ...log.html,
    ...crashes.html,
    `<h2>Measurements (${measured.length})</h2>`,
    ...measured.map((m) => pre(clean(JSON.stringify(m, null, 1)))),
  ];
  const file = join(dir, 'index.html');
  const text = page(`appdyno report ${basename(dir)}`, out.join('\n'));
  writeFileSync(file, text);
  told?.save(text);
  return { file, steps: steps.length, measurements: measured.length, contents };
}
