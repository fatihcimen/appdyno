import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { viewerFiles, viewerSource } from '@appdyno/testing/viewer-sources.js';

const viewer = join(import.meta.dirname, '../../../mac/Viewer');

/** A row of the Mac app's words tables: its English, as written in the source, then its Turkish. */
const ROW = /\{\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\}/g;

/**
 * What a person reads in the Mac app is never what an agent or a terminal is given (WR6): no tool's id, no command
 * line's flag, no command to type at one, no process id, and none of the words the glossary in docs/reference/mirror-details.md retired for a person's:
 * probe, runner, Let Go, Held, Put Back, Read Again, Check Again, Measure Around, device agent. Every word a window shows is
 * a row here, as `words.test.ts` holds it, so a row is where one comes back.
 */
const RULES = {
  // the app is Appdyno: `appdyno` is its command, and part of a path, an id or a folder's name
  name: /(?<![\w./-])appdyno(?![\w-])(?! (?:update|push)\b)/,
  snake: /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/,
  flag: /(?:^|[\s(`])--[a-z]/,
  command: /\bappdyno [a-z-]+(?: [a-z]+){0,2} in Terminal\b|\bappdyno manage-/,
  banned:
    /\b(?:probes?|runners?|let(?:s|ting)? go|put(?:s|ting)? back|read(?:ing)? again|check(?:ing)? again|measur(?:e|ing) around|held|pid|device agents?)\b/i,
};

type Rule = keyof typeof RULES;

/**
 * A row a rule finds that is a person's word all the same, by its whole English: held as a frame holds the screen, not
 * as a tool holds a device. A push server is set up in Terminal alone: these name the command, as the app has no page for
 * it.
 */
const ALLOWED: Record<Rule, readonly string[]> = {
  // the command, on the PATH and in npm; and what an agent or the command line is told as well, which writes it so. The
  // Turkish of each is a person's alone, and says Appdyno
  name: [
    "An iPhone trusts a CA only by a person's hands, and once for this phone, as appdyno keeps this CA for it: open %@ in Safari on it, on this Mac's network, and allow the download; install the profile in Settings, General, VPN & Device Management, then turn it on in Settings, General, About, Certificate Trust Settings, under Enable full trust for root certificates. While it is trusted, appdyno's proxy reads the HTTPS of every app on the phone that goes through it, not only the app under test's. Remove Profile in Settings, General, VPN & Device Management takes it back",
    'Android takes this CA from a person here, in Settings: adb -s %@ push %@ /sdcard/Download/, then Settings, Security & privacy, More security & privacy, Encryption & credentials, Install a certificate, CA certificate, Install anyway, and pick it (Settings\' search finds \\"CA certificate\\" where the way differs); Trusted credentials, User, the certificate, Uninstall takes it back. appdyno sets no screen lock, where a phone asks for one. An app trusts a CA of the user store only where its network security config takes user CAs: a debug build may, a release build seldom',
    'Every terminal will find appdyno. This adds a link at /usr/local/bin/appdyno, and macOS may ask for your password.',
    'Its value is lost, unless appdyno puts it back at the session end.',
    'Let appdyno act on %@?',
    'Let appdyno put %@ in %@?',
    'Take this appdyno off the PATH again.',
    'This device takes no CA certificate from appdyno',
    'Whoever holds its key can read and change what apps that trust it send over HTTPS, until appdyno takes it back.',
    'appdyno here is an app not yet in Applications',
    "appdyno knows Settings' reset and erase buttons by their words in English and Turkish, so in %@ a touch on them asks nothing.",
    "npm's registry has no appdyno.",
    "only appdyno's window shows the device, and it shares no clipboard with this Mac",
    "the picture's colour profile is not one appdyno reads",
  ],
  snake: [],
  flag: [],
  command: [
    "A simulator takes this only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal.",
    "An iPhone takes a push only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal. Until then, open the app's link in Links, or send the push to a simulator.",
    'This build of the app is not debuggable, so no push can be handed to it here. Install a debug build, or set FCM up with appdyno push setup fcm in Terminal.',
  ],
  banned: ['Frames that held the screen for 700 ms or longer.'],
};

/** One side of each row, once, from every words table: its English, or its Turkish. */
function side(at: 1 | 2): string[] {
  const rows = readdirSync(viewer)
    .filter((f) => /^Words.*\.m$/.test(f))
    .flatMap((f) =>
      [...readFileSync(join(viewer, f), 'utf8').matchAll(ROW)].map((m) => m[at] ?? ''),
    );
  return [...new Set(rows)].sort();
}

/**
 * A second Turkish word for a thing that has one: a device is a "cihaz", but in the name of Apple's own page, VPN ve
 * Aygıt Yönetimi, a log a "log", a pane a "panel", a port a "port", a token a "token", and an answer that a rule gives
 * is "kuralla yanıtlanan", as nothing here is "sahte". An ending goes by how "simulator" is said, with an ı. An agent is a
 * client's: what appdyno runs on the device is its "yardımcı". An app is "kurulu", as "yüklü" is loaded too, one part of a
 * run is a "parça", what checks the setup is Bağlantıyı Denetle, and no word doubts itself with its English after it. A
 * phone is "yönetilen", not "sürülen", a link a "bağlantı", and an app that crashed "çöktü", its report a crash's.
 */
const SECOND =
  /aygıt(?! Yönetimi)|günlük|günlüğ|bölme|sahte|simulator'[üu]|bağlantı noktası|\bkapı|belirte[çc]|cihaz ajan|yüklü|\bshard|doktor|\((?:noisy|mirrored|modelled)\)|(?<![\p{L}])sürül|(?<![\p{L}])link\p{L}|crash oldu/iu;

/** A row's English as the app holds it, its C escapes read. */
const unescaped = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));

/** What a row with a `%@` takes, as Words.m shapes it: a value with no comma and no middle dot in each place. */
const shape = (en: string) =>
  new RegExp(
    `^${en
      .split('%@')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('([^,·]+?)')}$`,
    'u',
  );

type Pattern = { file: string; en: string };

/** Every row with a `%@`, in the order Words.m tries them: its tables as `eachTable` takes them, each row in its order. */
function patterns(): Pattern[] {
  const read = (file: string) => readFileSync(join(viewer, file), 'utf8');
  const tables = new Map(
    readdirSync(viewer)
      .filter((f) => /^Words.*\.m$/.test(f))
      .map((f) => [/MVWordRow (MVWordTable\w*)\[\]/.exec(read(f))?.[1], f]),
  );
  const order = /static void eachTable[^{]*\{([\s\S]*?)\n\}/.exec(read('Words.m'))?.[1] ?? '';
  return [...order.matchAll(/^\s*take\((MVWordTable\w*),/gm)].flatMap((m) => {
    const file = tables.get(m[1]) ?? '';
    return [...read(file).matchAll(ROW)]
      .map((r) => ({ file, en: unescaped(r[1] ?? '') }))
      .filter((r) => r.en.includes('%@'));
  });
}

/**
 * Each pattern whose own sentence, its places filled, an earlier one takes first: the app says that one's Turkish for it,
 * as "Saved %@" said "Kaydedildi: to Movies: …" for "Saved to Movies: %@".
 */
function shadowed(all: Pattern[]): string[] {
  const shapes = all.map((p) => shape(p.en));
  return all.flatMap((p, at) =>
    ['7', 'a b'].flatMap((sample) => {
      const said = p.en.replaceAll('%@', sample);
      const first = shapes.findIndex((s) => s.test(said));
      if (first === at) return [];
      const by = all[first];
      const taken = by ? `taken by ${by.file}: "${by.en}"` : 'matches no pattern';
      return [`${p.file}: "${p.en}" ${taken}`];
    }),
  );
}

/**
 * What makes a search depend on the Mac's language and region. By Turkish's own rules a capital I is a dotless one's,
 * so `info` does not find `INFO`: a list is searched by `MVHoldsWords` or `MVFolded`, and a log, where the place of
 * what is found counts, by no locale.
 */
const BY_LOCALE =
  /\b(?:currentLocale|Locale\.current|localized(?:Standard|CaseInsensitive)(?:Contains|Range)(?:String|OfString)?)\b/;

/** Each line of the app's own source, its tests left out, that a rule finds, by its file and number. */
const linesWith = (rule: RegExp) =>
  viewerFiles(true)
    .filter((f) => !f.startsWith('SelfTest'))
    .flatMap((f) =>
      viewerSource(f)
        .split('\n')
        .flatMap((line, i) => (rule.test(line) ? [`${f}:${String(i + 1)}`] : [])),
    );

describe("the Mac app's searches", () => {
  it('find a word in any case whatever the language and region of the Mac', () => {
    expect(linesWith(BY_LOCALE)).toEqual([]);
    // the rule reads the source, and finds what it forbids
    expect(linesWith(/\bMVHoldsWords\(/).length).toBeGreaterThan(2);
    for (const line of [
      '[row.title localizedStandardContainsString:words]',
      '[row.title localizedStandardRangeOfString:words]',
      'row.title.localizedCaseInsensitiveContains(words)',
      'title.compare(words, locale: Locale.current)',
    ])
      expect(BY_LOCALE.test(line), line).toBe(true);
  });
});

describe("the Mac app's words", () => {
  const rows = side(1);

  it('are read from every table', () => {
    expect(rows.length).toBeGreaterThan(1500);
  });

  for (const rule of Object.keys(RULES) as Rule[])
    it(`hold no ${rule} word but those allowed by name, and allow none no row needs`, () => {
      const found = rows.filter((r) => RULES[rule].test(r));
      expect(found.filter((r) => !ALLOWED[rule].includes(r))).toEqual([]);
      expect(ALLOWED[rule].filter((r) => !found.includes(r))).toEqual([]);
    });

  it('have one Turkish word for a thing', () => {
    expect(side(2).filter((r) => SECOND.test(r))).toEqual([]);
    expect(SECOND.test('Ayarlar, Genel, VPN ve Aygıt Yönetimi: %@, Yükle.')).toBe(false);
    for (const said of [
      'Adres ve bağlantı noktası',
      'Kapıyı Kopyala',
      'Bildirim belirteci',
      'gürültülü (noisy)',
      'Cihaz ajanı başlatılıyor',
      'TalkBack yüklü değil',
      'Shard',
      "Doktor'u çalıştırın",
      'Hiçbir şey kurulmadan sürülüyor',
      'Figma linki',
      'Uygulamada crash oldu',
    ])
      expect(SECOND.test(said), said).toBe(true);
  });

  it('say of a recording that it is taken, "kayda almak", as "kaydetmek" is to save', () => {
    const files = ['WordsTests.m', 'WordsPaths.m', 'WordsFlow.m', 'WordsTable.m'];
    const rows = files.flatMap((f) => [...readFileSync(join(viewer, f), 'utf8').matchAll(ROW)]);
    const recorded = rows.filter((r) => /\brecord(?:s|ed|ing)?\b(?!er)/i.test(r[1] ?? ''));
    expect(recorded.length).toBeGreaterThan(20);
    const saved = recorded.filter((r) => !/\bsave/i.test(r[1] ?? ''));
    expect(saved.map((r) => r[2]).filter((tr) => /kayde[dt](?!ici)/i.test(tr ?? ''))).toEqual([]);
  });

  it('call the app Appdyno in Turkish too, and its command as it is typed', () => {
    expect(side(2).filter((r) => RULES.name.test(r))).toEqual([
      "Bu appdyno'yu PATH'ten yeniden çıkarır.",
      "Her terminal appdyno'yu bulur. Bu, /usr/local/bin/appdyno'ya bir bağlantı ekler; macOS parolanızı sorabilir.",
      "npm registry'sinde appdyno yok.",
    ]);
  });

  it('find what they forbid: a retired word in any case, a process id, a flag and a tool id', () => {
    expect(RULES.banned.test('Capturing by the probe since 10:02')).toBe(true);
    expect(RULES.banned.test('Put Back Settings')).toBe(true);
    expect(RULES.banned.test('Held by pid 4121')).toBe(true);
    expect(RULES.banned.test('Build Runner')).toBe(true);
    expect(RULES.banned.test('Starting the device agent')).toBe(true);
    expect(RULES.banned.test('Agent on this device')).toBe(false);
    expect(RULES.banned.test('Putting back what changed, 3 of 3')).toBe(true);
    expect(RULES.banned.test('Holds the device')).toBe(false);
    expect(RULES.flag.test('Run it, or use --share.')).toBe(true);
    expect(RULES.name.test('Failed inside appdyno')).toBe(true);
    expect(RULES.name.test('Updated by appdyno update, from npm.')).toBe(false);
    expect(RULES.name.test('Open dev.appdyno.shop in /x/appdyno-network')).toBe(false);
    expect(RULES.command.test('Run appdyno ios build in Terminal, then try again.')).toBe(true);
    expect(RULES.command.test('Start it with appdyno manage-simulator boot.')).toBe(true);
    expect(RULES.command.test('Appdyno keeps running after Terminal closes')).toBe(false);
    expect(RULES.snake.test('Boot it with the manage_simulator tool.')).toBe(true);
  });

  it('try each pattern only where none tried before it takes its sentence', () => {
    const all = patterns();
    expect(all.length).toBeGreaterThan(300);
    expect([...new Set(shadowed(all))]).toEqual([]);
  });

  it('find a pattern a more general one before it takes', () => {
    const general = { file: 'WordsTable.m', en: 'Saved %@' };
    const specific = { file: 'WordsFlow.m', en: 'Saved as %@' };
    expect(shadowed([general, specific])).toEqual([
      'WordsFlow.m: "Saved as %@" taken by WordsTable.m: "Saved %@"',
      'WordsFlow.m: "Saved as %@" taken by WordsTable.m: "Saved %@"',
    ]);
    expect(shadowed([specific, general])).toEqual([]);
  });
});
