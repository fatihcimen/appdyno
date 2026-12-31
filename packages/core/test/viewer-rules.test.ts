import { describe, expect, it } from 'vitest';
import { viewerFiles, viewerSource } from '@appdyno/testing/viewer-sources.js';

/** The Mac app's visual rules that its sources tell by themselves, each with what may stand outside it and why. */
const lines = viewerFiles().flatMap((file) =>
  viewerSource(file)
    .split('\n')
    .map((text, at) => ({ file, at: at + 1, text })),
);

describe("the window's type", () => {
  /**
   * The smallest style is for one line of facts. A sentence is what a person reads to decide, on a window looked at from
   * beside an editor: it is a point larger, and rank tells it from a time or a size.
   */
  const FACTS: Record<string, string> = {
    'ClientRow.swift': 'where something was written: a path',
    'PoolPane.swift': 'how a device stands, and what room the Mac has',
    'NetworkMessagesPage.swift': 'how many messages there are',
    'TestsRun.swift': 'the file made: a path',
    'TestsSlower.swift': 'the file measured against: a path',
  };
  const small = lines.filter((l) =>
    /\b(?:MVParagraph|MVWrappedText)\(.*(?:MVStyleSub\b|\.sub\b)/.test(l.text),
  );

  it('sets no sentence in the smallest style', () => {
    expect(small.filter((l) => !FACTS[l.file]).map((l) => `${l.file}:${l.at}`)).toEqual([]);
  });

  /**
   * A row, a sentence, a line of facts and code are 13, 12, 11 and 12 points, a page's title 15, and a measured figure 20
   * in round digits. A size set by hand beside these is a page that looks like another app's.
   */
  it('sets every size by hand to one of the scale', () => {
    const drawn: Record<string, string> = { 'StepPicture.m': 'words in a drawing of a phone' };
    const size = (made: RegExp) =>
      lines.flatMap((l) => [...l.text.matchAll(made)].map((m) => ({ ...l, size: Number(m[1]) })));
    const off = [
      ...size(/\b(?:systemFont\w*|monospacedDigit\w*)(?:OfSize:|\(ofSize: )(\d+)/gi).filter(
        (l) => ![11, 12, 13].includes(l.size),
      ),
      ...size(/\bmonospacedSystemFont(?:OfSize:|\(ofSize: )(\d+)/g).filter(
        (l) => ![12, 15].includes(l.size),
      ),
      ...size(/\bMVRoundedFont\((\d+)/g).filter((l) => l.size !== 20),
      ...size(/\btitleSize = (\d+)/g).filter((l) => ![13, 15].includes(l.size)),
      // a card over a device: its title and its sentences
      ...size(/\bwords\(.*, (\d+), NSFontWeight/g).filter((l) => ![12, 15].includes(l.size)),
    ];
    expect(off.filter((l) => !drawn[l.file]).map((l) => `${l.file}:${l.at} ${l.size}`)).toEqual([]);
  });

  /** The system's own small size is for what is typed in or chosen in a dense row, and for a command as it was run. */
  it("takes the system's small size for no sentence", () => {
    const small = lines.filter((l) => /\bsmallSystemFontSize\b/.test(l.text)).map((l) => l.file);
    expect([...new Set(small)].sort()).toEqual([
      'NetworkFinder.swift',
      'NetworkMessagesPage.swift',
      'NetworkRuleParts.swift',
      'NetworkToolbar.m',
      'OfferedApps.swift',
      'SettingsFigma.m',
      'Updates.m',
    ]);
  });

  it('lists no fact that is gone', () => {
    const files = new Set(small.map((l) => l.file));
    expect(Object.keys(FACTS).filter((file) => !files.has(file))).toEqual([]);
  });
});

describe("the window's buttons", () => {
  const where = (made: RegExp) => [
    ...new Set(
      lines.filter((l) => made.test(l.text) && !/^\s*\/\//.test(l.text)).map((l) => l.file),
    ),
  ];

  /** One look for a button in every window and sheet: the system's own greys in a window behind, and stood beside ours. */
  it('makes none by the system alone but in what is the system’s own', () => {
    const own: Record<string, string> = { 'Updates.m': 'beside the updater’s, in its own alert' };
    expect(where(/\bbuttonWithTitle:|\w*Button\(title:/).filter((file) => !own[file])).toEqual([]);
  });

  /** The gradient begins the first run, and nothing after it: worn by every Start it said nothing. */
  it('keeps the gradient for the first run', () => {
    expect(where(/\bMVPlaceBegin\(/).sort()).toEqual([
      'Place.m',
      'Welcome.m',
      'WelcomeParts.swift',
    ]);
  });
});

describe("the window's corners", () => {
  /** A control or a chosen row is 6 round, a card 10, and what floats over a picture 14: three depths, told by a corner. */
  const ROUND = [6, 10, 14];
  /** Marks no pointer lands on, round by their own size: a tag of the picture's, a row's chip, a mark behind found words. */
  const MARKS = ['NetworkCell.swift', 'NetworkFound.swift', 'NetworkTabs.swift', 'WindowDesign.m'];
  /** Drawings of a phone and what stands on it. */
  const DRAWN = ['StepPicture.m', 'FrameView.m'];

  it('are one of three', () => {
    const made =
      /(?:cornerRadius = (?:on \? )?|xRadius: ?|\b(?:plateR|r|k\w*R)ound = )(\d+)\b(?!\.)/g;
    const off = lines.flatMap((l) =>
      [...l.text.matchAll(made)]
        .map((m) => Number(m[1]))
        .filter((round) => !ROUND.includes(round))
        .map((round) => `${l.file}:${l.at} ${round}`),
    );
    expect(off.filter((l) => ![...MARKS, ...DRAWN].includes(l.slice(0, l.indexOf(':'))))).toEqual(
      [],
    );
  });
});

describe("the window's symbols", () => {
  /** One meaning, one symbol: each of these says one thing, wherever it stands. */
  const MEANS: [symbol: RegExp, says: string, files: string[]][] = [
    [/"gauge\./, 'Performance', ['Controls.m', 'InspectorTabs.m', 'Style.m']],
    [/"point\.topleft/, 'a flow', ['InspectorTabs.m', 'Style.m']],
    [/"stopwatch"/, 'a measure of time', ['Controls.m', 'TestsFront.swift']],
    [
      /"(?:hare|tortoise)"/,
      'how fast the network is let run',
      ['NetworkBar.m', 'NetworkToolbar.m'],
    ],
    [/"server\.rack"/, 'a host', ['NetworkSourcesRows.swift']],
    [/"sparkles"/, 'an AI client', ['HubPlaces.m', 'HubRows.m', 'NetworkConnect.swift']],
  ];

  it.each(MEANS)('%s says one thing: %s', (symbol, _, files) => {
    expect(
      [...new Set(lines.filter((l) => symbol.test(l.text)).map((l) => l.file))].sort(),
    ).toEqual(files);
  });

  /** The system's bezel is a black slab on a dark card and 1.1:1 on a white one, and its hint 3.95:1. */
  it('stands each field that is typed in on a plate of its own', () => {
    const made =
      /\[NSTextField (?:textFieldWithString:|new\])|NSTextField\(string:|\[NSSecureTextField new\]/;
    const bare = [...new Set(lines.filter((l) => made.test(l.text)).map((l) => l.file))].filter(
      (file) => !/\b(?:MVFieldPlate|MVAppPlate|appPlate)\(/.test(viewerSource(file)),
    );
    expect(bare).toEqual([]);
  });
});
