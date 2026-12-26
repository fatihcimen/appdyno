import { z } from 'zod';

/** Android `a11y.read`: a text node's characters and how many of them are not shown (cut or ellipsized). */
export const TextClip = z.object({
  n: z.number().int(),
  chars: z.number().int(),
  hidden: z.number().int(),
});
export type TextClip = z.infer<typeof TextClip>;
/**
 * Android `a11y.read`: how the app draws a node, by its rendering info: a text's size in px and its unit
 * (`TypedValue`'s, API 30); from API 37 its text colour, its background where that is one colour, as signed
 * `0xAARRGGBB` ints, and its opacity, 0 to 1. Each absent where the app gives none; an ancestor of a text has no size.
 */
export const Rendering = z.object({
  n: z.number().int(),
  px: z.number().optional(),
  unit: z.number().int().optional(),
  text: z.number().int().optional(),
  bg: z.number().int().optional(),
  alpha: z.number().optional(),
});
export type Rendering = z.infer<typeof Rendering>;
/** Android `a11y.read`: a node's traversal hints as node indices (a screen reader reads `n` before `before`, after `after`). */
export const Traversal = z.object({
  n: z.number().int(),
  before: z.number().int().optional(),
  after: z.number().int().optional(),
});
export type Traversal = z.infer<typeof Traversal>;

/** The element an issue is about, as a tree node names it: class or type, id, description (label), text. */
export const IssueElement = z.object({
  c: z.string(),
  id: z.string().optional(),
  d: z.string().optional(),
  t: z.string().optional(),
});
export type IssueElement = z.infer<typeof IssueElement>;

/** The outcomes of W3C's ACT Rules Format 1.1. */
export const ActOutcome = z.enum(['failed', 'cantTell', 'passed', 'inapplicable', 'untested']);
export type ActOutcome = z.infer<typeof ActOutcome>;

/** How sure the measurement is: `cantTell` always comes with `needs-human`, `failed` with one of the other two. */
export const Confidence = z.enum(['certain', 'likely', 'needs-human']);
export type Confidence = z.infer<typeof Confidence>;

/**
 * `wcag`: a WCAG success criterion. `platform`: the platform's own guidance, never a WCAG failure. `bestPractice`:
 * neither.
 */
export const FindingClass = z.enum(['wcag', 'platform', 'bestPractice']);
export type FindingClass = z.infer<typeof FindingClass>;

/** What a scan is filtered and counted against: `wcag22-aa` where none is asked. */
export const STANDARDS = ['wcag22-aa', 'wcag21-aa', 'wcag20-aa', 'wcag22-aaa'] as const;
export const Standard = z.enum(STANDARDS);
export type Standard = z.infer<typeof Standard>;

/** The settings a sweep changes, one at a time. */
export const SWEEP_SETTINGS = ['text', 'dark', 'contrast', 'bold', 'landscape'] as const;
export const SweepSetting = z.enum(SWEEP_SETTINGS);
export type SweepSetting = z.infer<typeof SweepSetting>;
/**
 * A flow's own: the app started again in a pseudo-language, right to left or long, which a relaunch loses the screen
 * for, so `check_screen` takes neither.
 */
export const LOCALE_SETTINGS = ['rtl', 'long'] as const;
export const SweepVariant = z.object({
  setting: z.enum([...SWEEP_SETTINGS, ...LOCALE_SETTINGS]),
  value: z.string(),
});
export type SweepVariant = z.infer<typeof SweepVariant>;

/** What drew the element, and what said so: `unknown` by `none` is a usual answer, as no tree tells SwiftUI from UIKit. */
export const Origin = z.object({
  /** Core's frameworks, by their names there, and `unknown`. */
  framework: z.enum([
    'SwiftUI',
    'UIKit',
    'Compose',
    'Android views',
    'Flutter',
    'React Native',
    'web view',
    'unknown',
  ]),
  /**
   * `semantics-id`: Compose's own extra on the node. `view-probe`: the simulator probe's view and its module.
   * `class`: the element's class. `app`: the engine the app's package or bundle ships, Flutter's or React Native's,
   * which draws its screens but may share them with native ones. `screen`: what draws most of the screen.
   */
  by: z.enum(['semantics-id', 'view-probe', 'class', 'app', 'screen', 'none']),
});
export type Origin = z.infer<typeof Origin>;

/**
 * What to search the source for, never a place on the screen. `id`: an Android resource id or an iOS accessibility
 * identifier. `testTag`: Compose's. `label`: the words, secrets cleaned. `path`: the nearest ancestor with an id, then
 * `role:index`: the weakest, an anchor for the finding's id alone.
 */
export const ElementKey = z.object({
  kind: z.enum(['id', 'testTag', 'label', 'path']),
  value: z.string(),
});
export type ElementKey = z.infer<typeof ElementKey>;

/** The platform API a developer changes: never the words a label should say. */
export const Fix = z.object({
  api: z.string(),
  framework: Origin.shape.framework,
  /** Where the origin is unknown: the platform's other toolkit's API. */
  alt: z.string().optional(),
  /** What to search for, in the framework's words: `testTag("pay")`, `R.id.pay`. */
  grep: z.string().optional(),
});
export type Fix = z.infer<typeof Fix>;

const contrast = z.object({
  kind: z.literal('contrast'),
  ratio: z.number(),
  /** 4.5, 3 (large text, or what is not text) or 7 (AAA). */
  need: z.number(),
  /** `#RRGGBB` in sRGB, for a person to read. */
  fg: z.string(),
  bg: z.string(),
  /**
   * `declared-text`: the text's colour is declared, and its background is from the pixels or an ancestor. `design`: both
   * are a design frame's own, as it declares them.
   */
  colours: z.enum(['declared', 'pixels', 'declared-text', 'design']),
  /**
   * The picture's, as read. Absent: the profile was not read, and the values are of sRGB, as WCAG's relative luminance
   * (note 3) has them where no other colour space is known. `unknown`: one this tool does not read, its values taken as
   * sRGB's, for a person.
   */
  profile: z.enum(['sRGB', 'Display P3', 'untagged', 'unknown']).optional(),
  /** The ratios against the worst and the best background seen. */
  bgRange: z.tuple([z.number(), z.number()]).optional(),
  /** The strokes never reach their own colour, as a thin font's do not: the true ratio is this or higher. */
  lowerBound: z.boolean().optional(),
  /** Where the colours are declared: what the picture gave, which they are checked against. */
  pixels: z.object({ ratio: z.number(), bg: z.string() }).optional(),
  /** The ratio is of a second ink beside the main one, as a link, an icon, a caret or another shade: the main ink's. */
  other: z.object({ ratio: z.number(), fg: z.string() }).optional(),
  /** The size at the default text size, where known. */
  textPt: z.number().optional(),
  /** Whether the text is bold, where its weight is known: from 18.662 to 23.994 pt or dp, bold text is large. */
  bold: z.boolean().optional(),
  /** `bounded`: the frame is under 18.662 pt or dp, so the text in it is not large. */
  textSize: z.enum(['declared', 'bounded', 'unknown']),
});

/** The measures a driver and a rule give alike. */
const measures = [
  z.object({
    kind: z.literal('target'),
    width: z.number(),
    height: z.number(),
    unit: z.enum(['pt', 'dp']),
    hit: z.enum(['accessibility-frame', 'view-bounds', 'touch-delegate']),
    /** `clear`: no other target within the 24 pt or dp circle; else what the circle meets. */
    spacing: z.union([z.literal('clear'), z.object({ meets: z.string() })]).optional(),
  }),
  z.object({ kind: z.literal('clip'), chars: z.number().int(), hidden: z.number().int() }),
  /** `grown` 1 is a text that kept its size at `size`. */
  z.object({ kind: z.literal('resize'), grown: z.number(), size: z.string() }),
  /** `changed`: the share of the app window's pixels that changed under the setting. */
  z.object({ kind: z.literal('setting'), setting: SweepSetting, changed: z.number() }),
  z.object({
    kind: z.literal('orientation'),
    asked: z.string(),
    laidOut: z.enum(['portrait', 'landscape']),
  }),
  /** The platform audit's own detailed words, whole. */
  z.object({ kind: z.literal('platform'), detail: z.string() }),
] as const;

/** What was measured, never rounded: sizes in pt (iOS) or dp (Android). */
export const A11yMeasured = z.discriminatedUnion('kind', [contrast, ...measures]);
export type A11yMeasured = z.infer<typeof A11yMeasured>;

/**
 * What a driver measured, before any rule: a contrast has no `need` and no `textSize` yet, as whether its text is large
 * is the rule's to say.
 */
export const Observed = z.discriminatedUnion('kind', [
  contrast.partial({ need: true, textSize: true }),
  ...measures,
]);
export type Observed = z.infer<typeof Observed>;

/** A threshold as one reading has it, where the readings differ: text between 18 and 24 pt. */
export const Reading = z.object({
  name: z.enum(['wcag2ict', 'apple-hig', 'android-checks']),
  largeText: z.boolean(),
  need: z.number(),
  outcome: z.enum(['failed', 'passed']),
});
export type Reading = z.infer<typeof Reading>;

/** One finding: an issue as 1.3.1 gave it (`type`, `rule`, `message`, `label`, `rect`), and what the rules said of it. */
export const A11yFinding = z.object({
  /** The kind 1.3.1 named: `contrast`, `hitRegion`; a new rule may add one. */
  type: z.string(),
  /** The rule's id, as the standards table names it: `text-contrast`. */
  rule: z.string(),
  /** One line, its values cut toward the failing side, never rounded. */
  message: z.string(),
  label: z.string().optional(),
  /** Where the element is, as the library gives a place; none where it is gone. */
  rect: z
    .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
    .optional(),
  element: IssueElement.optional(),
  /** 4 base32 characters, 6 where two findings of one scan would share them: the same after its own fix. */
  id: z.string(),
  outcome: z.enum(['failed', 'cantTell']),
  confidence: Confidence,
  class: FindingClass,
  /** WCAG criteria, by number (`1.4.3`); none for `platform` and `bestPractice`. */
  criteria: z.array(z.string()),
  /** The AAA criteria it also misses. */
  advisory: z.array(z.string()).optional(),
  /** Where a `platform` or `bestPractice` finding comes from, in words. */
  guidance: z.string().optional(),
  key: ElementKey.optional(),
  measured: A11yMeasured.optional(),
  readings: z.array(Reading).optional(),
  /** The exceptions looked at, and the ones left to a person: `equivalent control`, `essential`. */
  exceptions: z.object({ checked: z.array(z.string()), open: z.array(z.string()) }).optional(),
  origin: Origin.optional(),
  fix: Fix.optional(),
  source: z.enum(['appdyno', 'apple-audit']),
  /** The setting it was found under; absent for the screen as it was. */
  variant: SweepVariant.optional(),
  /** Against the last scan of this app. */
  verdict: z.enum(['new', 'stillFailing']).optional(),
  /** Against a baseline file: in it (`known`), let through by a waiver in it, or neither. */
  baseline: z.enum(['new', 'known', 'waived']).optional(),
  /** Across a flow: how many screens it was found on. */
  screens: z.number().int().optional(),
});
export type A11yFinding = z.infer<typeof A11yFinding>;

/**
 * Why an element was not measured: cut by an edge, covered by what is drawn over it, off the screen, in a secure
 * window, under a colour filter or colours not known (a profile not read, a filter that could not be read), too small
 * to read, or nothing in it read apart from its background (`unread`: too faint, outside its middle, or a picture).
 */
export const NotMeasuredWhy = z.enum([
  'cut',
  'covered',
  'off-screen',
  'secure',
  'colours-altered',
  'colours-unknown',
  'too-small',
  'unread',
]);
export type NotMeasuredWhy = z.infer<typeof NotMeasuredWhy>;

/** What one rule did in a scan: `passed` and `inapplicable` are counted here alone, never said of an element. */
export const RuleCount = z.object({
  rule: z.string(),
  /** The rule's own version: a scan is compared with one of another version of a rule for none of its findings. */
  version: z.number().int(),
  ran: z.boolean(),
  why: z.string().optional(),
  targets: z.number().int(),
  failed: z.number().int(),
  cantTell: z.number().int(),
  passed: z.number().int(),
  inapplicable: z.number().int(),
  notMeasured: z.number().int(),
});
export type RuleCount = z.infer<typeof RuleCount>;

/**
 * A scan against a baseline file a project keeps: its findings new, known and waived, the file's that are fixed (their
 * element here, their rule run, the finding gone), and waivers that would have let one through but ran out.
 */
export const BaselineSummary = z.object({
  file: z.string(),
  new: z.array(z.string()),
  known: z.number().int(),
  waived: z.number().int(),
  fixed: z.array(z.string()),
  /** By id, or rule and anchor, with the day each ran out. */
  expired: z.array(z.string()),
  /** What the scan wrote into it: ids put in, and ids taken out, as fixed or waived now. */
  written: z.object({ added: z.array(z.string()), removed: z.array(z.string()) }).optional(),
});
export type BaselineSummary = z.infer<typeof BaselineSummary>;

/** A whole scan: what the library's audit gives, and what a folder keeps as `scan.json`. */
export const A11yScan = z.object({
  standard: Standard,
  platform: z.enum(['ios', 'android']),
  device: z.object({
    serial: z.string(),
    os: z.string(),
    model: z.string().optional(),
    virtual: z.boolean(),
  }),
  app: z.object({ id: z.string(), version: z.string().optional() }).optional(),
  /** ISO time. */
  at: z.string(),
  /** The conditions it ran under, by their `set_device` names. */
  settings: z.record(z.string(), z.string()),
  /** The findings: the name is 1.3.1's. */
  issues: z.array(A11yFinding),
  rules: z.array(RuleCount),
  /** Every criterion the standard counts, with the outcome its findings and rules add up to. */
  criteria: z.array(z.object({ sc: z.string(), outcome: ActOutcome })),
  tested: z.array(z.string()),
  untested: z.array(z.string()),
  /** What no rule could measure, counted and never a finding. */
  notMeasured: z.array(z.object({ why: NotMeasuredWhy, count: z.number().int() })),
  /** Against the last scan of this app: finding ids by verdict, or that it was of another screen. */
  compared: z
    .union([
      z.object({
        at: z.string(),
        fixed: z.array(z.string()),
        stillFailing: z.array(z.string()),
        new: z.array(z.string()),
        gone: z.array(z.string()),
      }),
      z.object({ at: z.string(), otherScreen: z.literal(true) }),
    ])
    .optional(),
  baseline: BaselineSummary.optional(),
  sweep: z
    .object({
      ran: z.array(
        SweepVariant.extend({
          outcome: z.enum(['checked', 'not-set', 'screen-changed', 'failed']),
          why: z.string().optional(),
        }),
      ),
      restored: z.array(z.string()),
      notRestored: z.array(z.string()),
      /** A stop ended it: what was checked before stands, and the rest was not tried. */
      stopped: z.boolean().optional(),
    })
    .optional(),
  truncated: z.boolean(),
  elapsedMs: z.number(),
  /** Where `dir` kept the scan: `screen` is absent where the device gave no PNG. */
  files: z
    .object({ scan: z.string(), screen: z.string().optional(), crops: z.string() })
    .optional(),
});
export type A11yScan = z.infer<typeof A11yScan>;
