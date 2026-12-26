import { describe, expect, it } from 'vitest';
import { importMaestro, parseFlow } from '../src/index.js';

/** The commands and options are Maestro's own: https://docs.maestro.dev/reference/commands-available */
const flowOf = (commands: string, head = 'appId: dev.x') => {
  const yaml = `${head}\n---\n${commands}\n`;
  const r = importMaestro({
    folder: '/w',
    files: ['/w/a.yaml'],
    read: only({ '/w/a.yaml': yaml }),
  });
  const text = r.flows.find((f) => f.to === '/w/a.flow')?.text ?? '';
  return { ...r, text, lines: text.split('\n').slice(text.split('\n').indexOf('') + 1, -1) };
};

function only(files: Record<string, string>) {
  return (path: string) => {
    const text = files[path];
    if (text === undefined) throw new Error(`no ${path}`);
    return text;
  };
}

/** A folder's import: each flow's text by its name in the folder. */
const folderOf = (files: Record<string, string>, named = Object.keys(files)) => {
  const all = Object.fromEntries(Object.entries(files).map(([k, v]) => [`/w/${k}`, v]));
  const r = importMaestro({ folder: '/w', files: named.map((f) => `/w/${f}`), read: only(all) });
  return { ...r, texts: Object.fromEntries(r.flows.map((f) => [f.to.slice(3), f.text])) };
};

describe('Maestro import: commands', () => {
  it.each([
    ['- tapOn: Send', 'tap text="Send"'],
    ['- tapOn:\n    id: submit', 'tap id=submit'],
    ['- tapOn:\n    id: "dev.x:id/submit"', 'tap id=dev.x:id/submit'],
    ['- tapOn:\n    id: ".*:id/submit"', 'tap id=submit'],
    ['- tapOn:\n    text: Row\n    index: 2', 'tap text="Row" index=2 !ambiguous'],
    ['- tapOn:\n    text: Go\n    repeat: 2', 'tap text="Go"\ntap text="Go"'],
    ['- tapOn:\n    id: a\n    enabled: true', 'assert id=a check=enabled\ntap id=a'],
    ['- doubleTapOn: Map', 'double_tap text="Map"'],
    ['- longPressOn:\n    id: row', 'long_press id=row'],
    ['- assertVisible: Total', 'assert text="Total"'],
    ['- assertVisible:\n    id: sum\n    text: "5"', 'assert id=sum check=text equals=5'],
    ['- assertVisible:\n    id: a\n    checked: false', 'assert id=a check=checked expect=false'],
    ['- assertNotVisible: Error', 'assert text="Error" check=absent'],
    [
      '- extendedWaitUntil:\n    visible: In\n    timeout: 60000',
      'wait_for text="In" timeoutMs=60000',
    ],
    ['- extendedWaitUntil:\n    notVisible:\n      id: spin', 'wait_for id=spin gone'],
    ['- inputText: 0123', 'type "0123"'],
    ['- eraseText', 'press_key delete count=50'],
    ['- eraseText: 120', 'press_key delete count=100\npress_key delete count=20'],
    ['- pressKey: enter', 'press_key enter'],
    ['- pressKey: Volume Up', 'press_key volumeUp'],
    ['- back', 'press_key back'],
    ['- action: back', 'press_key back'],
    ['- hideKeyboard', 'hide_keyboard'],
    ['- scroll', 'swipe up'],
    ['- swipe:\n    direction: LEFT\n    from:\n      id: row', 'swipe left id=row'],
    ['- scrollUntilVisible:\n    element: Row', 'scroll_to text="Row"'],
    [
      '- scrollUntilVisible:\n    element: Row\n    direction: UP',
      'scroll_to text="Row" direction=down',
    ],
    ['- launchApp', 'stop\nlaunch'],
    ['- launchApp:\n    stopApp: false', 'launch'],
    ['- launchApp:\n    clearState: true', 'clear\nlaunch'],
    ['- launchApp: dev.other', 'stop "dev.other"\nlaunch "dev.other"'],
    ['- launchApp:\n    clearKeychain: true\n    stopApp: false', 'setting keychain reset\nlaunch'],
    ['- clearState\n- launchApp', 'clear\nlaunch'],
    ['- stopApp', 'stop'],
    ['- killApp', 'stop background'],
    ['- openLink: "app://x"', 'open_link "app://x"'],
    ['- takeScreenshot: home', 'screenshot home'],
    ['- setLocation:\n    latitude: 41.5\n    longitude: "-3"', 'set_location 41.5 -3'],
    ['- setAirplaneMode: Enabled', 'setting airplane on'],
    ['- setDarkMode: Disabled', 'setting dark_mode off'],
    ['- setOrientation: landscapeLeft', 'setting orientation landscape_left'],
    [
      '- copyTextFrom:\n    id: sum\n- assertTrue: ${maestro.copiedText == "5"}',
      'assert id=sum check=text equals=5',
    ],
  ])('%s is the same step', (yaml, lines) => {
    const r = flowOf(yaml);
    expect(r.lines.join('\n')).toBe(lines);
    expect(r.notes).toEqual([]);
    expect(r.counts).toMatchObject({ differs: 0, none: 0 });
  });

  it.each([
    ['', 'tolerance=5'],
    ['95', 'tolerance=5'],
    ['99.9', 'tolerance=0.1'],
    ['98.765', 'tolerance=1.235'],
    ['100', 'tolerance=0'],
  ])(
    'writes the share of a picture that must match, %s, as what may differ',
    (match, tolerance) => {
      const said = match && `\n    thresholdPercentage: ${match}`;
      const { lines } = flowOf(`- assertScreenshot:\n    path: home${said}`);
      expect(lines.at(-1)).toBe(`visual home ${tolerance}`);
    },
  );

  it('hands a launch its arguments as Maestro does on each platform', () => {
    const { lines } = flowOf('- launchApp:\n    arguments:\n      env: staging\n      -v: "2"');
    expect(lines).toEqual([
      'stop',
      'only ios launch arg=-env arg=staging arg=-v arg=2',
      'only android launch arg="env=staging" arg="-v=2"',
    ]);
    const typed = flowOf('- launchApp:\n    arguments:\n      fast: true');
    expect(typed.lines).toContain('only ios launch arg=fast arg=true');
    expect(typed.notes[0]).toMatchObject({ kind: 'differs', command: 'launchApp', line: 3 });
  });

  it.each([
    ['- tapOn:\n    id: a\n    optional: true', 'tap id=a', /optional there/],
    ['- assertVisible: "Total.*"', 'assert text="Total"', /anywhere in it/],
    [
      '- scrollUntilVisible:\n    element: Row\n    speed: 80',
      'scroll_to text="Row"',
      /^speed left out/,
    ],
    [
      '- retry:\n    maxRetries: 2\n    commands:\n      - tapOn: Go',
      'tap text="Go"',
      /tried once/,
    ],
    ['- takeScreenshot: shots/a b', 'screenshot a-b', /kept as a-b\.png/],
    [
      '- extendedWaitUntil:\n    visible: In\n    timeout: 900000',
      'wait_for text="In" timeoutMs=600000',
      /900000 is 600000 ms/,
    ],
  ])('%s is nearly the same, and says how it is not', (yaml, line, why) => {
    const r = flowOf(yaml);
    expect(r.lines.at(-1)).toBe(line);
    expect(r.lines[0]).toMatch(/^# a\.yaml:3 /);
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toMatchObject({ file: '/w/a.yaml', line: 3, kind: 'differs' });
    expect(r.notes[0]?.why).toMatch(why);
    expect(r.counts.none).toBe(0);
  });

  it.each([
    ['tapOn:\n    point: "50%,80%"', /no point in percents/],
    ['tapOn:\n    text: Buy\n    below: Shoes', /by another, as below does/],
    ['tapOn: "Buy|Get"', /this is a pattern/],
    ['tapOn: "Item [0-9]+"', /this is a pattern/],
    ['tapOn: "Don.t allow"', /a dot stands for any character/],
    ['tapOn: ".*"', /fits any element/],
    ['tapOn:\n    id: "row_.*"', /id= takes a whole id/],
    ['tapOn:\n    id: a\n    index: -1', /index -1/],
    ['tapOn:\n    id: a\n    shake: hard', /no option shake/],
    ['tapOn:\n    enabled: true', /names no text and no id/],
    ['swipe:\n    start: 50%, 80%\n    end: 50%, 20%', /from point to point/],
    ['runScript: seed.js', /runs no script/],
    ['evalScript: ${output.a = 1}', /runs no JavaScript/],
    ['assertTrue: ${output.a == 1}', /runs no JavaScript/],
    ['inputText: ${new Date().getTime()}', /runs no JavaScript/],
    ['inputRandomEmail', /no text at random/],
    ['pasteText', /keeps no copied text/],
    ['toggleDarkMode', /turns none round/],
    ['travel:\n    points: ["0,0", "1,1"]', /no route/],
    ['assertWithAI: is it nice', /asks no model/],
    ['pressKey: Remote Menu', /no Remote Menu/],
    [
      'repeat:\n    while:\n      visible: More\n    commands:\n      - tapOn: More',
      /as long as the screen/,
    ],
    ['launchApp:\n    permissions: { notifications: deny }', /denies no permission/],
    ['fly', /no command fly/],
  ])('- %s has no step: it is one that fails, and says why', (yaml, why) => {
    const r = flowOf(`- back\n- ${yaml}\n- back`);
    expect(r.notes).toEqual([expect.objectContaining({ kind: 'none', line: 4 })]);
    expect(r.notes[0]?.why).toMatch(why);
    const at = r.lines.findIndex((l) => l.startsWith('unrecorded "a.yaml:4 '));
    expect(r.lines[at - 1]).toMatch(/^# no step for a\.yaml:4 /);
    expect([r.lines[0], r.lines.at(-1)]).toEqual(['press_key back', 'press_key back']);
    expect(r.counts.none).toBeGreaterThan(0);
  });

  it('reads a pattern that is only words as the words', () => {
    const texts = {
      'Are you sure?': 'Are you sure?',
      'Total (3)': 'Total (3)',
      '[Ad 1] $9.99+': '[Ad 1] $9.99+',
      'Sent \\(1\\)\\.': 'Sent (1).',
      '^Home$': 'Home',
      '(?i)home': 'home',
      '\\Qa.*b\\E': 'a.*b',
      'Gönder, İzmir ığ': 'Gönder, İzmir ığ',
    };
    for (const [pattern, words] of Object.entries(texts))
      expect(flowOf(`- tapOn: ${JSON.stringify(pattern)}`).lines, pattern).toEqual([
        `tap text=${JSON.stringify(words)}`,
      ]);
    expect(flowOf('- tapOn: ".*left.*"').lines).toEqual(['tap text="left"']);
  });

  it('checks that a text is gone by words that find all its pattern fits, or by no step', () => {
    const gone = (pattern: string) =>
      flowOf(`- assertNotVisible: ${JSON.stringify(pattern)}`).lines.at(-1);
    for (const pattern of ['Error', 'Error$', '^Error$', '(Error)', '.*(Error).*', '.*Error$'])
      expect(gone(pattern), pattern).toBe('assert text="Error" check=absent');
    // the words as they stand are what a person means, and Maestro takes them so too
    for (const words of ['Are you sure?', 'Total (3)', '[Ad 1] $9.99+', '1+1', 'Loading...'])
      expect(gone(words), words).toBe(`assert text=${JSON.stringify(words)} check=absent`);
    for (const pattern of ['colou?r', 'Errors?', '.*Errors?.*', 'Lo+l', 'Disney+'])
      expect(gone(pattern), pattern).toMatch(/^unrecorded .* its \? \* or \+ is of a pattern/);
    const dot = flowOf('- extendedWaitUntil:\n    notVisible: "Wi.Fi"');
    expect(dot.lines.at(-1)).toBe('wait_for text="Wi.Fi" gone');
    expect(dot.notes).toMatchObject([
      { kind: 'differs', why: expect.stringMatching(/^a dot is a dot here/) as string },
    ]);
  });

  it('writes the steps a condition holds under its hole, as comments a person may take back', () => {
    const r = flowOf(
      '- runFlow:\n    when:\n      platform: iOS\n      visible: Allow\n    commands:\n      - tapOn: Allow\n- back',
    );
    expect(r.lines).toEqual([
      expect.stringMatching(/^# no step for a\.yaml:3 runFlow\. Instead: .*alert allow/),
      'only ios unrecorded "a.yaml:3 runFlow: a flow takes one way, whatever the screen shows"',
      '#   tap text="Allow"',
      'press_key back',
    ]);
    expect(r.counts).toEqual({ same: 1, differs: 0, none: 2 });
  });

  it('keeps commands to a platform, a part of them the same, and leaves out what never runs', () => {
    const { lines, notes } = flowOf(`- runFlow:
    when: { platform: Android }
    commands:
      - back
      - tapOn: OK
      - runFlow: { when: { platform: ios }, commands: [scroll] }
- runFlow: { when: { platform: ios }, commands: [scroll] }
- runFlow: { when: { true: "\${maestro.platform == 'ios'}" }, commands: [hideKeyboard] }
- runFlow: { when: { platform: Web }, commands: [scroll] }`);
    expect(lines).toEqual([
      ...['only android', '  press_key back', '  tap text="OK"'],
      ...['  # left out: its condition never holds here', 'end'],
      ...['only ios', '  swipe up', '  hide_keyboard', 'end'],
      '# left out: its condition never holds here',
    ]);
    expect(notes).toEqual([]);
  });

  it('writes a repeat out as often as it says, up to what a person would read', () => {
    const repeat = (times: number) =>
      flowOf(`- repeat:\n    times: ${times}\n    commands:\n      - tapOn: More`);
    expect(repeat(3).lines).toEqual(Array(3).fill('tap text="More"'));
    expect(repeat(5000).notes[0]).toMatchObject({ kind: 'none' });
    expect(repeat(5000).lines.at(-1)).toBe('#   tap text="More"');
  });
});

describe('Maestro import: values', () => {
  it('writes a constant in, gives a name to a run, and keeps a secret out of the file', () => {
    const { text, notes } = flowOf(
      '- inputText: ${USER}\n- inputText: ${city}\n- inputText: ${PASSWORD}\n- inputText: "\\\\${A} ${OTHER_PIN}"',
      'appId: ${APP}\nenv:\n  USER: Ayşe\n  PASSWORD: hunter2',
    );
    expect(text).toBe(`# from a.yaml
# PASSWORD is a secret here, given by --env-file or the environment: its value stands in a.yaml:4, and no flow holds one
app "\${APP}"
param APP
param CITY
secret PASSWORD
secret OTHER_PIN

type "Ayşe"
# a.yaml:7 inputText: \${city} is \${CITY} here: a flow's names are capitals
type "\${CITY}"
type "\${PASSWORD}"
type "$\${A} \${OTHER_PIN}"
`);
    expect(JSON.stringify(notes)).not.toContain('hunter2');
    expect(parseFlow(text).params).toEqual(['APP', 'CITY']);
  });

  it('writes a default in, and says that a run no longer changes it', () => {
    const { lines, notes } = flowOf(
      '- inputText: ${CITY || "İzmir"}\n- runFlow: { when: { true: "${STORE == \'a\'}" }, commands: [back] }',
      'appId: dev.x\nenv:\n  STORE: ${STORE || "a"}',
    );
    expect(lines).toContain('type "İzmir"');
    expect(notes.map((n) => [n.command, n.line])).toEqual([
      ['env', 3],
      ['inputText', 5],
      ['runFlow', 6],
    ]);
  });

  it('refuses a dollar right before a name, which a flow reads as a literal ${', () => {
    const { notes } = flowOf('- inputText: "$${PRICE}"');
    expect(notes[0]).toMatchObject({ kind: 'none', instead: 'the $ put in the value' });
  });

  it('gives one name one meaning over all its files', () => {
    const { texts } = folderOf({
      'a.yaml': 'appId: x\nenv: { PIN: "1111" }\n---\n- inputText: ${PIN}\n- runFlow: b.yaml\n',
      'b.yaml': 'appId: x\nenv: { PIN: "2222" }\n---\n- inputText: ${PIN}\n',
    });
    expect(texts['a.flow']).toContain('type "${PIN}"');
    expect(texts['b.flow']).toContain('type "${PIN_2}"');
    expect(texts['a.flow']).toContain('run "b.flow"');
  });
});

describe('Maestro import: files', () => {
  const START = '- launchApp\n';

  it('names a file that only others run with a _, and runs it from where it is', () => {
    const { texts, notes } = folderOf({
      'login.yaml':
        'appId: x\nname: Sign in\ntags: [smoke, "a b"]\n---\n- runFlow: parts/open.yaml\n- back\n',
      'parts/open.yaml': `appId: x\n---\n${START}- runFlow: deep/wait.yml\n`,
      'parts/deep/wait.yml': 'appId: x\n---\n- assertVisible: In\n',
      'more/alone.yaml': `appId: x\n---\n${START}`,
    });
    expect(Object.keys(texts).sort()).toEqual([
      'login.flow',
      'more/alone.flow',
      'parts/_open.flow',
      'parts/deep/_wait.flow',
    ]);
    expect(texts['login.flow']).toBe(
      '# from login.yaml\n# Sign in\napp x\ntag smoke a-b\n\nrun "parts/_open.flow"\npress_key back\n',
    );
    expect(texts['parts/_open.flow']).toContain('run "deep/_wait.flow"');
    expect(notes.map((n) => n.command)).toEqual(['tags']);
  });

  it("goes by the workspace's config.yaml for what is a test, and says what else it holds", () => {
    const { texts, workspace, skipped } = folderOf({
      'config.yaml':
        'flows: ["tests/**", "!tests/old/*"]\nincludeTags: [smoke]\nexecutionOrder: { flowsOrder: [a] }\n',
      'tests/a.yaml': 'appId: x\n---\n- runFlow: b.yaml\n- runFlow: old/c.yaml\n',
      'tests/b.yaml': `appId: x\n---\n${START}`,
      'tests/old/c.yaml': `appId: x\n---\n${START}`,
      'docker.yaml': 'services: {}\n',
    });
    expect(Object.keys(texts)).toEqual(['tests/a.flow', 'tests/b.flow', 'tests/old/_c.flow']);
    expect(workspace).toEqual([
      "its tags are the command's: appdyno test --tag smoke",
      'executionOrder: appdyno test runs a folder in the order of its names, all of it',
    ]);
    expect(skipped).toEqual([{ file: '/w/docker.yaml', why: 'not a Maestro flow' }]);
  });

  it('reads a file into the place that runs it with values, for another app, or for one platform of its two', () => {
    const { texts } = folderOf({
      'a.yaml': `appId: x
---
- runFlow: { file: s/in.yaml, env: { USER: Ada } }
- runFlow: s/other.yaml
- runFlow: { file: s/both.yaml, when: { platform: iOS } }
- runFlow: { file: s/both.yaml }
- runFlow: { file: s/in.yaml, env: { USER: "\${USER}" } }
`,
      's/in.yaml': 'appId: x\n---\n- inputText: ${USER}\n',
      's/other.yaml': 'appId: y\n---\n- stopApp\n- runFlow: in.yaml\n',
      's/both.yaml':
        'appId: x\n---\n- runFlow: { when: { platform: iOS }, commands: [back] }\n- runFlow: { when: { platform: Android }, commands: [scroll] }\n',
    });
    expect(texts['a.flow']?.split('\n').slice(3, -1)).toEqual([
      ...['# from in.yaml', 'type "Ada"'],
      ...['# from other.yaml', 'stop "y"', 'run "s/_in.flow"'],
      ...['# from both.yaml', 'only ios press_key back'],
      '# left out: its condition never holds here',
      ...['run "s/_both.flow"', 'run "s/_in.flow"'],
    ]);
  });

  it('puts what runs before and after a flow where a flow has it', () => {
    const { texts, notes } = folderOf({
      'a.yaml':
        'appId: x\nonFlowStart:\n  - runFlow: in.yaml\nonFlowComplete:\n  - runFlow: out.yaml\n---\n- back\n',
      'b.yaml': 'appId: x\nonFlowComplete:\n  - stopApp\n  - back\n---\n- runFlow: a.yaml\n',
      'in.yaml': `appId: x\n---\n${START}`,
      'out.yaml': 'appId: x\n---\n- stopApp\n',
    });
    expect(texts['a.flow']).toBe(
      '# from a.yaml\napp x\nteardown out.flow\n\n# onFlowStart\nrun "in.flow"\npress_key back\n',
    );
    expect(texts['b.flow']).toContain(
      'teardown _b.teardown.flow\n\nrun "a.flow"\n# onFlowComplete',
    );
    expect(texts['b.flow']).toContain('run "out.flow"');
    expect(texts['_b.teardown.flow']).toContain('\nstop\npress_key back\n');
    expect(notes).toEqual([]);
  });

  it('says a file it cannot find, one that runs itself, and one for a web page', () => {
    const r = folderOf({
      'a.yaml': 'appId: x\n---\n- runFlow: gone.yaml\n- runFlow: b.yaml\n- back\n',
      'b.yaml': 'appId: x\n---\n- back\n- runFlow: a.yaml\n',
      'web.yaml': 'url: https://example.com\n---\n- back\n',
      'none.yaml': 'appId: x\n---\n',
    });
    expect(r.notes.map((n) => n.why)).toEqual([
      expect.stringContaining('gone.yaml cannot be read'),
      'a flow cannot run itself',
    ]);
    expect(r.refused).toEqual([
      { file: '/w/web.yaml', line: 1, why: expect.stringContaining('for a web page') as string },
    ]);
    expect(r.skipped).toEqual([{ file: '/w/none.yaml', why: 'nothing to run in it' }]);
  });
});
