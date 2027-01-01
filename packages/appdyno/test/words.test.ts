import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  must,
  NEEDS,
  needShown,
  notRunningLog,
  WENT_AWAY,
  wordsOf,
  type Need,
} from '@appdyno/core';
import {
  AVD_FEATURES,
  HOLDS_COMPOSE,
  NOT_DEBUGGABLE,
  PLACED_BY_COMPOSE,
} from '@appdyno/driver-android';
import { LEAN_FEATURES, NO_RUNTIME, NOT_READY, PHONE_PREFS } from '@appdyno/driver-apple';
import { ASKED, DATA_LOSS, shareLines, type RunRecord } from '@appdyno/ops';
import {
  CALL_UNNAMED,
  CALL_WORDS,
  DONE_WORDS,
  NOT_ON_SCREEN,
  CAPABILITY_WORDS,
  capturedNote,
  CREATE_REFUSED,
  DATA_SAY,
  DESIGN_SAY,
  NO_TOOLS,
  NOTHING_MADE,
  NOT_SHAKEN,
  paths,
  SLOW,
  MEASURE_YOURS,
  NOT_AGAIN,
  NOT_ALLOWED,
  STOPPED,
  OTHER_APP,
  REFUSALS,
  STOPS,
  INSTALL_SAYS,
  INSTALL_WORDS,
  logNoteSaid,
  PERSON_HINTS,
  PERSON_REASONS,
  OWN_WORDS,
  REFUSAL_WORDS,
  UNDECIDED,
  SWEEP_SAY,
  SETTINGS_SAY,
  savedWords,
  spokenDone,
  VIEWS_SAY,
  WAKE_AND_OPEN,
  FLOW_NOTES,
  everyFailureSaid,
  everyStepSaid,
  everyWayFound,
  SAVED_WHERE,
  STEP_LOST,
} from '@appdyno/hub';
import { TRIED } from '../src/hub-client-test.js';
import { doctorSaid } from '../src/hub-services.js';
import { viewerFiles, viewerSource as source } from '@appdyno/testing/viewer-sources.js';
import { KEPT_IN_ENGLISH, REPLACED_IN_TURKISH } from './turkish-terms.js';

/** What the app is written in, its tests left out. */
const files = viewerFiles(true).filter((f) => !f.startsWith('SelfTest'));

const unquote = (s: string) => s.replace(/\\(.)/g, '$1');
const rows = [
  'WordsTable.m',
  'WordsClients.m',
  'WordsHelp.m',
  'WordsConnect.m',
  'WordsDevice.m',
  'WordsPanes.m',
  'WordsMenus.m',
  'WordsHeard.m',
  'WordsPaths.m',
  'WordsPool.m',
  'WordsNetwork.m',
  'WordsNetworkCard.m',
  'WordsNetworkRoom.m',
  'WordsNetworkWhere.m',
  'WordsRules.m',
  'WordsAccessibility.m',
  'WordsActivity.m',
  'WordsCalls.m',
  'WordsPerf.m',
  'WordsFlow.m',
  'WordsDesign.m',
  'WordsInspector.m',
  'WordsTests.m',
  'WordsTimeline.m',
]
  .flatMap((file) => [
    ...source(file).matchAll(/^\s*\{"((?:[^"\\]|\\.)*)", "((?:[^"\\]|\\.)*)"\},$/gm),
  ])
  .map((m) => ({ en: unquote(must(m[1], 'its English')), tr: unquote(must(m[2], 'its Turkish')) }));
const english = new Set(rows.map((r) => r.en));
const matches = (row: string, word: string) =>
  new RegExp(`^${row.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('%@', '.+')}$`).test(word);
/** A word the table would find, as a pattern too. */
const known = (word: string) =>
  english.has(word) || rows.some((r) => r.en.includes('%@') && matches(r.en, word));
/** The same, by a row that holds the sentence's own words: `%@: %@` would find any that has a colon. */
const heldWhole = (sentence: string) =>
  rows.some(
    (r) => r.en.replaceAll('%@', '').length > sentence.length / 3 && matches(r.en, sentence),
  );

describe('the table of words', () => {
  it('has each word once, and every word it has', () => {
    expect(rows.length).toBeGreaterThan(200);
    expect(rows.length).toBe(new Set(rows.map((r) => r.en)).size);
    expect(rows.filter((r) => !r.tr.trim())).toEqual([]);
  });

  it('keeps what changes: a Turkish row has as many places as its English', () => {
    const places = (s: string) => (s.match(/%(\d\$)?@/g) ?? []).length;
    expect(rows.filter((r) => places(r.en) !== places(r.tr))).toEqual([]);
  });

  it('numbers what changes where a row has two: each value keeps its own place', () => {
    const places = (s: string) => (s.match(/%(\d\$)?@/g) ?? []).length;
    expect(rows.filter((r) => places(r.tr) > 1 && !r.tr.includes('%1$@'))).toEqual([]);
  });

  it('keeps in Turkish the terms the docs keep in English, as CONTRIBUTING lists them', () => {
    const said = (text: string, term: string) => new RegExp(`\\b${term}`, 'i').test(text);
    expect(
      rows
        .filter((r) => KEPT_IN_ENGLISH.some((term) => said(r.en, term) && !said(r.tr, term)))
        .map((r) => r.en),
    ).toEqual([]);
    expect(rows.filter((r) => REPLACED_IN_TURKISH.test(r.tr)).map((r) => r.tr)).toEqual([]);
    const crashed = rows.filter((r) => /\bcrashed\b/i.test(r.en));
    expect(crashed.length).toBeGreaterThan(0);
    expect(crashed.filter((r) => !/çök/i.test(r.tr))).toEqual([]);
  });

  it('writes Turkish with all its letters', () => {
    // words that lose their letters when typed on an English keyboard: none may stand plain
    const plain =
      /\b(cihaz[ıi]n[ıi] ac|goruntu|olcum|ayarlar[ıi] ac|kapali|baglan|sifre|cikis|acik)\b/i;
    expect(rows.filter((r) => plain.test(r.tr))).toEqual([]);
  });

  it('has every line that says what stands between a device and its picture, as a window says it', () => {
    // and a window paused while it measures, and one of a device that went
    const shown = (Object.keys(NEEDS) as Need[]).map(needShown);
    const said = [...shown, WENT_AWAY, wordsOf({ state: 'paused' })].flatMap((n) =>
      n ? [n.title, n.fix] : [],
    );
    expect(said.filter((w) => w && !known(w))).toEqual([]);
    // a stream given up on says its cause as above, and after it how often it was tried
    const why = 'no picture after 10 tries: the device is locked';
    expect(wordsOf({ state: 'stopped', why, need: 'locked' })?.fix).toMatch(/ Tried 10 times\.$/);
    expect(known('Tried 10 times.')).toBeTruthy();
    expect(known(wordsOf({ state: 'stopped', why })?.title ?? '')).toBeTruthy();
    // a phone to pair is paired in the app itself, by the button's own name, not by a command
    expect(needShown('not-paired').fix).toContain('Pair for Wi-Fi');
    expect(known('Pair for Wi-Fi')).toBeTruthy();
  });

  it('has every way the Flow pane says a step, why to look at one or at a whole recording, and why a replay failed', () => {
    const said = everyStepSaid();
    expect(said.length).toBeGreaterThan(40);
    expect(said.filter((w) => !english.has(w))).toEqual([]);
    expect(FLOW_NOTES().filter((w) => !english.has(w))).toEqual([]);
    expect(everyFailureSaid().filter((w) => !english.has(w))).toEqual([]);
    expect(STEP_LOST.filter((w) => !english.has(w))).toEqual([]);
    // how a replay finds a step, and where Stop saves a recording
    const found = [...everyWayFound(), ...Object.values(SAVED_WHERE)];
    expect(found.filter((w) => !english.has(w))).toEqual([]);
  });

  it('has what a test of a client can say, and what to do next', () => {
    const said = Object.values(TRIED).flatMap((words) => [...words]);
    expect(said.filter((w) => w && !known(w))).toEqual([]);
  });

  it('has what doctor can say to do, as Help says it', () => {
    const fixes = [
      'set ANDROID_HOME to the Android SDK (Android only)',
      'appdyno tools install adb --accept-license, or install the Android SDK platform-tools and set ANDROID_HOME (Android only)',
      'install what a warning above names, for the platform you test',
      'accept the USB debugging prompt on the phone',
      'reconnect the cable, or restart the emulator',
      // the compiler's check, which says the table's fix for a viewer with none
      NEEDS['no-compiler'].fix,
    ].map((fix) => doctorSaid({ name: 'doctor', ok: false, detail: '', fix }).fix ?? fix);
    expect(fixes.filter((w) => !known(w))).toEqual([]);
  });

  it('has what the Activity pane says a call did and why one failed, as the parent names each', () => {
    const said = [DONE_WORDS, OWN_WORDS, REFUSAL_WORDS].flatMap((words) => Object.values(words));
    expect(said.filter((w) => !known(w))).toEqual([]);
    // filled by name, so each is a row as it stands
    const failed = [
      CALL_UNNAMED,
      NOT_ON_SCREEN,
      ...Object.values(CALL_WORDS).flatMap((w) => Object.values(w)),
    ];
    expect(failed.filter((w) => !english.has(w))).toEqual([]);
    // what a tool says it did, once the parent has made it a person's line
    const done = [
      'Tapped Sign in',
      'Swiped up',
      'Swiped left',
      'Typed 5 characters',
      'Pressed back',
      'Brought dev.app to the front',
      'Restarted dev.app',
      'Started dev.app',
      'Launched dev.app',
    ];
    expect(done.filter((w) => !known(w))).toEqual([]);
  });

  it('has what the Performance pane says to do after a measure is refused, in the words it says it in', () => {
    expect([...PERSON_HINTS.values()].filter((w) => !known(w))).toEqual([]);
  });

  it('has what the Apps pane says of an install, of why one did not go and of the builds found', () => {
    const said = [...INSTALL_WORDS, ...INSTALL_SAYS.flatMap(([, words, hint]) => [words, hint])];
    expect(said.filter((w) => w && !known(w))).toEqual([]);
    // the op's progress, as the pane says it
    const progress = [
      'Installing Shop.apk',
      'Reading which APKs this device takes',
      'Making the APKs of shop.aab for this device',
      'Uninstalling dev.shop first, with its data',
    ];
    expect(progress.filter((w) => !known(w))).toEqual([]);
  });

  it('has what the Performance pane says when no app of yours is in front', () => {
    const said = [
      MEASURE_YOURS,
      WAKE_AND_OPEN,
      'No app is in front',
      'com.apple.springboard is in front',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it("has what the Performance pane says of a journey's gate, and of measuring it again", () => {
    const said = [
      ...Object.values(UNDECIDED),
      ...Object.values(NOT_AGAIN),
      'No regression',
      'Regression found',
      'Could not judge',
      'measured again',
      'Not measured again',
      'Measure Again',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it("has what Tests' Measure While I Test says", () => {
    const said = [
      'Measure While I Test',
      'Watch the app while you run your own tests elsewhere, until you stop it.',
      'Measured. Open shows what the app did.',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it("has what an iPhone's window says of letters typed with no helper app, in the capsule's few words and whole", () => {
    const phone = readFileSync(
      join(import.meta.dirname, '../../driver-apple/src/mirror-phone.ts'),
      'utf8',
    );
    const note = must(/const NOT_TRUE =\s*"([^"]+)"/.exec(phone)?.[1], 'the note');
    // the capsule says a note up to its first comma
    expect([note, must(note.split(',')[0], 'its head')].filter((w) => !english.has(w))).toEqual([]);
  });

  it("has what a device's window says of its picture, of what is typed and of a flow as it is recorded", () => {
    const from = (file: string) => readFileSync(join(import.meta.dirname, '../..', file), 'utf8');
    // an agent's alone, with the command that turns it on: the window says its own
    const TO_AGENT = 'Siri is off, so it does not answer';
    const said = [
      'driver-android/src/mirror.ts',
      'driver-apple/src/mirror-phone.ts',
      'driver-apple/src/mirror-sim.ts',
      'hub/src/inspect.ts',
      'hub/src/window-typing.ts',
      'hub/src/window-writer.ts',
    ].flatMap((file) =>
      // a sentence of the source, what it fills in as a word of its own: one begins with a capital and has a full stop
      [...from(file).matchAll(/(?<=[\s(?:])(['"`])([A-Z](?:(?!\1)[^\n\\]|\\.)*)\1/g)]
        .map(([, , text = '']) =>
          text
            .replaceAll('\\$', '$')
            .replace(/(?<=\.)\$\{.*\}$/, '')
            .replace(/\$\{.*\}/, '{}'),
        )
        .filter((text) => text.split(' ').length > 3 && text !== TO_AGENT),
    );
    expect(said.length).toBeGreaterThan(12);
    expect(said.filter((one) => !heldWhole(one.replace('{}', '7')))).toEqual([]);
    // and each thing a recording has no step for, as it says it of one
    const none = ['steps', 'touches', 'typing'].flatMap((part) =>
      [...from(`hub/src/window-${part}.ts`).matchAll(/told\(\s*r,\s*(['"])(.+?)\1/g)].map(
        (m) => m[2],
      ),
    );
    const other = [...from('hub/src/gestures.ts').matchAll(/kind: 'other', at, what: '(.+?)'/g)];
    const all = [...none, ...other.map((m) => m[1])];
    expect(all.length).toBeGreaterThan(5);
    expect(
      all
        .map((what) => `Not a step: ${String(what)}. A replay stops there.`)
        .filter((w) => !english.has(w)),
    ).toEqual([]);
  });

  it('has how a journey on one device stands to the same on another, side by side', () => {
    const said = [
      'Most in tap Send',
      'The flow failed here',
      'The flow failed on the Pixel 9',
      '50% slower, 1000 ms there',
      '33% faster, 1500 ms there',
      'No clear difference, 1010 ms there',
      '1100 ms here, 600 ms there',
      'launch: 400 ms here, 600 ms there',
      '5 runs here, 5 there, one device after the other',
      '2 whole runs here, 5 there',
    ];
    expect(said.filter((one) => !heldWhole(one))).toEqual([]);
  });

  it('has each feature a light device may have off, what does not work then, and what that saves', () => {
    const said = [...LEAN_FEATURES, ...AVD_FEATURES].flatMap((f) => [
      f.name,
      f.stops,
      ...(f.measured ? [f.measured] : []),
    ]);
    expect(said.length).toBeGreaterThan(25);
    expect(said.filter((w) => !english.has(w))).toEqual([]);
  });

  it("has each question the app's sheet asks, and what may come of it, as the sheet says them", () => {
    const asked = [...Object.values(DATA_LOSS), ...Object.values(ASKED)].map((question) =>
      question('%@', '%@', '%@'),
    );
    expect(asked.length).toBeGreaterThanOrEqual(11);
    const said = asked.flatMap(([doing, lost]) => [`${doing}?`, `${lost}.`]);
    expect(said.filter((w) => !english.has(w))).toEqual([]);
  });

  it("has what the run page's Share says a run's folder holds, of one file and of many", () => {
    const holds = (n: number, without?: string[]) =>
      shareLines({
        contents: {
          ...{ shots: n, painted: n, videos: n, trees: n, logs: n, crashes: n, hars: n },
          ...{ bytes: n * 1_000_000, secretsListed: n, ...(without && { without }) },
        },
      } as RunRecord).map((line) => line.trim());
    const said = [...holds(1), ...holds(2, ['video'])];
    // a line's parts are said by the table too: the window takes a count as a pattern of its own
    const parts = said.flatMap((line) => line.match(/\b\d+ [a-z ]+?(?=[,:.]| and|$)/g) ?? []);
    expect(parts.length).toBeGreaterThan(10);
    expect([...said, ...parts].filter((w) => !known(w))).toEqual([]);
  });

  it('has what a device waits for a person for, as a window says it', () => {
    const alert = readFileSync(join(import.meta.dirname, '../../core/src/screen/alert.ts'), 'utf8');
    const kinds = [...alert.matchAll(/^\s+(?:\[)?'([^']+)',(?: \{|$)/gm)].map((m) =>
      must(m[1], 'a kind'),
    );
    expect(kinds.length).toBeGreaterThanOrEqual(11);
    expect(kinds.map((k) => `Waits for ${k}`).filter((w) => !english.has(w))).toEqual([]);
  });

  it('has why the New sheet makes no device, in the words it says it in', () => {
    expect(known(CREATE_REFUSED)).toBe(true);
  });

  it('has why a kind of device has nothing to list or make, and what to do, in the words a sidebar and a sheet say', () => {
    const said = [
      ...NOT_READY.flatMap(([, problem, fix]) => [problem, fix]),
      ...Object.values(NO_TOOLS).flatMap((p) => [p.said, p.fix ?? '']),
      ...Object.values(NO_RUNTIME),
      SLOW.said,
      SLOW.fix ?? '',
      NOTHING_MADE,
      NOT_SHAKEN,
      'Shaken',
      'Shaken: the reading is back',
      'the Android emulator is not installed',
      "Android Studio's SDK Manager installs it, under SDK Tools",
      // a driver that could not list: what it lists, which the menu bar says alone, why, and what to do
      'Android devices could not be listed',
      'Simulators could not be listed',
      'iPhones could not be listed',
      "adb's server did not start",
      'run `adb start-server` in a terminal: it says why',
      'run `adb devices` in a terminal: it says why',
      'run `xcrun simctl list devices` in a terminal: it says why',
      'restart this Mac: its USB service lists the iPhones on a cable',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('has the steps a person takes where appdyno puts no CA on a device, as the certificate sheet says them', () => {
    // each driver's own words, read from its source as the window is given them
    const source = (path: string) => readFileSync(join(import.meta.dirname, '../..', path), 'utf8');
    const quoted = (text: string, pattern: RegExp) =>
      must(pattern.exec(text)?.[1], String(pattern));
    const phone = source('driver-apple/src/phone-certificates.ts');
    const android = source('driver-android/src/certificate.ts');
    const profiles = quoted(phone, /const PROFILES = '([^']+)'/);
    // by the proxy's address, then by a file
    const [byUrl, byFile] = [1, 2].map((n) =>
      must(
        /const byHand = \(file: string, url\?: string\) =>\s*url\s*\?\s*`([^`]+)`\s*:\s*`([^`]+)`/.exec(
          phone,
        )?.[n],
        'the iPhone steps',
      ).replaceAll('${PROFILES}', profiles),
    );
    const where = quoted(android, /const TRUSTED_WHERE =\s*'([^']+)'/);
    const emulator = quoted(
      android,
      /export const caByHand = \(serial: string, file: string\) =>\s*`([^`]+)`/,
    );
    const file = '/Users/a/Downloads/proxy-ca.pem';
    // the sheet begins them as a sentence begins
    const begun = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
    const said = [
      begun(must(byFile, 'by a file').replace('${file}', file)),
      begun(
        must(byUrl, 'by the address').replace('${url}', 'http://192.0.2.1:41234/appdyno-ca.crt'),
      ),
      emulator
        .replace('${serial}', 'emulator-5554')
        .replace('${file}', file)
        .replace('${TRUSTED_WHERE}', where),
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('has why the Device pane cannot change a condition, in the words it says it in', () => {
    expect(PERSON_REASONS.map(([, words]) => words).filter((w) => !known(w))).toEqual([]);
  });

  it('has what a live reading says of a number it has not got', () => {
    const live = readFileSync(
      join(import.meta.dirname, '../../core/src/mirror/live-measured.ts'),
      'utf8',
    );
    const notes = [...live.matchAll(/(?:^const [A-Z_]+ = |allAbsent\([^,]+, )'([^']+)'/gm)].map(
      (m) => must(m[1], 'its note'),
    );
    expect(notes.length).toBeGreaterThanOrEqual(6);
    // the Performance pane begins a sentence with it; the cards say it as one goes on, and are found so too
    const begun = notes.map((n) => n.charAt(0).toUpperCase() + n.slice(1));
    expect(begun.filter((w) => !english.has(w))).toEqual([]);
  });

  it('has what the Logs and Network panes are told, and what a device says of a log and a capture', () => {
    const packages = join(import.meta.dirname, '../..');
    const quoted = (file: string, pattern: RegExp) =>
      [...readFileSync(join(packages, file), 'utf8').matchAll(pattern)].map((m) =>
        must(m[1] ?? m[2], file),
      );
    const sentence = /'([A-Z][^']* [^']*)'|"([A-Z][^"]* [^"]*)"/g;
    const said = [
      ...quoted('hub/src/window-logs.ts', sentence),
      ...quoted('hub/src/window-network.ts', sentence),
      ...quoted('hub/src/window-network-capture.ts', sentence),
      ...quoted('hub/src/window-network-change.ts', sentence),
      ...quoted('hub/src/window-network-ways.ts', sentence),
      ...quoted('hub/src/window-network-hold.ts', sentence),
      ...quoted('hub/src/window-network-repeat.ts', sentence),
      ...quoted('hub/src/window-network-repeat.ts', /`(The app has not called [^`]+)`/g).map((n) =>
        n.replace(/\$\{[^}]+\}/g, 'https://api.example.test'),
      ),
      ...quoted('hub/src/window-network-har.ts', sentence),
      ...quoted('hub/src/window-network-tools.ts', sentence),
      ...quoted('hub/src/window-certificate.ts', sentence),
      ...quoted('ops/src/network-pair.ts', sentence),
      // a driver's notes, and an iPhone's log note, as the panes are told them
      ...quoted('driver-apple/src/network.ts', /note: '([^']+)'|\['(no request [^']+)'\]/g).map(
        (n) => capturedNote(n) as string,
      ),
      ...quoted('driver-apple/src/logs.ts', /PHONE_LOGS_NOTE =\s*"([^"]+)"/g).map(logNoteSaid),
      // what an iPhone's log is said to hold, its values as an answer fills them, begun as the pane begins a sentence
      ...quoted('driver-apple/src/phone-logs.ts', /`(the log is [^`]+)`/g).map(
        (n) => `T${n.slice(1).replace(/\$\{[^}]+\}/g, '10:42:07')}`,
      ),
      notRunningLog('dev.app', false),
      notRunningLog('dev.app', true),
    ];
    expect(said.length).toBeGreaterThanOrEqual(10);
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('has each thing a click on the device can do while a flow records', () => {
    const list = /in @\[(@"Tap"[^\]]*)\]/.exec(source('FlowPointer.m'))?.[1] ?? '';
    const does = [...list.matchAll(/@"([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(does).toHaveLength(3);
    expect(does.filter((w) => !known(w))).toEqual([]);
  });

  it("has what an iPhone's and a simulator's own audit says, as each has been seen", () => {
    const said = [
      'Contrast failed',
      'Contrast nearly passed',
      'Hit area is too small',
      'Text clipped',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('calls a goal in its panel, and where another is open, what the page of Tests calls it', () => {
    const goals = source('TestsGoals.swift');
    const pages = ['TestsFront.swift', 'TestsRun.swift', 'TestsSubject.swift'].map(source).join('');
    expect(paths.map((p) => p.shown)).toHaveLength(3);
    for (const { shown } of paths) {
      expect(goals).toContain(`: @"${shown}"`);
      expect(pages).toContain(`@"${shown}"`);
    }
  });

  it("has each goal's words, its steps' and what each step names, as the parent sends them", () => {
    const said = [
      ...paths.flatMap((p) => [
        p.shown,
        ...p.steps.flatMap((st) => [st.title, st.why, st.doneWhen, ...(st.act ? [st.act] : [])]),
      ]),
      ...Object.values(CAPABILITY_WORDS),
      'Under way…',
      // a step whose op the person did not allow, in the note the window shows: before anything, or after a call done
      NOT_ALLOWED,
      STOPPED,
      // what came of a step, its values as the parent fills them
      'did not reproduce on replay',
      'reproduced on replay: it failed',
      'reproduced on replay: it failed, at step 3',
      'the replay passed, and the flight recorder kept a page while it ran',
      'stable',
      'flaky, at step 2',
      'failing',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('has why two builds cannot be compared, and what a Stop says of the one on the device', () => {
    const said = [...Object.values(REFUSALS), ...Object.values(STOPS), OTHER_APP];
    expect(said.filter((w) => !known(w))).toEqual([]);
    // the page says the same of files it read, before the press
    const page = source('TestsChosen.swift');
    for (const said of [...Object.values(REFUSALS), OTHER_APP]) expect(page).toContain(`"${said}"`);
  });

  it("has what the Views pane is told, and what the view probe and Android's driver say of a view's constraints", () => {
    const said = [
      ...Object.values(VIEWS_SAY).map((w) => w.replace('%@', 'dev.app')),
      'Placed by SwiftUI: no constraints',
      'Placed by its frame: no constraints',
      'Ambiguous: these leave its place open',
      ...[NOT_DEBUGGABLE, PLACED_BY_COMPOSE, HOLDS_COMPOSE].map(
        (w) => `${w[0]?.toUpperCase() ?? ''}${w.slice(1)}`,
      ),
      'Layout parameters',
      'Reading its layout parameters',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it("has what the Data pane is told, and why an iPhone's preferences are read and not written", () => {
    const said = [
      ...Object.values(DATA_SAY).map((w) => w.replaceAll('%@', 'dev.app')),
      `${PHONE_PREFS[0]?.toUpperCase() ?? ''}${PHONE_PREFS.slice(1)}`,
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('has what the Design pane is told of a compare and of a comment, and what to do without a token', () => {
    expect(Object.values(DESIGN_SAY).filter((w) => !known(w))).toEqual([]);
  });

  it('has what a check with settings is told, and its steps as check_screen says them, in the words the pane is told', () => {
    const steps = [
      ...[
        'setting',
        'checking',
        'put back',
        'screen changed',
        'not set, dark_mode is on already',
      ].map((step) => `Dark on: ${step}`),
      'Text 2.0: could not put back text_size (was default): it reads 2.0',
      // and what a restore says after, of what it leaves in an app
      'let go of the view probe in dev.app; the frame probe in dev.app: a probe stays in its app until the app next starts',
      'kept the network probe in dev.app, whose capture still runs: capture_network stop ends it',
    ];
    const said = [
      ...Object.values(SWEEP_SAY),
      ...steps.map((step) => must(spokenDone(step), step)),
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('has what a recording says in the bar, as it comes', () => {
    const said = [
      'Saved to the Desktop: 4 steps',
      'Saved to the Desktop: 4 steps, 1 to look at',
      "Saved in the goal's folder: 4 steps",
      "Saved in the goal's folder: 4 steps, 1 to look at",
      'com.apple.springboard is in front: a replay must start there',
      'What is in front has no name: a replay must start there',
      'A measure restarts the app: stop the recording first',
      'Nothing was recorded',
      // the Flow pane's Export menu, as the toast under the toolbar says what it did
      'Exported as a b.yaml',
      // and a Maestro test opened by File › Open…
      'Made a b.flow from Maestro YAML',
      'Made a b.flow from Maestro YAML: 12 to look at',
      'Opened a b.flow, made before',
      'Copied',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it("has what Settings is told of Figma's token, and where a screenshot went, as the hub says them", () => {
    const said = [
      ...Object.values(SETTINGS_SAY),
      savedWords('/Users/a/Shots', '/Users/a/Shots', false),
      savedWords('/Users/a/Shots', '/Users/a/Shots', true),
      savedWords('/Users/a/gone', undefined, false),
      savedWords('/Users/a/gone', undefined, true),
      // what a try of the token comes to, as figma-try.ts and figma-call.ts word it
      'Figma read the details of “Shop”',
      "Figma read the file's details",
      'Figma refused the saved token (401): it is expired, revoked or no token',
      'Figma refused the saved token (401, "Invalid token"): it is expired, revoked or no token',
      'Figma refused the saved token (403): it is expired, revoked, lacks a scope, or its account cannot open this file',
      'Figma refused the saved token (403, "Forbidden"): it is expired, revoked, lacks a scope, or its account cannot open this file',
      'Figma refused the saved token (403, "Token expired"): it has expired',
      'it was revoked',
      'it lacks a scope it needs',
      "Figma limits this token's reads: try again in 40 seconds",
      'Figma has no such file for this token',
      'Figma has no such file for this token, "Not found"',
      'Figma answered 500',
      'Figma answered 500, "Internal error"',
      'Figma could not be reached',
      'that is no Figma file link',
    ];
    expect(said.filter((w) => !known(w))).toEqual([]);
  });

  it('keeps what an app or a device names as it came: no word of theirs passes through the table', () => {
    // a list draws a row's words as its builder gives them, an app's name and an element's label among them
    expect(source('List.m')).toMatch(/MVContentText\(row\.title \?: @"",/);
    expect(source('List.m')).toMatch(/MVContentText\(\[row\.detail /);
    // what the parent sends under these keys is an app's, a device's or an op's, with names in it
    // by its key, or in Swift by `Told`'s own way of reading one
    const content =
      /MVWord\((?:\[?\w*\[|\w*\.words\()@"(label|app|url|done|reason|detail|symbolicated|file|host|client|serial|model|name|error|at|message|note|line|text|hint|why)"[\])]/g;
    expect(
      files.flatMap((f) => [...source(f).matchAll(content)].map((m) => `${f}: ${m[0]}`)),
    ).toEqual([]);
  });

  it('has every sentence of the client and help panes, in whatever shape they are kept', () => {
    const missed = [
      'HubClients.swift',
      'ClientRow.swift',
      'HubPrompts.swift',
      'RowMenu.swift',
      'HubServer.swift',
      'SettingsMac.swift',
      'HubHelp.swift',
      'HubConnect.m',
      'PathPane.swift',
      'PoolLanes.swift',
      'PoolPane.swift',
      'PoolTold.swift',
      'RunSheet.swift',
      'TestsAnswer.swift',
      'TestsBuild.swift',
      'TestsBuilds.swift',
      'TestsChosen.swift',
      'TestsCompared.swift',
      'TestsFront.swift',
      'TestsGoals.swift',
      'TestsParts.swift',
      'TestsRun.swift',
      'TestsRuns.swift',
      'TestsSlower.swift',
      'TestsSubject.swift',
      'TestsTold.swift',
    ].flatMap((file) =>
      [...source(file).matchAll(/@"([A-Z][^"]* [^"]*)"/g)]
        .map((m) => must(m[1], 'a sentence'))
        .filter((word) => !known(word))
        .map((word) => `${file}: ${word}`),
    );
    expect(missed).toEqual([]);
  });

  it('is what every control and label on a window says: nothing is written past it', () => {
    const shown =
      /(?:buttonWithTitle|addItemWithTitle|addButtonWithTitle|labelWithString|initWithTitle|withTitle|(?:NSButton|NSMenuItem)\(title):\s*@"([^"]+)"|(?:placeholderString|toolTip|accessibilityLabel|messageText|informativeText) = @"([^"]+)"|(?:MVText|MVWrappedText|MVPaneNote|MVPaneHeading|MVParagraph|MVFormat|MVPlaceButton|MVPlacePrimary|MVWord|caption|note|heading|line|add)\(\s*@"([^"]+)"|\badd:@"([^"]+)"/g;
    const missed: string[] = [];
    // the app's item in the menu bar says the window's words
    for (const file of [...files, '../App/Menu.m', '../App/MenuDevices.m', '../App/Run.m']) {
      if (file.startsWith('Words')) continue;
      for (const m of source(file).matchAll(shown)) {
        const word = must(m[1] ?? m[2] ?? m[3] ?? m[4], 'a word');
        // a dash for a figure not read yet, and a name to type: no word to put in another language
        if (word.startsWith('\\u') || !/[a-z]{2}/i.test(word) || word === 'appdyno_emulator')
          continue;
        if (!known(word)) missed.push(`${file}: ${word}`);
      }
    }
    expect(missed).toEqual([]);
  });
});
