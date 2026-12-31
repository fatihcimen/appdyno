import { FRAMEWORKS } from '@appdyno/core';
import { Contents } from '@appdyno/flows';
import { PLATFORMS } from '@appdyno/protocol';
import { z } from 'zod';

/**
 * The structured part of every tool's answer: a short summary a program can read (what was done, how
 * the screen changed, the measurement's numbers). The MCP server puts the answer's text beside it, as `text`, as a
 * client may show the structured content alone: no summary here has a `text` of its own.
 */
const Changes = z.object({
  added: z.number().int(),
  removed: z.number().int(),
  changed: z.number().int(),
});

/** What a recorder or a capture needs to find its own again, from another process. */
export const Handle = z.record(z.string(), z.union([z.string(), z.number()]));

export const ActionOut = z.object({
  done: z.string(),
  /** How the screen after the action is given in the text. */
  screen: z.enum(['none', 'unchanged', 'diff', 'full']),
  changes: Changes.optional(),
  elements: z.number().int().optional(),
  foreground: z.string().optional(),
  settled: z.boolean().optional(),
  /** From the action to the settled screen, as the device timed it. */
  settleMs: z.number().optional(),
  /** Whether the screen differs from before the action, layout or text; absent when unknown. */
  changed: z.boolean().optional(),
  /** What is known to keep the screen busy, when it did not settle. */
  busy: z.array(z.string()).optional(),
  /** Whether the on-screen keyboard is open. */
  open: z.boolean().optional(),
  /** `answer_alert` with no answer. */
  alert: z
    .object({
      texts: z.array(z.string()),
      buttons: z.array(z.object({ label: z.string(), x: z.number(), y: z.number() })),
    })
    .optional(),
  /** `answer_alert`: the label of the button it pressed. */
  answered: z.string().optional(),
  /** `press_key hide_keyboard`: it was open and closed. */
  closed: z.boolean().optional(),
  /** `swipe_screen until`: what it looked for is on the screen. */
  found: z.boolean().optional(),
  /** `launch_app`: the app ran before, and came to the front on the screen it was on; absent when unknown. */
  wasRunning: z.boolean().optional(),
  moving: z.boolean().optional(),
  warnings: z.array(z.string()),
  code: z.string().optional(),
  hint: z.string().optional(),
});
export type ActionOut = z.infer<typeof ActionOut>;

const Place = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

/** One element of the tree as read, for `read_screen raw`: what the folded list leaves out, places and parents. */
export const RawNode = z.object({
  ref: z.string().optional(),
  type: z.string(),
  label: z.string().optional(),
  text: z.string().optional(),
  identifier: z.string().optional(),
  placeholder: z.string().optional(),
  rect: Place.optional(),
  /** Index of the parent in `nodes`; none for a root. */
  parent: z.number().int().optional(),
  flags: z.array(z.string()),
});

/** One native view, for `read_screen views raw`: as the device read it, its words cleaned. */
const ViewNode = z.object({
  class: z.string(),
  rect: Place,
  id: z.string().optional(),
  label: z.string().optional(),
  text: z.string().optional(),
  hidden: z.boolean().optional(),
  alpha: z.number().optional(),
  flags: z.array(z.string()).optional(),
  controller: z.string().optional(),
  /** Index of the parent in `views`; none for a window's root. */
  parent: z.number().int().optional(),
  /** With a selector, the constraints that place the view it names, a line each. */
  constraints: z.array(z.string()).optional(),
  /** Whose API the app changes it through, where the device tells: `SwiftUI`, `UIKit`, `Compose`, `Android views`. */
  origin: z.enum(FRAMEWORKS).optional(),
  part: z.enum(['view', 'modifier', 'made', 'host', 'layer', 'system']).optional(),
  /** Where it was read, when not in the platform's own walk of views. */
  from: z.enum(['swiftui', 'semantics', 'slots']).optional(),
  representable: z.string().optional(),
  /** Its four corners in tap units, x then y, where it is turned or scaled. */
  quad: z.array(z.number()).length(8).optional(),
  /** What its ancestors' clipping leaves of it on the screen. */
  clip: Place.optional(),
  /** When it is painted, 0 at the back. */
  order: z.number().int().optional(),
  paints: z.boolean().optional(),
  modifiers: z.array(z.string()).optional(),
  /** On a layer SwiftUI drew a view into: that view's index in `views`. */
  drawn: z.number().int().optional(),
});

/** A Flutter app's own widget, for `read_screen views raw`: the element that shows its words, and that element's place. */
const WidgetNode = z.object({
  type: z.string(),
  /** Where the app's code made it: its file, from the package's `lib/`, and the line. */
  source: z.string().optional(),
  text: z.string().optional(),
  ref: z.string().optional(),
  rect: Place.optional(),
  /** Index of the parent in `widgets`. */
  parent: z.number().int().optional(),
});

/** With views, `elements` counts the views, and `framework` names what draws most of them. */
export const ScreenOut = z.object({
  elements: z.number().int(),
  foreground: z.string().optional(),
  warnings: z.array(z.string()),
  nodes: z.array(RawNode).optional(),
  framework: z.string().optional(),
  views: z.array(ViewNode).optional(),
  widgets: z.array(WidgetNode).optional(),
});

export const FindOut = z.object({
  matches: z.array(
    z.object({
      ref: z.string(),
      role: z.string(),
      label: z.string(),
      id: z.string().optional(),
      x: z.number(),
      y: z.number(),
      enabled: z.boolean(),
      checked: z.boolean(),
      selected: z.literal(true).optional(),
      focused: z.boolean(),
      value: z.string().optional(),
      bounds: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
    }),
  ),
});

export const WaitOut = z.object({
  met: z.boolean(),
  gone: z.boolean(),
  found: z.object({ ref: z.string(), label: z.string() }).optional(),
  screen: z.enum(['none', 'unchanged', 'diff', 'full']),
});

export const DevicesOut = z.object({
  devices: z.array(
    z.object({
      serial: z.string(),
      state: z.string(),
      /** Whether it is up and answers: its state's own word differs by platform. */
      ready: z.boolean().optional(),
      model: z.string().optional(),
      kind: z.enum(['phone', 'simulator', 'emulator']),
      /** The USB port a phone is on, by its path. */
      port: z.string().optional(),
      /** How an iPhone is driven when it is opened: by appdyno's runner, or with nothing installed. */
      drive: z.enum(['bare', 'runner']).optional(),
      allowed: z.boolean(),
      selected: z.boolean(),
      /** Held by this session beside the selected one, which a tool's `device` names. */
      held: z.boolean().optional(),
      /** A passcode is saved for it: that it is, and never the passcode. */
      passcode: z.literal(true).optional(),
      /** The name the device was held by, given with `use_device` `as`. */
      as: z.string().optional(),
      heldBy: z
        .object({
          pid: z.number(),
          tool: z.string(),
          since: z.string(),
          /** Its last call on the device, kept at most once a minute: none from a holder before 1.3.3. */
          lastCall: z.string().optional(),
        })
        .optional(),
      /** A device of the pool, with how many wait for one of its kind. */
      pool: z.object({ waiting: z.number().int() }).optional(),
      /** What a person must do before it can be driven. */
      blocked: z.object({ need: z.string(), title: z.string(), fix: z.string() }).optional(),
    }),
  ),
  /** How many more are connected that this server may not drive: none of them is named. */
  notAllowed: z.number().int().optional(),
  /** Asked with `cloud`: what the device services offer. */
  offered: z
    .array(z.object({ id: z.string(), platform: z.enum(PLATFORMS), busy: z.boolean().optional() }))
    .optional(),
});

export const DeviceOut = z.object({
  serial: z.string(),
  model: z.string(),
  os: z.string(),
  sdk: z.number().int().optional(),
  /** As it stands now: no rotation where nothing read one since the hello. */
  screen: z.object({
    w: z.number(),
    h: z.number(),
    density: z.number(),
    rotation: z.number().optional(),
  }),
  agentVersion: z.string(),
  foreground: z.string().optional(),
  agentStarted: z.boolean().optional(),
  app: z.string().optional(),
  /** How long `use_device` waited in line for it, in ms, where it was leased or waited for. */
  queuedMs: z.number().optional(),
  /** The name it is held by, and whether it is the selected one, where `use_device` gave it one. */
  as: z.string().optional(),
  selected: z.boolean().optional(),
});

export const ScreenshotOut = z.object({
  /** The last image still holds, and none is sent: asked once more, it is. */
  unchanged: z.literal(true).optional(),
  width: z.number().int(),
  height: z.number().int(),
  scale: z.number().optional(),
  warnings: z.array(z.string()),
  file: z.string().optional(),
  motion: z.object({ frames: z.number(), noisy: z.boolean(), regions: z.number() }).optional(),
});

export const DoneOut = z.object({ done: z.string() });

export const VisualOut = z.object({
  done: z.string(),
  file: z.string(),
  same: z.boolean().optional(),
  percent: z.number().optional(),
  differing: z.number().optional(),
});

export const DesignOut = z.object({
  done: z.string(),
  same: z.boolean(),
  differences: z.array(
    z.object({
      kind: z.enum(['differs', 'missing', 'extra']),
      node: z
        .object({
          id: z.string(),
          type: z.string(),
          name: z.string().optional(),
          link: z.string().optional(),
        })
        .optional(),
      element: z.object({ ref: z.string(), role: z.string() }).optional(),
      label: z.string(),
      says: z.array(z.string()),
      confidence: z.enum(['certain', 'likely', 'needs-human']),
    }),
  ),
  /** Differences past the ones listed. */
  more: z.number().int().optional(),
  /** What `dir` keeps: `overlay.png`, `onion.png` where the frame's picture is at hand, `diff.json`. */
  files: z.array(z.string()).optional(),
});

export const ReactNativeOut = z.object({
  done: z.string(),
  targets: z.array(z.object({ id: z.string(), title: z.string().optional() })).optional(),
  lines: z.number().int().optional(),
  dropped: z.number().int().optional(),
  /** Whether the dev menu was seen on the screen after it was asked for. */
  shown: z.boolean().optional(),
});

const Box = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
/** An element's four boxes by CSS's names, outermost first. */
const Boxes = z.object({ margin: Box, border: Box, padding: Box, content: Box });

export const WebOut = z.object({
  done: z.string().optional(),
  page: z.string().optional(),
  pages: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        url: z.string(),
        app: z.string().optional(),
        visible: z.boolean().optional(),
      }),
    )
    .optional(),
  elements: z
    .array(
      z.object({
        tag: z.string(),
        text: z.string(),
        role: z.string().optional(),
        selector: z.string().optional(),
        x: z.number(),
        y: z.number(),
      }),
    )
    .optional(),
  matches: z
    .array(
      z.object({
        tag: z.string(),
        selector: z.string().optional(),
        inline: z.string().optional(),
        boxes: Boxes.optional(),
        tap: Boxes.optional(),
        computed: z.record(z.string(), z.string()),
      }),
    )
    .optional(),
  more: z.number().optional(),
});

export const ReportOut = z.object({
  done: z.string(),
  dir: z.string(),
  file: z.string().optional(),
  steps: z.number().int().optional(),
  timeline: z.string().optional(),
  timelineBytes: z.number().int().optional(),
  /** The pages a flight recorder kept. */
  saved: z.array(z.string()).optional(),
  /** What a report's folder holds, to read before it is sent to anyone. */
  contents: Contents.optional(),
});

export const RecordOut = z.object({
  done: z.string(),
  files: z.array(z.string()),
  since: z.string().optional(),
  durationMs: z.number().optional(),
  frames: z.number().int().optional(),
  note: z.string().optional(),
});

export const MirrorOut = z.object({
  done: z.string(),
  mirrors: z.array(z.record(z.string(), z.unknown())),
});

export const HandOffOut = z.object({
  done: z.string(),
  by: z.enum(['person', 'screen', 'timeout']),
  /** The person said that they cannot do it. */
  cannot: z.boolean().optional(),
  waitedMs: z.number(),
});

/** `launch` answers with the screen it brings, as an action does. */
export const AppOut = ActionOut.partial().extend({
  done: z.string(),
  apps: z
    .array(
      z.object({ id: z.string(), name: z.string().optional(), version: z.string().optional() }),
    )
    .optional(),
  state: z.enum(['not_installed', 'stopped', 'running', 'foreground']).optional(),
  /** The id an install put on the device, which a launch takes. */
  app: z.string().optional(),
  /** What an install with no package offers: the builds found on this Mac, those the device takes first. */
  builds: z
    .array(
      z.object({
        path: z.string(),
        name: z.string(),
        kind: z.enum(['simulator', 'iphone', 'apk', 'aab']),
        at: z.string(),
        fits: z.boolean(),
      }),
    )
    .optional(),
});

export const VirtualOut = z.object({
  done: z.string(),
  devices: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        state: z.enum(['running', 'stopped']),
        serial: z.string().optional(),
        startedHere: z.boolean(),
        /** One of appdyno's pool, which its commands manage. */
        pool: z.boolean().optional(),
      }),
    )
    .optional(),
  serial: z.string().optional(),
  /** What a simulator or emulator is made of: here with the bytes it takes, or to download with its size. */
  systems: z
    .array(
      z.object({
        kind: z.enum(['simulator', 'emulator']),
        id: z.string(),
        /** The short name `download` and `create` take. */
        name: z.string(),
        bytes: z.number().optional(),
        download: z.number().optional(),
      }),
    )
    .optional(),
  /** A download still going on, as it last said, and how far along from 0 to 1 where that is known. */
  downloading: z.object({ said: z.string(), done: z.number().optional() }).optional(),
});

export const SettingOut = z.object({
  done: z.string(),
  value: z.string().optional(),
  changed: z.record(z.string(), z.string()).optional(),
  notRestored: z.array(z.string()).optional(),
  /** What the device reads, after it, of each condition the call set or put back. */
  reads: z.record(z.string(), z.string()).optional(),
  /** Of a preset: what is no condition or the device cannot set, and what failed, each with why. */
  skipped: z.array(z.string()).optional(),
  failed: z.array(z.string()).optional(),
});
