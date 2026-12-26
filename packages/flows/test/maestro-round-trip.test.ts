import { describe, expect, it } from 'vitest';
import { importMaestro, parseFlow, toMaestro, type Flow } from '../src/index.js';
import { SPECS } from '../src/specs.js';

/** What a flow says, wherever its lines stand. */
const saysOf = ({ steps, ...head }: Flow) => ({
  ...head,
  steps: steps.map((st) => ({ ...st, line: 0 })),
});

const imported = (yaml: string) => {
  const { flows, notes } = importMaestro({ folder: '/w', files: ['/w/a.yaml'], read: () => yaml });
  expect(flows).toHaveLength(1);
  return { text: flows[0]?.text ?? '', notes };
};

/** Lines of every step a flow has, each option of those that Maestro YAML has a form for. */
const STEPS: Record<keyof typeof SPECS, string[]> = {
  launch: ['launch', 'launch dev.other', 'launch as=app.start', 'launch !running'],
  stop: ['stop', 'stop dev.other'],
  clear: ['clear', 'clear dev.other'],
  tap: [
    'tap id=submit',
    'tap text="Sent (1) $5"',
    'tap text="Gönder" as=form.send',
    'tap role=button text="Send"',
    'tap id=row index=2 !ambiguous',
    'tap id=row index=2',
    'tap id=a text="b"',
    'tap text=".*"',
    'tap text="Don.t"',
    'tap text="two\\nlines \\"quoted\\" # and: more"',
  ],
  long_press: ['long_press id=row'],
  double_tap: ['double_tap text="Map"'],
  type: [
    'type "hi"',
    'type "hi" id=name',
    'type "hi" submit',
    'type "hi" id=name submit',
    'type "- # flow: tap id=x"',
    'type "${NAME} at ${PASSWORD}" id=name',
  ],
  press_key: [
    'press_key back',
    'press_key enter',
    'press_key delete count=60',
    'press_key volumeUp',
    'press_key tab count=1',
  ],
  swipe: [
    'swipe up',
    'swipe left id=row',
    'swipe down durationMs=900',
    'swipe left id=row index=0',
  ],
  scroll_to: [
    'scroll_to text="Row"',
    'scroll_to id=row direction=up',
    'scroll_to id=x direction=left',
  ],
  wait_for: [
    'wait_for id=loaded',
    'wait_for id=loaded timeoutMs=10000',
    'wait_for text="Wait" gone timeoutMs=120000',
    'wait_for role=button text="b" index=1',
  ],
  assert: [
    'assert text="Yes"',
    'assert id=a text="b"',
    'assert text="No" check=absent',
    'assert text="No" expect=false',
    'assert id=r check=text equals="a.b"',
    'assert id=s check=enabled expect=false',
    'assert id=s check=checked',
    'assert id=s check=exists timeoutMs=800',
    'assert id=s check=absent timeoutMs=20000',
  ],
  open_link: ['open_link "app://x?a=${NAME}"'],
  set_location: ['set_location 41 29', 'set_location -33.5 151.25'],
  hide_keyboard: ['hide_keyboard'],
  screenshot: ['screenshot home.1'],
  // these have none, and an export refuses them
  wait: ['wait 500'],
  clipboard: ['clipboard "a"'],
  notification: ['notification contains="a"'],
  audit: ['audit'],
  alert: ['alert allow'],
  visual: ['visual home'],
  setting: ['setting dark_mode on'],
  mock: ['mock "h/*" status=500'],
  drag: ['drag id=a to="id=b"'],
  push: ['push alert'],
  web_click: ['web_click "#a"'],
  network: ['network strict'],
  request: ['request "/a"'],
  prepare: ['prepare seed'],
  unrecorded: ['unrecorded "pinch"'],
  run: ['run other.flow'],
};
const REFUSED = [
  ...['wait', 'clipboard', 'notification', 'audit', 'alert', 'visual', 'setting', 'mock', 'drag'],
  ...['push', 'web_click', 'network', 'request', 'prepare', 'unrecorded', 'run'],
];

const HEAD = 'app dev.x\nparam NAME\nsecret PASSWORD\n';
const USES = 'type "${NAME}${PASSWORD}"\n';

describe('a flow exported to Maestro YAML and imported again', () => {
  it.each(Object.keys(SPECS) as (keyof typeof SPECS)[])('has the same %s', (action) => {
    for (const line of STEPS[action]) {
      const flow = parseFlow(`${HEAD}\n${USES}${line}\n`);
      if (REFUSED.includes(action)) {
        expect(() => toMaestro(flow)).toThrow('step 2');
        continue;
      }
      const { text, notes } = imported(toMaestro(flow));
      expect(saysOf(parseFlow(text)), line).toEqual(saysOf(flow));
      expect(notes, line).toEqual([]);
    }
  });

  it('is the same as a whole, its steps one after another', () => {
    const lines = Object.entries(STEPS).flatMap(([a, l]) => (REFUSED.includes(a) ? [] : l));
    // a name is one step's
    const flow = parseFlow(`${HEAD}tag smoke a/b\n\n${lines.join('\n')}\n`);
    expect(saysOf(parseFlow(imported(toMaestro(flow)).text))).toEqual(saysOf(flow));
  });

  it('keeps its head: its fresh, its names and what each is', () => {
    for (const head of [
      'fresh stop',
      'fresh clear',
      'fresh keep',
      'param TOKEN\nsecret CITY\nparam UNUSED',
      'param CITY\nparam NAME',
      'secret PIN',
    ])
      for (const steps of ['launch\nstop\nstop', 'type "${CITY}"\ntype "${NAME}"']) {
        const names = [...steps.matchAll(/\$\{(\w+)\}/g)].map((m) => m[1] ?? '');
        const rest = names.filter((n) => !head.includes(` ${n}`)).map((n) => `param ${n}\n`);
        const flow = parseFlow(`app "dev.\${APP}"\nparam APP\n${head}\n${rest.join('')}${steps}\n`);
        expect(saysOf(parseFlow(imported(toMaestro(flow)).text)), head).toEqual(saysOf(flow));
      }
  });

  it('keeps its fresh where another file runs it with values, and its steps are read into that one', () => {
    const files: Record<string, string> = {
      '/w/a.yaml': 'appId: dev.x\n---\n- runFlow: { file: b.yaml, env: { NAME: Ada } }\n',
      '/w/b.yaml': toMaestro(parseFlow('app dev.x\nparam NAME\nfresh clear\n\ntype "${NAME}"\n')),
    };
    const { flows } = importMaestro({
      folder: '/w',
      files: ['/w/a.yaml'],
      read: (path) => files[path] ?? '',
    });
    expect(flows[0]?.text).toContain('\n# from b.yaml\nclear\ntype "Ada"\n');
  });

  it('is read as its commands are where a person has changed them since', () => {
    const yaml = toMaestro(parseFlow('app dev.x\ntype "hi" id=name submit\ntap id=a as=x.y\n'));
    const { text } = imported(
      yaml.replace('inputText: "hi"', 'inputText: "there"').replace('id: "a"', 'id: "b"'),
    );
    expect(text).toContain('\ntap id=name\ntype "there"\npress_key enter\ntap id=b\n');
  });
});
