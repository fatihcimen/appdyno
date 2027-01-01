// The Inspector's width as a person drags its edge, by the events a mouse sends, in windows kept behind: 380 points at
// first, no wider than 560 nor narrower than 320, kept for the window's kind and device, and given back as the device
// comes again, in a window of its own and in the hub; with it, whether it is open and the pane it shows. What it keeps is
// kept in a domain of the test's own, gone after it.
#import "DataPane.h"
#import "Defaults.h"
#import "DevicePane.h"
#import "HubParts.h"
#import "Passes.h"
#import "SelfTest.h"
#import "SendPanel.h"
#import "WindowParts.h"
#import "Words.h"

/// A device chosen in the hub, with its width to give back: the choice's own budget.
static const double kChosenMs = 45;
/// A step of a person's drag of the edge, each pane made: a pass a person does not feel.
static const double kStepMs = 50;

static NSSplitView *splitOf(NSView *view) {
  while (view && ![view isKindOfClass:NSSplitView.class]) view = view.superview;
  return (NSSplitView *)view;
}

static MVInspectorSlot *slotOf(MVWindow *window) {
  return [window valueForKey:@"_slot"];
}

/// A window of its own on a device, its Inspector keeping widths where `store` does, open on Logs.
static MVWindow *opened(NSString *name, NSUserDefaults *store) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [slotOf(window) setValue:store forKey:@"store"];
  [window configure:@{@"title": name,
                      @"stage": name,
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1400, 800)];
  [window showPane:MVPaneLogs];
  MVPump(0.3);
  return window;
}

static NSEvent *mouse(NSWindow *window, NSEventType type, NSPoint at) {
  return [NSEvent mouseEventWithType:type location:at modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
}

void MVDragDivider(NSSplitView *split, NSInteger divider, CGFloat by) {
  NSWindow *window = split.window;
  NSRect after = split.arrangedSubviews[(NSUInteger)divider + 1].frame;
  // the divider's middle, not its edge: a thin divider's edge is the first point of the view after it, which takes the mouse
  CGFloat half = split.dividerThickness / 2;
  NSPoint from = split.vertical ? NSMakePoint(NSMinX(after) - half, NSMidY(split.bounds)) : NSMakePoint(NSMidX(split.bounds), NSMinY(after) - half);
  NSPoint at = [split convertPoint:from toView:nil];
  NSPoint to = [split convertPoint:split.vertical ? NSMakePoint(from.x + by, from.y) : NSMakePoint(from.x, from.y + by) toView:nil];
  for (NSNumber *part in @[@0.5, @1])
    [NSApp postEvent:mouse(window, NSEventTypeLeftMouseDragged, NSMakePoint(at.x + (to.x - at.x) * part.doubleValue, at.y + (to.y - at.y) * part.doubleValue)) atStart:NO];
  [NSApp postEvent:mouse(window, NSEventTypeLeftMouseUp, to) atStart:NO];
  [window sendEvent:mouse(window, NSEventTypeLeftMouseDown, at)];
  MVPump(0.15);
}

/// The Inspector's edge drawn `by` points to the left, wider, or to the right.
static void drag(MVWindow *window, double by) {
  NSSplitView *split = splitOf(window.inspector);
  MVDragDivider(split, (NSInteger)split.arrangedSubviews.count - 2, -by);
}

/// Each pane made, then the edge moved a step at a time from 320 to 560 points, a pane of the most controls shown at each:
/// the longest step, drawn.
static double longestStep(MVWindow *window) {
  for (NSInteger pane = 0; pane < MVPanes; pane++)
    if (!MVSendsFrom(pane)) [window showPane:pane];
  MVPump(0.3);
  NSSplitView *split = splitOf(window.inspector);
  double longest = 0;
  for (NSNumber *pane in @[@(MVPaneNetwork), @(MVPaneDevice), @(MVPaneViews)]) {
    [window showPane:pane.integerValue];
    MVPump(0.1);
    for (double wide = MVInspectorWidth; wide <= MVInspectorMostWidth; wide += 24)
      longest = MAX(longest, MVShownMs(window.nsWindow, ^{
                      [split setPosition:NSWidth(split.bounds) - wide ofDividerAtIndex:(NSInteger)split.arrangedSubviews.count - 2];
                    }));
  }
  return longest;
}

/// In a window of its own: its least and most, what a drag keeps, and the width given back.
static void checkOwn(NSUserDefaults *store) {
  MVWindow *window = opened(@"wide", store);
  MVInspectorSlot *slot = slotOf(window);
  double first = slot.width;
  drag(window, 400);
  double most = slot.width;
  drag(window, -400);
  double least = slot.width;
  MVCheck(@"inspector: it opens 380 points wide, and a drag of its edge takes it no wider than 560 points nor narrower than 320", fabs(first - MVInspectorOpens) < 1 && fabs(most - MVInspectorMostWidth) < 1 && fabs(least - MVInspectorWidth) < 1, [NSString stringWithFormat:@"%.0f, %.0f, %.0f", first, most, least]);
  drag(window, 120);
  double kept = [store doubleForKey:@"inspector.window.wide"];
  MVCheck(@"inspector: a width a person drags it to is kept for its window's kind and device", fabs(kept - slot.width) < 1 && fabs(kept - 440) < 2, @(kept).stringValue);
  NSRect inspector = window.inspectorInWindow;
  MVCheck(@"inspector: its panes take the width it has", fabs(inspector.size.width - slot.width) < 2, NSStringFromRect(inspector));
  double step = longestStep(window);
  MVJudgeTime(@"speed: a step of the Inspector's edge, every pane made, within a pass a person does not feel", step < kStepMs, [NSString stringWithFormat:@"%.1f ms, its longest step from 320 to 560 points on Network, Device and Views", step]);
  [window showPane:MVPaneLogs];
  [window leave];
  MVPump(0.2);
  // what the window opened again has to read: a width never kept, one taken away since, and one not read say apart
  id stored = [store objectForKey:@"inspector.window.wide"];
  MVWindow *again = opened(@"wide", store), *other = opened(@"other", store);
  double back = slotOf(again).width, apart = slotOf(other).width;
  MVCheck(@"inspector: the device's window opened again has its width back, and another device's window its own", fabs(back - kept) < 2 && fabs(apart - MVInspectorOpens) < 1 && ![store objectForKey:@"inspector.window.other"], [NSString stringWithFormat:@"kept %.0f, stored %@, back %.0f, apart %.0f, the other's %@", kept, stored ?: @"none", back, apart, [store objectForKey:@"inspector.window.other"] ?: @"none"]);
  [again leave];
  [other leave];
}

/// At its most width, each pane shown: nothing of it cut, nor past its edges.
static void checkCut(NSUserDefaults *store) {
  [store setDouble:MVInspectorMostWidth forKey:@"inspector.window.most"];
  MVWindow *window = opened(@"most", store);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++) {
    if (MVSendsFrom(pane)) continue;
    [window showPane:pane];
    MVPump(0.2);
    [window.nsWindow layoutIfNeeded];
    MVCutWords(window.inspector, window.inspector, cut);
  }
  MVCheck(@"inspector: at 560 points no word of a pane is cut or stands past its edges", fabs(slotOf(window).width - MVInspectorMostWidth) < 1 && !cut.count, [cut componentsJoinedByString:@" | "]);
  [window leave];
}

/// Settings' rows that have come and show, each one's height by its name.
static NSDictionary<NSString *, NSNumber *> *rowsTall(MVDevicePane *pane) {
  NSMutableDictionary<NSString *, NSNumber *> *tall = [NSMutableDictionary dictionary];
  NSDictionary<NSString *, id> *rows = [pane valueForKey:@"_rows"];
  for (NSString *name in rows) {
    NSView *view = [rows[name] valueForKey:@"_view"];
    if (view.window && !view.isHiddenOrHasHiddenAncestor) tall[name] = @(round(NSHeight(view.frame)));
  }
  return tall;
}

/// In Turkish at its least: Settings, whose foot stood 6 points past 320, keeps it there, and Views shown after it too, as a
/// pane hidden holds none of the Inspector's width. In Turkish and English a pane hidden stands no narrower than the
/// Inspector either: one let go narrower wrapped Settings' words there, and kept them so as it showed again, filtered.
static void checkHiddenHold(NSUserDefaults *store) {
  NSMutableArray<NSNumber *> *widths = [NSMutableArray array];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSUInteger compared = 0;
  for (NSString *language in @[@"tr", @"en"]) {
    MVTestTurkish([language isEqual:@"tr"]);
    [store setDouble:MVInspectorWidth forKey:[@"inspector.window." stringByAppendingString:language]];
    MVWindow *window = opened(language, store);
    MVDevicePane *pane = window.inspector.device;
    NSDictionary<NSString *, NSNumber *> *first = nil;
    for (NSNumber *shown in @[@(MVPaneDevice), @(MVPaneViews)]) {
      [window showPane:shown.integerValue];
      MVPump(0.2);
      MVPumpUntil(3, ^BOOL {
        return ![pane valueForKey:@"_later"] && !MVPassesDue();
      });
      [window.nsWindow layoutIfNeeded];
      if ([language isEqual:@"tr"]) [widths addObject:@(round(slotOf(window).width))];
      first = first ?: rowsTall(pane);
    }
    CGFloat least = NSWidth([window.inspector madePane:MVPaneViews].frame);
    for (NSInteger at = 0; at < MVPanes; at++) {
      NSView *one = [window.inspector madePane:at];
      if (one.superview == window.inspector && one.hidden && NSWidth(one.frame) < least - 0.5) [wrong addObject:[NSString stringWithFormat:@"%@: pane %ld hidden %.0f wide of %.0f", language, (long)at, NSWidth(one.frame), least]];
    }
    // Settings again, filtered as the sweep pictures it
    [window showPane:MVPaneDevice];
    NSSearchField *filter = [pane valueForKey:@"_filter"];
    filter.stringValue = MVWord(@"Text");
    [filter sendAction:filter.action to:filter.target];
    MVPump(0.2);
    [window.nsWindow layoutIfNeeded];
    NSDictionary<NSString *, NSNumber *> *again = rowsTall(pane);
    for (NSString *name in again) {
      compared++;
      if (![again[name] isEqual:first[name]]) [wrong addObject:[NSString stringWithFormat:@"%@: %@ %@ tall, first %@", language, name, again[name], first[name]]];
    }
    [window leave];
  }
  MVTestTurkish(NO);
  MVCheck(@"inspector: in Turkish at 320 points Settings keeps it at 320, and Views shown after it too: a pane hidden holds none of its width", [widths isEqual:(@[@(MVInspectorWidth), @(MVInspectorWidth)])], [widths componentsJoinedByString:@", "]);
  MVCheck(@"inspector: a pane hidden stands no narrower than the Inspector, and Settings shown again and filtered has each row as tall as it first stood, in Turkish and English", !wrong.count && compared > 1, [NSString stringWithFormat:@"%lu rows compared; %@", (unsigned long)compared, [wrong componentsJoinedByString:@"; "]]);
}

/// An Inspector let go of while a pane showed, its panes taken out as its device stood aside (WindowInspector), shows
/// another before the one it showed stands again: that one's end, between views no longer in one window, threw on a hosted
/// Mac, where the pass that puts the chosen pane back came after the next pane's show.
static void checkLetGo(NSUserDefaults *store) {
  MVWindow *window = opened(@"let-go", store);
  [window showPane:MVPaneDevice];
  MVPump(0.2);
  for (NSInteger at = 0; at < MVPanes; at++) [[window.inspector madePane:at] removeFromSuperview];
  NSString *thrown = nil;
  @try {
    [window showPane:MVPaneViews];
    MVPump(0.2);
    [window showPane:MVPaneDevice];
    MVPump(0.2);
    [window.nsWindow layoutIfNeeded];
  } @catch (NSException *e) {
    thrown = e.reason;
  }
  NSView *device = [window.inspector madePane:MVPaneDevice];
  MVCheck(@"inspector: one let go of while a pane showed, its panes taken out, shows another and then that one again, standing in it", !thrown && device.superview == window.inspector && !device.hidden && NSWidth(device.frame) > 0, thrown);
  [window leave];
}

/// In the hub: a device with a width kept has it back as it is chosen, in the choice's pass, and one with none stands at 380.
static void checkHub(NSUserDefaults *store) {
  [store setDouble:480 forKey:@"inspector.hub.kept"];
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [window setContentSize:NSMakeSize(1600, 1000)];
  MVPump(0.2);
  MVWindow * (^chosen)(NSString *) = ^MVWindow *(NSString *name) {
    MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
    [slotOf(room) setValue:store forKey:@"store"];
    [room configure:@{@"title": name,
                      @"stage": name,
                      @"look": @{@"controls": @[@"home"]}}];
    return room;
  };
  __block MVWindow *room = chosen(@"none");
  MVPump(0.3);
  double none = slotOf(room).width;
  double ms = MVShownMs(window, ^{
    [room leave];
    room = chosen(@"kept");
  });
  MVPump(0.3);
  double kept = slotOf(room).width;
  [room leave];
  room = chosen(@"later");
  MVPump(0.3);
  double later = slotOf(room).width;
  MVCheck(@"inspector: in the hub each device has the width kept for it as it is chosen, and one with none 380 points", fabs(none - MVInspectorOpens) < 1 && fabs(kept - 480) < 2 && fabs(later - MVInspectorOpens) < 1, [NSString stringWithFormat:@"%.0f, %.0f, %.0f", none, kept, later]);
  MVJudgeTime(@"speed: a device chosen in the hub with its Inspector's width to give back, within the choice's pass", ms < kChosenMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", ms, kChosenMs]);
  [room leave];
  [window orderOut:nil];
}

/// A device that first stands behind a page, as a comparison of two builds brings its own up, has its Inspector as a
/// person left it, and a page stands alone: it opens as the device takes the room, and one left closed stays so.
static void checkPaged(NSUserDefaults *store) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSNumber *left in @[@YES, @NO]) {
    [store setObject:left forKey:@"inspector.hub.paged.open"];
    [store setObject:MVPaneTitle(MVPaneLogs) forKey:@"inspector.hub.paged.pane"];
    MVHub *hub = MVOpenHub(NO);
    NSDictionary *device = @{@"id": @"paged", @"serial": @"paged", @"kind": @"simulator", @"platform": @"ios", @"state": @"running", @"name": @"iPhone 17"};
    [hub show:@{@"devices": @[device]}];
    MVPump(0.1);
    // as the page finds it where the last device had it the other way
    NSSplitViewItem *item = ((MVRoomView *)hub.room).slot.item;
    item.collapsed = left.boolValue;
    [hub goTo:@"Tests"];
    [hub placeChose:device];
    MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
    [slotOf(room) setValue:store forKey:@"store"];
    [room configure:@{@"title": @"paged",
                      @"stage": @"paged",
                      @"look": @{@"controls": @[@"home"]}}];
    [room useToolbar];
    MVPump(0.2);
    BOOL alone = hub.placeShown && item.collapsed;
    [hub showDevice:device];
    MVPump(0.3);
    BOOL back = !hub.placeShown && item.collapsed != left.boolValue && room.inspector.chosen == MVPaneLogs;
    [found addObject:[NSString stringWithFormat:@"alone %d, back %d", alone, back]];
    [room leave];
    [hub.room.window orderOut:nil];
  }
  MVCheck(@"inspector: a device that first stands behind a page leaves the page alone, and has its Inspector as it was left once it takes the room", [found isEqual:(@[@"alone 1, back 1", @"alone 1, back 1"])], [found componentsJoinedByString:@"; "]);
}

/// A window of its own on a device, its Inspector keeping what a person chose where `store` does.
static MVWindow *keeping(NSString *name, NSUserDefaults *_Nullable store) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  if (store) [slotOf(window) setValue:store forKey:@"store"];
  [window configure:@{@"title": name,
                      @"stage": name,
                      @"look": @{@"controls": @[@"home"]}}];
  return window;
}

/// Beside its width, the Inspector open or closed and the pane it shows are kept for the device's window, from a person's
/// choice; a window kept behind keeps nothing of its own. A person's zoom takes the window narrower than it opened.
static void checkKept(NSUserDefaults *store) {
  MVWindow *first = keeping(@"keeps", store);
  [first showPane:MVPaneViews];
  [first leave];
  MVWindow *again = keeping(@"keeps", store);
  BOOL open = again.inspecting && again.inspector.chosen == MVPaneViews;
  [again toggleInspector];
  [again leave];
  MVWindow *closed = keeping(@"keeps", store);
  BOOL shut = !closed.inspecting && closed.inspector.chosen == MVPaneViews;
  [closed leave];
  MVWindow *behind = keeping(@"keeps nothing", nil);
  [behind showPane:MVPaneViews];
  BOOL none = ![MVDefaults() objectForKey:@"inspector.window.keeps nothing.open"] && ![MVDefaults() objectForKey:@"inspector.window.keeps nothing.pane"];
  [behind leave];
  MVCheck(@"inspector: open or closed, and the pane it shows, kept for a device's window as a person left them; nothing kept from a window kept behind", open && shut && none, [NSString stringWithFormat:@"open on Views %d, closed %d, nothing kept behind %d", open, shut, none]);
  MVWindow *window = keeping(@"narrow", store);
  [window setPicture:CGSizeMake(1080, 2424)];
  double opens = window.nsWindow.contentView.frame.size.width;
  for (int step = 0; step < 6; step++) [window perform:@"zoomOut"];
  double out = window.nsWindow.contentView.frame.size.width;
  MVCheck(@"window: it opens 780 points wide, and Zoom Out takes it narrower, down to its least", opens >= 780 && out < 780 && out >= 380, [NSString stringWithFormat:@"%.0f, then %.0f", opens, out]);
  [window leave];
}

/// The window's height a pass after it is made `size`.
static double sized(MVWindow *window, NSSize size) {
  [window.nsWindow setContentSize:size];
  MVPump(0.05);
  return NSHeight(window.nsWindow.contentView.frame);
}

/// Data chosen in a window too narrow for its Inspector: the window grows as wide as both need, and no taller, its list and
/// preview giving way to its height; made narrower, the window goes without it, and wide again has it back on Data. A window that only grew taller closed it, and kept the height Data's files had raised it to, 166 points,
/// with the pane gone; and held at their whole heights they raised a window 520 points tall to 650.
static void checkNarrowData(NSUserDefaults *store) {
  MVWindow *window = opened(@"narrow", store);
  double was = sized(window, NSMakeSize(520, 520));
  BOOL gaveWay = !window.inspecting;
  [window showPane:MVPaneData];
  [window.inspector.data show:@{@"op": @"answer",
                                @"name": @"data",
                                @"part": @"files",
                                @"app": @"dev.appdyno.fixture",
                                @"entries": @[@{@"path": @"Library",
                                                @"size": @"56 KB",
                                                @"folder": @YES,
                                                @"files": @3},
                                              @{@"path": @"Documents/notes.json", @"size": @"26 B"}]}];
  double both = 380 + MVInspectorOpens, wide = NSWidth(window.nsWindow.contentView.frame), grown = sized(window, NSMakeSize(both, 520));
  BOOL shows = wide >= both && window.inspecting && window.inspector.chosen == MVPaneData;
  sized(window, NSMakeSize(400, grown));
  BOOL closed = !window.inspecting;
  sized(window, NSMakeSize(1400, 800));
  BOOL back = window.inspecting && window.inspector.chosen == MVPaneData;
  MVCheck(@"window: Data chosen in a window too narrow for its Inspector shows, the window grown as wide as both need and no taller; made narrower it goes, and wide again it is back", gaveWay && shows && fabs(grown - was) < 0.5 && closed && back, [NSString stringWithFormat:@"gave way at 520 %d; Data shown %d, %.0f wide, %.0f tall from %.0f; at 400 closed %d; at 1400 back on Data %d", gaveWay, shows, wide, grown, was, closed, back]);
  [window leave];
}

/// A name that wraps at its width, as a Device row's does, given 60 points and then 300 stands as one given 300 from the
/// start: on one line, as wide as its words.
static void checkWrapsAgain(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 400, 200) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  NSMutableArray<NSString *> *stood = [NSMutableArray array];
  for (NSNumber *first in @[@300, @60]) {
    NSView *room = [NSView new];
    NSTextField *name = MVContentText(@"Language and Region", MVStyleBody);
    [name setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    name.usesSingleLineMode = NO;
    name.cell.wraps = YES;
    name.lineBreakMode = NSLineBreakByWordWrapping;
    name.maximumNumberOfLines = 2;
    MVWrapsAtItsWidth(name, 280);
    room.translatesAutoresizingMaskIntoConstraints = name.translatesAutoresizingMaskIntoConstraints = NO;
    [window.contentView addSubview:room];
    [room addSubview:name];
    NSLayoutConstraint *wide = [room.widthAnchor constraintEqualToConstant:first.doubleValue];
    [NSLayoutConstraint activateConstraints:@[
      wide, [room.topAnchor constraintEqualToAnchor:window.contentView.topAnchor],
      [room.leadingAnchor constraintEqualToAnchor:window.contentView.leadingAnchor],
      [name.leadingAnchor constraintEqualToAnchor:room.leadingAnchor],
      [name.trailingAnchor constraintLessThanOrEqualToAnchor:room.trailingAnchor],
      [name.topAnchor constraintEqualToAnchor:room.topAnchor], [name.bottomAnchor constraintEqualToAnchor:room.bottomAnchor]
    ]];
    [window.contentView layoutSubtreeIfNeeded];
    wide.constant = 300;
    [window.contentView layoutSubtreeIfNeeded];
    [stood addObject:NSStringFromSize(name.frame.size)];
    [room removeFromSuperview];
  }
  MVCheck(@"inspector: a name that wraps at its width, given less room and then more, stands as one given the more from the start", [stood[0] isEqual:stood[1]], [stood componentsJoinedByString:@" | "]);
}

/// Words given a little more or less than they ask, a point at a time: each time as tall as the lines they are drawn on.
static void checkLastLine(void) {
  NSTextField *words = MVWrappedText(@"", MVStyleSub);
  MVHoldContent(words);
  words.stringValue = @"When off, HealthKit gives an app no data, and Health keeps loading.";
  MVWrapsAtItsWidth(words, 400);
  CGFloat whole = words.intrinsicContentSize.width;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (CGFloat wide = whole - 6; wide <= whole + 6; wide++) {
    [words setFrameSize:NSMakeSize(wide, 60)];
    CGFloat drawn = [words.cell cellSizeForBounds:NSMakeRect(0, 0, wide, 10000)].height;
    if (words.intrinsicContentSize.height < drawn - 0.5) [cut addObject:[NSString stringWithFormat:@"%.0f of %.0f at %+.0f", words.intrinsicContentSize.height, drawn, wide - whole]];
  }
  MVCheck(@"inspector: words that wrap at their width lose no line where they nearly fit on one less", !cut.count, [cut componentsJoinedByString:@", "]);
}

void MVCheckInspectorWidth(void) {
  checkWrapsAgain();
  checkLastLine();
  NSUserDefaults *store = [[NSUserDefaults alloc] initWithSuiteName:MVTestDomain(@"inspector")];
  [store removePersistentDomainForName:MVTestDomain(@"inspector")];
  checkOwn(store);
  checkCut(store);
  checkHiddenHold(store);
  checkLetGo(store);
  checkHub(store);
  checkPaged(store);
  checkKept(store);
  checkNarrowData(store);
  [store removePersistentDomainForName:MVTestDomain(@"inspector")];
}
