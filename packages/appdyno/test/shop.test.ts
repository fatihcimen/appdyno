import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

const swift = read('docs/examples/shop/Shop/ShopApp.swift');
const kotlin = read('android/shop/src/main/kotlin/dev/appdyno/shop/Shop.kt');
/** The words of the iOS app: each as its code has it, and in Turkish where it is translated. */
const catalog = JSON.parse(read('docs/examples/shop/Shop/Localizable.xcstrings')) as {
  strings: Record<
    string,
    { localizations?: { tr?: { stringUnit: { state: string; value: string } } } }
  >;
};
/** And of the Android one, by name. */
const strings = (folder: string) =>
  new Map(
    [
      ...read(`android/shop/src/main/res/${folder}/strings.xml`).matchAll(
        /<string name="(\w+)"[^>]*>([^<]+)<\/string>/g,
      ),
    ].map(([, name = '', text = '']) => [name, text]),
  );
const en = strings('values');
const tr = strings('values-tr');

/** A text with its values in one spelling: `%lld` and `%@` are Swift's, `%1$d` and `%1$s` Android's. */
const said = (text: string) => text.replaceAll(/%(?:lld|@|1\$[ds])/g, '%');
const numbers = (list: string | undefined) =>
  (list ?? '').split(',').map((n) => Number(n.replaceAll('_', '')));

describe('the shop, for iOS and for Android', () => {
  it('sells the same, in the same order, at the same prices', () => {
    const ios = [...swift.matchAll(/Product\(id: \d+, name: "([^"]+)", cents: ([\d_]+)\)/g)].map(
      ([, name, cents]) => [name, ...numbers(cents)],
    );
    const android = [...kotlin.matchAll(/Product\(R\.string\.(\w+), ([\d_]+)\)/g)].map(
      ([, name = '', cents]) => [en.get(name), ...numbers(cents)],
    );
    expect(ios).toHaveLength(8);
    expect(android).toEqual(ios);
  });

  it('has the one bug: a discount table that ends at two, read by a quantity', () => {
    const table = [0, 0, 5];
    expect(numbers(/let discounts = \[([\d, ]+)\]/.exec(swift)?.[1])).toEqual(table);
    expect(numbers(/val discounts = intArrayOf\(([\d, ]+)\)/.exec(kotlin)?.[1])).toEqual(table);
    expect(swift).toContain('discounts[quantity]');
    expect(kotlin).toContain('discounts[quantity]');
  });

  it('says the same in English and in Turkish', () => {
    const ios = Object.entries(catalog.strings).flatMap(([text, { localizations }]) =>
      localizations?.tr ? [[said(text), said(localizations.tr.stringUnit.value)]] : [],
    );
    // the way back is the system's on iOS, in its own words
    const android = [...tr].flatMap(([name, text]) =>
      name === 'back' ? [] : [[said(en.get(name) ?? ''), said(text)]],
    );
    expect(ios).toHaveLength(17);
    expect(new Map(android.map(([a, b]) => [a, b]))).toEqual(new Map(ios.map(([a, b]) => [a, b])));
  });

  it('is walked by one flow, whose every word both have', () => {
    const flow = read('docs/examples/shop/flows/checkout.flow');
    const words = [...flow.matchAll(/ text="([^"]+)"/g)].map(([, text = '']) =>
      text.replace(/\(3\)/, '(%)').replace(/\$[\d.]+/, '%'),
    );
    expect(words).toHaveLength(8);
    const android = [...en.values()].map(said);
    const ios = Object.keys(catalog.strings).map(said);
    for (const word of words) {
      expect(android).toContain(word);
      expect(ios).toContain(word);
    }
    // its words are the English ones: on a device in Turkish the app starts in English for it
    expect(flow).toMatch(/^launch language=en$/m);
  });
});
