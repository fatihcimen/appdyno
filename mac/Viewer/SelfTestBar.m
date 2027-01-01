// The bar a person customizes and the menu bar that reaches what is on it, in windows kept behind: the set a person
// leaves is kept for its window's kind and comes back on the next bar of it, what the app puts there itself is never
// kept, a bar hidden is hidden on every bar of its kind, and each menu item says whether it may act in each state of its
// device. What is kept is kept in a domain of the test's own, gone after it.
#import "HubParts.h"
#import "Present.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Style.h"
#import "WindowParts.h"
#import "Words.h"

static NSArray<NSString *> *itemsOf(MVToolbar *bar) {
  return [bar.toolbar.items valueForKey:@"itemIdentifier"];
}

/// A bar of `kind`, as a device with a Home button has it, on a window kept off every screen: it reads and keeps in `store`.
static MVToolbar *barIn(NSString *kind, BOOL paired, NSUserDefaults *store) {
  NSMutableDictionary *groups = [@{@"device": @[@"home"],
                                   @"capture": @[@"screenshot", @"record", @"recordFlow"],
                                   @"view": @[@"hud", @"more"]} mutableCopy];
  if (paired) groups[@"pair"] = @[@"both"];
  MVToolbar *bar = [[MVToolbar alloc] initWithGroups:groups kind:kind target:NSApp action:@selector(control:)];
  bar.singles = @[@"rotateLeft", @"power"];
  bar.store = store;
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 900, 500) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskFullSizeContentView backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVPresent(window, MVShowBehind);
  window.toolbar = bar.toolbar;
  // its items as the window lays its bar out
  MVPump(0.05);
  return bar;
}

/// As the palette a person changed the bar in goes.
static void paletteEnds(MVToolbar *bar) {
  [bar setValue:@YES forKey:@"changed"];
  NSWindow *window;
  for (NSWindow *one in NSApp.windows)
    if (one.toolbar == bar.toolbar) window = one;
  [NSNotificationCenter.defaultCenter postNotificationName:NSWindowDidEndSheetNotification object:window];
}

static void closeBar(MVToolbar *bar) {
  for (NSWindow *one in NSApp.windows)
    if (one.toolbar == bar.toolbar) [one close];
}

/// A set a person left comes back on the next bar of its kind, with the pair's group where windows are paired, and none
/// on a bar of the other kind; what the app inserts by itself writes nothing.
static void checkKeptSet(NSUserDefaults *store) {
  MVToolbar *first = barIn(@"window", NO, store), *hub = barIn(@"hub", NO, store);
  NSMutableDictionary<NSString *, NSNumber *> *priorities = [NSMutableDictionary dictionary];
  for (NSToolbarItem *item in hub.toolbar.items) priorities[item.itemIdentifier] = @(item.visibilityPriority);
  NSNumber *capture = priorities[@"group.capture"];
  BOOL fits = capture && priorities[@"group.device"] && priorities[@"group.view"] && capture.integerValue < priorities[@"group.device"].integerValue && capture.integerValue < priorities[@"group.view"].integerValue;
  MVCheck(@"toolbar: the hub keeps device controls and More in reach when Capture goes to overflow", fits, priorities.description);
  NSToolbar *bar = first.toolbar;
  BOOL made = [itemsOf(first) isEqual:[first defaults]];
  [bar removeItemAtIndex:(NSInteger)[itemsOf(first) indexOfObject:@"group.capture"]];
  [bar insertItemWithItemIdentifier:@"rotateLeft" atIndex:(NSInteger)[itemsOf(first) indexOfObject:@"group.view"]];
  [hub.toolbar insertItemWithItemIdentifier:NSToolbarToggleSidebarItemIdentifier atIndex:0];
  BOOL untouched = ![store objectForKey:@"toolbar.window"] && ![store objectForKey:@"toolbar.hub"];
  MVCheck(@"toolbar: a bar stands as made, and what the app puts on it itself, as the hub's sidebar switch, is kept as nothing", made && untouched, [itemsOf(first) componentsJoinedByString:@" "]);
  paletteEnds(first);
  NSArray *kept = [store arrayForKey:@"toolbar.window"];
  MVToolbar *next = barIn(@"window", YES, store);
  NSArray<NSString *> *now = itemsOf(next);
  BOOL pairFirst = [now indexOfObject:@"group.pair"] + 1 == [now indexOfObject:@"group.device"];
  BOOL back = [now containsObject:@"rotateLeft"] && ![now containsObject:@"group.capture"] && [next buttonNamed:@"rotateLeft"] && next.current;
  MVCheck(@"toolbar: the set a person leaves comes back on the next bar of its window's kind, the pair's group before the device's", kept && back && pairFirst && [itemsOf(barIn(@"hub", NO, store)) isEqual:[hub defaults]], [now componentsJoinedByString:@" "]);
  // the hub's switch on its bar as the palette goes is the app's, and a set as made is kept as none
  paletteEnds(hub);
  MVCheck(@"toolbar: the hub's sidebar switch is not kept with a person's set, and a set as made is kept as none", ![store objectForKey:@"toolbar.hub"] && [itemsOf(hub).firstObject isEqual:NSToolbarToggleSidebarItemIdentifier], [[store objectForKey:@"toolbar.hub"] description]);
  [bar removeItemAtIndex:(NSInteger)[itemsOf(first) indexOfObject:@"rotateLeft"]];
  MVCheck(@"toolbar: a control taken off the bar is no button of it", ![first buttonNamed:@"rotateLeft"] && [first buttonNamed:@"home"], @"");
  for (MVToolbar *one in @[first, hub, next]) closeBar(one);
}

/// Hidden by a person, every bar of its kind hides with it and the next one comes hidden, though AppKit shows a bar as it
/// puts it on a window; the other kind's stays. View's item and the system's switch hide and show it alike.
static void checkHidden(NSUserDefaults *store) {
  MVToolbar *one = barIn(@"window", NO, store), *two = barIn(@"window", NO, store), *hub = barIn(@"hub", NO, store);
  NSString *check = @"toolbar: hidden or shown by a person, every bar of its window's kind follows, the next one too, and the other kind's does not";
  NSWindow *window;
  for (NSWindow *each in NSApp.windows)
    if (each.toolbar == one.toolbar) window = each;
  if (!window) {
    MVCheck(check, NO, @"no window holds the bar");
    for (MVToolbar *bar in @[one, two, hub]) closeBar(bar);
    return;
  }
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(toggleBar:) keyEquivalent:@""];
  MVToggleBar(window);
  MVToolbar *three = barIn(@"window", NO, store);
  BOOL says = MVValidateBarItem(item, window) && [item.title isEqual:MVWord(@"Show Toolbar")];
  BOOL hidden = !one.toolbar.visible && !two.toolbar.visible && !three.toolbar.visible && hub.toolbar.visible && [store boolForKey:@"toolbar.window.hidden"];
  NSString *said = [NSString stringWithFormat:@"hidden: this %d, others %d %d, hub shown %d, kept %d, says %d", !one.toolbar.visible, !two.toolbar.visible, !three.toolbar.visible, hub.toolbar.visible, [store boolForKey:@"toolbar.window.hidden"], says];
  [window toggleToolbarShown:nil];
  BOOL shown = one.toolbar.visible && two.toolbar.visible && three.toolbar.visible && ![store boolForKey:@"toolbar.window.hidden"] && MVValidateBarItem(item, window) && [item.title isEqual:MVWord(@"Hide Toolbar")];
  MVCheck(check, says && hidden && shown, [said stringByAppendingFormat:@"; shown %d", shown]);
  for (MVToolbar *bar in @[one, two, three, hub]) closeBar(bar);
}

/// A bar's name is its own while the app runs: bars of one name share what they show and whether they show, and the
/// address of a bar gone comes again.
static void checkNames(void) {
  NSString *gone;
  @autoreleasepool {
    gone = [[MVToolbar alloc] initWithGroups:@{} kind:@"window" target:NSApp action:@selector(control:)].toolbar.identifier;
  }
  NSString *next = [[MVToolbar alloc] initWithGroups:@{} kind:@"window" target:NSApp action:@selector(control:)].toolbar.identifier;
  MVCheck(@"toolbar: a bar's name is never one a bar had before, though a bar gone leaves its address free", gone && next && ![gone isEqual:next], [NSString stringWithFormat:@"%@ %@", gone, next]);
}

/// Every control a person may put on the bar is in the palette once: in a group, or alone.
static void checkPalette(void) {
  NSArray *controls = @[@"back", @"home", @"appSwitch", @"lock", @"volumeUp", @"volumeDown", @"rotateLeft", @"rotateRight", @"siri"];
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  // beside another window, where Touches Go to Both has its group
  [window configure:@{@"title": @"palette",
                      @"look": @{@"controls": controls, @"pair": @YES}}];
  MVToolbar *bar = window.bar;
  NSMutableArray<NSString *> *offered = [NSMutableArray arrayWithObject:@"inspector"];
  for (NSArray *group in bar.groups.allValues) [offered addObjectsFromArray:group];
  [offered addObjectsFromArray:bar.singles];
  NSMutableArray<NSString *> *missing = [NSMutableArray array];
  for (NSString *name in MVControlNames())
    if (![offered containsObject:name] && ![name isEqual:@"beside"] && (!MVDeviceControl(name) || [controls containsObject:name])) [missing addObject:name];
  NSCountedSet *counted = [[NSCountedSet alloc] initWithArray:offered];
  NSMutableArray<NSString *> *twice = [NSMutableArray array];
  for (NSString *name in counted)
    if ([counted countForObject:name] > 1) [twice addObject:name];
  NSArray *allowed = [bar toolbarAllowedItemIdentifiers:bar.toolbar];
  BOOL labelled = YES;
  for (NSString *name in allowed) {
    NSToolbarItem *item = [bar toolbar:bar.toolbar itemForItemIdentifier:name willBeInsertedIntoToolbar:NO];
    if (item && !(item.paletteLabel.length || item.label.length)) labelled = NO;
  }
  MVCheck(@"toolbar: the palette offers each control of the table once, a device's own where it has it, each with its words", !missing.count && !twice.count && labelled && !bar.store && ![offered containsObject:@"beside"], [[missing arrayByAddingObjectsFromArray:twice] componentsJoinedByString:@", "]);
  [window leave];
}

static void walk(NSMenu *menu, void (^each)(NSMenuItem *item)) {
  for (NSMenuItem *item in menu.itemArray) {
    if (item.submenu) walk(item.submenu, each);
    else if (!item.isSeparatorItem) each(item);
  }
}

/// Each item of a device's window's menu bar as it validates for `attach`: the names of those that may act.
static NSSet<NSString *> *mayAct(NSDictionary *attach, void (^state)(MVWindow *window)) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:attach];
  window.line.live = YES;
  if (state) state(window);
  NSMutableSet<NSString *> *enabled = [NSMutableSet set];
  walk(MVMainMenu(attach[@"look"][@"controls"]), ^(NSMenuItem *item) {
    BOOL own = item.action == @selector(control:) || item.action == @selector(toggleBar:);
    BOOL ok = own ? [(id<NSUserInterfaceValidations>)window validateUserInterfaceItem:item] : [window.nsWindow validateMenuItem:item];
    if (ok) [enabled addObject:item.representedObject ?: NSStringFromSelector(item.action)];
  });
  [window leave];
  return enabled;
}

/// Shut Down where a simulator or an emulator runs; the pair's touches beside another window; Measure Again where a
/// measure offers it; the bar's own in View as the system names them, Hide Toolbar on the system's ⌥⌘T.
static void checkMenus(void) {
  NSDictionary *look = @{@"controls": @[@"home", @"lock"]};
  NSSet *phone = mayAct(@{@"title": @"R5C",
                          @"source": @{@"kind": @"adb"},
                          @"look": look},
                        nil);
  NSSet *simulator = mayAct(@{@"title": @"SIM",
                              @"source": @{@"kind": @"surface"},
                              @"look": look},
                            nil);
  NSSet *stopped = mayAct(@{@"title": @"emulator-5554",
                            @"source": @{@"kind": @"adb"},
                            @"look": look},
                          ^(MVWindow *window) { window.line.live = NO; });
  NSDictionary *paired = @{@"title": @"SIM",
                           @"source": @{@"kind": @"surface"},
                           @"look": @{@"controls": @[@"home"], @"pair": @YES}};
  NSSet *alone = mayAct(paired, nil), *beside = mayAct(paired, ^(MVWindow *window) {
    [window setPair:@{@"both": @NO,
                      @"with": @"Pixel"}];
  });
  BOOL power = ![phone containsObject:@"power"] && [simulator containsObject:@"power"] && ![stopped containsObject:@"power"];
  BOOL both = ![alone containsObject:@"both"] && [beside containsObject:@"both"] && ![simulator containsObject:@"both"];
  BOOL rest = ![simulator containsObject:@"measureAgain"] && [simulator containsObject:@"install"] && [simulator containsObject:@"more"] && [simulator containsObject:@"runToolbarCustomizationPalette:"] && [simulator containsObject:@"toggleBar:"];
  MVCheck(@"menus: each item says whether it may act in each state: Shut Down, Touches Go to Both, Measure Again, Install App…", power && both && rest, [[simulator.allObjects sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@" "]);
  // the hub's: Start for none chosen dimmed, Show Beside This One with no other running, and no bar to customize
  MVHub *hub = MVOpenHub(NO);
  NSMenu *bar = MVHubMenu(hub);
  NSMenu *device = [bar itemWithTitle:MVWord(@"Device")].submenu;
  [hub menuNeedsUpdate:device];
  NSWindow *window = [hub valueForKey:@"_window"];
  __block BOOL keyless = YES, start = NO, customize = YES, none = NO;
  walk(bar, ^(NSMenuItem *item) {
    if (item.action == @selector(runToolbarCustomizationPalette:)) keyless &= !item.keyEquivalent.length;
    if (item.action == @selector(toggleBar:)) keyless &= [item.keyEquivalent isEqual:@"t"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagOption);
    if (item.action == @selector(runToolbarCustomizationPalette:)) customize = [window validateMenuItem:item];
    if ([item.representedObject isEqual:@"power"]) start = [hub validateMenuItem:item];
    if ([item.title isEqual:MVWord(@"No Other Device Runs")]) none = YES;
  });
  MVCheck(@"menus: the hub's Device menu has Start and Show Beside This One, dimmed with none chosen, and its bare bar is not customized", keyless && !start && !customize && none, [NSString stringWithFormat:@"keyless %d start %d customize %d none beside %d", keyless, start, customize, none]);
  // a simulator chosen while another runs: Shut Down, and the other to show beside it
  // what the choice tells the parent is held here, not sent
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  NSDictionary *chosen = @{@"id": @"SIM-A", @"serial": @"SIM-A", @"kind": @"simulator", @"state": @"running", @"name": @"iPhone 17"};
  [hub show:@{@"devices": @[chosen, @{@"id": @"SIM-B", @"serial": @"SIM-B", @"kind": @"simulator", @"state": @"running", @"name": @"iPad Air"}]}];
  [hub showDevice:chosen];
  [hub menuNeedsUpdate:device];
  NSMenuItem *shut = [device itemAtIndex:0];
  NSArray *others = [[device itemAtIndex:1].submenu.itemArray valueForKey:@"title"];
  MVTapEmits(nil);
  MVCheck(@"menus: with a simulator chosen, the hub's Device menu shuts it down and shows each other running device beside it", [hub validateMenuItem:shut] && [shut.title isEqual:MVWord(@"Shut Down")] && [others isEqual:@[@"iPad Air"]], [others componentsJoinedByString:@", "]);
}

/// The symbol a button of the bar shows, as its ink holds it.
static BOOL shows(NSButton *button, NSString *symbol, NSColor *color) {
  NSImage *drawn;
  for (NSView *each in button.subviews)
    if ([each isKindOfClass:MVInk.class]) drawn = [each valueForKey:@"_image"];
  return [drawn.TIFFRepresentation isEqual:MVSymbol(symbol, color, 14, NSFontWeightRegular).TIFFRepresentation];
}

/// While the screen or a flow is recorded its button is one red symbol that says Stop, to the pointer and to VoiceOver,
/// and the capsule says which of the two: Record Flow was two hands over each other, and said it starts one.
static void checkRecordingOnBar(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"recording",
                      @"look": @{@"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  [window setStatus:@{@"state": @"live"}];
  MVPump(0.1);
  NSButton *flow = [window.bar buttonNamed:@"recordFlow"], *screen = [window.bar buttonNamed:@"record"];
  NSImage *none = flow.image;
  [window showFlow:@{@"on": @YES}];
  BOOL red = shows(flow, @"hand.tap.fill", MVRed()) && flow.image == none, named = [flow.toolTip isEqual:MVWord(@"Stop Recording Flow")] && [flow.accessibilityLabel isEqual:MVWord(@"Stop Recording Flow")];
  NSString *said = window.bar.capsule.words;
  MVCheck(@"toolbar: while a flow is recorded its button is one red hand that says Stop Recording Flow, and the capsule says so", red && named && [said isEqual:@"Recording flow"] && window.line.tone == MVToneBad, [NSString stringWithFormat:@"%d %@ %@ | %@", red, flow.toolTip, flow.accessibilityLabel, said]);
  [window showFlow:@{@"on": @NO}];
  BOOL back = shows(flow, @"hand.tap", MVInkColor()) && flow.image == none && [flow.toolTip isEqual:MVControlTitle(@"recordFlow")] && [flow.accessibilityLabel isEqual:MVControlTitle(@"recordFlow")];
  [window setRecording:YES];
  NSString *stops = screen.toolTip, *of = window.bar.capsule.words;
  [window setRecording:NO];
  MVCheck(@"toolbar: and after it the button records again; a recording of the screen says Stop too, and that it is of the screen", back && [stops isEqual:MVWord(@"Stop Recording")] && [of isEqual:@"Recording screen"] && [screen.toolTip isEqual:MVControlTitle(@"record")] && [window.bar.capsule.words isEqual:@"Live"], [NSString stringWithFormat:@"%d %@ | %@", back, stops, of]);
  [window.nsWindow orderOut:nil];
}

/// Whether a view of the bar stands in the window's bar, none of it in the overflow.
static BOOL onBar(NSView *view, NSWindow *window) {
  return view.window == window && !view.isHiddenOrHasHiddenAncestor && NSMaxX([view convertRect:view.bounds toView:nil]) <= NSWidth(window.frame);
}

/// In a window as narrow as they go, what stops a recording and what says one runs, or that an agent drives, stay on the
/// bar: at 520 points the buttons that record left it together, and at 380 the capsule did, a ring of colour left alone.
/// Beside an open Inspector the device's name stays, whole or 96 points of it, and the state with it.
static void checkNarrowBar(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"narrow",
                        @"look": @{@"name": @"iPhone 17 Pro Max", @"frame": @{@"model": @"iPhone 17 Pro Max", @"platform": @"ios"}, @"controls": @[@"home", @"lock"]}}];
    [window setPicture:CGSizeMake(1320, 2868)];
    [window setStatus:@{@"state": @"live"}];
    NSMutableArray<NSString *> *away = [NSMutableArray array];
    NSTextField *title = [window.bar valueForKey:@"_name"];
    void (^look)(double, NSString *, NSArray<NSString *> *) = ^(double wide, NSString *as, NSArray<NSString *> *names) {
      [window.nsWindow setContentSize:NSMakeSize(wide, 520)];
      MVPump(0.2);
      for (NSString *name in names) {
        NSView *part = [name isEqual:@"title"] ? title : [window.bar buttonNamed:name];
        BOOL stands = onBar(part, window.nsWindow) && (part != title || NSWidth(part.frame) >= MIN(96, part.intrinsicContentSize.width));
        if (!stands) [away addObject:[NSString stringWithFormat:@"%@, %@ at %.0f", name, as, wide]];
      }
      // a plain live state may stand by its symbol, for the name's sake; what goes on is said in words, and who is on the
      // device by the strip at its foot
      if ([as hasPrefix:@"live"] || [as hasSuffix:@"Inspector"]) return;
      if (((NSView *)[window.bar.capsule valueForKey:@"_words"]).hidden) [away addObject:[NSString stringWithFormat:@"no words, %@ at %.0f", as, wide]];
    };
    NSArray<NSString *> *state = @[@"status"], *both = @[@"title", @"status"];
    look(520, @"live", both);
    look(380, @"live", both);
    [window setRecording:YES];
    look(520, @"recording the screen", @[@"status", @"record"]);
    look(380, @"recording the screen", state);
    [window setRecording:NO];
    [window showAgent:@{@"driving": @YES,
                        @"client": @"Acme Test Agent"}];
    look(380, @"live, with an agent driving", state);
    [window openInspector:YES];
    look(380 + MVInspectorOpens, @"live, with an agent driving, beside the Inspector", both);
    [window showAgent:@{@"driving": @NO}];
    look(381 + MVInspectorOpens, @"live beside the Inspector", both);
    [window setRecording:YES];
    look(382 + MVInspectorOpens, @"recording beside the Inspector", both);
    MVCheck([NSString stringWithFormat:@"toolbar: in a narrow window what stops a recording, what says what goes on and, beside the Inspector, the device's name stay on the bar, in %@", turkish.boolValue ? @"Turkish" : @"English"], window.inspecting && !away.count, [away componentsJoinedByString:@"; "]);
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
}

/// A package held over the device rings it in the accent's colour, and the ring goes with the drag.
static void checkDropRing(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"drop",
                      @"look": @{@"controls": @[@"home"]}}];
  CAShapeLayer *ring = [[window valueForKey:@"_frame"] valueForKey:@"_ring"];
  [window dropOver:MVDropInstalls];
  BOOL ringed = !ring.hidden && CGColorEqualToColor(ring.strokeColor, MVOnBlack(MVAccent()).CGColor);
  [window dropOver:nil];
  MVCheck(@"drop: a package held over the device rings it, and the ring goes with the drag", ringed && !ring.opacity, @"");
  [window leave];
}

void MVCheckBar(void) {
  NSUserDefaults *store = [[NSUserDefaults alloc] initWithSuiteName:MVTestDomain(@"bar")];
  [store removePersistentDomainForName:MVTestDomain(@"bar")];
  checkNames();
  checkKeptSet(store);
  checkHidden(store);
  [store removePersistentDomainForName:MVTestDomain(@"bar")];
  checkPalette();
  checkMenus();
  checkDropRing();
  checkRecordingOnBar();
  checkNarrowBar();
  MVCheckHubBar();
}
