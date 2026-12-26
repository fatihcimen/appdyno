/**
 * Page sources as the two Appium drivers write them, small: the attributes and their order are those of
 * https://github.com/appium/appium-uiautomator2-driver/blob/master/docs/reference/element-attributes.md and
 * https://github.com/appium/appium-xcuitest-driver/blob/master/docs/reference/element-attributes.md
 */

/** An Android element's tag, its attributes as UiAutomator2 has them: all it always writes, and those given. */
const a = (cls: string, bounds: string, given: Record<string, string | boolean>, inside = '') => {
  const attrs = {
    index: '0',
    package: 'com.example.shop',
    class: cls,
    text: '',
    checkable: false,
    checked: false,
    clickable: false,
    enabled: true,
    focusable: false,
    focused: false,
    'long-clickable': false,
    password: false,
    scrollable: false,
    selected: false,
    bounds,
    displayed: true,
    'a11y-important': true,
    'drawing-order': '1',
    'showing-hint': false,
    'window-id': '7',
    ...given,
  };
  const words = Object.entries(attrs).map(([k, v]) => `${k}="${String(v)}"`);
  return `<${cls} ${words.join(' ')}>${inside}</${cls}>`;
};

const page = (...windows: string[]) =>
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy index="0" class="hierarchy" rotation="0" width="1080" height="2424">${windows.join('\n')}</hierarchy>`;

const id = (name: string) => `com.example.shop:id/${name}`;

/** The shop's first screen; `typed`: what its field holds, else its hint. */
export const ANDROID_HOME = (typed = '') =>
  page(
    a(
      'android.widget.FrameLayout',
      '[0,0][1080,2424]',
      {},
      [
        a('android.widget.TextView', '[40,200][700,280]', { text: 'Shop &amp; go', heading: true }),
        a('android.widget.EditText', '[40,400][1040,520]', {
          text: typed || 'Your name',
          hint: 'Your name',
          'showing-hint': !typed,
          'resource-id': id('name'),
          clickable: true,
          focusable: true,
          focused: true,
          'input-type': '1',
        }),
        a('android.widget.Button', '[40,600][1040,720]', {
          text: 'Sign in',
          'resource-id': id('sign_in'),
          clickable: true,
          'drawing-order': '2',
        }),
        a('android.widget.CheckBox', '[40,800][1040,900]', {
          'content-desc': 'Remember me',
          checkable: true,
          checked: true,
          clickable: true,
          'a11y-important': false,
        }),
        a('android.widget.TextView', '[40,3000][1040,3100]', {
          text: 'below',
          displayed: false,
        }),
      ].join(''),
    ),
    a(
      'android.widget.FrameLayout',
      '[0,1600][1080,2424]',
      { package: 'com.google.android.inputmethod.latin', 'window-id': '9' },
      a('android.widget.Key', '[0,1700][100,1800]', {
        package: 'com.google.android.inputmethod.latin',
        text: 'q',
        'window-id': '9',
      }),
    ),
  );

export const ANDROID_WELCOME = (name: string) =>
  page(
    a(
      'android.widget.FrameLayout',
      '[0,0][1080,2424]',
      {},
      a('android.widget.TextView', '[40,200][1040,280]', {
        text: `Welcome, ${name}`,
        'resource-id': id('welcome'),
      }),
    ),
  );

/** `mobile: listWindows`, as its reference has each window. */
export const ANDROID_WINDOWS = [
  {
    windowId: 7,
    displayId: 0,
    rect: { left: 0, top: 0, right: 1080, bottom: 2424 },
    packageName: 'com.example.shop',
    screenshot: null,
    type: 1,
    title: 'Shop',
    layer: 0,
    isActive: true,
    isFocused: true,
  },
  {
    windowId: 9,
    displayId: 0,
    rect: { left: 0, top: 1600, right: 1080, bottom: 2424 },
    packageName: 'com.google.android.inputmethod.latin',
    screenshot: null,
    type: 2,
    title: 'Gboard',
    layer: 1,
    isActive: false,
    isFocused: false,
  },
];

type Box = [x: number, y: number, w: number, h: number];

/** An iOS element's tag, as WebDriverAgent writes it: an attribute with no value is left out. */
const x = (type: string, [l, t, w, h]: Box, given: Record<string, string>, inside = '') => {
  const attrs = {
    type: `XCUIElementType${type}`,
    ...given,
    enabled: given.enabled ?? 'true',
    x: String(l),
    y: String(t),
    width: String(w),
    height: String(h),
    index: '0',
  };
  const words = Object.entries(attrs).map(([k, v]) => `${k}="${v}"`);
  return `<XCUIElementType${type} ${words.join(' ')}>${inside}</XCUIElementType${type}>`;
};

export const IOS_HOME = `<?xml version="1.0" encoding="UTF-8"?>
<AppiumAUT>${x(
  'Application',
  [0, 0, 402, 874],
  { name: 'Shop', label: 'Shop', bundleId: 'com.example.shop', processId: '412' },
  x(
    'Window',
    [0, 0, 402, 874],
    {},
    [
      x('StaticText', [20, 100, 200, 30], {
        name: 'Shop &amp; go',
        label: 'Shop &amp; go',
        value: 'Shop &amp; go',
        traits: 'StaticText',
      }),
      x('TextField', [20, 200, 360, 44], {
        name: 'name-field',
        label: '',
        value: 'Your name',
        placeholderValue: 'Your name',
      }),
      x('SecureTextField', [20, 260, 360, 44], { name: 'pass', value: '••••', label: 'Password' }),
      x('Button', [20, 320, 360, 50], {
        name: 'sign-in',
        label: 'Sign in',
        traits: 'Button',
      }),
      x('Button', [20, 380, 360, 50], {
        name: 'All',
        label: 'All',
        value: '1',
        traits: 'Button, Selected',
        enabled: 'false',
      }),
      x('Switch', [20, 440, 60, 30], { name: 'remember', label: 'Remember me', value: '1' }),
      x('Cell', [20, 900, 360, 50], { label: 'below' }),
    ].join(''),
  ),
)}</AppiumAUT>`;

/** The home screen app's permission prompt, which `respectSystemAlerts` makes the source. */
export const IOS_ALERT = x(
  'Application',
  [0, 0, 402, 874],
  { name: ' ', label: ' ' },
  x(
    'Alert',
    [60, 300, 280, 200],
    { name: 'Allow Shop to use your location?', label: 'Allow Shop to use your location?' },
    x('Button', [60, 440, 280, 50], { name: 'Allow Once', label: 'Allow Once' }),
  ),
);

export const IOS_WELCOME = x(
  'Application',
  [0, 0, 402, 874],
  { name: 'Shop', label: 'Shop', bundleId: 'com.example.shop', processId: '412' },
  x('StaticText', [20, 100, 200, 30], { name: 'welcome', label: 'Welcome', value: 'Welcome' }),
);
