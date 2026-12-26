import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Screen } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import type { RunResult, StepResult } from '@appdyno/flows';
import { describe, expect, it } from 'vitest';
import { judged, linesOf, shownFailure } from '../../src/flow/fault-judge.js';

/** A step as a run left it: settled and changed unless said. */
const step = (n: number, o: Partial<StepResult> = {}): StepResult => ({
  n,
  line: n + 1,
  step: `step ${n}`,
  ms: 10,
  settled: true,
  changed: true,
  ...o,
});
const passed = (...steps: StepResult[]): RunResult => ({ passed: true, steps });
const failedAt = (n: number, steps: StepResult[], code?: string): RunResult => ({
  passed: false,
  steps,
  failure: { n, line: n + 1, step: `step ${n}`, message: 'not found', ...(code && { code }) },
});

const PHONE = [0, 0, 1080, 2400] as [number, number, number, number];
/** A line of a screen: its words, or a button's, or with an id of its own. */
type Line = string | { label: string; id?: string; button?: true };
/** A screen as a read gives it: its lines, its nodes, its windows. */
const screen = (
  lines: Line[],
  o: {
    nodes?: Partial<Screen['tree']['nodes'][number]>[];
    windows?: Screen['tree']['windows'];
  } = {},
) =>
  ({
    tree: {
      nodes: (o.nodes ?? []).map((n) => ({ p: -1, w: 0, c: 'View', b: PHONE, f: 1, ...n })),
      windows: o.windows ?? [{ type: 1, layer: 1, b: PHONE, active: true, focused: true }],
      truncated: false,
      elapsedMs: 1,
      hash: 'h',
    },
    elements: [],
    list: lines
      .map((l) => (typeof l === 'string' ? { label: l } : l))
      .map((l: Exclude<Line, string>, i) => ({
        ref: `e${i}`,
        role: l.button ? 'button' : 'text',
        label: l.label,
        ...(l.id && { id: l.id }),
        name: l.label,
        nameKind: 'label',
        rect: { x: 0, y: 0, width: 10, height: 10 },
        x: 5,
        y: 5,
        flags: l.button ? ['clickable'] : [],
      })),
    hash: 'h',
  }) as unknown as Screen;

const clean = passed(step(1), step(2), step(3), step(4));

/** The windows of a screen read from the emulator's fixture app. */
const windowsOf = (name: string) =>
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, '../fixtures/apps', `${name}.json`), 'utf8'),
    ) as Tree
  ).windows;

describe("a fault's go, judged against the clean go", () => {
  it('is a crash where the app died, whatever else holds', () => {
    const go = failedAt(3, [step(1), step(2, { settled: false })], 'APP_NOT_RUNNING');
    expect(judged(clean, go, 2, screen([]))).toEqual({ outcome: 'crash', step: 3 });
  });

  it('is stuck where a step from the one that called did not settle, and the clean one did', () => {
    const go = failedAt(4, [step(1), step(2), step(3, { settled: false })]);
    expect(judged(clean, go, 2, screen(['Loading']))).toEqual({ outcome: 'stuck', step: 3 });
    // before the call, or where the clean go did not settle either, it is the app's way
    const before = failedAt(4, [step(1, { settled: false }), step(2), step(3)]);
    expect(judged(clean, before, 2, screen(['Loading'])).outcome).toBe('no error shown');
    const always = passed(step(1), step(2), step(3, { settled: false }), step(4));
    expect(judged(always, failedAt(4, always.steps.slice(0, 3)), 2, screen([])).outcome).not.toBe(
      'stuck',
    );
  });

  it('holds where the flow passed', () => {
    expect(judged(clean, passed(...clean.steps), 2, undefined)).toEqual({ outcome: 'held' });
  });

  it('is blank where the screen at the failure lists nothing', () => {
    expect(judged(clean, failedAt(3, [step(1), step(2)]), 2, screen([]))).toEqual({
      outcome: 'blank',
      step: 3,
    });
  });

  it('is unchanged where the step that called changed nothing, the clean one did, and nothing shows why', () => {
    const go = failedAt(3, [step(1), step(2, { changed: false })]);
    expect(judged(clean, go, 2, screen(['Items']))).toEqual({ outcome: 'unchanged', step: 2 });
    const still = passed(step(1), step(2, { changed: false }), step(3));
    expect(judged(still, go, 2, screen(['Items'])).outcome).toBe('no error shown');
  });

  it('is handled where the failure shows after its step settled, though that step changed nothing', () => {
    // a timeout's, with no spinner: the tap that called settled on the screen it found, and the error came after
    const go = failedAt(3, [step(1), step(2, { changed: false })]);
    expect(judged(clean, go, 2, screen(['Items', 'The request timed out.']))).toEqual({
      outcome: 'handled',
      step: 3,
      shows: 'The request timed out.',
    });
    // a dead tap on a screen that had such words in the clean go too shows nothing of the fault
    const had = linesOf(screen(['Items', 'Retry']));
    expect(judged(clean, go, 2, screen(['Items', 'Retry']), had)).toEqual({
      outcome: 'unchanged',
      step: 2,
    });
  });

  it('judges a screen in Turkish as it does one in English, its way to try again beside it', () => {
    const changed = failedAt(3, [step(1), step(2)]);
    const still = failedAt(3, [step(1), step(2, { changed: false })]);
    const had = linesOf(screen(['Sepet', 'Sipariş özeti']));
    for (const go of [changed, still]) {
      for (const [line, again] of [
        ['No connection', 'Try again'],
        ['Bağlantı yok', 'Tekrar dene'],
        ['BAĞLANTI YOK', 'TEKRAR DENE'],
      ] as const)
        expect(
          judged(clean, go, 2, screen(['Sepet', line, { label: again, button: true }]), had),
        ).toEqual({ outcome: 'handled', step: 3, shows: `${line}, with "${again}" to try again` });
      expect(judged(clean, go, 2, screen(['Sepet', 'Bağlantı yok. Tekrar dene']), had)).toEqual({
        outcome: 'handled',
        step: 3,
        shows: 'Bağlantı yok. Tekrar dene',
      });
    }
    // a screen that says nothing of a failure, as the clean go had it: the go alone says which it is
    expect(judged(clean, changed, 2, screen(['Sepet', 'Sipariş özeti']), had)).toEqual({
      outcome: 'no error shown',
      step: 3,
    });
    expect(judged(clean, still, 2, screen(['Sepet', 'Sipariş özeti']), had)).toEqual({
      outcome: 'unchanged',
      step: 2,
    });
  });

  it('goes by an id that names an error or a retry, whatever the language of its words', () => {
    const go = failedAt(3, [step(1), step(2, { changed: false })]);
    const had = linesOf(screen(['Cart']));
    expect(
      judged(
        clean,
        go,
        2,
        screen([
          'Cart',
          { label: 'Brak połączenia', id: 'cartErrorText' },
          { label: 'Ponów', id: 'retry_button', button: true },
        ]),
        had,
      ),
    ).toEqual({
      outcome: 'handled',
      step: 3,
      shows: 'Brak połączenia, with "Ponów" to try again',
    });
    // a part of a word names nothing
    expect(
      judged(clean, go, 2, screen(['Cart', { label: 'Nowe', id: 'terrorist_row' }]), had).outcome,
    ).toBe('unchanged');
  });

  it('says what is new on a screen it cannot read, and makes no verdict of it', () => {
    const changed = failedAt(3, [step(1), step(2)]);
    const still = failedAt(3, [step(1), step(2, { changed: false })]);
    const had = linesOf(screen(['Cart', 'Updated 12:30']));
    const lines: Line[] = ['Cart', 'Updated 12:31', 'Brak połączenia'];
    expect(judged(clean, changed, 2, screen(lines), had)).toEqual({
      outcome: 'no error shown',
      step: 3,
      shows: 'new on the screen: "Brak połączenia"',
    });
    // nothing a person could go on with came after the step that changed nothing
    expect(judged(clean, still, 2, screen(lines), had)).toEqual({
      outcome: 'unchanged',
      step: 2,
      shows: 'new on the screen: "Brak połączenia"',
    });
    // a button the clean go never had came: the screen did change, though with no words known as an error's
    expect(
      judged(clean, still, 2, screen([...lines, { label: 'Ponów', button: true }]), had),
    ).toEqual({
      outcome: 'no error shown',
      step: 3,
      shows: 'new on the screen: "Brak połączenia", "Ponów"',
    });
  });

  it('is handled where an alert, a dialog or an error’s words show the failure', () => {
    const go = failedAt(3, [step(1), step(2)]);
    const alert = screen(['Server down', 'OK'], {
      nodes: [{ c: 'Alert', t: 'Server down' }],
    });
    expect(judged(clean, go, 2, alert)).toEqual({
      outcome: 'handled',
      step: 3,
      shows: 'an alert: Server down',
    });
    const dialog = screen(['Something happened', 'OK'], {
      windows: [
        { type: 1, layer: 1, b: PHONE, active: false, focused: false },
        { type: 1, layer: 2, b: [100, 900, 980, 1500], active: true, focused: true },
      ],
    });
    expect(judged(clean, go, 2, dialog)).toEqual({
      outcome: 'handled',
      step: 3,
      shows: 'a dialog',
    });
    expect(judged(clean, go, 2, screen(['Items', "Couldn't load the list. Try again"]))).toEqual({
      outcome: 'handled',
      step: 3,
      shows: "Couldn't load the list. Try again",
    });
  });

  it('is no error shown where nothing on the screen says so, which fails nothing', () => {
    const go = failedAt(3, [step(1), step(2)]);
    expect(judged(clean, go, 2, screen(['Items', 'Terrorist movies', 'Errata']))).toEqual({
      outcome: 'no error shown',
      step: 3,
    });
    expect(judged(clean, go, 2, undefined).outcome).toBe('no error shown');
  });
});

describe('what a screen shows of a failure', () => {
  it('takes an error’s words whole, in any case, and none inside another word', () => {
    for (const said of [
      'ERROR 500',
      'Request failed',
      'Can’t reach the server',
      'cannot connect',
      'Unable to load',
      'You are offline',
      'No internet connection',
      'The request timed out.',
      'Something went wrong',
      'Service unavailable',
      'Retry',
    ])
      expect(shownFailure(screen(['Title', said])), said).toBe(said);
    for (const said of [
      'Bir hata oluştu',
      'Sunucu hatası',
      'İşlem başarısız',
      'Ürünler yüklenemedi',
      'Sunucuya ulaşılamıyor',
      'Siparişiniz gönderilemedi',
      'Bağlantı kurulamadı',
      'İnternet bağlantısı yok',
      'ÇEVRİMDIŞI',
      'İstek zaman aşımına uğradı',
      'Bir sorun oluştu',
      'Bir şeyler ters gitti',
      'Lütfen yeniden deneyin',
    ])
      expect(shownFailure(screen(['Başlık', said])), said).toBe(said);
    for (const not of [
      'Terrorist',
      'Retrying soon',
      'Unavailability',
      'Failedness',
      'Sipariş özeti',
      'Hatay',
      'Sonuç bulunamadı',
      'Henüz başlamadı',
      'Bağlantılarım',
      'Deneme sürümü',
    ])
      expect(shownFailure(screen([not])), not).toBeUndefined();
  });

  it('names an alert and the error’s words beside it, cut short where long', () => {
    const long = `Could not load ${'x'.repeat(100)}`;
    const shown = shownFailure(screen([long], { nodes: [{ c: 'Sheet' }] }));
    expect(shown).toMatch(/^an alert, Could not load x+…$/);
    expect(shown?.length).toBeLessThan(100);
    // one hidden is none
    expect(shownFailure(screen(['Hi'], { nodes: [{ c: 'Alert', f: 0 }] }))).toBeUndefined();
  });

  it('takes a dialog by its window alone, where Android lists none of the screen behind it', () => {
    // the fixture's AlertDialog as an emulator read it: its window and the status bar's, and no other
    const shown = screen(['Emin misiniz?', 'The basket will be emptied.', 'CANCEL', 'OK'], {
      windows: windowsOf('android-fixture-dialog'),
    });
    expect(shownFailure(shown)).toBe('a dialog');
  });

  it('takes no dialog where the app’s top window spans the screen, a keyboard or a bar over it', () => {
    const full = screen(['Hi'], {
      windows: [
        { type: 1, layer: 1, b: PHONE, active: false, focused: false },
        { type: 1, layer: 2, b: PHONE, active: true, focused: true },
        { type: 3, layer: 3, b: [0, 0, 1080, 80], active: false, focused: false },
      ],
    });
    expect(shownFailure(full)).toBeUndefined();
    for (const name of ['android-fixture-keyboard', 'android-fixture-sheet'])
      expect(shownFailure(screen(['Hi'], { windows: windowsOf(name) })), name).toBeUndefined();
  });
});
