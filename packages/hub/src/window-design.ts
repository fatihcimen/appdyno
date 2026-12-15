import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  differenceLine,
  figmaLink,
  inCall,
  NEW_FIGMA_TOKEN,
  postFigmaComment,
  safeName,
  SAVE_FIGMA_TOKEN,
  type DesignBox,
  type DesignPlace,
  type DesignTold,
  type Device,
  type ViewerControl,
  type WindowControl,
} from '@appdyno/core';
import {
  designCompared,
  ownReach,
  redact,
  type DesignCompared,
  type ServerContext,
} from '@appdyno/ops';
import type { WindowSession } from './controls.js';
import { WINDOW, windowContext } from './measures.js';

/** What the pane is told in a person's words, which the window has in its own language too. */
export const DESIGN_SAY = {
  comparing: 'Comparing with the design',
  measuring: 'Not compared while a measure runs',
  noToken: 'No Figma token is saved',
  addToken: "Add one in Settings › Figma, or drop the frame's file here",
  newToken: 'Make a new token in Figma, then save it in Settings › Figma',
  posting: 'Posting in Figma',
  posted: 'Posted in Figma',
  noNode: 'This difference has no node in Figma to pin a comment to',
};

/** A box of the screen's units as parts of the screen. */
const partOf = (b: DesignBox | undefined, w: number, h: number): DesignPlace | undefined =>
  b && { x: b.x / w, y: b.y / h, w: b.w / w, h: b.h / h };

/** A comparison as the pane lists it and draws it: every difference, each with its boxes, its words cleaned. */
function told(ctx: ServerContext, r: DesignCompared, picture: string | undefined): DesignTold {
  const { c, frame, screen } = r;
  const { width: w, height: h } = screen;
  const clean = (s: string) => redact(ctx.policy, s);
  return {
    headline: clean(r.headline),
    frame: frame.frame,
    device: clean(r.device),
    unit: r.unit,
    compared: c.compared,
    matched: c.matched,
    below: c.below,
    rows: c.differences.map((d) => {
      const [onScreen, inDesign] = [partOf(d.boxes?.screen, w, h), partOf(d.boxes?.design, w, h)];
      return {
        kind: d.kind,
        label: clean(d.label),
        says: d.says.map(clean),
        confidence: d.confidence,
        line: clean(differenceLine(d)),
        ...(d.node && { node: d.node }),
        ...(onScreen && { screen: onScreen }),
        ...(inDesign && { design: inDesign }),
      };
    }),
    ...(picture && {
      picture,
      place: {
        x: c.moved.x / w,
        y: c.moved.y / h,
        w: (frame.frame.width * c.scale) / w,
        h: (frame.frame.height * c.scale) / h,
      },
    }),
    ...(r.drawn.refused && { noPicture: r.drawn.refused }),
    notCompared: c.notCompared,
    unread: frame.unread,
  };
}

/** What a refusal says to a person here: the agent's what-to-do is theirs, and a token's is Settings › Figma. */
function refusalOf(e: unknown) {
  const { message, hint } = e as Error & { hint?: unknown };
  if (hint === SAVE_FIGMA_TOKEN)
    return { ok: false, text: DESIGN_SAY.noToken, hint: DESIGN_SAY.addToken };
  const theirs = typeof hint === 'string' && hint.includes(NEW_FIGMA_TOKEN);
  return { ok: false, text: message, ...(theirs && { hint: DESIGN_SAY.newToken }) };
}

/**
 * A window's Design pane: a design's frame compared with the screen shown, as `check_screen` `design` compares it for
 * an agent, every difference told with where it stands; the frame's own picture a file of this user's alone, written
 * again at each compare. And a comment a person wrote, posted on their click, pinned to the node it is about.
 */
export function windowDesign(
  ctx: ServerContext,
  device: Device,
  session: () => Pick<WindowSession, 'tell'>,
  o: { measuring(): boolean },
) {
  // a frame's file the person dropped or typed is read where it is, as their own command line reads it
  let own: ServerContext | undefined;
  const context = () => (own ??= windowContext(ctx, device, ownReach(ctx.policy)));
  const picture = join(
    tmpdir(),
    `appdyno-design-${String(process.pid)}-${safeName(device.serial)}.png`,
  );
  /** The nodes of the frame last compared, by id: a comment is pinned to the middle of its node. */
  let nodes = new Map<string, { w: number; h: number }>();
  let last: Promise<void> = Promise.resolve();
  const tell = (m: Record<string, unknown>) =>
    session().tell({ op: 'answer', name: 'design', ...m });

  const compare = async ({ design }: ViewerControl<'designCompare'>) => {
    if (o.measuring()) {
      tell({ ok: false, text: DESIGN_SAY.measuring });
      return;
    }
    tell({ line: DESIGN_SAY.comparing });
    try {
      const progress = (line: string) => tell({ line });
      const r = await inCall({ client: WINDOW, progress }, () =>
        designCompared(context(), { design: design.trim(), picture: true }),
      );
      rmSync(picture, { force: true });
      if (r.drawn.png) writeFileSync(picture, r.drawn.png, { mode: 0o600 });
      nodes = new Map(r.frame.nodes.map((n) => [n.id, { w: n.w, h: n.h }]));
      const compared = told(ctx, r, r.drawn.png && picture);
      tell({ ok: true, text: compared.headline, compared });
    } catch (e) {
      tell(refusalOf(e));
    }
  };

  /** Only on a person's Post: the words they left, to the node the difference is of, and nowhere else. */
  const comment = async ({ link, message }: ViewerControl<'designComment'>) => {
    const at = figmaLink(link);
    if (!at?.nodeId) {
      tell({ posted: false, ok: false, text: DESIGN_SAY.noNode });
      return;
    }
    tell({ line: DESIGN_SAY.posting });
    try {
      const size = nodes.get(at.nodeId);
      await postFigmaComment(
        { fileKey: at.fileKey, nodeId: at.nodeId },
        message,
        size ? { x: size.w / 2, y: size.h / 2 } : { x: 0, y: 0 },
      );
      tell({ posted: true, ok: true, text: DESIGN_SAY.posted });
    } catch (e) {
      tell({ posted: false, ...refusalOf(e) });
    }
  };

  const controls: Record<string, (m: WindowControl) => Promise<void>> = {
    designCompare: (m) => compare(m as ViewerControl<'designCompare'>),
    designComment: (m) => comment(m as ViewerControl<'designComment'>),
  };

  return {
    /** A control of the pane; false: the message is another's. One at a time, in the order they came. */
    onWindow(m: WindowControl): boolean {
      const act = m.op === 'control' ? controls[m.name] : undefined;
      if (!act) return false;
      last = last.then(() => act(m)).catch((e: unknown) => tell(refusalOf(e)));
      return true;
    },

    /** The window closed: the frame's picture goes with it, and what the compare's session changed goes back. */
    async end() {
      rmSync(picture, { force: true });
      await own?.end().catch(() => undefined);
    },
  };
}
