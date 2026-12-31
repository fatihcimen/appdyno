// The hub's shell, with no device: what a person's real clicks do in its Inspector and capsule, and the places of its sidebar.
#import "Outline.h"
#import "PaneFrame.h"
#import "Passes.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "WindowParts.h"
#import "Words.h"

static void checkTabs(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"tabs",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  [window showPane:MVPanePerf];
  [window.nsWindow displayIfNeeded];
  MVCheck(@"inspector: it opens when a pane is asked for", window.inspecting, nil);
  // the order that matters: a picture standing, and the Inspector opening beside it
  [window openInspector:NO];
  MVPump(0.3);
  [window setPicture:CGSizeMake(400, 860)];
  MVPump(0.2);
  [window openInspector:YES];
  MVPump(0.5);
  MVCheck(@"inspector: nothing stands over the device, as the ground runs on under it", NSMaxX(window.deviceInWindow) <= NSMinX(window.inspectorInWindow), [NSString stringWithFormat:@"device to %.0f, Inspector from %.0f", NSMaxX(window.deviceInWindow), NSMinX(window.inspectorInWindow)]);
  // a tab, then each of its segments, as a person clicks them
  NSArray<NSArray *> *paths = @[
    @[@"tabNetwork", @(MVPaneNetwork)], @[@"tabLogs", @(MVPaneLogs)], @[@"tabData", @(MVPaneData)],
    @[@"tabScreen", @(MVPaneAccessibility)], @[@"screenViews", @(MVPaneViews)], @[@"screenAccessibility", @(MVPaneAccessibility)],
    @[@"tabDevice", @(MVPaneDevice)], @[@"deviceApps", @(MVPaneApps)], @[@"deviceSettings", @(MVPaneDevice)],
    @[@"tabSteps", @(MVPaneFlow)], @[@"stepsAIClient", @(MVPaneActivity)], @[@"stepsRecording", @(MVPaneFlow)],
    @[@"tabPerformance", @(MVPanePerf)]
  ];
  for (NSArray *click in paths) {
    [window pokeClick:click[0]];
    MVPump(0.1);
    MVCheck([@"inspector: a real click chooses " stringByAppendingString:click[0]], window.inspector.chosen == [click[1] integerValue], nil);
  }
  [window showPane:MVPaneFlow];
  // chosen as its menu does: a window kept behind opens none
  NSPopUpButton *choice = (NSPopUpButton *)MVFindControl(window.inspector.flow, @"clickDoes");
  void (^choose)(NSInteger) = ^(NSInteger at) {
    [choice selectItemAtIndex:at];
    [choice sendAction:choice.action to:choice.target];
  };
  NSMutableArray<NSString *> *did = [NSMutableArray array];
  for (NSNumber *at in @[@1, @2, @0]) {
    choose(at.integerValue);
    [did addObject:window.inspector.flow.clickDoes ?: @"tap"];
  }
  MVCheck(@"flow: its menu chooses what a click does, and its first gives a click back to the device", [did isEqual:@[@"copy", @"assert", @"tap"]], [did componentsJoinedByString:@", "]);
  choose(2);
  [window showPane:MVPaneActivity];
  MVPump(0.1);
  [window showPane:MVPaneFlow];
  MVPump(0.1);
  MVCheck(@"flow: a pane left gives a click back to the device, and says Tap as it comes back", window.inspector.flow.clickDoes == nil && ((MVView *)window.screenView).clickDoes == nil, window.inspector.flow.clickDoes);
  [window pokeClick:@"status"];
  MVPump(0.2);
  MVCheck(@"capsule: a real click shows the stream's numbers", window.numbersShown, nil);
  [window pokeClick:@"status"];
  MVPump(0.2);
  [window showPane:MVPaneActivity];
  [window addActivity:@{@"calls": @[@{@"at": @0,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tap"},
                                    @{@"at": @1000,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tap"},
                                    @{@"at": @2000,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tap"}]}];
  MVPumpUntilLines(window.inspector.activity, 4);
  [window.nsWindow displayIfNeeded];
  // in a stack, a scroll view has no height of its own: the list took none where the pane's slack took the room
  NSView *card = [window.inspector.activity valueForKey:@"_outline"];
  MVPaneFrame *column = window.inspector.activity.column;
  double over = NSMinY([column.narrows convertRect:column.narrows.bounds toView:nil]) - NSMaxY([card convertRect:card.bounds toView:nil]), under = NSMinY([card convertRect:card.bounds toView:nil]) - NSMaxY([column.foot convertRect:column.foot.bounds toView:nil]);
  MVCheck(@"activity: the list takes the room of the Inspector under its search", fabs(over - 12) < 1 && fabs(under - 12) < 1, [NSString stringWithFormat:@"%@, %.0f under its search, %.0f over the foot", NSStringFromRect(card.frame), over, under]);
  NSTableView *table = ((MVOutline *)[window.inspector.activity valueForKey:@"_outline"]).outlineView;
  MVCheck(@"activity: a run's heading is as tall as a call, its two lines whole", NSHeight([table rectOfRow:0]) == NSHeight([table rectOfRow:1]), [NSString stringWithFormat:@"%.0f and %.0f", NSHeight([table rectOfRow:0]), NSHeight([table rectOfRow:1])]);
  NSUInteger open = window.inspector.activity.lines;
  MVRealClick(window.nsWindow, window.inspector.activity.firstLinePoint);
  MVPump(0.2);
  MVCheckRowClick(@"activity: a real click folds a run away", open == 4 && window.inspector.activity.lines == 1, [NSString stringWithFormat:@"%lu then %lu", (unsigned long)open, (unsigned long)window.inspector.activity.lines]);
  MVRealClick(window.nsWindow, window.inspector.activity.firstLinePoint);
  MVPump(0.2);
  MVCheckRowClick(@"activity: and opens it again", window.inspector.activity.lines == 4, nil);
  [window setStatus:@{@"state": @"waiting", @"title": @"The screen is off", @"fix": @"Wake the device."}];
  [window pokeClick:@"tryAgain"];
  MVPump(0.2);
  MVCheck(@"overlay: Try Again stands where a real click reaches it", MVFindControl(window.nsWindow.contentView, @"tryAgain") != nil, nil);
  [window setStatus:@{@"state": @"live"}];
  [window.nsWindow setContentSize:NSMakeSize(480, 700)];
  MVPump(0.3);
  MVCheck(@"inspector: a narrow window takes it away by itself", !window.inspecting, [NSString stringWithFormat:@"%.0f wide", window.nsWindow.frame.size.width]);
}

static void checkLine(void) {
  MVStatusLine *line = [MVStatusLine new];
  line.state = @"Live";
  line.live = YES;
  line.rate = 60;
  line.link = @"USB";
  MVCheck(@"capsule: live says its rate and how it is joined", [line.stringValue isEqual:@"Live · Mirror 60 fps · USB"], line.stringValue);
  // who drives and who has the device is the strip's to say, at the device's foot, and the ring's
  line.driven = YES;
  line.taken = YES;
  MVCheck(@"capsule: an agent on the device, or a person who took it over, changes no word of it", [line.stringValue isEqual:@"Live · Mirror 60 fps · USB"] && line.tone == MVToneLive, line.stringValue);
  line.measuring = @"Measuring launch 3 of 6";
  MVCheck(@"capsule: a measure comes before how the device is", [line.stringValue containsString:@"3 of 6"] && line.tone == MVToneBusy, line.stringValue);
  line.measuring = nil;
  line.live = NO;
  line.stuck = YES;
  line.state = @"The screen is off";
  MVCheck(@"capsule: what holds a device up comes before all but a failure", [line.stringValue isEqual:@"The screen is off"] && line.tone == MVToneNeedsYou, line.stringValue);
  // a person asked for, by an agent or the device, comes before a recording, with a hand; what for is the banner's, and
  // whole where the pointer rests
  line.live = YES;
  line.stuck = NO;
  line.recording = YES;
  line.waitsFor = @"Sign in with the test account";
  MVCapsule *asked = [[MVCapsule alloc] initWithFrame:NSMakeRect(0, 0, 200, 28)];
  MVTestTurkish(YES);
  [asked show:line];
  MVTestTurkish(NO);
  MVCheck(@"capsule: a person asked for is said before a recording, with a hand, short and in the window's language, what for where the pointer rests, and whole to VoiceOver", [line.stringValue isEqual:@"Needs you"] && line.tone == MVToneYou && [MVToneSymbol(line.tone) isEqual:@"hand.raised.fill"] && [asked.words isEqual:@"Sizi bekliyor"] && [asked.toolTip isEqual:@"Sign in with the test account"] && [asked.accessibilityLabel isEqual:@"Sizi bekliyor: Sign in with the test account"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", line.stringValue, asked.words, asked.toolTip, asked.accessibilityLabel]);
  line.waitsFor = nil;
  line.recording = NO;
  // the line joins its own words, and the capsule says each of them: a sentence keeps what is joined to it as it came
  MVStatusLine *live = [MVStatusLine new];
  live.state = @"Live";
  live.live = YES;
  live.rate = 60;
  live.link = @"USB";
  MVCapsule *capsule = [[MVCapsule alloc] initWithFrame:NSMakeRect(0, 0, 200, 28)];
  MVTestTurkish(YES);
  [capsule show:live];
  MVTestTurkish(NO);
  MVCheck(@"capsule: each of its own words is said in Turkish", [capsule.words isEqual:@"Canlı · Yansıtma 60 fps · USB"], capsule.words);
  NSMutableSet *wide = [NSMutableSet set];
  for (NSNumber *rate in @[@9, @11, @60]) {
    live.rate = rate.doubleValue;
    [capsule show:live];
    [wide addObject:@(capsule.intrinsicContentSize.width)];
  }
  MVCheck(@"capsule: a rate that falls under 10 and comes back takes the same room, and moves no button of the bar", wide.count == 1, wide.description);
  // a source's long note, as an emulator with no gRPC port sends: its words stand inside the capsule, cut at its end
  NSView *holder = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 900, 28)];
  capsule.translatesAutoresizingMaskIntoConstraints = NO;
  [holder addSubview:capsule];
  [capsule.leadingAnchor constraintEqualToAnchor:holder.leadingAnchor constant:300].active = YES;
  [capsule.centerYAnchor constraintEqualToAnchor:holder.centerYAnchor].active = YES;
  [live say:@"picture lags by seconds: the guest encodes it (this emulator has no gRPC port), so boot the emulator with appdyno for one with no lag"];
  [capsule show:live];
  [holder layoutSubtreeIfNeeded];
  NSRect words = NSZeroRect;
  for (NSView *part in capsule.subviews.firstObject.subviews)
    if ([part isKindOfClass:NSTextField.class]) words = [part convertRect:part.bounds toView:capsule];
  BOOL whole = [capsule.toolTip hasPrefix:@"Picture lags by seconds: the guest"] && [capsule.toolTip hasSuffix:@"with no lag"];
  MVCheck(@"capsule: a long note is said short and capitalised, inside the capsule, and whole in its tooltip", [capsule.words isEqual:@"Picture lags by seconds"] && NSContainsRect(capsule.bounds, words) && NSWidth(capsule.frame) <= 220 && whole, [NSString stringWithFormat:@"%@: words %@ in %@; %@", capsule.words, NSStringFromRect(words), NSStringFromRect(capsule.bounds), capsule.toolTip]);
}

static void checkPlaces(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[]}];
  NSView *room = [NSView new];
  MVPlace *place = [MVPlace new];
  place.title = @"Help";
  place.symbol = @"questionmark.circle";
  place.view = room;
  [hub addPlace:place];
  MVCheck(@"hub: the keyboard starts on the list, with no caret blinking in Search", [hub.room.window.initialFirstResponder isKindOfClass:NSTableView.class], nil);
  MVCheck(@"sidebar: a place has its row", [hub.rowTitles containsObject:@"Help"], [hub.rowTitles componentsJoinedByString:@"|"]);
  [hub choosePlace:place];
  // its page comes in the pass after the room makes way for it, later on a busy Mac
  for (int tries = 0; tries < 40 && room.superview != hub.room; tries++) MVPump(0.05);
  MVCheck(@"sidebar: a place takes the room", room.superview == hub.room, nil);
  [hub leavePlaceFor:@{}];
  NSWindow *window = hub.room.window;
  NSSplitViewItem *inspector = ((MVRoomView *)hub.room).slot.item;
  [window setContentSize:NSMakeSize(1000, 700)];
  MVPump(0.2);
  MVCheck(@"hub: under 1,100 wide the Inspector gives way, and the sidebar stays", inspector.collapsed && !hub.sidebarClosed, nil);
  BOOL switchWide = [[window.toolbar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarToggleSidebarItemIdentifier];
  MVCheck(@"hub: wide enough for its sidebar, the bar has no switch for it", !switchWide, nil);
  // narrow, a place has the system's own way back to the sidebar on the bar, and a sidebar brought back stays
  [window setContentSize:NSMakeSize(520, 700)];
  BOOL offered = [[window.toolbar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarToggleSidebarItemIdentifier];
  MVPump(0.2);
  BOOL gone = hub.sidebarClosed;
  [window.firstResponder tryToPerform:@selector(toggleSidebar:) with:nil];
  MVPump(0.4);
  [window setContentSize:NSMakeSize(560, 700)];
  MVPump(0.2);
  MVCheck(@"hub: narrow, the sidebar gives way, the bar has its switch at once, and one brought back stays as the window moves", gone && offered && !hub.sidebarClosed, [NSString stringWithFormat:@"gave way %d, switch %d, back %d", gone, offered, !hub.sidebarClosed]);
  [window.firstResponder tryToPerform:@selector(toggleSidebar:) with:nil];
  MVPump(0.4);
  [window setContentSize:NSMakeSize(1240, 820)];
  BOOL stays = hub.sidebarClosed && [[window.toolbar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarToggleSidebarItemIdentifier];
  MVPump(0.3);
  BOOL left = !hub.sidebarClosed && ![[window.toolbar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarToggleSidebarItemIdentifier];
  MVCheck(@"hub: a pass after the window is wide again the sidebar is back, and its switch gone from the bar", stays && left, [NSString stringWithFormat:@"stays %d, then left %d", stays, left]);
  [window setContentSize:NSMakeSize(800, 700)];
  MVPump(0.2);
  MVCheck(@"hub: under 860 wide the sidebar gives way too", hub.sidebarClosed, nil);
  [window setContentSize:NSMakeSize(1240, 820)];
  MVPump(0.2);
  MVCheck(@"hub: wide again, both come back", !inspector.collapsed && !hub.sidebarClosed, nil);
}

/// The line that connects a phone stands over a long list, and + goes there from its end: the list comes to it in a pass
/// after the page's. Its rows made in the pass that makes way for the page held that one half as long again, past a hitch.
static void checkPlaceUnderFold(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray<NSDictionary *> *devices = [NSMutableArray array];
  for (int i = 0; i < 30; i++) {
    NSString *serial = [NSString stringWithFormat:@"fold-%d", i];
    [devices addObject:@{@"id": serial, @"serial": serial, @"kind": @"simulator", @"state": @"stopped", @"name": serial}];
  }
  [hub.room.window setContentSize:NSMakeSize(1240, 700)];
  [hub show:@{@"devices": devices}];
  MVPump(0.4);
  MVList *list = [hub valueForKey:@"_list"];
  NSTableView *table = list.documentView;
  [list scrollToEnd];
  CGFloat was = NSMinY(table.visibleRect);
  [hub goTo:@"Connect a Phone"];
  CGFloat went = NSMinY(table.visibleRect);
  NSString *phone = MVWord(@"No phone yet");
  BOOL marked = [list.selected.title isEqual:phone];
  MVPumpUntil(3, ^BOOL {
    return !MVPassesDue();
  });
  BOOL seen = table.selectedRow >= 0 && NSContainsRect(table.visibleRect, [table rectOfRow:table.selectedRow]);
  MVCheck(@"hub: a place whose row is out of a long list's sight is marked at once, and the list comes to it a pass after its page", marked && went == was && NSMinY(table.visibleRect) < was && seen && [list.selected.title isEqual:phone], [NSString stringWithFormat:@"list at %.0f, %.0f as it is chosen, then %.0f, on %@", was, went, NSMinY(table.visibleRect), list.selected.title]);
  [hub.room.window orderOut:nil];
}

/// A phone off its cable that runs by Wi-Fi is one phone, and needs nothing of a person; gone every way, it does.
static void checkGoneAnotherWay(void) {
  MVHub *hub = MVOpenHub(NO);
  NSString *network = @"adb-R5C-Ab._adb-tls-connect._tcp";
  NSDictionary *cable = @{@"id": @"R5C", @"serial": @"R5C", @"kind": @"phone", @"state": @"running", @"name": @"Test Phone", @"link": @"USB"};
  NSDictionary *wifi = @{@"id": network, @"serial": network, @"kind": @"phone", @"state": @"running", @"name": @"Test Phone", @"detail": @"Wi-Fi", @"link": @"Wi-Fi", @"sameAs": @"R5C"};
  [hub show:@{@"devices": @[cable],
              @"showing": @"R5C"}];
  [hub show:@{@"devices": @[wifi]}];
  NSString *needs = MVWord(@"Needs You");
  MVCheck(@"sidebar: a phone off its cable that runs by Wi-Fi is not under Needs You", ![hub.rowTitles containsObject:needs] && [hub.rowTitles containsObject:MVWord(@"Phones")], [hub.rowTitles componentsJoinedByString:@"|"]);
  [hub show:@{@"devices": @[]}];
  NSString *left = MVHubRowTitled(hub, @"Test Phone").detail;
  MVCheck(@"sidebar: gone every way, it is, in a word true of a cable and of Wi-Fi", [hub.rowTitles containsObject:needs] && [left isEqual:MVWord(@"Disconnected")], [NSString stringWithFormat:@"%@: %@", [hub.rowTitles componentsJoinedByString:@"|"], left]);
  // and the other way: chosen by Wi-Fi, its cable back, the network row gives way to the cable's
  MVHub *back = MVOpenHub(NO);
  [back show:@{@"devices": @[wifi],
               @"showing": network}];
  [back show:@{@"devices": @[cable]}];
  MVCheck(@"sidebar: nor is one on its cable again after Wi-Fi", ![back.rowTitles containsObject:needs], [back.rowTitles componentsJoinedByString:@"|"]);
}

static NSInteger passedUnder(NSView *view) {
  NSInteger count = [view isKindOfClass:NSClassFromString(@"MVStepMark")] && [[view valueForKey:@"passed"] boolValue] ? 1 : 0;
  for (NSView *sub in view.subviews) count += passedUnder(sub);
  return count;
}

/// What a person who hears the window is told of a view and what it holds, in order: a mark by its value, a label by its
/// words.
static void heardUnder(NSView *view, NSMutableArray *heard) {
  if (view.isAccessibilityElement && [view.accessibilityValue isKindOfClass:NSString.class]) [heard addObject:view.accessibilityValue];
  else if ([view isKindOfClass:NSTextField.class]) [heard addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) heardUnder(sub, heard);
}

static void checkStateMoves(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 60) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  MVCapsule *capsule = [[MVCapsule alloc] initWithFrame:NSMakeRect(0, 0, 200, 28)];
  [window.contentView addSubview:capsule];
  MVStatusLine *line = [MVStatusLine new];
  line.live = YES;
  line.state = @"Live";
  line.rate = 60;
  [capsule show:line];
  // a window never ordered in has no layers until it is drawn, and an animation given to none is never there
  [window display];
  NSTextField *words = [capsule valueForKey:@"_words"];
  line.rate = 61;
  [capsule show:line];
  MVCheck(@"motion: a reading changes at once: a number is no state", words.layer && [capsule.words containsString:@"61"] && ![words.layer animationForKey:kCATransition], capsule.words);
  line.failing = @"Lost it";
  [capsule show:line];
  MVCheck(@"motion: a state crosses over", [words.layer animationForKey:kCATransition] != nil, nil);
  MVStepper *stepper = MVNewStepper();
  [stepper showItems:@[@{@"title": @"One", @"state": @"done"}, @{@"title": @"Two", @"state": @"now"}]];
  MVCheck(@"motion: what a window opens on is old news, and no step passes", passedUnder(stepper) == 0, nil);
  [stepper showItems:@[@{@"title": @"One", @"state": @"done"}, @{@"title": @"Two", @"state": @"done"}]];
  MVCheck(@"motion: a step seen undone is seen to pass, and that one only", passedUnder(stepper) == 1, nil);
  // what a mark draws is heard too, and its step's title is heard as it is
  MVTestTurkish(YES);
  [stepper showItems:@[@{@"title": @"One", @"state": @"done"}, @{@"title": @"Two", @"state": @"now"}, @{@"title": @"Three", @"state": @"later"}]];
  NSMutableArray *heard = [NSMutableArray array];
  for (NSView *row in stepper.arrangedSubviews) heardUnder(row, heard);
  MVTestTurkish(NO);
  MVCheck(@"steps: each says whether it is done, now or to come, to a person who hears the window", [heard isEqual:@[@"Bitti", @"One", @"Şimdiki adım", @"Two", @"Henüz değil", @"Three"]], [heard componentsJoinedByString:@"|"]);
}

static void checkMotion(void) {
  CALayer *layer = [CALayer layer];
  MVHoldStill(YES);
  MVFade(layer, 0, 1, 0.2);
  MVCheck(@"motion: with less asked for, a fade is a cut", ![layer animationForKey:@"fade"] && layer.opacity == 1, nil);
  MVHoldStill(NO);
  MVFade(layer, 1, 0, 0.2);
  MVCheck(@"motion: otherwise it fades, and ends where it was told", [layer animationForKey:@"fade"] && layer.opacity == 0, nil);
}

/// After a viewer came back, an iPhone's bar said iPhone 13 Pro Max twice, its model under its name.
static void checkOneName(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"00001234-0123456789ABCDEF",
                      @"look": @{@"name": @"iPhone 13 Pro Max", @"frame": @{@"model": @"iPhone 13 Pro Max", @"platform": @"ios"}, @"controls": @[@"home"]}}];
  NSTextField *about = [[window valueForKey:@"_bar"] valueForKey:@"_about"];
  MVCheck(@"bar: a model that is the device's name is said once", about.hidden, about.stringValue);
}

/// A stream that stopped ten times as it started: the stopped card says so in the window's language, with what to do.
static void checkStoppedWords(void) {
  MVTestTurkish(YES);
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"stopped",
                      @"look": @{@"controls": @[@"home"]}}];
  [window setStatus:@{@"op": @"status",
                      @"state": @"stopped",
                      @"title": @"No picture after 10 tries",
                      @"fix": @"The picture stopped. Unlock the phone and keep it awake. If it goes on, plug it in again, then press Try Again."}];
  [window.nsWindow layoutIfNeeded];
  NSString *words = [[MVWindowParts(window.nsWindow) valueForKey:@"text"] componentsJoinedByString:@"|"];
  MVTestTurkish(NO);
  MVCheck(@"stopped: a stream that stopped ten times says so in Turkish, with what to do, and Try Again", [words containsString:@"10 denemede görüntü gelmedi"] && [words containsString:@"Görüntü durdu. Telefonun kilidini açın"] && [words containsString:@"Yeniden Dene"], words);
  // a text view's words, as the Logs pane's, are among those a window shows, by their head
  NSTextView *log = [[NSTextView alloc] initWithFrame:NSMakeRect(0, 0, 200, 60)];
  log.string = [@"first line\n" stringByPaddingToLength:600 withString:@"é" startingAtIndex:0];
  [window.nsWindow.contentView addSubview:log];
  NSDictionary *lines = [MVWindowParts(window.nsWindow) filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"kind == 'lines'"]].firstObject;
  MVCheck(@"words: a text view's lines are among a window's words, by their head", [lines[@"text"] hasPrefix:@"first line\n"] && [lines[@"text"] length] == 500, lines.description);
  [window.nsWindow orderOut:nil];
}

/// The bar measures each item's view as it is made: one of no size, as a title with no name yet, was a warning each run.
static void checkBarSizes(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"x",
                      @"look": @{@"controls": @[@"home", @"lock"]}}];
  MVToolbar *bar = [window valueForKey:@"_bar"];
  NSToolbar *toolbar = [bar toolbar];
  NSMutableArray<NSString *> *unsized = [NSMutableArray array];
  for (NSString *name in [bar toolbarDefaultItemIdentifiers:toolbar]) {
    NSToolbarItem *item = [bar toolbar:toolbar itemForItemIdentifier:name willBeInsertedIntoToolbar:NO];
    NSArray<NSToolbarItem *> *items = item ? @[item] : @[];
    if ([item isKindOfClass:NSToolbarItemGroup.class]) items = ((NSToolbarItemGroup *)item).subitems;
    for (NSToolbarItem *one in items) {
      NSSize size = one.view.fittingSize;
      if (one.view && (size.width <= 0 || size.height <= 0)) [unsized addObject:one.itemIdentifier];
    }
  }
  MVCheck(@"bar: each item's view has its size as it is made, the title with no name yet too", !unsized.count, [unsized componentsJoinedByString:@"|"]);
}

/// The bar measures its title before the device has told its name: a name that comes later has its room all the same, and
/// a long one has the room the bar leaves before the capsule, and no more.
static void checkBarTitle(NSString *check, NSDictionary *device, NSSize size) {
  MVHub *hub = MVOpenHub(YES);
  [hub show:@{@"devices": @[device],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *window = [[MVWindow alloc] initInRoom:hub.room];
  window.behind = YES;
  [window configure:@{@"title": @"emulator-5554",
                      @"stage": @"emulator-5554",
                      @"look": @{@"frame": @{@"platform": @"android"}, @"controls": @[@"back", @"home", @"appSwitch", @"lock"]}}];
  [window setPicture:CGSizeMake(1080, 2400)];
  [window useToolbar];
  [hub.room.window setContentSize:size];
  [hub.room.window layoutIfNeeded];
  MVPump(0.3);
  MVTapEmits(nil);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSTextField *about = nil;
  for (NSString *key in @[@"_name", @"_about"]) {
    NSTextField *words = [[window valueForKey:@"_bar"] valueForKey:key];
    about = words;
    CGFloat needs = [words.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width;
    if (!words.window || NSWidth(words.frame) + 1 < needs) [cut addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f)", words.stringValue, NSWidth(words.frame), needs]];
  }
  NSView *capsule = [window.bar buttonNamed:@"status"];
  double titleEnd = NSMaxX([about convertRect:about.bounds toView:nil]), capsuleStart = NSMinX([capsule convertRect:capsule.bounds toView:nil]);
  MVCheck(check, !cut.count && titleEnd <= capsuleStart, [NSString stringWithFormat:@"%@; the title ends at %.0f, the capsule starts at %.0f", [cut componentsJoinedByString:@"|"], titleEnd, capsuleStart]);
  [window leave];
  [hub.room.window orderOut:nil];
}

/// A device shut down has no capsule over it, and its long name has the room to the bar's end all the same.
static void checkBareTitle(void) {
  MVHub *hub = MVOpenHub(YES);
  NSString *name = @"Pixel 9 Pro XL of the example lane, made for a long title";
  [hub show:@{@"devices": @[@{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"name": name, @"kind": @"emulator", @"state": @"stopped", @"platform": @"android", @"model": @"Pixel 9 Pro XL", @"detail": name}],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVTapEmits(^(__unused NSDictionary *message){});
  [hub poke:@{@"id": @"emulator-5554"}];
  [hub.room.window setContentSize:NSMakeSize(1600, 1000)];
  [hub.room.window layoutIfNeeded];
  MVPump(0.3);
  MVTapEmits(nil);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSString *key in @[@"_name", @"_about"]) {
    NSTextField *words = [[hub valueForKey:@"_bare"] valueForKey:key];
    CGFloat needs = [words.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width;
    if (!words.hidden && (!words.window || NSWidth(words.frame) + 1 < needs)) [cut addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f)", words.stringValue, NSWidth(words.frame), needs]];
  }
  MVCheck(@"bar: a device shut down, with no capsule, has the room for its long name", !cut.count, [cut componentsJoinedByString:@"|"]);
  [hub.room.window orderOut:nil];
}

/// A choice's sections: SelfTestSegments.m's.
void MVCheckSegments(void);

void MVCheckShell(void) {
  checkStoppedWords();
  checkOneName();
  checkBarSizes();
  checkBarTitle(@"bar: a name that comes after the bar was made is whole where the bar has the room", @{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"name": @"appdyno-example-1", @"kind": @"emulator", @"state": @"running", @"platform": @"android", @"model": @"Pixel 7", @"detail": @"Pixel 7"}, NSMakeSize(1240, 820));
  checkBareTitle();
  checkBarTitle(@"bar: a long name and system have the room the bar leaves before the capsule", @{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"name": @"Pixel 9 Pro XL of the example lane, made for a long title", @"kind": @"emulator", @"state": @"running", @"platform": @"android", @"model": @"Pixel 9 Pro XL", @"detail": @"Pixel 9 Pro XL"}, NSMakeSize(1600, 1000));
  checkMotion();
  checkStateMoves();
  checkLine();
  MVCheckActivity();
  checkTabs();
  MVCheckSegments();
  checkPlaces();
  checkPlaceUnderFold();
  checkGoneAnotherWay();
}
