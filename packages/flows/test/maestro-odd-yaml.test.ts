import { describe, expect, it } from 'vitest';
import { importMaestro, parseFlow } from '../src/index.js';

const imported = (yaml: string) =>
  importMaestro({ folder: '/w', files: ['/w/a.yaml'], read: () => yaml });
const lines = (yaml: string) =>
  imported(yaml)
    .flows[0]?.text.split('\n')
    .slice(3, -1)
    .filter((l) => !l.startsWith('#'));

describe('Maestro import: YAML as people write it', () => {
  it('reads anchors, texts of several lines, quotes, comments and CRLF', () => {
    expect(
      lines(
        [
          'appId: dev.x # the app',
          '---',
          '- tapOn: &send',
          '    id: send',
          '# twice',
          '- tapOn: *send',
          '- inputText: |',
          '    bir',
          '    iki: ğüşıöç İ',
          '- inputText: >-',
          '    one',
          '    line # not a comment',
          "- tapOn: 'Ayşe''nin'",
          '- tapOn: "\\u015Eifre"',
          '- { tapOn: { text: "a, b" } }',
          '- tapOn: Yes',
          '- "back"',
        ].join('\r\n'),
      ),
    ).toEqual([
      'tap id=send',
      'tap id=send',
      'type "bir\\niki: ğüşıöç İ\\n"',
      'type "one line # not a comment"',
      'tap text="Ayşe\'nin"',
      'tap text="Şifre"',
      'tap text="a, b"',
      'tap text="Yes"',
      'press_key back',
    ]);
  });

  it('refuses a file it cannot read, at its line, and one that is no Maestro flow', () => {
    const refusal = (yaml: string) => imported(yaml).refused[0];
    expect(refusal('appId: x\n---\n- tapOn:\n\t\tid: a\n')).toMatchObject({ line: 4 });
    expect(refusal('appId: x\n---\n- tapOn: "a\n')).toMatchObject({
      why: expect.stringContaining('not YAML') as string,
    });
    expect(refusal('appId: x\n---\n- tapOn: *gone\n')).toMatchObject({ line: 3 });
    expect(refusal('appId: x\n---\ntapOn: a\n')).toMatchObject({
      line: 3,
      why: expect.stringContaining('a list of commands') as string,
    });
    for (const other of ['', '\n', '---\n', 'a: 1\n', '- back\n', 'just words', '\u0000', '{}'])
      expect(imported(other), JSON.stringify(other)).toMatchObject({ flows: [], refused: [] });
    expect(imported('').skipped).toEqual([{ file: '/w/a.yaml', why: 'not a Maestro flow' }]);
  });

  it('gives up on anchors that hold one another, and on a text nested past any flow', () => {
    const bomb = Array.from({ length: 12 }, (_, i) =>
      i === 0
        ? '- &a0 [back, back]'
        : `- &a${i} [${Array(9)
            .fill(`*a${i - 1}`)
            .join(', ')}]`,
    );
    for (const yaml of [
      `appId: x\n---\n${bomb.join('\n')}\n`,
      'appId: x\n---\n&a\n- *a\n',
      `appId: x\n---\n- ${'['.repeat(5_000)}\n`,
      `appId: x\n---\n- ${'{a: '.repeat(500)}1${'}'.repeat(500)}\n`,
    ])
      expect(imported(yaml).refused[0]?.why, yaml.slice(0, 40)).toContain('not YAML');
  });

  it('leaves no option out unsaid, a merge key among them', () => {
    const { notes } = imported(
      'appId: x\n---\n- tapOn: &a { id: a }\n- tapOn: { <<: *a, index: 1 }\n',
    );
    expect(notes).toEqual([expect.objectContaining({ kind: 'none', line: 4 })]);
  });

  it("keeps a secret's default out of the flow and of what is said", () => {
    const r = imported(
      'appId: x\nenv:\n  PASSWORD: ${PASSWORD || "hunter2"}\n  PIN: ${CODE || "9731"}\n---\n- inputText: ${PASSWORD}${PIN}\n- inputText: ${API_TOKEN || "tok-55"}\n',
    );
    expect(JSON.stringify(r)).not.toMatch(/hunter2|9731|tok-55/);
    const flow = parseFlow(r.flows[0]?.text ?? '');
    expect(flow.secrets).toEqual(['PASSWORD', 'PIN', 'API_TOKEN']);
    expect(flow.steps.map((st) => st.args.text)).toEqual(['${PASSWORD}${PIN}', '${API_TOKEN}']);
    expect(r.notes.map((n) => [n.command, n.line])).toEqual([
      ['env', 3],
      ['env', 4],
      ['env', 4],
      ['inputText', 7],
    ]);
  });

  /** A generator of the same numbers each run. */
  const seeded = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };

  it('ends every odd file in flows a run can read, with a failing step for each hole, or a refusal', () => {
    const random = seeded(170);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
    const names = ['tapOn', 'inputText', 'swipe', 'launchApp', 'runFlow', 'repeat', 'assertTrue'];
    const more = ['pressKey', 'eraseText', 'copyTextFrom', 'openLink', 'addMedia', 'back', 'retry'];
    const keys = ['id', 'text', 'when', 'times', 'commands', 'file', 'env', 'arguments', 'files'];
    const words = [
      'a',
      '"${b}"',
      '"${"',
      '5',
      '-1',
      'true',
      '~',
      '"$${X}"',
      "'\\Q('",
      '"[a-z]"',
      'ş ı',
    ];
    const value = (depth: number): string =>
      depth > 3 || random() < 0.5
        ? pick(words)
        : random() < 0.6
          ? `{ ${pick(keys)}: ${value(depth + 1)}, ${pick(['optional', 'label', 'index', 'platform'])}: ${pick(words)} }`
          : `[${pick([...names, ...more])}, { ${pick([...names, ...more])}: ${value(depth + 1)} }]`;
    let read = 0;
    for (let i = 0; i < 1_500; i++) {
      const commands = Array.from(
        { length: 4 },
        () => `- ${pick([...names, ...more])}: ${value(0)}`,
      );
      let yaml = `appId: x\nenv: { b: ${pick(words)} }\n---\n${commands.join('\n')}\n`;
      // half of them broken somewhere, as a hand breaks a file
      if (i % 2) {
        const at = Math.floor(random() * yaml.length);
        yaml = `${yaml.slice(0, at)}${pick(['\t', '\n', '"', ':', '- ', '}', '${', '\\', ''])}${yaml.slice(at + 1)}`;
      }
      const r = imported(yaml);
      for (const { text } of r.flows) {
        read++;
        expect(() => parseFlow(text), `${yaml}\n${text}`).not.toThrow();
        const holes = parseFlow(text).steps.filter((st) => st.action === 'unrecorded');
        expect(holes.length > 0, `${yaml}\n${text}`).toBe(r.counts.none > 0);
      }
      if (r.flows.length === 0) expect(r.refused.length + r.skipped.length, yaml).toBe(1);
    }
    expect(read).toBeGreaterThan(800);
  });
});
