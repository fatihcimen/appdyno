import type { Tree, WireNode } from '@appdyno/protocol';
import { elementsOf, flagsOf, treeOf, type SourceElement } from './source.js';

/** Element types by what a touch does to them: the same lists the simulator's own read goes by. */
const TAKES = {
  clickable:
    /^(Button|Cell|Link|Tab|MenuItem|SegmentedControl|Switch|Toggle|Slider|Stepper|Picker(Wheel)?|Key|Icon|(In|De)crementArrow|RadioButton|CheckBox|PopUpButton|MenuButton|DisclosureTriangle|PageIndicator)$/,
  editable: /^((Secure)?TextField|SearchField|TextView)$/,
  scrollable: /^(ScrollView|Table|CollectionView|WebView)$/,
  checkable: /^(Switch|Toggle|CheckBox)$/,
};
/** Types whose name is their words where no identifier was given: one equal to the label is taken for none. */
const NAMED_BY_WORDS = /^(StaticText|Key|Application|Window|Other)$/;

/**
 * WebDriverAgent's page source as the runner would send the screen, in points: one window, of the app its root names, or
 * of `front` where an older one names none. What is hidden is not told, as asking each element costs seconds: an element
 * with a place on the screen counts as shown, as it does for a simulator.
 * https://github.com/appium/appium-xcuitest-driver/blob/master/docs/reference/element-attributes.md
 */
export function iosTree(xml: string, front: string | undefined, elapsedMs: number): Tree {
  const elements = elementsOf(xml);
  const from = elements.findIndex((e) => e.tag.startsWith('XCUIElementType'));
  const root = elements[from];
  const pkg = root?.of('bundleId') ?? front;
  const screen = root ? boxOf(root) : ([0, 0, 0, 0] as WireNode['b']);
  // what wraps the application is no element of the screen
  const nodes = elements
    .slice(Math.max(from, 0))
    .map((e) => nodeOf(e, e.parent - from < 0 ? -1 : e.parent - from, screen));
  return treeOf(
    [{ type: 1, ...(pkg && { pkg }), layer: 0, b: screen, active: true, focused: true }],
    nodes,
    elapsedMs,
  );
}

function boxOf(e: SourceElement): WireNode['b'] {
  const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((name) => Number(e.of(name) ?? 0));
  return [x ?? 0, y ?? 0, (x ?? 0) + (w ?? 0), (y ?? 0) + (h ?? 0)];
}

function nodeOf(e: SourceElement, p: number, screen: WireNode['b']): WireNode {
  const c = e.tag.replace(/^XCUIElementType/, '');
  const b = boxOf(e);
  const [name, label, value, hint] = ['name', 'label', 'value', 'placeholderValue'].map((a) =>
    e.of(a),
  );
  const traits = (e.of('traits') ?? '').split(/,\s*/);
  const checkable = TAKES.checkable.test(c);
  // a button's value is 1 while it is selected, and a text's is its label again: neither is a text of its own
  const own = value !== hint && !(c === 'Button' && value === '1') && value !== label;
  const id = name === label && NAMED_BY_WORDS.test(c) ? undefined : name;
  return {
    p,
    w: 0,
    c,
    b,
    f: flagsOf({
      visible:
        b[2] > b[0] && b[3] > b[1] && b[0] < screen[2] && b[1] < screen[3] && b[2] > 0 && b[3] > 0,
      clickable: TAKES.clickable.test(c),
      editable: TAKES.editable.test(c),
      focusable: TAKES.editable.test(c),
      scrollable: TAKES.scrollable.test(c),
      checkable,
      checked: checkable && value === '1',
      enabled: e.is('enabled'),
      selected: traits.includes('Selected'),
      password: c === 'SecureTextField',
    }),
    ...(id && { id }),
    ...(value && own && { t: value }),
    ...(label && c !== 'Application' && { d: label }),
    ...(hint && { h: hint }),
  };
}
