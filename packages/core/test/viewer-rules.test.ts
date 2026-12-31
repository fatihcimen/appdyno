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
    [/"globe"/, 'what runs in a browser', ['ClientRow.swift']],
    [/"sparkles"/, 'an AI client', ['HubPlaces.m', 'HubRows.m', 'NetworkConnect.swift']],
  ];

  it.each(MEANS)('%s says one thing: %s', (symbol, _, files) => {
    expect(
      [...new Set(lines.filter((l) => symbol.test(l.text)).map((l) => l.file))].sort(),
    ).toEqual(files);
  });
});
