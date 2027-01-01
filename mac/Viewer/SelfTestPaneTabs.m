// The Inspector's tabs: each says its name over the pane, at the width the Inspector opens at in both languages, in the band
// the window's bar leaves over it; symbols with the chosen one's word where it is narrower; and where a pane begins.
#import "SelfTestPaneTabs.h"
#import "InspectorParts.h"
#import "SelfTest.h"
#import "SlotGround.h"
#import "WindowParts.h"
#import "Words.h"

static const NSInteger kFirsts[] = {MVPaneActivity, MVPaneNetwork, MVPaneLogs, MVPaneData, MVPaneViews, MVPaneApps, MVPanePerf};

static MVWindow *windowNamed(NSString *name, NSSize size) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": name,
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:size];
  return window;
}

void MVInspectorAt(MVWindow *window, double wide) {
  NSView *split = window.inspector;
  while (split && ![split isKindOfClass:NSSplitView.class]) split = split.superview;
  NSSplitView *all = (NSSplitView *)split;
  [all setPosition:NSWidth(all.bounds) - wide ofDividerAtIndex:(NSInteger)all.arrangedSubviews.count - 2];
  [window.nsWindow layoutIfNeeded];
}

static NSRect placeOf(NSView *view) {
  return [view convertRect:view.bounds toView:nil];
}

/// What stands wrong in the row with one chosen: a tab too small to press, over another or past the Inspector's switch; a
/// word cut, or none where each has one; the plate under another tab; what VoiceOver and the pointer say.
static NSArray<NSString *> *wrongIn(MVWindow *window, NSInteger chosen, BOOL named) {
  MVPaneTabs *row = window.inspector.tabs;
  NSRect inspector = window.inspectorInWindow, plate = placeOf([row valueForKey:@"_plate"]);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  double right = NSMinX(inspector);
  for (MVPaneTab *tab in row.tabs) {
    NSRect at = placeOf(tab);
    NSString *name = MVWord(MVTabTitle(tab.tag));
    BOOL on = tab.tag == chosen;
    if (NSMinX(at) < right - 0.5 || NSWidth(at) < 20 || NSHeight(at) < 24 || NSMaxX(at) > NSMaxX(inspector) - 40) [wrong addObject:[NSString stringWithFormat:@"%@ at %@", tab.identifier, NSStringFromRect(at)]];
    if (tab.cut || ![tab.shownWords isEqual:named || on ? name : @""]) [wrong addObject:[NSString stringWithFormat:@"%@ says “%@”, %.0f of %.0f", tab.identifier, tab.shownWords, NSWidth(at), tab.needs]];
    if (on != NSContainsRect(NSInsetRect(plate, -1, -1), at)) [wrong addObject:[tab.identifier stringByAppendingString:@" plate"]];
    if (![tab.accessibilityLabel isEqual:name] || ![tab.toolTip isEqual:name] || ![tab.accessibilityValue isEqual:@(on)]) [wrong addObject:[NSString stringWithFormat:@"%@ is said %@ %@", tab.identifier, tab.accessibilityLabel, tab.accessibilityValue]];
    right = NSMaxX(at);
  }
  MVSlotGround *slot = (MVSlotGround *)row.superview;
  if (!slot.inBar || NSMinY(placeOf(row)) < NSMaxY(inspector)) [wrong addObject:[NSString stringWithFormat:@"the row at %@ over %@, in the bar %d", NSStringFromRect(placeOf(row)), NSStringFromRect(inspector), slot.inBar]];
  return wrong;
}

/// Each of the seven chosen in turn, at the Inspector's width and language: what is wrong, and where the tabs stood.
static NSString *chosenInTurn(double wide, BOOL turkish, BOOL named, BOOL *stays) {
  MVTestTurkish(turkish);
  MVWindow *window = windowNamed(@"tabs", NSMakeSize(1200, 700));
  [window showPane:MVPaneLogs];
  MVPump(0.05);
  if (wide) MVInspectorAt(window, wide);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSMutableSet<NSArray *> *stood = [NSMutableSet set];
  for (size_t i = 0; i < sizeof kFirsts / sizeof kFirsts[0]; i++) {
    [window showPane:kFirsts[i]];
    MVPump(0.3);
    [window.nsWindow layoutIfNeeded];
    if (window.inspector.tabs.named != named) [wrong addObject:[NSString stringWithFormat:@"named %d", !named]];
    [wrong addObjectsFromArray:wrongIn(window, MVTabOf(kFirsts[i]), named)];
    NSMutableArray<NSString *> *places = [NSMutableArray array];
    for (NSView *tab in window.inspector.tabs.tabs) [places addObject:NSStringFromRect(tab.frame)];
    [stood addObject:places];
  }
  *stays = stood.count == 1;
  [window leave];
  MVTestTurkish(NO);
  return [wrong componentsJoinedByString:@"; "];
}

/// As the Inspector opens each tab says its name, in both languages, and a choice moves none of them. At its least the
/// seven words have no room: each is its symbol, and the one chosen has its word. The Turkish ones are shorter, and have it
/// at a little more.
static void checkNames(void) {
  BOOL english = NO, turkish = NO, narrow = NO, least = NO;
  NSString *en = chosenInTurn(0, NO, YES, &english), *tr = chosenInTurn(0, YES, YES, &turkish);
  MVCheck(@"inspector: as it opens each of its seven tabs says its name whole in the window's bar, none moved by the one chosen, in English and Turkish", !en.length && !tr.length && english && turkish, [NSString stringWithFormat:@"en %@, stay %d | tr %@, stay %d", en, english, tr, turkish]);
  en = chosenInTurn(MVInspectorWidth, NO, NO, &narrow);
  tr = chosenInTurn(MVInspectorWidth, YES, NO, &narrow);
  NSString *wider = chosenInTurn(MVInspectorWidth + 24, YES, YES, &least);
  MVCheck(@"inspector: at its least the tabs are symbols and the one chosen has its word beside it, whole, and 24 points wider all seven have theirs in Turkish", !en.length && !tr.length && !wider.length && least, [NSString stringWithFormat:@"en %@ | tr %@ | wider %@, stay %d", en, tr, wider, least]);
}

static NSEvent *pressAt(MVWindow *window, NSPoint at) {
  return [NSEvent mouseEventWithType:NSEventTypeLeftMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:window.nsWindow.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
}

/// The bar's empty room lies over the tabs, takes a press for itself and moves the window.
static void checkPressed(void) {
  MVWindow *window = windowNamed(@"pressed", NSMakeSize(1200, 700));
  [window showPane:MVPaneLogs];
  MVPump(0.05);
  [window.nsWindow layoutIfNeeded];
  MVPaneTabs *row = window.inspector.tabs;
  MVSlotGround *slot = (MVSlotGround *)row.superview;
  NSRect data = placeOf(row.tabs[(NSUInteger)MVTabOf(MVPaneData)]), last = placeOf(row.tabs.lastObject);
  NSPoint middle = NSMakePoint(NSMidX(data), NSMidY(data)), past = NSMakePoint(NSMaxX(last) + 4, NSMidY(last));
  BOOL covered = ![[window.nsWindow.contentView.superview hitTest:middle] isDescendantOf:row];
  BOOL beside = [slot handOn:pressAt(window, past)] != nil && window.inspector.chosen == MVPaneLogs;
  BOOL taken = [slot handOn:pressAt(window, middle)] == nil && window.inspector.chosen == MVPaneData;
  MVCheck(@"inspector: a press on a tab in the window's bar chooses it, and one beside the tabs stays the bar's", taken && beside, [NSString stringWithFormat:@"under the bar %d, taken %d, one beside left %d", covered, taken, beside]);
  MVCheck(@"inspector: a tab kept by the name it had in 1.7 is the one it was", [window.inspector paneNamed:@"AI Client"] == MVPaneActivity && [window.inspector paneNamed:@"Steps"] == MVPaneFlow && [window.inspector paneNamed:@"Flow"] == MVPaneFlow, nil);
  [window leave];
}

/// An Inspector that slides shut takes its tabs under its own switch on their way out: pressed again there, as a person who
/// closed it by mistake does, the switch is pressed, and no tab.
static void checkSwitchOver(void) {
  MVWindow *window = windowNamed(@"switch", NSMakeSize(1200, 700));
  [window showPane:MVPaneLogs];
  MVPump(0.05);
  [window.nsWindow layoutIfNeeded];
  MVPaneTabs *row = window.inspector.tabs;
  NSRect button = placeOf([window.bar buttonNamed:@"inspector"]), data = placeOf(row.tabs[(NSUInteger)MVTabOf(MVPaneData)]);
  NSPoint middle = NSMakePoint(NSMidX(button), NSMidY(button));
  row.frameOrigin = NSMakePoint(NSMinX(row.frame) + middle.x - NSMidX(data), NSMinY(row.frame));
  BOOL over = NSPointInRect(middle, placeOf(row.tabs[(NSUInteger)MVTabOf(MVPaneData)]));
  BOOL left = [(MVSlotGround *)row.superview handOn:pressAt(window, middle)] != nil;
  MVCheck(@"inspector: a press on its switch is the switch's while a tab slides by under it", over && left && window.inspector.chosen == MVPaneLogs, [NSString stringWithFormat:@"a tab under the switch %d, the press left to it %d, on %@", over, left, MVPaneTitle(window.inspector.chosen)]);
  [window leave];
}

/// Where a tab's pane begins, under the Inspector's top.
static double startsAt(MVWindow *window, NSInteger pane) {
  [window showPane:pane];
  MVPump(0.2);
  [window.nsWindow layoutIfNeeded];
  return NSMaxY(placeOf(window.inspector)) - NSMaxY(placeOf([window.inspector madePane:pane]));
}

/// A tab of more than one view has its segments at the Inspector's top, and its pane under them; one of one has its pane
/// there.
static void checkUnder(void) {
  MVWindow *window = windowNamed(@"under", NSMakeSize(1200, 800));
  double alone = startsAt(window, MVPanePerf), parted = startsAt(window, MVPaneViews);
  NSView *segment = MVFindControl(window.inspector, @"screenViews");
  NSRect over = placeOf(segment), under = placeOf([window.inspector madePane:MVPaneViews]);
  BOOL stands = !segment.isHiddenOrHasHiddenAncestor && NSMinY(over) >= NSMaxY(under);
  [window showPane:MVPaneLogs];
  MVPump(0.1);
  // another tab's are made as it is first shown
  NSView *device = MVFindControl(window.inspector, @"deviceApps");
  MVCheck(@"inspector: Screen's segments stand over its pane, and Logs shows none", stands && segment.isHiddenOrHasHiddenAncestor && (!device || device.isHiddenOrHasHiddenAncestor), NSStringFromRect(over));
  MVCheck(@"inspector: a pane begins within 16 points of the Inspector's top, one with segments within 52", alone <= 16 && parted <= 52, [NSString stringWithFormat:@"%.0f and %.0f", alone, parted]);
  [window leave];
}

/// With no bar, or one a person put controls on over the Inspector, the tabs stand in the Inspector, which makes room.
static void checkBarless(void) {
  MVWindow *window = windowNamed(@"barless", NSMakeSize(1200, 700));
  [window showPane:MVPaneLogs];
  MVPaneTabs *row = window.inspector.tabs;
  NSMutableArray<NSString *> *facts = [NSMutableArray array];
  NSString * (^stands)(void) = ^NSString * {
    MVPump(0.05);
    [window.nsWindow layoutIfNeeded];
    NSRect at = placeOf(row), all = window.inspectorInWindow, pane = placeOf([window.inspector madePane:MVPaneLogs]);
    [facts addObject:[NSString stringWithFormat:@"%@ over %@ in %@, a band of %.0f", NSStringFromRect(at), NSStringFromRect(pane), NSStringFromRect(all), row.superview.safeAreaInsets.top]];
    BOOL clear = NSMinY(at) >= NSMaxY(pane) + 8 && NSMinX(at) >= NSMinX(all) && NSMaxX(at) <= NSMaxX(all);
    return !clear ? @"over its pane" : NSMinY(at) >= NSMaxY(all) ? @"in the bar"
                                                                 : @"in the Inspector";
  };
  NSToolbar *bar = window.nsWindow.toolbar;
  NSString *made = stands();
  // a group of the device's dragged past the line over the Inspector's edge, and back
  NSInteger was = 0;
  while (was < (NSInteger)bar.items.count - 1 && ![bar.items[(NSUInteger)was].itemIdentifier hasPrefix:@"group."]) was++;
  NSString *group = bar.items[(NSUInteger)was].itemIdentifier;
  [bar removeItemAtIndex:was];
  [bar insertItemWithItemIdentifier:group atIndex:(NSInteger)bar.items.count];
  NSString *crowded = stands();
  [bar removeItemAtIndex:(NSInteger)bar.items.count - 1];
  [bar insertItemWithItemIdentifier:group atIndex:was];
  NSString *cleared = stands();
  // by the app's own switch: hidden any other way a bar stands again as a person left it
  MVToggleBar(window.nsWindow);
  NSString *hidden = stands();
  MVToggleBar(window.nsWindow);
  NSArray *said = @[made, crowded, cleared, hidden];
  MVCheck(@"inspector: with no bar, or controls put on it there, the tabs stand at the Inspector's top with its pane under them, and else in the bar", [said isEqual:@[@"in the bar", @"in the Inspector", @"in the bar", @"in the Inspector"]], [NSString stringWithFormat:@"%@ | %@", [said componentsJoinedByString:@"; "], [facts componentsJoinedByString:@"; "]]);
  [window leave];
}

void MVCheckPaneTabs(void) {
  checkNames();
  checkPressed();
  checkSwitchOver();
  checkUnder();
  checkBarless();
}
