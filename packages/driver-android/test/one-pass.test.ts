import { describe, expect, it } from 'vitest';
import { differing, fastest, LONG, QUICK_MS } from '@appdyno/testing/one-pass.js';
import { parseDevices } from '../src/adb-wire.js';
import { descriptionIn } from '../src/crashes.js';
import { processLine } from '../src/holders.js';
import { simpleperfRow } from '../src/perf/parse-app.js';
import { FULLY_DRAWN } from '../src/perf/parse-launch.js';
import { parseCsv, parseFullyDrawn, parseGfxSummary } from '../src/perf/parse.js';

const spaces = ' '.repeat(LONG);
const groups = (m: RegExpExecArray | null) => (m ? [...m].slice(1) : undefined);

// each against the pattern it took the place of, and on a long text that pattern took seconds on
describe('what reads what a device says in one pass', () => {
  it('reads a device of the list by its serial and its words', () => {
    const was = (text: string) =>
      text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => {
          const [, serial = '', words = ''] = /^(\S+(?: \(\d+\)\S*)?)\s*(.*)$/.exec(line) ?? [];
          const [state = '', ...rest] = words.split(/\s+/);
          const props: Record<string, string> = {};
          for (const kv of rest) {
            const i = kv.indexOf(':');
            if (i > 0) props[kv.slice(0, i)] = kv.slice(i + 1);
          }
          return { serial, state, props };
        });
    const pieces = ['a', ' ', '\t', '(2)', ' (3)', 'x:y', '\r', '\u2028', '\n', 'device'];
    expect(differing(pieces, was, parseDevices)).toEqual([]);
    expect(fastest(() => parseDevices(`a${spaces}\rb`))).toBeLessThan(QUICK_MS);
  });

  it("reads an exit's description up to what follows it", () => {
    const was = (s: string) => /description=(.*?)(?: state=| trace=|$)/m.exec(s)?.[1];
    const pieces = ['description=', 'a', ' ', ' state=', ' trace=', '\n', '\r', '\u2029', '='];
    expect(differing(pieces, was, descriptionIn)).toEqual([]);
    expect(fastest(() => descriptionIn('description=a'.repeat(LONG / 13)))).toBeLessThan(QUICK_MS);
  });

  it('reads a process by its id, its user and its command', () => {
    const was = (s: string) => groups(/^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(s));
    const now = (s: string) => {
      const p = processLine(s);
      return p && [...p];
    };
    expect(differing(['1', '23', ' ', '\t', 'a', 'sh -c', '\r', '\u2028'], was, now)).toEqual([]);
    expect(fastest(() => processLine(`0 ! a${spaces}\rb`))).toBeLessThan(QUICK_MS);
  });

  it('reads a row of a CPU profile', () => {
    const was = (s: string) => {
      const m = /^\s*([\d.]+)%\s+(\d+)\s+(.+?)\s*$/.exec(s);
      return m ? { percent: Number(m[1]), samples: Number(m[2]), symbol: m[3] } : undefined;
    };
    expect(differing(['1', '2.5', '%', ' ', '\t', 'a', '\r', 'b c'], was, simpleperfRow)).toEqual(
      [],
    );
    expect(fastest(() => simpleperfRow(`.% 0 a${spaces}\rb`))).toBeLessThan(QUICK_MS);
  });

  it('reads the trace processor CSV as its quotes have it', () => {
    const was = (csv: string) => {
      const table: string[][] = [];
      let row: string[] = [];
      for (const m of csv.matchAll(/("(?:[^"]|"")*"|[^,\n]*)(,|\n|$)/g)) {
        const raw = m[1] ?? '';
        row.push(raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw);
        if (m[2] !== ',') {
          if (row.some(Boolean)) table.push(row);
          row = [];
        }
        if (m[2] === '') break;
      }
      const [columns = [], ...rows] = table;
      return { columns, rows };
    };
    expect(differing(['"', '""', ',', '\n', 'a', '1', ' '], was, parseCsv)).toEqual([]);
    expect(fastest(() => parseCsv(`"${'""'.repeat(LONG / 2)}`))).toBeLessThan(QUICK_MS);
    expect(fastest(() => parseCsv('"a,'.repeat(LONG / 3)))).toBeLessThan(QUICK_MS);
  });

  it('reads when an app was fully drawn', () => {
    const was = (log: string) =>
      [...log.matchAll(/Fully drawn (\S+?)\/\S+: \+(?:(\d+)m)?(?:(\d+)s)?(\d+)ms/g)].map((m) => [
        ...m,
      ]);
    const now = (log: string) => [...log.matchAll(FULLY_DRAWN)].map((m) => [...m]);
    const pieces = ['Fully drawn ', 'a', '/', ':', ' ', ': +', '1', 'm', 's', 'ms', '.b'];
    expect(differing(pieces, was, now)).toEqual([]);
    expect(parseFullyDrawn('Fully drawn /a/b/.Main: +5ms', '/a')).toBe(5);
    expect(
      fastest(() => parseFullyDrawn(`Fully drawn !${'/!'.repeat(LONG / 2)}`, 'a')),
    ).toBeLessThan(QUICK_MS);
  });

  it('reads the frame histogram bucket by bucket', () => {
    const head = 'Total frames rendered: 100\nJanky frames: 5 (5.00%)\nHISTOGRAM:';
    const was = (hist: string) => {
      const out = { frames: 0, over16: 0, over700: 0 };
      for (const [, ms, n] of hist.matchAll(/(\d+)ms=(\d+)/g)) {
        out.frames += Number(n);
        if (Number(ms) > 16) out.over16 += Number(n);
        if (Number(ms) >= 700) out.over700 += Number(n);
      }
      return hist ? out : undefined;
    };
    const now = (hist: string) => parseGfxSummary(`${head}${hist}`).histogram;
    expect(differing(['1', '17', '700', 'ms', '=', ' ', 'x', 'ms='], was, now)).toEqual([]);
    expect(fastest(() => parseGfxSummary(`${head}${'0'.repeat(LONG)}`))).toBeLessThan(QUICK_MS);
  });
});
