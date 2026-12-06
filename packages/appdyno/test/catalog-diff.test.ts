import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalogOf, changes, previousOf, refused } from '../scripts/catalog-diff.mjs';

const root = join(import.meta.dirname, '../../..');

/** A page's table of every tool, as tools-table.mjs writes it, with these rows. */
const pageOf = (...rows: string[]) =>
  [
    '# Tools',
    '## Every tool',
    '| tool | what it does | inputs |',
    '| --- | --- | --- |',
    ...rows.map((r) => `| ${r} |`),
    '## Afterwards',
    '| `not_a_tool` | in another table | `x` |',
  ].join('\n');
const BEFORE = pageOf(
  '`list_devices` | Lists | `selected`',
  '`manage_simulator` | Boots | **`action`**: `list`, `boot`; `name`; `timeoutMs`: `5000` (default)',
  '`take_screenshot` | Takes | –',
);

describe("the tools' catalog, by the reference's table", () => {
  it('is each tool, each input, each value an input takes, and which are required, and no default', () => {
    expect([...catalogOf(BEFORE)]).toEqual([
      'list_devices',
      'list_devices.selected',
      'manage_simulator',
      'manage_simulator.action',
      'manage_simulator.action!',
      'manage_simulator.action=list',
      'manage_simulator.action=boot',
      'manage_simulator.name',
      'manage_simulator.timeoutMs',
      'take_screenshot',
    ]);
  });

  it('reads the page as it stands: every tool, and no input it cannot read', () => {
    const words = [...catalogOf(readFileSync(join(root, 'docs/reference/tools.md'), 'utf8'))];
    expect(words.filter((w) => !w.includes('.'))).toHaveLength(28);
    expect(words.filter((w) => w.includes(':'))).toEqual([]);
    expect(words).toContain('inspect_app.action=web_eval');
  });

  it('tells what came, what went, and what became required', () => {
    const after = catalogOf(
      pageOf(
        '`list_devices` | Lists | **`selected`**',
        '`manage_simulator` | Boots | **`action`**: `list`, `boot`, `create`; `timeoutMs`: `9000` (default)',
        '`take_screenshot` | Takes | `file`',
        '`send_push` | Sends | **`payload`**',
      ),
    );
    expect(changes(catalogOf(BEFORE), after)).toEqual({
      added: [
        'manage_simulator.action=create',
        'take_screenshot.file',
        'send_push',
        'send_push.payload',
      ],
      removed: ['manage_simulator.name'],
      required: ['list_devices.selected'],
    });
  });

  it('counts an input that comes required to a tool that was there as one now required, and a new tool whole as added', () => {
    const after = catalogOf(
      pageOf(
        '`list_devices` | Lists | `selected`',
        '`manage_simulator` | Boots | **`action`**: `list`, `boot`; `name`; `timeoutMs`: `5000` (default)',
        '`take_screenshot` | Takes | **`file`**',
        '`send_push` | Sends | **`payload`**',
      ),
    );
    const c = changes(catalogOf(BEFORE), after);
    expect(c).toEqual({
      added: ['take_screenshot.file', 'send_push', 'send_push.payload'],
      removed: [],
      required: ['take_screenshot.file'],
    });
    // a call of take_screenshot that 1.3 took is refused by it
    expect(refused('1.4.0', '1.3.2', c)).toEqual(['requires take_screenshot.file']);
  });
});

describe('what a release may change of it', () => {
  const c = {
    added: ['send_push'],
    removed: ['manage_simulator.name'],
    required: ['list_devices.selected'],
  };

  it('a patch release nothing, a minor one nothing a client relies on, a major one anything', () => {
    expect(refused('1.3.1', '1.3.0', c)).toEqual([
      'takes manage_simulator.name',
      'requires list_devices.selected',
      'adds send_push',
    ]);
    expect(refused('1.4.0', '1.3.2', c)).toEqual([
      'takes manage_simulator.name',
      'requires list_devices.selected',
    ]);
    expect(refused('1.4.0', '1.3.0', { added: ['send_push'], removed: [], required: [] })).toEqual(
      [],
    );
    expect(refused('2.0.0', '1.9.3', c)).toEqual([]);
  });

  it('is held against the newest release below it, a release candidate none', () => {
    const tags = ['v1.2.0', 'v1.3.0', 'v1.3.1', 'v1.4.0', 'v1.4.0-rc.1', 'v1.10.0', 'other', ''];
    expect(previousOf('1.4.0', tags)).toBe('1.3.1');
    expect(previousOf('1.11.0', tags)).toBe('1.10.0');
    expect(previousOf('1.2.0', tags)).toBeUndefined();
  });
  it('is held against the release a client has, past a tag whose release never published', () => {
    expect(previousOf('1.5.1', ['v1.4.2', 'v1.5.0'])).toBe('1.4.2');
    expect(previousOf('1.5.2', ['v1.4.2', 'v1.5.0', 'v1.5.1'])).toBe('1.5.1');
  });
});
