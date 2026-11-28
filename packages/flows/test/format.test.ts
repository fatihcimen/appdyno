import { assert, describe, expect, it } from 'vitest';
import {
  escapeLiteral,
  fillStep,
  flowText,
  FlowError,
  nameStep,
  parseFlow,
  valuesFor,
  type Flow,
} from '../src/index.js';

const SAMPLE = `# a sign-in
app dev.appdyno.fixture
param NAME
secret PASSWORD_INPUT

launch
tap role=button text="Form"   # opens the form
type "\${NAME}" id=name_input replace
type "\${PASSWORD_INPUT}" id=password_input submit
press_key back
swipe up
scroll_to text="Ürün 25" direction=down maxSwipes=20
wait_for id=loaded timeoutMs=8000
wait_for text="Spinner" gone
assert id=result check=text equals="Sent: \${NAME}"
assert id=submit check=enabled expect=false
tap id=add_button index=2 !ambiguous
tap x=540 y=1200 screen=1080x2400 !coordinates
open_link "appdyno-fixture://open/form?a=1&b=2"
set_location 41.0082 28.9784
wait 5000
alert allow
hide_keyboard
launch language=pt-BR
launch arg=-UITests arg=YES env="API_URL=https://a.example/x y"
stop
`;

describe('the flow format', () => {
  it('reads every step with its line, past comments and blank lines', () => {
    const f = parseFlow(SAMPLE);
    expect(f.app).toBe('dev.appdyno.fixture');
    expect(f.params).toEqual(['NAME']);
    expect(f.secrets).toEqual(['PASSWORD_INPUT']);
    expect(f.steps[0]).toMatchObject({ action: 'launch', line: 6 });
    expect(f.steps[1]).toMatchObject({
      action: 'tap',
      line: 7,
      selector: { role: 'button', text: 'Form' },
    });
    expect(f.steps[2]).toMatchObject({ args: { text: '${NAME}', replace: true } });
    expect(f.steps.find((s) => s.action === 'set_location')?.args).toEqual({
      lat: 41.0082,
      lon: 28.9784,
    });
    expect(f.steps.find((s) => s.action === 'wait')?.args).toEqual({ ms: 5000 });
    expect(f.steps.find((s) => s.flags.includes('ambiguous'))?.selector?.index).toBe(2);
    expect(f.steps.filter((s) => s.action === 'launch').map((s) => s.args)).toEqual([
      {},
      { language: 'pt-BR' },
      { arg: ['-UITests', 'YES'], env: ['API_URL=https://a.example/x y'] },
    ]);
  });

  it('writes what it reads back, step for step', () => {
    const once = parseFlow(SAMPLE);
    const again = parseFlow(flowText(once));
    const body = (f: Flow) => f.steps.map(({ line: _line, ...rest }) => rest);
    expect(body(again)).toEqual(body(once));
    expect(flowText(again)).toBe(flowText(once));
  });

  it('keeps Unicode, quotes and escapes through a round trip', () => {
    const text = 'Ayşe "İstanbul"\nikinci satır \\ son';
    const f: Flow = {
      tags: [],
      params: [],
      secrets: [],
      steps: [{ action: 'type', line: 0, args: { text }, flags: [] }],
    };
    const back = parseFlow(flowText(f));
    expect(back.steps[0]?.args.text).toBe(text);
    expect(flowText(f)).toContain('İstanbul');
  });

  it("reads a step's name, writes it back, and refuses one that is no name", () => {
    const f = parseFlow('tap id=pay as=checkout.submit\nonly ios tap id=x as=a_1.b2 !ambiguous\n');
    expect(f.steps.map((s) => s.id)).toEqual(['checkout.submit', 'a_1.b2']);
    expect(flowText(f)).toBe(
      'tap id=pay as=checkout.submit\nonly ios tap id=x as=a_1.b2 !ambiguous\n',
    );
    expect(parseFlow('tap id=pay\n').steps[0]?.id).toBeUndefined();
    for (const bad of ['Checkout', '03_tap', '.a', 'a..b', 'a.', '-a'])
      expect(() => parseFlow(`tap id=pay as=${bad}\n`)).toThrow(/as= is one name/);
    expect(() => parseFlow('tap id=pay as=a as=b\n')).toThrow(/as= is one name/);
    expect(() => parseFlow('run b.flow as=b\n')).toThrow(/name them in their file/);
  });

  it('names a step on its own line, keeps every other line as it was, and refuses what the parser refuses', () => {
    const text =
      '# sign in\napp dev.app\n\nlaunch\ntap id=pay  # the button\nonly ios\n  tap id=x !ambiguous\nend\n';
    const named = nameStep(text, 1, 'checkout.submit');
    expect(named).toBe(text.replace('tap id=pay  # the button', 'tap id=pay as=checkout.submit'));
    expect(parseFlow(named).steps[1]?.id).toBe('checkout.submit');
    // a step of a block keeps its platform from the block, and its indent
    const inBlock = nameStep(text, 2, 'pick.x');
    expect(inBlock).toContain('\n  tap id=x as=pick.x !ambiguous\nend\n');
    expect(parseFlow(inBlock).steps[2]).toMatchObject({ id: 'pick.x', only: 'ios' });
    expect(nameStep('only android tap id=a\n', 0, 'a')).toBe('only android tap id=a as=a\n');
    // named again, and a name taken off
    expect(nameStep(named, 1, 'checkout.pay')).toContain('tap id=pay as=checkout.pay\n');
    expect(nameStep(named, 1, '')).toContain('\ntap id=pay\n');
    expect(nameStep('launch\r\ntap id=pay\r\n', 1, 'pay')).toBe('launch\r\ntap id=pay as=pay\r\n');
    for (const bad of ['Checkout', 'check out', '03_tap', 'a..b', 'as=b'])
      expect(() => nameStep(text, 1, bad)).toThrow(/as= is one name/);
    expect(() => nameStep('run b.flow\n', 0, 'b')).toThrow(/name them in their file/);
    expect(() => nameStep(text, 9, 'a')).toThrow('there is no step 10');
  });

  it('reads tags on one line or several, and writes them back', () => {
    const f = parseFlow('app dev.app\ntag smoke login\ntag nightly\n\nlaunch\n');
    expect(f.tags).toEqual(['smoke', 'login', 'nightly']);
    expect(flowText(f)).toContain('app dev.app\ntag smoke login nightly\n\nlaunch\n');
    expect(parseFlow(flowText(f)).tags).toEqual(f.tags);
    expect(parseFlow('tag only\nlaunch\n').steps).toHaveLength(1);
    expect(flowText(parseFlow('tag only\nlaunch\n'))).toBe('tag only\n\nlaunch\n');
    expect(parseFlow('launch\n').tags).toEqual([]);
  });

  it('refuses a tag after the steps, or one that is no word', () => {
    expect(() => parseFlow('launch\ntag late\n')).toThrow('line 2: tag comes before the steps');
    expect(() => parseFlow('tag\nlaunch\n')).toThrow('line 1: tag takes words');
    expect(() => parseFlow('tag a=b\nlaunch\n')).toThrow('line 1: tag takes words');
    expect(() => parseFlow('tag smoke,login\nlaunch\n')).toThrow('line 1: tag takes words');
  });

  it('refuses what it cannot run, saying the line', () => {
    const bad = (text: string, says: RegExp, line: number) => {
      let err: unknown;
      try {
        parseFlow(text);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(FlowError);
      expect((err as FlowError).line).toBe(line);
      expect((err as FlowError).message).toMatch(says);
    };
    bad('launch\nfly high', /no step fly/, 2);
    bad('tap ref=@k3f9', /a ref names an element for one session/, 1);
    bad('tap', /needs a target/, 1);
    bad('tap x=1 y=2', /!coordinates/, 1);
    bad('tap x=1 !coordinates', /give x and y/, 1);
    bad('tap id=a x=1 y=2 !coordinates', /not both/, 1);
    bad('tap index=1', /an index needs/, 1);
    bad('tap id=a nope=1', /tap has no nope/, 1);
    bad('tap id=a !huh', /no flag !huh/, 1);
    bad('launch env=API_URL', /env is NAME=value/, 1);
    bad('type', /type needs text/, 1);
    bad('set_location 41 east', /lon needs a number/, 1);
    bad('wait', /wait needs ms/, 1);
    bad('wait soon', /ms needs a number/, 1);
    bad('wait 0', /wait: ms is 1 to 15000/, 1);
    bad('wait 20000', /wait: ms is 1 to 15000/, 1);
    bad('wait 2.5', /wait: ms is 1 to 15000/, 1);
    bad('tap text="open', /not closed/, 1);
    bad('launch\napp x', /comes before the steps/, 2);
    bad('secret lower\nlaunch', /names are like/, 1);
    bad('param A\nsecret A\nlaunch', /declared twice/, 2);
    bad('\n\ntype "${NOPE}"', /\$\{NOPE\} is not declared/, 3);
    bad('type "${lower}"', /no such placeholder/, 1);
    expect(() => parseFlow('# nothing\n')).toThrow(/at least one step/);
  });
});

describe('parameters', () => {
  const flow = parseFlow('param A\nsecret B\ntap id=x\ntype "${A}-${B}"\n');

  it('fills from --param first, then the environment', () => {
    expect(valuesFor(flow, { A: 'from-param' }, { A: 'env', B: 'env-b' })).toEqual({
      A: 'from-param',
      B: 'env-b',
    });
    const [, typed] = flow.steps;
    assert(typed);
    expect(fillStep(typed, { A: '1', B: '2' }).args.text).toBe('1-2');
  });

  it('names a missing one and never a value', () => {
    expect(() => valuesFor(flow, { A: 'shown-nowhere' }, {})).toThrow(/no value for B/);
    expect(() => valuesFor(flow, { A: 'shown-nowhere' }, {})).not.toThrow(/shown-nowhere/);
  });

  it('asks only for what the steps from --from on use', () => {
    const later = parseFlow('param A\nparam B\ntype "${A}"\ntype "${B}"\n');
    expect(valuesFor(later, {}, { B: 'b' }, 2)).toEqual({ B: 'b' });
  });

  it('takes $${ as a literal ${, which a typed text may hold', () => {
    const typed = 'costs ${PRICE} today';
    const f = parseFlow(`type ${JSON.stringify(escapeLiteral(typed))}\n`);
    const [step] = f.steps;
    assert(step);
    expect(step.args.text).toBe('costs $${PRICE} today');
    expect(fillStep(step, {}).args.text).toBe(typed);
  });
});
