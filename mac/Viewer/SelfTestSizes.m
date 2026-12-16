// The sizes the sweep holds each surface to: a control a pointer is sure to land on, and words no smaller than the Mac's
// own small text. A control under its size before 1.6 is known by name and leaves its list as it is fixed.
#import "SelfTestSizes.h"
#import "SelfTest.h"
#import "WindowParts.h"

/// Each control found under 20×20 points, by its surface and name, with the size it had; and words under 11 points, by
/// the view they stand in, with where and what they said.
static NSMutableDictionary<NSString *, NSString *> *gSmall, *gTiny;

/// Every control a person clicks that is under 20×20 points, the least a pointer is sure to land on (AX1). A button with
/// words is clicked on its words too, and is judged with them.
static void small(NSView *view, NSString *surface) {
  // a search field's own buttons are the system's, drawn at the size it gives every search field
  if (view.isHiddenOrHasHiddenAncestor || [view isKindOfClass:NSSearchField.class]) return;
  // an outline's disclosure triangle is AppKit's own, at AppKit's size: its row is what VoiceOver reads, and ←/→ open it
  if ([view.identifier isEqual:NSOutlineViewDisclosureButtonKey] && [view.superview isKindOfClass:NSTableRowView.class] && [view.superview.superview isKindOfClass:NSOutlineView.class]) return;
  BOOL control = [view isKindOfClass:NSButton.class] || [view isKindOfClass:NSSegmentedControl.class] || [view isKindOfClass:NSSwitch.class] || [view isKindOfClass:NSSlider.class];
  NSSize size = view.frame.size;
  if (control && (size.width < 20 || size.height < 20))
    gSmall[[NSString stringWithFormat:@"%@: %@ %@", surface, view.className, view.identifier ?: @"(no name)"]] = [NSString stringWithFormat:@"%.0f×%.0f", size.width, size.height];
  for (NSView *child in view.subviews) small(child, surface);
}

/// Words under 11 points, the least the Mac's own small text is (AX3): a label's, each run of them, and a text view's.
static void tiny(NSView *view, NSString *surface) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  NSAttributedString *text = [view isKindOfClass:NSTextView.class] ? ((NSTextView *)view).textStorage : nil;
  if ([view isKindOfClass:NSTextField.class]) text = ((NSTextField *)view).attributedStringValue;
  __block CGFloat least = 11;
  [text enumerateAttribute:NSFontAttributeName
                   inRange:NSMakeRange(0, text.length)
                   options:0
                usingBlock:^(NSFont *font, __unused NSRange range, __unused BOOL *stop) {
                  least = MIN(least, font.pointSize ?: 11);
                }];
  NSString *at = [NSString stringWithFormat:@"%@ › %@ %@ at %g", view.superview.className, view.className, view.identifier ?: @"(no name)", least];
  if (least < 11) gTiny[at] = [NSString stringWithFormat:@"%@: %@: “%@”", surface, at, [text.string substringToIndex:MIN(text.length, 40)]];
  for (NSView *child in view.subviews) tiny(child, surface);
}

/// What the sweep found under 20×20 points before 1.6 made its controls the least a pointer is sure of: each leaves the
/// list as it is fixed, and nothing joins it.
static NSSet<NSString *> *knownSmall(void) {
  return [NSSet setWithArray:@[
    @"hub: Tools: MVBarButton appList",
    @"hub: Tools: MVBarButton index:0",
    @"hub: Tools: MVBarButton index:1",
    @"hub: Tools: MVBarButton index:2",
    @"hub: Tools: MVBarButton index:3",
    @"hub: Tools: MVBarButton index:4",
    @"hub: Tools: MVBarButton index:5",
    @"hub: send Link: MVBarButton linkApps",
    @"hub: send Link: NSButton linkFresh",
    @"hub: send Push: MVBarButton pushApps",
    @"window: network rules: NSSwitch networkRuleOn.0",
    @"window: network rules: NSSwitch networkRuleOn.1",
    @"window: send Link: MVBarButton linkApps",
    @"window: send Link: NSButton linkFresh",
    @"window: send Push: MVBarButton pushApps",
    @"window: pane Views: NSSlider viewsSpread"
  ]];
}

/// The triangle let through above is an outline's own alone: a button as small in an outline's row, by any other name, is
/// still found.
static void checkTriangleOnly(void) {
  NSOutlineView *outline = [[NSOutlineView alloc] initWithFrame:NSMakeRect(0, 0, 200, 38)];
  NSTableRowView *row = [[NSTableRowView alloc] initWithFrame:outline.bounds];
  [outline addSubview:row];
  for (NSString *name in @[NSOutlineViewDisclosureButtonKey, @"rowOwn"]) {
    NSButton *button = [[NSButton alloc] initWithFrame:NSMakeRect(0, 0, 13, 38)];
    button.identifier = name;
    [row addSubview:button];
  }
  small(outline, @"rules trial");
  NSArray<NSString *> *found = [[gSmall.allKeys filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF BEGINSWITH 'rules trial: '"]] sortedArrayUsingSelector:@selector(compare:)];
  [gSmall removeObjectsForKeys:found];
  MVCheck(@"sweep: an outline's own triangle is let through at its size, and a button as small by another name is not", [found isEqual:@[@"rules trial: NSButton rowOwn"]], [found componentsJoinedByString:@"; "]);
}

/// Words drawn in a layer or by hand, which no label holds for the rule above to find: each font by its value.
static NSDictionary<NSString *, NSNumber *> *drawnFonts(void) {
  return @{@"the design's tags over its outlines": @(MVDesignTagFont)};
}

void MVSizesBegin(void) {
  gSmall = [NSMutableDictionary dictionary];
  gTiny = [NSMutableDictionary dictionary];
}

void MVSizesLook(NSView *root, NSString *surface) {
  small(root, surface);
  tiny(root, surface);
}

void MVSizesCheck(void) {
  checkTriangleOnly();
  NSMutableDictionary<NSString *, NSString *> *sized = [NSMutableDictionary dictionary];
  for (NSString *found in gSmall) sized[found] = [NSString stringWithFormat:@"%@ %@", found, gSmall[found]];
  MVCheckKnown(@"sweep: each control a person clicks is at least 20×20 points, but for those known before 1.6", sized, knownSmall());
  MVCheck(@"sweep: no words are under 11 points", !gTiny.count, [[gTiny.allValues sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@"; "]);
  NSMutableArray<NSString *> *drawnSmall = [NSMutableArray array];
  [drawnFonts() enumerateKeysAndObjectsUsingBlock:^(NSString *drawn, NSNumber *size, __unused BOOL *stop) {
    if (size.doubleValue < 11) [drawnSmall addObject:[NSString stringWithFormat:@"%@ at %@", drawn, size]];
  }];
  MVCheck(@"sweep: words drawn in a layer, which no label holds, are 11 points or more", !drawnSmall.count, [drawnSmall componentsJoinedByString:@"; "]);
}
