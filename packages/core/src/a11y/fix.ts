import type { ElementKey, Fix, Origin } from '@appdyno/protocol';
import type { Framework } from '../framework-label.js';

/** What a fix is written in: every framework but a web view, whose page is no app code this table knows. */
export type Toolkit = Exclude<Framework, 'web view'>;
type Row = Readonly<Record<Toolkit, string>>;

const name: Row = {
  SwiftUI: '.accessibilityLabel(_:)',
  UIKit: 'accessibilityLabel',
  Compose: 'contentDescription of Icon or Image, or Modifier.semantics { contentDescription }',
  'Android views': 'android:contentDescription or setContentDescription',
  'React Native': 'accessibilityLabel',
  Flutter: 'Semantics(label:), semanticLabel of Icon or Image, or tooltip of IconButton',
};
const fieldLabel: Row = {
  SwiftUI: 'the TextField title, or .accessibilityLabel(_:)',
  UIKit: 'accessibilityLabel',
  Compose: 'TextField(label = …)',
  'Android views': 'android:labelFor on its label, or android:hint',
  'React Native':
    "accessibilityLabel on the TextInput, or accessibilityLabelledBy its label's nativeID (Android)",
  Flutter: 'InputDecoration(labelText:) of the TextField',
};
const role: Row = {
  SwiftUI: '.accessibilityAddTraits(.isButton)',
  UIKit: 'accessibilityTraits (.button)',
  Compose: 'Modifier.semantics { role = Role.Button } or clickable(role = Role.Button)',
  'Android views': 'AccessibilityDelegateCompat setting the class name',
  'React Native': 'accessibilityRole, and accessibilityState where it is selected, checked or off',
  Flutter: 'Semantics(button: true), and its state flags (selected, checked, enabled)',
};
const target: Row = {
  SwiftUI: '.frame(minWidth:minHeight:) with .contentShape(Rectangle())',
  UIKit: 'a larger frame or point(inside:with:)',
  Compose: 'Modifier.minimumInteractiveComponentSize() or sizeIn(minWidth, minHeight)',
  'Android views': 'android:minWidth/minHeight, padding, or a TouchDelegate',
  // hitSlop moves no frame, so a check of the frame says nothing of it
  'React Native': 'minWidth and minHeight in its style (hitSlop widens the touch, not the frame)',
  Flutter:
    'ConstrainedBox(constraints: BoxConstraints(minWidth:, minHeight:)), or MaterialTapTargetSize.padded',
};
const textColour: Row = {
  SwiftUI: '.foregroundStyle(_:), or a colour asset with a High Contrast appearance',
  UIKit: "textColor, or the asset's High Contrast appearance",
  Compose: 'Text(color = …) or the MaterialTheme.colorScheme role',
  'Android views': 'android:textColor or the theme colour',
  'React Native': "color in the Text's style",
  Flutter: 'TextStyle(color:), or the ColorScheme role in ThemeData',
};
const iconColour: Row = {
  SwiftUI: '.foregroundStyle(_:) on the image',
  UIKit: 'tintColor',
  Compose: 'Icon(tint = …)',
  'Android views': 'app:tint',
  'React Native': "tintColor in the Image's style, or the icon's color",
  Flutter: 'Icon(color:), or IconThemeData',
};
const clipped: Row = {
  SwiftUI: 'drop .lineLimit(1) and a fixed .frame(height:)',
  UIKit: 'numberOfLines = 0, no fixed height constraint',
  Compose: 'drop maxLines = 1 / TextOverflow.Ellipsis and a fixed height',
  'Android views': 'android:maxLines, layout_height wrap_content',
  'React Native': 'drop numberOfLines and a fixed height in its style',
  Flutter: 'drop maxLines: 1 / TextOverflow.ellipsis and a fixed SizedBox height',
};
const lost: Row = {
  SwiftUI: 'a ScrollView around the content, and no fixed .frame(height:)',
  UIKit: 'a UIScrollView around the content, and no fixed height constraint',
  Compose: 'Modifier.verticalScroll(rememberScrollState()) or a LazyColumn, and no fixed height',
  'Android views': 'a ScrollView or NestedScrollView around it, layout_height wrap_content',
  'React Native': 'a ScrollView around it, and no fixed height in its style',
  Flutter: 'a SingleChildScrollView or ListView around it, and no fixed SizedBox height',
};
const overlap: Row = {
  SwiftUI: 'stacks rather than .offset or .position, or ViewThatFits for a row too wide',
  UIKit: 'a UIStackView, or constraints to its neighbours rather than fixed frames',
  Compose: 'Row, Column or FlowRow rather than Modifier.offset, and no fixed size',
  'Android views':
    'constraints to its neighbours in a ConstraintLayout, wrap_content, no fixed height',
  'React Native': 'flexbox with flexWrap rather than position absolute, and no fixed height',
  Flutter: 'Column, Row or Wrap rather than a Stack of Positioned, and no fixed SizedBox',
};
const mirrored: Row = {
  SwiftUI:
    'leading and trailing rather than left and right: .padding(.leading), alignment: .leading',
  UIKit:
    'leadingAnchor and trailingAnchor rather than left and right, semanticContentAttribute where one must not turn',
  Compose:
    'start and end (Modifier.padding(start =), Alignment.Start) rather than absoluteOffset or absolute alignment',
  'Android views':
    'android:supportsRtl in the manifest, and start and end (layout_marginStart, paddingEnd) in place of left and right',
  'React Native':
    'start and end in its style (marginStart, paddingEnd) rather than left and right, and I18nManager.allowRTL',
  Flutter:
    'EdgeInsetsDirectional and AlignmentDirectional rather than EdgeInsets and Alignment, and the Directionality',
};
const textSize: Row = {
  SwiftUI: 'a text style (.font(.body)) or @ScaledMetric, not .font(.system(size:))',
  UIKit: 'UIFont.preferredFont(forTextStyle:) with adjustsFontForContentSizeCategory = true',
  Compose: 'sizes in sp',
  'Android views': 'android:textSize in sp',
  'React Native': 'allowFontScaling left on, and no maxFontSizeMultiplier under 2',
  Flutter: "MediaQuery's textScaler left as it is: no TextScaler.noScaling, no clamp under 2",
};
const orientation: Row = {
  SwiftUI: 'UISupportedInterfaceOrientations',
  UIKit: 'supportedInterfaceOrientations',
  Compose: 'android:screenOrientation',
  'Android views': 'android:screenOrientation',
  'React Native':
    'android:screenOrientation and UISupportedInterfaceOrientations, in the native projects',
  Flutter: 'SystemChrome.setPreferredOrientations',
};
const contrastPref: Row = {
  SwiftUI: 'colour assets with High Contrast appearances; colorSchemeContrast',
  UIKit: 'traitCollection.accessibilityContrast',
  // not checked against a Compose release
  Compose: 'a colour scheme for UiModeManager contrast (API 34)',
  'Android views': 'a colour scheme for UiModeManager contrast (API 34)',
  'React Native':
    'AccessibilityInfo.isDarkerSystemColorsEnabled() (iOS), isHighTextContrastEnabled() (Android)',
  Flutter: 'MaterialApp(highContrastTheme:), and MediaQuery.highContrastOf(context)',
};
const boldPref: Row = {
  SwiftUI: 'text styles follow it; legibilityWeight for custom fonts',
  UIKit: 'UIAccessibility.isBoldTextEnabled',
  // not checked against a Compose release
  Compose: 'Configuration.fontWeightAdjustment (API 31) for custom fonts',
  'Android views': 'Configuration.fontWeightAdjustment (API 31) for custom fonts',
  'React Native': 'AccessibilityInfo.isBoldTextEnabled() for custom fonts',
  Flutter: 'MediaQuery.boldTextOf(context) for custom weights',
};
const dark: Row = {
  SwiftUI: 'colour assets with a Dark appearance, or @Environment(\\.colorScheme)',
  UIKit: "UIColor(dynamicProvider:), or the asset's Dark appearance",
  Compose: 'darkColorScheme() where isSystemInDarkTheme()',
  'Android views': 'a DayNight theme and values-night resources',
  'React Native': 'useColorScheme(), or Appearance',
  Flutter: 'MaterialApp(darkTheme:, themeMode: ThemeMode.system)',
};
const grouping: Row = {
  SwiftUI: '.accessibilityElement(children: .combine), or .accessibilityHidden(_:)',
  UIKit: 'isAccessibilityElement, or accessibilityElements',
  Compose: 'Modifier.semantics(mergeDescendants = true), or clearAndSetSemantics {}',
  'Android views': 'android:importantForAccessibility, or android:screenReaderFocusable',
  'React Native': 'accessible, importantForAccessibility or accessibilityElementsHidden',
  Flutter: 'MergeSemantics, ExcludeSemantics, or Semantics(container: true)',
};

/**
 * The API a developer changes for each rule, by its id, in each toolkit: never the words a label should say, which
 * are a person's. Apple's audit's rules share the row of the rule they stand beside.
 */
export const FIXES: Readonly<Record<string, Row>> = {
  name,
  'apple:sufficientElementDescription': name,
  'field-label': fieldLabel,
  'apple:trait': role,
  'target-size': target,
  'apple:hitRegion': target,
  'text-contrast': textColour,
  'apple:contrast': textColour,
  'nontext-contrast': iconColour,
  'text-clipped': clipped,
  'clipped-at-200': clipped,
  'apple:textClipped': clipped,
  'clipped-long-text': clipped,
  'lost-at-200': lost,
  'overlap-at-200': overlap,
  'layout-not-mirrored': mirrored,
  'text-not-resized': textSize,
  'apple:dynamicType': textSize,
  'orientation-locked': orientation,
  'contrast-pref-ignored': contrastPref,
  'bold-pref-ignored': boldPref,
  'dark-unchanged': dark,
  'apple:elementDetection': grouping,
};

/** The rules with no row, and why. */
export const NO_FIX: Readonly<Record<string, string>> = {
  'duplicate-name': "what tells two controls apart is the words, and those are a person's",
};

/** The key as the source writes it in each toolkit. */
const GREP: Readonly<Record<Toolkit, (id: string) => string>> = {
  SwiftUI: (id) => `.accessibilityIdentifier("${id}")`,
  UIKit: (id) => `accessibilityIdentifier = "${id}"`,
  Compose: (id) => `testTag("${id}")`,
  'Android views': (id) => `@+id/${id} or R.id.${id}`,
  'React Native': (id) => `testID="${id}"`,
  // the identifier is what reaches the device; a Key never does, and matches only where an app names both alike
  Flutter: (id) => `Semantics(identifier: '${id}') or Key('${id}')`,
};

/**
 * What to change for a rule's finding, and what to search for, in the words of the toolkit that drew it; where that is
 * not known, `between`'s first as the API and its second as `alt`, each named. None for a rule with no row or an element
 * a web view drew. A key of words or a path has no grep: the key itself is what there is to search for.
 */
export function fixOf(
  rule: string,
  origin: Origin,
  key: ElementKey | undefined,
  between: readonly [Toolkit, Toolkit],
): Fix | undefined {
  const row = FIXES[rule];
  if (!row || origin.framework === 'web view') return undefined;
  const id = key?.kind === 'id' || key?.kind === 'testTag' ? key.value : undefined;
  if (origin.framework !== 'unknown') {
    const t = origin.framework;
    return { api: row[t], framework: t, ...(id && { grep: GREP[t](id) }) };
  }
  const [a, b] = between;
  return {
    api: `${a} ${row[a]}`,
    framework: 'unknown',
    alt: `${b} ${row[b]}`,
    ...(id && { grep: `${GREP[a](id)} or ${GREP[b](id)}` }),
  };
}
