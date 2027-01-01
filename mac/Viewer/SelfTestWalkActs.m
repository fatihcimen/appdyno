// What the walk of the sweep leaves to a check of its own, as it changes what stands: the keys and rows a screen reader
// presses, where the keyboard goes as what had it goes away, and what a change that comes by itself is said as, once.
#import "AgentStrip.h"
#import "AppsPane.h"
#import "HubParts.h"
#import "Inspector.h"
#import "NetworkPaneDoes.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestNetworkRules.h"
#import "SelfTestParts.h"
#import "SelfTestWalk.h"
#import "Toast.h"
#import "Undo.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

static NSString *listed(NSArray<NSString *> *all) {
  return all.count ? [all componentsJoinedByString:@" | "] : @"nothing";
}

static MVWindow *windowOf(NSString *title) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": title,
                      @"model": @"Pixel 9 Pro",
                      @"look": @{@"controls": @[@"home", @"lock", @"volumeUp", @"volumeDown"]}}];
  [window setPicture:CGSizeMake(1280, 2856)];
  [window.nsWindow setContentSize:NSMakeSize(1100, 800)];
  [window setStatus:@{@"state": @"live"}];
  MVPump(0.1);
  return window;
}

static MVStage *stageOf(MVWindow *window) {
  MVStage *stage = [[MVStage alloc] initNamed:@"walk" room:nil windowless:NO];
  stage.behind = YES;
  [stage setValue:window forKey:@"_window"];
  return stage;
}

static void key(NSWindow *window, NSString *typed, unsigned short code, NSEventModifierFlags held) {
  [window.firstResponder keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0 windowNumber:window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:code]];
}

// MARK: what is said

/// An agent comes, takes its turns, is stopped by the person, asks for one, and goes on.
static void checkAgentSaid(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = windowOf(@"Pixel 9 Pro");
    MVStage *stage = stageOf(window);
    NSDictionary *here = @{@"driving": @YES,
                           @"tool": @"tap",
                           @"client": @"Acme Agent"};
    MVTapEmits(^(__unused NSDictionary *message){});
    NSArray<NSString *> *said = MVSpokenIn(^{
      [stage handle:@"agent" message:here];
      // between two of its turns it is away a moment, and is told again
      for (int turn = 0; turn < 3; turn++) {
        [stage handle:@"agent" message:@{@"driving": @NO}];
        [stage handle:@"agent" message:here];
        [stage handle:@"agent" message:here];
      }
      [stage handle:@"taken" message:@{@"on": @YES}];
      [stage handle:@"taken" message:@{@"on": @YES}];
      [stage handle:@"taken" message:@{@"on": @NO}];
    });
    NSArray<NSString *> *want = @[[NSString stringWithFormat:@"Acme Agent: %@", MVWord(@"Working on this device")], MVWord(@"You have the device"), MVWord(@"Handed back")];
    MVCheck([@"heard: an agent that comes is said by name, once whatever turns it takes, and so is a person's taking over and handing back" stringByAppendingString:turkish.boolValue ? @", in Turkish" : @""], [said isEqual:want], listed(said));
    MVTapEmits(nil);
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
}

/// What the agent asks of the person, and a device that goes away and comes back.
static void checkDeviceSaid(void) {
  MVWindow *window = windowOf(@"Pixel 9 Pro");
  MVStage *stage = stageOf(window);
  MVPump(1.2);
  NSArray<NSString *> *asked = MVSpokenIn(^{
    NSDictionary *asks = @{@"id": @"h1",
                           @"text": @"Sign in with the test account",
                           @"needsDone": @YES,
                           @"client": @"Acme Agent"};
    [stage handle:@"banner" message:asks];
    [stage handle:@"banner" message:asks];
  });
  MVCheck(@"heard: what an agent asks of the person is said once, with who asks", asked.count == 1 && [asked[0] containsString:@"Acme Agent"] && [asked[0] containsString:@"Sign in with the test account"], listed(asked));
  [window.agentStrip showAsked:nil];
  NSArray<NSString *> *gone = MVSpokenIn(^{
    [window setStatus:@{@"state": @"reconnecting", @"title": @"Reconnecting", @"fix": @"Try 2"}];
    MVPump(1.3);
    [window setStatus:@{@"state": @"live"}];
    MVPump(1.3);
  });
  MVCheck(@"heard: a device that goes and comes back is said to, each once", [gone isEqual:(@[@"Reconnecting. Try 2", @"Live"])], listed(gone));
  [window.nsWindow orderOut:nil];
}

/// A measure's verdict, whether the Mac keeps it or not, and a toast with what takes its deed back.
static void checkResultsSaid(void) {
  MVWindow *window = windowOf(@"Pixel 9 Pro");
  [window showPane:MVPanePerf];
  MVPerfPane *pane = window.inspector.perf;
  [pane showHistory:@{@"results": @[],
                      @"app": @"Shop"}];
  NSArray<NSString *> *journey = MVSpokenIn(^{
    [pane showMeasured:@{@"ok": @YES,
                         @"title": @"Flow",
                         @"value": @"2400 ms",
                         @"verdict": @"regression",
                         @"detail": @"Regression found, measured again, median of 5"}];
    [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                        @"title": @"Cold launch",
                                        @"value": @"1754 ms",
                                        @"at": @1577836800000}],
                        @"app": @"Shop"}];
  });
  MVCheck(@"heard: a measure says what it came to, once, and not what was measured before it", journey.count == 1 && [journey[0] containsString:@"2400 ms"] && [journey[0] containsString:@"Regression found"], listed(journey));
  NSDictionary *kept = @{@"ok": @YES,
                         @"title": @"Regression +40 ms",
                         @"verdict": @"regression",
                         @"detail": @"Cold launch 440 ms",
                         @"at": @(MVNowMs())};
  NSArray<NSString *> *launch = MVSpokenIn(^{
    [pane showMeasured:@{@"ok": @YES,
                         @"title": @"Cold launch",
                         @"value": @"440 ms",
                         @"kept": @YES}];
    [pane showHistory:@{@"results": @[kept],
                        @"app": @"Shop"}];
    [pane showHistory:@{@"results": @[kept],
                        @"app": @"Shop"}];
  });
  MVCheck(@"heard: one the Mac keeps is said once, with what it makes of it", launch.count == 1 && [launch[0] containsString:@"Regression +40 ms"] && [launch[0] containsString:@"440 ms"], listed(launch));
  NSArray<NSString *> *deed = MVSpokenIn(^{
    MVToastUndo(window.nsWindow, MVWord(@"Rule deleted"), @"Undo", @"Delete Rule", ^{});
  });
  MVCheck(@"heard: a deed is said once, with the key that takes it back", [deed isEqual:@[[NSString stringWithFormat:@"%@. %@", MVWord(@"Rule deleted"), MVWord(@"Undo it with ⌘Z.")]]], listed(deed));
  [window.nsWindow orderOut:nil];
}

/// A capture a person stops, and one that ends by itself.
static void checkCaptureSaid(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  MVPump(0.05);
  NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(3, @"GET", @"https://a.test/x", 503, 3)]) mutableCopy];
  [pane show:m];
  MVPump(0.1);
  m[@"capturing"] = @NO;
  m[@"was"] = @"probe";
  NSArray<NSString *> *stopped = MVSpokenIn(^{
    [pane stop];
    [pane show:@{@"op": @"answer",
                 @"name": @"network",
                 @"ok": @YES,
                 @"text": @"Capture stopped"}];
    [pane show:m];
    [pane show:m];
  });
  MVCheck(@"heard: a capture a person stops is said to have stopped, once", [stopped filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF CONTAINS[c] 'stopped'"]].count == 1, listed(stopped));
  [pane leaveHome];
}

// MARK: where the keyboard goes

/// Its button is reached by Tab within its time, which it then keeps; used, the keyboard goes back to where it was.
static void checkToastKeys(void) {
  MVWindow *window = windowOf(@"Pixel 9 Pro");
  NSWindow *nsWindow = window.nsWindow;
  __block int undone = 0;
  MVByKeys(^{
    [nsWindow makeFirstResponder:window.screenView];
    MVToastView *toast = MVToastUndo(nsWindow, MVWord(@"Rule deleted"), @"Undo", @"Delete Rule", ^{
      undone++;
    });
    NSView *at = nil;
    for (int step = 0; step < 200 && at != toast.action; step++) at = MVTabOn(nsWindow, NO);
    BOOL reached = at == toast.action;
    toast.ends = [NSDate dateWithTimeIntervalSinceNow:-1];
    MVPump(0.3);
    // the pointer that passes over it takes nothing of what the keyboard holds
    NSEvent *passes = [NSEvent mouseEventWithType:NSEventTypeMouseMoved location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:nsWindow.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0];
    [toast mouseEntered:passes];
    [toast mouseExited:passes];
    BOOL held = toast.held && !toast.gone;
    key(nsWindow, @" ", kVK_Space, 0);
    MVPump(0.3);
    MVCheck(@"keys: Tab reaches a toast's Undo, which stands while it has the keyboard, and Space takes the deed back", reached && held && undone == 1 && toast.gone, [NSString stringWithFormat:@"reached %d, held %d, undone %d, gone %d", reached, held, undone, toast.gone]);
    MVCheck(@"keys: and the keyboard goes back to where it was", nsWindow.firstResponder == window.screenView, [nsWindow.firstResponder description]);
    toast = MVToastUndo(nsWindow, MVWord(@"Rule deleted"), @"Undo", @"Delete Rule", ^{
      undone++;
    });
    at = nil;
    for (int step = 0; step < 200 && at != toast.action; step++) at = MVTabOn(nsWindow, NO);
    MVTabOn(nsWindow, NO);
    MVCheck(@"keys: Tab off it gives it a few seconds more, as the pointer does", !toast.held && !toast.gone && toast.ends.timeIntervalSinceNow >= 2.9, [NSString stringWithFormat:@"held %d, %.1f s", toast.held, toast.ends.timeIntervalSinceNow]);
    [toast leave];
    // a field's text is typed in an editor the window lends it, which is no place to go back to
    NSTextField *field = [NSTextField textFieldWithString:@"com.acme.shop"];
    field.frame = NSMakeRect(20, 20, 160, 22);
    [nsWindow.contentView addSubview:field];
    [nsWindow makeFirstResponder:field];
    toast = MVToastUndo(nsWindow, MVWord(@"Rule deleted"), @"Undo", @"Delete Rule", ^{
      undone++;
    });
    at = nil;
    for (int step = 0; step < 200 && at != toast.action; step++) at = MVTabOn(nsWindow, NO);
    key(nsWindow, @" ", kVK_Space, 0);
    MVPump(0.3);
    MVCheck(@"keys: and to the field a person typed in", at == toast.action && undone == 2 && MVKeyHolder(nsWindow) == field && [nsWindow.firstResponder isKindOfClass:NSText.class], [nsWindow.firstResponder description]);
    [field removeFromSuperview];
  });
  [nsWindow orderOut:nil];
}

/// A text that is only read hands the keyboard on in the window's order, whatever AppKit's own links say: by them Tab
/// went past the timeline in a narrow window.
static void checkReadText(void) {
  NSWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 400, 300) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  NSMutableArray<NSButton *> *buttons = [NSMutableArray array];
  for (NSNumber *y in @[@250, @60, @20]) {
    NSButton *button = [NSButton buttonWithTitle:y.stringValue target:nil action:nil];
    button.frame = NSMakeRect(20, y.doubleValue, 80, 24);
    [window.contentView addSubview:button];
    [buttons addObject:button];
  }
  NSView *card = nil;
  NSTextView *text = MVReadText(@"readText", @"Report", &card);
  text.string = @"Nothing to type here";
  card.frame = NSMakeRect(20, 120, 200, 100);
  [window.contentView addSubview:card];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  MVByKeys(^{
    for (NSNumber *back in @[@NO, @YES]) {
      [window makeFirstResponder:text];
      // the button that stands last, by the links next to the text both ways
      if (back.boolValue) buttons[2].nextKeyView = text;
      else text.nextKeyView = buttons[2];
      NSView *went = MVTabOn(window, back.boolValue), *next = buttons[back.boolValue ? 0 : 1];
      if (went != next) [wrong addObject:[NSString stringWithFormat:@"%@ goes to %@", back.boolValue ? @"⇧⇥" : @"⇥", [went isKindOfClass:NSButton.class] ? ((NSButton *)went).title : went.className]];
    }
  });
  MVCheck(@"keys: Tab leaves a text that is only read for the next stop of the window's own order, and ⇧Tab for the one before", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [window close];
}

/// Each place of the sidebar chosen by its key from a control of the page before: the keyboard stands on nothing that
/// went, and the next Tab is in sight.
static void checkPlaces(void) {
  MVHub *hub = MVOpenHub(YES);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": @[MVHubDevice(@"Pro, 17", @"simulator", @"stopped")],
              @"kinds": @[]}];
  MVPump(0.1);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  MVByKeys(^{
    for (NSString *place in @[@"AI Clients", @"Network", @"Tests", @"Help", @"AI Clients", @"Connect a Phone", @"Help"]) {
      NSView *page = hub.placeShown, *at = nil;
      for (int step = 0; page && step < 200 && ![at isDescendantOf:page]; step++) at = MVTabOn(window, NO);
      [hub goTo:place];
      MVPump(0.1);
      NSView *holder = MVKeyHolder(window);
      if (holder && (holder.window != window || holder.isHiddenOrHasHiddenAncestor)) [wrong addObject:[NSString stringWithFormat:@"%@: the keyboard stands on %@, which went", place, holder.className]];
      NSView *next = MVTabOn(window, NO);
      if (!next || NSIsEmptyRect(next.visibleRect)) [wrong addObject:[NSString stringWithFormat:@"%@: Tab goes to %@", place, next.className ?: @"nothing"]];
    }
  });
  MVCheck(@"keys: a page that changes under the keyboard leaves it on nothing that went, and Tab goes on in sight", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [window orderOut:nil];
}

/// Esc closes a sheet, and the keyboard is where it was as it opened.
static void checkSheet(void) {
  MVHub *hub = MVOpenHub(YES);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": @[MVHubDevice(@"Pro, 17", @"simulator", @"running")],
              @"kinds": @[]}];
  MVPump(0.1);
  NSView *list = ((MVList *)[hub valueForKey:@"_list"]).documentView;
  [window makeFirstResponder:list];
  [hub choose:@"Pro, 17"];
  [hub lighterShown:nil];
  MVPump(0.1);
  NSWindow *sheet = window.attachedSheet;
  __block BOOL took = NO;
  MVSheetPoseKey(sheet, ^{
    took = [sheet performKeyEquivalent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:sheet.windowNumber context:nil characters:@"\x1b" charactersIgnoringModifiers:@"\x1b" isARepeat:NO keyCode:kVK_Escape]];
  });
  for (int tries = 0; tries < 20 && window.attachedSheet; tries++) MVPump(0.05);
  MVCheck(@"keys: Esc closes a sheet, and the keyboard is where it was", sheet && took && !window.attachedSheet && window.firstResponder == list, [NSString stringWithFormat:@"sheet %d, took %d, left %d, keyboard on %@", sheet != nil, took, window.attachedSheet != nil, window.firstResponder.className]);
  [window orderOut:nil];
}

/// From a list Tab goes through the buttons of the row chosen, each, and on; ⇧Tab the same way back.
static void checkRowButtons(void) {
  MVWindow *window = windowOf(@"Pixel 9 Pro");
  [window showPane:MVPaneApps];
  [window.inspector showApps:@{@"apps": @[@{@"id": @"dev.acme.shop",
                                            @"name": @"Shop",
                                            @"own": @YES},
                                          @{@"id": @"dev.acme.notes",
                                            @"name": @"Notes",
                                            @"own": @YES}]}];
  MVPump(0.2);
  MVList *list = [window.inspector.apps valueForKey:@"_apps"];
  NSTableView *table = list.documentView;
  [list selectKey:@"dev.acme.shop"];
  MVPump(0.1);
  MVByKeys(^{
    [window.nsWindow makeFirstResponder:table];
    NSMutableArray<NSString *> *on = [NSMutableArray array], *back = [NSMutableArray array];
    for (NSView *at = MVTabOn(window.nsWindow, NO); at && [at isDescendantOf:table] && on.count < 9; at = MVTabOn(window.nsWindow, NO)) [on addObject:at.identifier ?: @"-"];
    BOOL past = ![MVKeyHolder(window.nsWindow) isDescendantOf:table];
    for (NSView *at = MVTabOn(window.nsWindow, YES); at && at != table && back.count < 9; at = MVTabOn(window.nsWindow, YES)) [back insertObject:at.identifier ?: @"-" atIndex:0];
    MVCheck(@"keys: from a list Tab goes through the buttons of the row chosen, each, then on, and ⇧Tab the same way back", past && [on isEqual:(@[@"appLaunch", @"appQuit", @"appRemove"])] && [back isEqual:on], [NSString stringWithFormat:@"on %@; back %@", listed(on), listed(back)]);
  });
  [window.nsWindow orderOut:nil];
}

static double lightOf(NSColor *color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  double (^of)(double) = ^(double part) {
    return part <= 0.04045 ? part / 12.92 : pow((part + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * of(plain.redComponent) + 0.7152 * of(plain.greenComponent) + 0.0722 * of(plain.blueComponent);
}

/// The edge of a field that has the keyboard, against its own ground and the page it stands on, in both looks.
static void checkFieldEdge(void) {
  NSMutableArray<NSString *> *faint = [NSMutableArray array];
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(-20000, -20000, 300, 120) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    window.releasedWhenClosed = NO;
    window.appearance = [NSAppearance appearanceNamed:look];
    NSTextField *field = [NSTextField textFieldWithString:@""];
    NSView *plate = MVFieldPlate(field, nil);
    plate.frame = NSMakeRect(20, 40, 200, 24);
    [window.contentView addSubview:plate];
    MVSheetPoseKey(window, ^{
      [window makeFirstResponder:field];
      // drawn by hand: a window on no screen draws nothing
      [plate.effectiveAppearance performAsCurrentDrawingAppearance:^{
        [plate updateLayer];
      }];
      NSColor *edge = [NSColor colorWithCGColor:plate.layer.borderColor];
      for (NSColor *ground in @[MVColorIn(plate, MVPageColor()), MVColorIn(plate, NSColor.windowBackgroundColor)]) {
        double one = lightOf(edge), two = lightOf(ground), ratio = (MAX(one, two) + 0.05) / (MIN(one, two) + 0.05);
        if (plate.layer.borderWidth < 2 || edge.alphaComponent < 1 || ratio < 3) [faint addObject:[NSString stringWithFormat:@"%@: %.1f pt, alpha %.2f, %.2f:1", look, plate.layer.borderWidth, edge.alphaComponent, ratio]];
      }
    });
    [window orderOut:nil];
  }
  MVCheck(@"keys: the field that has the keyboard has an edge of 2 points, 3:1 or more, in both looks", !faint.count, [faint componentsJoinedByString:@"; "]);
}

/// A rule taken out by ⌫ leaves the keyboard on the list, on the rule after it.
static void checkDeleted(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  MVPump(0.05);
  void (^list)(NSArray<NSString *> *) = ^(NSArray<NSString *> *ids) {
    NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(3, @"GET", @"https://a.test/x", 503, 3)]) mutableCopy];
    NSMutableArray *rules = [NSMutableArray array];
    for (NSString *one in ids) [rules addObject:@{@"id": one,
                                                  @"line": [@"GET a.test/" stringByAppendingString:one],
                                                  @"on": @YES}];
    m[@"rules"] = rules;
    [pane show:m];
    MVPump(0.05);
  };
  list(@[@"aa1111", @"bb2222", @"cc3333"]);
  [pane openRules];
  NSTableView *table = [pane.rules valueForKey:@"_table"];
  [pane.home makeFirstResponder:table];
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:1] byExtendingSelection:NO];
  key(pane.home, @"\x7f", kVK_Delete, 0);
  list(@[@"aa1111", @"cc3333"]);
  MVCheck(@"keys: a rule deleted by its key leaves the keyboard on the list, with a rule chosen", pane.home.firstResponder == table && table.selectedRow == 1, [NSString stringWithFormat:@"%@, row %ld", pane.home.firstResponder.class, (long)table.selectedRow]);
  [pane closeRules];
  [pane leaveHome];
}

// MARK: what is pressed

static MVHeard *_Nullable heardAs(NSWindow *window, NSString *nameOrIdentifier) {
  for (MVHeard *one in MVHear(window).all)
    if ([one.name isEqual:nameOrIdentifier] || [one.identifier isEqual:nameOrIdentifier]) return one;
  return nil;
}

/// The device's own side keys, drawn on its frame.
static void checkSideKeys(void) {
  MVWindow *window = windowOf(@"Pixel 9 Pro");
  NSMutableArray<NSString *> *pressed = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if (message[@"name"] && [message[@"state"] isEqual:@1]) [pressed addObject:message[@"name"]];
    else if (message[@"name"] && !message[@"state"]) [pressed addObject:message[@"name"]];
  });
  for (NSString *name in @[@"Lock", @"Volume Up", @"Volume Down"]) [heardAs(window.nsWindow, MVWord(name)) press];
  MVPump(0.1);
  MVTapEmits(nil);
  MVCheck(@"heard: the keys on a device's frame are pressed by a screen reader", [pressed isEqual:(@[@"lock", @"volumeUp", @"volumeDown"])], listed(pressed));
  [window.nsWindow orderOut:nil];
}

/// A group of requests is opened and closed by a press, and says which it is.
static void checkGroup(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/x", 200, 3), MVNetworkRequest(2, @"GET", @"https://b.test/y", 200, 3)])];
  [pane choose:@"networkByHost"];
  MVPump(0.2);
  MVHeard *group = heardAs(pane.home, @"networkGroup");
  NSString *before = group.value;
  [group press];
  MVPump(0.1);
  NSString *after = heardAs(pane.home, @"networkGroup").value;
  MVCheck(@"heard: a group of requests says whether it is open, and a press turns it", [before isEqual:MVWord(@"open")] && [after isEqual:MVWord(@"closed")], [NSString stringWithFormat:@"%@, %@ then %@", group.said, before, after]);
  [pane leaveHome];
}

void MVCheckWalkActs(void) {
  checkAgentSaid();
  checkDeviceSaid();
  checkResultsSaid();
  checkCaptureSaid();
  checkToastKeys();
  checkReadText();
  checkPlaces();
  checkDeleted();
  checkSheet();
  checkRowButtons();
  checkFieldEdge();
  checkSideKeys();
  checkGroup();
}
