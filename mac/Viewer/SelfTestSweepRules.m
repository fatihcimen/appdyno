// The sweep's rules on what a person who hears the window is told: every control it shows has words, its own or its
// symbol's, but for what AppKit draws and a row says for it; and on a fold's triangle. In a file of their own beside the
// sweep, as the Mac's other rules are SelfTestRules.m's.
#import "SelfTestSweepRules.h"
#import "SelfTest.h"
#import <objc/message.h>

/// What VoiceOver says a control is, or nothing where it would say nothing, by the getters of the control, which carries
/// the words the app sets, as VoiceOver reads them from another process: its label; a button's words, or its symbol's;
/// each segment's. A switch, a pop-up, a field and a slider are heard by their label alone: what they hold is their
/// value, which names nothing.
static NSString *heardAs(NSView *view) {
  if (view.accessibilityLabel.length) return view.accessibilityLabel;
  if ([view isKindOfClass:NSPopUpButton.class]) return @"";
  if ([view isKindOfClass:NSButton.class]) {
    NSButton *button = (NSButton *)view;
    return button.title.length ? button.title : button.image.accessibilityDescription ?
                                                                                      : @"";
  }
  if ([view isKindOfClass:NSSegmentedControl.class]) {
    NSSegmentedControl *segments = (NSSegmentedControl *)view;
    for (NSInteger i = 0; i < segments.segmentCount; i++)
      if (![segments labelForSegment:i].length && ![segments imageForSegment:i].accessibilityDescription.length) return @"";
    return @"segments";
  }
  return @"";
}

/// An outline's disclosure triangle, AppKit's own, on a row that opens: VoiceOver reads the row as one that opens, which
/// ←/→ open, and has no word for the triangle beside it.
static BOOL triangleOfRowThatOpens(NSView *view) {
  NSOutlineView *outline = [view.superview.superview isKindOfClass:NSOutlineView.class] ? (NSOutlineView *)view.superview.superview : nil;
  NSInteger row = [view.superview isKindOfClass:NSTableRowView.class] ? [outline rowForView:view.superview] : -1;
  return [view.identifier isEqual:NSOutlineViewDisclosureButtonKey] && row >= 0 && [outline isExpandable:[outline itemAtRow:row]] && [outline.accessibilityRole isEqual:NSAccessibilityOutlineRole];
}

void MVSweepUnheard(NSView *view, NSMutableOrderedSet<NSString *> *found) {
  if (view.isHiddenOrHasHiddenAncestor || triangleOfRowThatOpens(view)) return;
  BOOL field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable;
  BOOL control = [view isKindOfClass:NSButton.class] || [view isKindOfClass:NSSwitch.class] || [view isKindOfClass:NSSegmentedControl.class] || [view isKindOfClass:NSSlider.class] || field;
  if (control && !heardAs(view).length) [found addObject:[NSString stringWithFormat:@"%@ %@", view.className, view.identifier ?: @"(no name)"]];
  for (NSView *child in view.subviews) MVSweepUnheard(child, found);
}

void MVSweepHints(NSView *view, NSMutableArray<NSString *> *cut) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  NSTextField *field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable ? (NSTextField *)view : nil;
  NSString *hint = field.placeholderAttributedString.string ?: field.placeholderString;
  if (hint.length && !field.stringValue.length && !field.cell.wraps) {
    BOOL searches = [field isKindOfClass:NSSearchField.class];
    CGFloat room = NSWidth(searches ? [(NSSearchFieldCell *)field.cell searchTextRectForBounds:field.bounds] : field.bounds) - 4;
    CGFloat needs = ceil([hint sizeWithAttributes:@{NSFontAttributeName: field.font}].width);
    if (needs > room + 0.5) [cut addObject:[NSString stringWithFormat:@"hint of %@: %@ (%.0f of %.0f)", field.identifier ?: @"(no name)", hint, room, needs]];
  }
  for (NSView *child in view.subviews) MVSweepHints(child, cut);
}

void MVCheckUnheardRule(void) {
  NSView *view = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 300, 200)];
  NSPopUpButton *chosen = [NSPopUpButton new], *named = [NSPopUpButton new];
  for (NSPopUpButton *each in @[chosen, named]) [each addItemWithTitle:@"Small"];
  chosen.identifier = @"chosen";
  named.accessibilityLabel = @"Text size";
  NSSearchField *placed = [NSSearchField new];
  placed.placeholderString = @"Search";
  placed.identifier = @"placed";
  NSSwitch *flip = [NSSwitch new];
  flip.accessibilityLabel = @"Wi-Fi";
  NSSlider *slid = [NSSlider sliderWithValue:0.5 minValue:0 maxValue:1 target:nil action:nil];
  slid.identifier = @"slid";
  for (NSView *each in @[chosen, named, placed, flip, slid]) [view addSubview:each];
  NSMutableOrderedSet<NSString *> *found = [NSMutableOrderedSet orderedSet];
  MVSweepUnheard(view, found);
  MVCheck(@"sweep: a switch, a pop-up, a field and a slider are heard by the label on the control, not by what they hold", [found.array isEqual:(@[@"NSPopUpButton chosen", @"NSSearchField placed", @"NSSlider slid"])], [found.array componentsJoinedByString:@"; "]);
}

void MVSweepTurning(NSView *view, NSString *surface, NSMutableOrderedSet<NSString *> *found) {
  BOOL outlines = [view.identifier isEqual:NSOutlineViewDisclosureButtonKey] || [view.identifier isEqual:NSOutlineViewShowHideButtonKey];
  if ([view isKindOfClass:NSButton.class] && ((NSButton *)view).bezelStyle == NSBezelStyleDisclosure && !outlines) [found addObject:[NSString stringWithFormat:@"%@: %@ %@", surface, view.className, view.identifier ?: @"(no name)"]];
  for (NSView *child in view.subviews) MVSweepTurning(child, surface, found);
}

id _Nullable MVAnswer(id element, SEL question, Class kind) {
  id said = [element respondsToSelector:question] ? ((id (*)(id, SEL))objc_msgSend)(element, question) : nil;
  return [said isKindOfClass:kind] ? said : nil;
}

NSString *MVSweepLookNamed(NSAppearanceName appearance) {
  NSDictionary *names = @{NSAppearanceNameAqua: @"light",
                          NSAppearanceNameDarkAqua: @"dark",
                          NSAppearanceNameAccessibilityHighContrastAqua: @"contrast",
                          NSAppearanceNameAccessibilityHighContrastDarkAqua: @"contrast-dark"};
  return names[appearance] ?: appearance;
}
