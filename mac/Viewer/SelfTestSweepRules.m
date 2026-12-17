// The sweep's rules on what a person who hears the window is told: every control it shows has words, its own or its
// symbol's, but for what AppKit draws and a row says for it; and on a fold's triangle. In a file of their own beside the
// sweep, as the Mac's other rules are SelfTestRules.m's.
#import "SelfTestSweepRules.h"
#import <objc/message.h>

/// What VoiceOver says a control is, or nothing where it would say nothing: its label, its words, or its symbol's.
static NSString *heardAs(NSView *view) {
  if (view.accessibilityLabel.length) return view.accessibilityLabel;
  if ([view isKindOfClass:NSPopUpButton.class]) return ((NSPopUpButton *)view).titleOfSelectedItem ?: @"";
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
  // a search field is heard as one, with its placeholder; another field's placeholder is gone once it holds words
  if ([view isKindOfClass:NSSearchField.class]) return ((NSSearchField *)view).placeholderString ?: @"";
  if ([view isKindOfClass:NSTextField.class]) return view.accessibilityTitleUIElement ? @"titled" : @"";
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

void MVSweepTurning(NSView *view, NSString *surface, NSMutableOrderedSet<NSString *> *found) {
  BOOL outlines = [view.identifier isEqual:NSOutlineViewDisclosureButtonKey] || [view.identifier isEqual:NSOutlineViewShowHideButtonKey];
  if ([view isKindOfClass:NSButton.class] && ((NSButton *)view).bezelStyle == NSBezelStyleDisclosure && !outlines) [found addObject:[NSString stringWithFormat:@"%@: %@ %@", surface, view.className, view.identifier ?: @"(no name)"]];
  for (NSView *child in view.subviews) MVSweepTurning(child, surface, found);
}

id _Nullable MVAnswer(id element, SEL question, Class kind) {
  id said = [element respondsToSelector:question] ? ((id (*)(id, SEL))objc_msgSend)(element, question) : nil;
  return [said isKindOfClass:kind] ? said : nil;
}
