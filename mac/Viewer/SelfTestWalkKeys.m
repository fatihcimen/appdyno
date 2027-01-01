// Each surface of the sweep as a person who uses no mouse meets it, with the Mac's Keyboard Navigation on: Tab reaches
// every control, in the order it is read, and comes back round; ⇧Tab goes the same way back; each stop is in sight and
// shows that it has the keyboard.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestWalk.h"
#import <Carbon/Carbon.h>
#import <objc/runtime.h>

static NSString *const kUnreached = @"walk: Tab reaches each control that can be pressed or typed in", *const kInRows = @"walk: what stands in a list's row has a key of its own on the row", *const kHeld = @"walk: Tab goes round to where it began, and ⇧Tab the same way back", *const kAstray = @"walk: Tab goes down what scrolls, and never back up it", *const kUnseen = @"walk: what has the keyboard is in sight", *const kUnshown = @"walk: what has the keyboard shows it";
/// More stops than any window has: a loop that does not close ends here.
static const NSUInteger kMost = 400;

/// What the Mac's Keyboard Navigation makes of a window, with no setting of this Mac's read or changed.
static BOOL always(__unused id self, __unused SEL _cmd) {
  return YES;
}

NSView *_Nullable MVKeyHolder(NSWindow *window) {
  NSResponder *at = window.firstResponder;
  if ([at isKindOfClass:NSText.class] && ((NSText *)at).isFieldEditor) at = (NSResponder *)((NSText *)at).delegate;
  return [at isKindOfClass:NSView.class] ? (NSView *)at : nil;
}

static void tab(NSWindow *window, NSEventModifierFlags held) {
  NSString *typed = held & NSEventModifierFlagShift ? @"\x19" : @"\t";
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0 windowNumber:window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:kVK_Tab]];
}

/// Where the stop keeps Tab for what it holds, as the device's screen and a text do, Control and Tab.
NSView *_Nullable MVTabOn(NSWindow *window, BOOL back) {
  NSEventModifierFlags held = back ? NSEventModifierFlagShift : 0;
  NSView *at = MVKeyHolder(window);
  tab(window, held);
  if (MVKeyHolder(window) == at) tab(window, held | NSEventModifierFlagControl);
  return MVKeyHolder(window);
}

void MVByKeys(dispatch_block_t act) {
  Method full = class_getInstanceMethod(NSWindow.class, NSSelectorFromString(@"_allowsAnyValidResponder"));
  IMP was = method_setImplementation(full, (IMP)always);
  act();
  method_setImplementation(full, was);
}

static NSRect placeOf(NSView *view) {
  return [view.window convertRectToScreen:[view convertRect:view.bounds toView:nil]];
}

static NSString *called(NSView *view) {
  return [NSString stringWithFormat:@"%@ %@", view.className, view.identifier ?: view.accessibilityLabel ?
                                                                                                         : @"(no name)"];
}

/// Every stop from the window's own start, in turn, until one comes again; `back` the other way.
static NSArray<NSView *> *stopsOf(NSWindow *window, BOOL back, NSView *_Nullable from, NSString *surface) {
  NSMutableArray<NSView *> *stops = [NSMutableArray array];
  [window makeFirstResponder:from];
  if (from) [stops addObject:from];
  while (stops.count < kMost) {
    NSView *was = MVKeyHolder(window), *at = MVTabOn(window, back);
    if (at && at == was && !stops.count) break;
    if (!at || [stops containsObject:at]) {
      // round to the first, or it goes round without what came before
      if (at && at != stops.firstObject) MVWalkFound(kHeld, surface, [NSString stringWithFormat:@"%@ goes on to %@ and not to the first stop, %@", called(was), called(at), called(stops.firstObject)]);
      if (!at) MVWalkFound(kHeld, surface, [NSString stringWithFormat:@"%@ goes on to nothing", called(was)]);
      break;
    }
    [stops addObject:at];
    if (NSIsEmptyRect(at.visibleRect)) MVWalkFound(kUnseen, surface, called(at));
  }
  return stops;
}

/// What a person scrolls to see: a stop of one is under it in the order, and no other scroll's stands between its own.
static NSView *_Nullable ground(NSView *stop) {
  return stop.enclosingScrollView.documentView == stop ? stop.enclosingScrollView.superview.enclosingScrollView.documentView : stop.enclosingScrollView.documentView;
}

/// Whether a field with no ring of the system's wears one on the plate it stands on, or a list its own choice.
static BOOL showsItself(NSView *stop) {
  if (stop.focusRingType != NSFocusRingTypeNone || [stop isKindOfClass:NSTableView.class]) return YES;
  for (NSView *at = stop.superview; at; at = at.superview) {
    if (!at.wantsUpdateLayer || !at.layer) continue;
    [at displayIfNeeded];
    __block BOOL edged = NO;
    [at.effectiveAppearance performAsCurrentDrawingAppearance:^{
      edged = at.layer.borderWidth > 1 && CGColorEqualToColor(at.layer.borderColor, MVSolid(MVAccent()).CGColor);
    }];
    if (edged) return YES;
  }
  return NO;
}

/// The buttons of a heading, which no arrow chooses, are stops whatever row is chosen.
static void checkHeadings(NSArray<NSView *> *stops, NSString *surface) {
  for (NSView *stop in stops) {
    NSTableView *table = [stop isKindOfClass:NSTableView.class] ? (NSTableView *)stop : nil;
    if (![table.delegate respondsToSelector:@selector(tableView:shouldSelectRow:)]) continue;
    NSRange shown = [table rowsInRect:table.visibleRect];
    for (NSInteger row = (NSInteger)shown.location; row < (NSInteger)NSMaxRange(shown); row++) {
      if ([table.delegate tableView:table shouldSelectRow:row]) continue;
      NSMutableArray<NSView *> *left = [NSMutableArray arrayWithObjects:[table rowViewAtRow:row makeIfNecessary:NO], nil];
      while (left.count) {
        NSView *at = left.lastObject;
        [left removeLastObject];
        if (at.hidden || [at.identifier isEqual:NSOutlineViewDisclosureButtonKey]) continue;
        if ([at isKindOfClass:NSButton.class] && ![stops containsObject:at]) MVWalkFound(kInRows, surface, [NSString stringWithFormat:@"%@ in a heading", called(at)]);
        else [left addObjectsFromArray:at.subviews];
      }
    }
  }
}

/// How far each part that scrolls stands, and all of them back there: Tab brings what it comes to into sight.
static dispatch_block_t scrolled(NSView *view) {
  NSMutableArray<dispatch_block_t> *all = [NSMutableArray array];
  for (NSView *sub in view.subviews) [all addObject:scrolled(sub)];
  NSPoint at = view.bounds.origin;
  NSClipView *clip = [view isKindOfClass:NSClipView.class] ? (NSClipView *)view : nil;
  return ^{
    for (dispatch_block_t back in all) back();
    if (!clip || NSEqualPoints(clip.bounds.origin, at)) return;
    [clip scrollToPoint:at];
    [clip.enclosingScrollView reflectScrolledClipView:clip];
  };
}

static void checkStops(NSArray<NSView *> *stops, NSString *surface) {
  NSView *before = nil;
  for (NSView *stop in stops) {
    if (before && ground(stop) && ground(stop) == ground(before)) {
      // down the page, and along a row: in columns beside each other, each from its top
      NSRect one = placeOf(before), two = placeOf(stop);
      if (NSMinY(two) >= NSMaxY(one) && NSMinX(two) < NSMaxX(one)) MVWalkFound(kAstray, surface, [NSString stringWithFormat:@"%@ goes up to %@", called(before), called(stop)]);
    }
    before = stop;
  }
}

static NSPoint middleOf(NSRect place) {
  return NSMakePoint(NSMidX(place), NSMidY(place));
}

/// Whether a stop stands where it does; in a row the list itself is under it, and is no stop of its own. What a toolbar's
/// item is heard as takes in its name, and the button that takes the keyboard is the picture over it.
static BOOL isReached(MVHeard *one, NSArray<NSValue *> *places, BOOL inRow) {
  BOOL inBar = [one in:@"AXToolbar"] != nil;
  for (NSValue *place in places) {
    if (inBar && NSPointInRect(middleOf(place.rectValue), one.place)) return YES;
    if (NSPointInRect(middleOf(one.place), place.rectValue) && !(inRow && NSWidth(place.rectValue) > 4 * NSWidth(one.place))) return YES;
  }
  return NO;
}

/// What a person clicks, and the stops that reach it. In a list, what stands in the row chosen: a row not chosen has the
/// same once it is, its own press is Return's, and the triangle of one that opens is the arrows'. Of what is chosen one of,
/// the one chosen is the stop, and the arrows go to the others.
static void checkReached(MVHeard *heard, NSArray<NSValue *> *places, NSString *surface) {
  for (MVHeard *one in heard.all) {
    BOOL types = [@[@"AXTextField", @"AXTextArea"] containsObject:one.role];
    if (!one.enabled || !(types || [one.actions containsObject:@"AXPress"]) || [one.role isEqual:@"AXCell"] || [one.role isEqual:@"AXMenuItem"]) continue;
    if ([@[@"AXCloseButton", @"AXZoomButton", @"AXMinimizeButton", @"AXSortButton"] containsObject:one.subrole] || [one.around.subrole isEqual:@"AXSearchField"] || [one in:@"AXScrollBar"]) continue;
    MVHeard *row = [one in:@"AXRow"];
    if (row) {
      BOOL itself = NSWidth(one.place) > 0.6 * NSWidth(row.place) || [one.identifier isEqual:NSOutlineViewDisclosureButtonKey];
      if (!itself && row.selected && !isReached(one, places, YES)) MVWalkFound(kInRows, surface, [NSString stringWithFormat:@"%@ in %@", one.identifier.length ? one.identifier : one.name, ([one in:@"AXTable"] ?: [one in:@"AXOutline"]).name]);
      continue;
    }
    BOOL reached = NO;
    for (MVHeard *any in [one.role isEqual:@"AXRadioButton"] ? one.around.inside : @[one]) reached = reached || isReached(any, places, NO);
    if (!reached) MVWalkFound(kUnreached, surface, one.said);
  }
}

static void walk(NSWindow *window, MVHeard *heard, NSString *surface) {
  NSResponder *first = window.firstResponder;
  dispatch_block_t asRead = scrolled(window.contentView);
  NSArray<NSView *> *stops = stopsOf(window, NO, nil, surface);
  NSMutableArray<NSValue *> *places = [NSMutableArray array];
  // where each stands as the accessibility tree was read, before a Tab scrolled it
  asRead();
  for (NSView *stop in stops) [places addObject:[NSValue valueWithRect:placeOf(stop)]];
  checkStops(stops, surface);
  for (NSView *stop in stops) {
    [window makeFirstResponder:stop];
    if (!showsItself(stop)) MVWalkFound(kUnshown, surface, called(stop));
  }
  checkReached(heard, places, surface);
  checkHeadings(stops, surface);
  if (stops.count) {
    NSArray<NSView *> *back = stopsOf(window, YES, stops.firstObject, surface);
    NSMutableArray<NSView *> *turned = [NSMutableArray arrayWithObject:stops.firstObject];
    for (NSView *stop in stops.reverseObjectEnumerator)
      if (stop != stops.firstObject) [turned addObject:stop];
    if (![back isEqual:turned]) {
      NSUInteger at = 0;
      while (at < back.count && at < turned.count && back[at] == turned[at]) at++;
      MVWalkFound(kHeld, surface, [NSString stringWithFormat:@"⇧Tab goes to %@ where Tab came from %@", at < back.count ? called(back[at]) : @"nothing more", at < turned.count ? called(turned[at]) : @"nothing more"]);
    }
  }
  [window makeFirstResponder:first];
  asRead();
}

void MVWalkKeysLook(NSWindow *window, MVHeard *heard, NSString *surface) {
  MVByKeys(^{
    // as it is under a person's hand: what has the keyboard shows it in the key window alone
    MVSheetPoseKey(window, ^{
      walk(window, heard, surface);
    });
  });
}

/// What has a key of its own in place of a stop: the side keys drawn on a device's frame are the Device menu's, ⌘L, ⌘↑ and
/// ⌘↓, and a tip is put away by Esc.
static NSSet<NSString *> *haveKeys(void) {
  return [NSSet setWithArray:@[@"AXButton “Lock”", @"AXButton “Volume Up”", @"AXButton “Volume Down”", @"AXButton “Close Tip” tipClose"]];
}

void MVWalkKeysCheck(NSDictionary<NSString *, NSDictionary<NSString *, NSString *> *> *found) {
  MVCheckKnown(kUnreached, found[kUnreached] ?: @{}, haveKeys());
  for (NSString *rule in @[kInRows, kHeld, kAstray, kUnseen, kUnshown]) MVCheckKnown(rule, found[rule] ?: @{}, [NSSet set]);
}
