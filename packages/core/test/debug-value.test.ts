import { describe, expect, it } from 'vitest';
import { must, valueText, type DapVariable } from '../src/index.js';

type Kept = Omit<DapVariable, 'variablesReference'> & { fields?: Kept[] };

/** Variables as Xcode 27.2's lldb-dap answered them for a small Swift program, served by their references. */
function recorded(root: Kept) {
  const under = new Map<number, Kept[]>();
  let last = 0;
  const kept = ({ fields, ...v }: Kept): DapVariable => {
    if (!fields) return { ...v, variablesReference: 0 };
    under.set(++last, fields);
    return { ...v, variablesReference: last };
  };
  const asked: object[] = [];
  const read = (ref: number, count: number) => {
    asked.push({ ref, count });
    return Promise.resolve(must(under.get(ref), 'fields').slice(0, count).map(kept));
  };
  return { v: kept(root), read, asked };
}
const said = (v: Kept) => {
  const r = recorded(v);
  return valueText(r.v, r.read);
};

const tea: Kept = {
  name: '[0]',
  type: 'cart.Item',
  value: 'cart.Item',
  fields: [
    { name: 'name', type: 'String', value: '"Tea"' },
    { name: 'price', type: 'Double', value: '4.5' },
    {
      name: 'tags',
      type: '[String]',
      value: '2 values',
      indexedVariables: 2,
      fields: [
        { name: '[0]', type: 'String', value: '"hot"' },
        { name: '[1]', type: 'String', value: '"green"' },
      ],
    },
  ],
};

describe('a value as its source reads', () => {
  it.each<[string, Kept]>([
    ['1.2', { name: 'taxRate', type: 'Double', value: '1.2' }],
    ['"x\\ny"', { name: 'note', type: 'String?', value: 'some "x\\ny"', fields: [] }],
    ['nil', { name: 'missing', type: 'Int?', value: 'nil nil' }],
    ['3', { name: 'limit', type: 'Int?', value: '3 3', fields: [] }],
    ['Item(name: "Tea", price: 4.5, tags: ["hot", "green"])', tea],
    [
      '["key": 4.5]',
      {
        name: 'byName',
        type: '[String : Double]',
        value: '1 key/value pair',
        indexedVariables: 1,
        fields: [
          {
            name: '[0]',
            type: '(key: String, value: Double)',
            value: '(key: String, value: Double)',
            fields: [
              { name: 'key', type: 'String', value: '"key"' },
              { name: 'value', type: 'Double', value: '4.5' },
            ],
          },
        ],
      },
    ],
    ['[]', { name: 'a', type: '[Int]', value: '0 values', fields: [] }],
    ['[:]', { name: 'a', type: '[String : Int]', value: '0 key/value pairs', fields: [] }],
    [
      '.percent(10)',
      {
        name: 'coupon',
        type: 'cart.Coupon',
        value: 'percent',
        fields: [{ name: 'percent', type: 'Int', value: '10' }],
      },
    ],
    ['.none', { name: 'coupon', type: 'cart.Coupon', value: 'none' }],
    [
      '(left: 1, right: "two")',
      {
        name: 'pair',
        type: '(left: Int, right: String)',
        value: '(left: Int, right: String) @ 0x16b55a220',
        fields: [
          { name: 'left', type: 'Int', value: '1' },
          { name: 'right', type: 'String', value: '"two"' },
        ],
      },
    ],
    [
      '1970-01-01 00:00:00 UTC',
      {
        name: 'when',
        type: 'Foundation.Date',
        value: '1970-01-01 00:00:00 UTC',
        fields: [{ name: '_time', type: 'Double', value: '-978307200' }],
      },
    ],
    [
      'Cart(owner: "Ada", parent: nil)',
      {
        name: 'cart',
        type: 'cart.Cart',
        value: '0x000000010502a900',
        fields: [
          { name: 'owner', type: 'String?', value: 'some "Ada"', fields: [] },
          { name: 'parent', type: 'cart.Cart?', value: 'nil nil' },
        ],
      },
    ],
  ])('%s', async (text, v) => {
    expect(await said(v)).toBe(text);
  });

  it('says how much of a long one it left out, and does not read that', async () => {
    const fields = Array.from({ length: 500 }, (_, i) => ({
      name: `[${i}]`,
      type: 'Int',
      value: String(i),
    }));
    const big = recorded({
      name: 'big',
      type: '[Int]',
      value: '500 values',
      indexedVariables: 500,
      fields,
    });
    expect(await valueText(big.v, big.read)).toBe('[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, … 490 more]');
    expect(big.asked).toEqual([{ ref: 1, count: 11 }]);
    const long = await said({ name: 's', type: 'String', value: `"${'x'.repeat(2_000)}"` });
    expect(long).toMatch(/^"x{200,400}… \(\d+ more characters\)$/);
  });

  it('is cut as a whole where its fields say too much, as a SwiftUI view of a screen does', async () => {
    const fields = Array.from({ length: 9 }, (_, i) => ({
      name: `_state${i}`,
      type: 'String',
      value: `"${'y'.repeat(120)}"`,
    }));
    const text = await said({ name: 'self', type: 'Shop.Home', value: 'Shop.Home', fields });
    expect(text).toMatch(/^Home\(_state0: "y+", _state1: /);
    expect(text).toMatch(/… \(\d+ more characters\)$/);
    expect(text.length).toBeLessThan(650);
  });

  it('ends where an object holds itself', async () => {
    const v: DapVariable = { name: 'a', type: 'm.Node', value: '0x1', variablesReference: 1 };
    let reads = 0;
    const text = await valueText(v, () => {
      reads++;
      return Promise.resolve([{ ...v, name: 'next' }]);
    });
    expect(text).toBe('Node(next: Node(next: Node(next: Node(…))))');
    expect(reads).toBe(3);
  });

  it('gives a value whose fields could not be read as the debugger said it', async () => {
    const v: DapVariable = { name: 'a', type: 'm.Node', value: '0x1', variablesReference: 1 };
    expect(await valueText(v, () => Promise.reject(new Error('no')))).toBe('Node(…)');
  });
});
