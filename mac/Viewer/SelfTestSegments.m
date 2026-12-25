// A choice among a few sections: its words whole at the Inspector's least in English and Turkish, in equal shares where
// they fit; one radio group to VoiceOver; one tab stop, the arrows moving the choice, and the focus ring on the pill. And
// the Inspector's tabs over them: the one chosen says its name, and where a pane begins under them.
#import "SelfTest.h"
#import "Viewer.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

/// The sections in a window of their own, `wide` points across, or across the window less 20 a side where none.
static MVSegments *placed(NSWindow *window, NSArray<NSString *> *names, NSArray<NSString *> *titles, CGFloat wide) {
  MVSegments *segments = [[MVSegments alloc] initWithNames:names titles:titles];
  segments.translatesAutoresizingMaskIntoConstraints = NO;
  [window.contentView addSubview:segments];
  [NSLayoutConstraint activateConstraints:@[
    [segments.leadingAnchor constraintEqualToAnchor:window.contentView.leadingAnchor
                                           constant:20],
    wide ? [segments.widthAnchor constraintEqualToConstant:wide] : [segments.trailingAnchor constraintEqualToAnchor:window.contentView.trailingAnchor constant:-20],
    [segments.centerYAnchor constraintEqualToAnchor:window.contentView.centerYAnchor],
  ]];
  return segments;
}

static NSArray<NSButton *> *buttonsOf(MVSegments *segments) {
  return (NSArray<NSButton *> *)segments.subviews.firstObject.subviews;
}

/// Each section shown, as wide as it is and as its words ask.
static NSString *widths(MVSegments *segments) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSButton *button in buttonsOf(segments))
    if (!button.hidden) [said addObject:[NSString stringWithFormat:@"%@ %.1f of %.1f", button.title, NSWidth(button.frame), button.intrinsicContentSize.width]];
  return [said componentsJoinedByString:@", "];
}

static BOOL whole(MVSegments *segments) {
  for (NSButton *button in buttonsOf(segments))
    if (!button.hidden && NSWidth(button.frame) < button.intrinsicContentSize.width - 0.5) return NO;
  return YES;
}

/// The Screen tab's three at the Inspector's least, 252 points, in a window's language, each chosen in turn: whether
/// each keeps its words whole and the three widen nothing.
static NSString *fitsLeast(BOOL turkish, BOOL *fits) {
  MVTestTurkish(turkish);
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 60) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVSegments *segments = placed(window, @[@"fitAccessibility", @"fitViews", @"fitDesign"], @[@"Accessibility", @"Views", @"Design"], 252);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  *fits = YES;
  for (NSInteger chosen = 0; chosen < 3; chosen++) {
    segments.chosen = chosen;
    [window layoutIfNeeded];
    *fits = *fits && whole(segments) && fabs(NSWidth(segments.frame) - 252) < 0.5;
    [said addObject:[NSString stringWithFormat:@"chosen %ld: %@", (long)chosen, widths(segments)]];
  }
  [window close];
  MVTestTurkish(NO);
  return [said componentsJoinedByString:@"; "];
}

/// The arrows, as a key pressed on the section chosen comes to the row.
static void arrow(MVSegments *segments, unichar key) {
  NSString *keys = [NSString stringWithCharacters:&key length:1];
  NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagFunction | NSEventModifierFlagNumericPad timestamp:0 windowNumber:segments.window.windowNumber context:nil characters:keys charactersIgnoringModifiers:keys isARepeat:NO keyCode:key == NSRightArrowFunctionKey ? 124 : 123];
  [buttonsOf(segments)[(NSUInteger)segments.chosen] keyDown:event];
}

/// What VoiceOver hears of the sections: it meets a button's cell, never the button, by its role, its label and its value.
static NSString *heard(MVSegments *segments) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (id one in segments.accessibilityChildren) {
    BOOL answers = [one respondsToSelector:@selector(accessibilityRole)] && [one respondsToSelector:@selector(accessibilityLabel)] && [one respondsToSelector:@selector(accessibilityValue)];
    [said addObject:answers ? [NSString stringWithFormat:@"%@ “%@” %@", [one accessibilityRole], [one accessibilityLabel], [one accessibilityValue]] : @"nothing"];
  }
  return [said componentsJoinedByString:@", "];
}

/// What stands wrong in the row of tabs: each whole, apart and 28 points wide or more, inside the Inspector; the one chosen
/// says its name whole beside its symbol, and the others are their symbols, named under the pointer and to VoiceOver.
static NSArray<NSString *> *tabsWrong(MVWindow *window, NSInteger chosen) {
  NSRect inspector = window.inspectorInWindow;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  double right = NSMinX(inspector);
  for (NSButton *tab in [window.inspector valueForKey:@"_tabs"]) {
    NSRect at = [tab convertRect:tab.bounds toView:nil];
    NSString *name = MVWord(MVTabTitle(tab.tag));
    BOOL on = tab.tag == chosen;
    // its word and its symbol, and 6 points at each side of them
    double needs = on ? ceil(tab.attributedTitle.size.width) + tab.image.size.width + 12 : 28;
    if (!NSContainsRect(inspector, at) || NSMinX(at) < right || at.size.width < needs) [wrong addObject:[NSString stringWithFormat:@"%@ %.0f of %.0f", tab.identifier, at.size.width, needs]];
    if (![tab.title isEqual:on ? name : @""] || ![tab.accessibilityLabel isEqual:name] || ![tab.toolTip isEqual:name]) [wrong addObject:[NSString stringWithFormat:@"%@ says %@", tab.identifier, tab.title]];
    right = NSMaxX(at);
  }
  return wrong;
}

/// In each of its seven, at the Inspector's least width, in both languages: what a person reads there is where they are.
static void checkNames(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"tabs",
                        @"look": @{@"controls": @[@"home"]}}];
    [window.nsWindow setContentSize:NSMakeSize(1000, 700)];
    for (NSNumber *pane in @[@(MVPanePerf), @(MVPaneNetwork), @(MVPaneLogs), @(MVPaneData), @(MVPaneViews), @(MVPaneApps), @(MVPaneActivity)]) {
      [window showPane:pane.integerValue];
      MVPump(0.05);
      [window.nsWindow layoutIfNeeded];
      [wrong addObjectsFromArray:tabsWrong(window, MVTabOf(pane.integerValue))];
    }
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"inspector: the tab chosen says its name whole beside its symbol, and the other six stand as symbols, each named, whole and apart", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// Where a tab's pane begins, under the window's bar.
static double startsAt(MVWindow *window, NSInteger pane) {
  [window showPane:pane];
  MVPump(0.2);
  [window.nsWindow layoutIfNeeded];
  NSView *view = [window.inspector madePane:pane];
  return NSMaxY([window.inspector convertRect:window.inspector.bounds toView:nil]) - NSMaxY([view convertRect:view.bounds toView:nil]);
}

/// A tab of more than one view has its segments right under the tabs, and its pane under them; one of one has its pane there.
static void checkUnder(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"under",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  double alone = startsAt(window, MVPanePerf), parted = startsAt(window, MVPaneViews);
  NSView *segment = MVFindControl(window.inspector, @"screenViews"), *pane = [window.inspector madePane:MVPaneViews];
  NSRect over = [segment convertRect:segment.bounds toView:nil], under = [pane convertRect:pane.bounds toView:nil];
  BOOL stands = !segment.isHiddenOrHasHiddenAncestor && NSMinY(over) >= NSMaxY(under);
  [window showPane:MVPaneLogs];
  MVPump(0.1);
  // another tab's are made as it is first shown
  NSView *device = MVFindControl(window.inspector, @"deviceApps");
  MVCheck(@"inspector: Screen's segments stand over its pane, and Logs shows none", stands && segment.isHiddenOrHasHiddenAncestor && (!device || device.isHiddenOrHasHiddenAncestor), NSStringFromRect(over));
  MVCheck(@"inspector: a pane begins within 56 points of the Inspector's top, one with segments within 92", alone <= 56 && parted <= 92, [NSString stringWithFormat:@"%.0f and %.0f", alone, parted]);
  [window.nsWindow orderOut:nil];
}

void MVCheckSegments(void) {
  checkNames();
  checkUnder();
  BOOL english = NO, turkish = NO;
  NSString *en = fitsLeast(NO, &english), *tr = fitsLeast(YES, &turkish);
  MVCheck(@"segments: at the Inspector's least the Screen tab's three keep their words whole, in equal shares where those fit, and widen nothing, in English and Turkish", english && turkish, [NSString stringWithFormat:@"en %@ | tr %@", en, tr]);
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 360, 80) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVSegments *segments = placed(window, @[@"trialHeaders", @"trialRequest", @"trialResponse"], @[@"Headers", @"Request", @"Response"], 0);
  NSButton *plain = [NSButton buttonWithTitle:@"Plain" target:nil action:nil];
  plain.frame = NSMakeRect(0, 0, 80, 24);
  [window.contentView addSubview:plain];
  [segments setCount:@"3" at:1];
  segments.chosen = 1;
  NSString *want = [NSString stringWithFormat:@"%1$@ “%2$@” 0, %1$@ “%3$@, 3” 1, %1$@ “%4$@” 0", NSAccessibilityRadioButtonRole, MVWord(@"Headers"), MVWord(@"Request"), MVWord(@"Response")];
  MVCheck(@"segments: VoiceOver hears each as a radio button by its name and count, and whether it is chosen", [heard(segments) isEqual:want], heard(segments));
  [segments setCount:nil at:1];
  segments.chosen = 0;
  __block NSInteger chose = -1;
  segments.onChoose = ^(NSInteger at) {
    chose = at;
  };
  [segments setCount:@"2" at:1];
  segments.accessibilityLabel = @"Trial sections";
  segments.chosen = 2;
  [window layoutIfNeeded];
  NSArray<NSButton *> *buttons = buttonsOf(segments);
  // what the row and its buttons say of themselves, which is what VoiceOver hears of them from outside
  NSMutableArray<NSString *> *heard = [NSMutableArray arrayWithObject:[NSString stringWithFormat:@"%@ “%@”", segments.accessibilityRole, segments.accessibilityLabel]];
  for (NSButton *part in buttons) [heard addObject:[NSString stringWithFormat:@"%@ “%@” %@", part.accessibilityRole, part.accessibilityLabel, part.accessibilityValue]];
  NSString *said = [heard componentsJoinedByString:@" | "];
  MVCheck(@"segments: VoiceOver hears one radio group, each section a radio button with its words and then its count, the one chosen 1", [said isEqual:@"AXRadioGroup “Trial sections” | AXRadioButton “Headers” 0 | AXRadioButton “Request, 2” 0 | AXRadioButton “Response” 1"], said);
  BOOL stops = !buttons[0].canBecomeKeyView && !buttons[1].canBecomeKeyView && buttons[2].canBecomeKeyView == plain.canBecomeKeyView;
  BOOL ring = NSEqualRects(buttons[2].focusRingMaskBounds, buttons[2].bounds) && buttons[2].focusRingType != NSFocusRingTypeNone;
  MVCheck(@"segments: a tab stops on the section chosen only, as on a radio group, and the focus rings its pill", stops && ring, [NSString stringWithFormat:@"stops %d, ring %d", stops, ring]);
  // Response chosen: right goes nowhere past it, left goes to Request, and, Request not offered, on to Headers
  NSMutableArray<NSString *> *moved = [NSMutableArray array];
  arrow(segments, NSRightArrowFunctionKey);
  [moved addObject:[NSString stringWithFormat:@"right %ld %ld", (long)segments.chosen, (long)chose]];
  arrow(segments, NSLeftArrowFunctionKey);
  [moved addObject:[NSString stringWithFormat:@"left %ld %ld", (long)segments.chosen, (long)chose]];
  segments.chosen = 2;
  [segments setShown:NO at:1];
  [window layoutIfNeeded];
  arrow(segments, NSLeftArrowFunctionKey);
  [moved addObject:[NSString stringWithFormat:@"left past one not offered %ld %ld", (long)segments.chosen, (long)chose]];
  NSString *keys = [moved componentsJoinedByString:@", "];
  MVCheck(@"segments: the arrows move the choice to the section offered beside it, and say it is chosen", [keys isEqual:@"right 2 -1, left 1 1, left past one not offered 0 0"], keys);
  // two offered of three share the row equally, and the one not offered takes no room
  BOOL halves = fabs(NSWidth(buttons[0].frame) - NSWidth(buttons[2].frame)) < 0.5 && fabs(NSWidth(buttons[0].frame) + NSWidth(buttons[2].frame) - NSWidth(segments.frame)) < 0.5;
  MVCheck(@"segments: a section not offered takes no room, and the rest share the row", halves && whole(segments), widths(segments));
  [window close];
}
