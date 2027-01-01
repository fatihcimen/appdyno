// AI Clients with no parent: what each real click asks of it, and what its answers show. A device run has the parent.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPlaces.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

NSDictionary *MVTestClients(void) {
  return @{
    @"rows": @[
      @{@"name": @"One",
        @"state": @"connected",
        @"file": @"/x/one",
        @"lastSaid": @"2 minutes ago",
        @"check": @{@"en": @"Type `one`.", @"tr": @"`one` yazın."}},
      @{@"name": @"Two", @"state": @"added", @"file": @"/x/two"},
      @{@"name": @"Three", @"state": @"open", @"file": @"/x/three"},
      @{@"name": @"Four", @"state": @"refused", @"file": @"/x/four", @"why": @"not JSON: Unexpected end of JSON input"},
      @{@"name": @"Five", @"state": @"absent"},
      @{@"name": @"Six", @"state": @"browser"},
      @{@"name": @"Seven",
        @"state": @"added",
        @"file": @"/x/seven",
        @"stale": @YES},
    ],
    @"browser": @[@"Six"],
    @"server": @{},
    @"notes": @[@{@"client": @"Six", @"kind": @"long", @"en": @"It has 120 seconds.", @"tr": @"120 saniyesi var."}],
  };
}

static NSDictionary *stepOf(NSString *state, NSString *said) {
  return @{@"state": state, @"said": said};
}

NSDictionary *MVTestSteps(NSString *screen) {
  NSString *server = @"It started, and lists 28 tools.";
  NSString *said = @{@"going": @"Reading the screen of iPhone 17 Pro Max…", @"open": @"iPhone 17 Pro Max is free. Its screen is not read yet.", @"failed": @"It could not read the screen of iPhone 17 Pro Max.", @"used": @"The screen of iPhone 17 Pro Max was not read: another session uses the device."}[screen];
  BOOL used = [screen isEqual:@"used"], failed = used || [screen isEqual:@"failed"];
  NSMutableDictionary *last = [stepOf(failed ? @"failed" : screen, said) mutableCopy];
  if (![screen isEqual:@"going"]) last[@"read"] = @"sim";
  NSArray *steps = @[stepOf(@"ok", @"Appdyno is in its settings file."), stepOf(@"ok", server), stepOf(@"open", @"It has not called a tool yet."), last];
  NSMutableDictionary *tested = [@{@"client": @"Two",
                                   @"ok": @(!failed),
                                   @"said": failed ? said : server,
                                   @"steps": steps} mutableCopy];
  if ([screen isEqual:@"going"]) tested[@"going"] = @YES;
  if (failed) [tested addEntriesFromDictionary:used ? @{@"next": @"It is free when that session ends. Then read its screen."} : @{@"next": @"Check the connection in Help, then test again.", @"why": @"Another program was using the device", @"tail": @"DEVICE_CLAIMED: another process holds it"}];
  return @{@"tested": tested};
}

/// What is said under the pointer in a place.
static NSArray<NSString *> *tipsOf(NSView *view) {
  NSMutableArray<NSString *> *tips = [NSMutableArray array];
  if (view.toolTip.length) [tips addObject:view.toolTip];
  for (NSView *sub in view.subviews) [tips addObjectsFromArray:tipsOf(sub)];
  return tips;
}

static NSProgressIndicator *spinnerIn(NSView *view) {
  if ([view isKindOfClass:NSProgressIndicator.class] && !view.hiddenOrHasHiddenAncestor) return (NSProgressIndicator *)view;
  for (NSView *sub in view.subviews) {
    NSProgressIndicator *found = spinnerIn(sub);
    if (found) return found;
  }
  return nil;
}

/// An item of a row's ⋯, by the name a button of it would have.
static NSMenuItem *_Nullable itemOf(MVHub *hub, NSString *name) {
  return MVFindMenuItem(hub.room.window.contentView, name);
}

/// Offered at all, on the row or under its ⋯.
static BOOL offers(MVHub *hub, NSString *name) {
  return MVPlaceHas(hub, name) || itemOf(hub, name) != nil;
}

/// The clients as the parent says them, one of them otherwise, and what came with it.
static NSDictionary *toldWith(NSUInteger at, NSDictionary *row, NSDictionary *more) {
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  rows[at] = row;
  NSMutableDictionary *all = [@{@"rows": rows,
                                @"browser": @[@"Six"]} mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

/// Before the parent's first answer the page stood with an empty card under On This Mac and another under Not on This Mac.
static void checkLooking(MVHub *hub) {
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: till the first answer the page says it looks, and names no group that would stand empty", [words containsString:MVWord(@"Looking for AI clients on this Mac…")] && ![words containsString:MVWord(@"Not on This Mac")] && ![words containsString:MVWord(@"Connect from a Browser")] && ![words containsString:MVWord(@"What You Can Ask")], words);
  NSProgressIndicator *spins = spinnerIn(hub.placeShown);
  MVCheck(@"clients: a spinner stands beside those words, and is heard as them", [spins.accessibilityLabel isEqual:MVWord(@"Looking for AI clients on this Mac…")], spins.accessibilityLabel);
  [hub showClients:MVTestClients()];
  MVPumpUntil(5, ^BOOL {
    return !MVPassesDue();
  });
  words = MVPlaceSays(hub);
  MVCheck(@"clients: the answer takes its place", ![words containsString:MVWord(@"Looking for AI clients on this Mac…")] && [words containsString:MVWord(@"Not on This Mac")] && [words containsString:MVWord(@"Connect from a Browser")], words);
}

static void checkStates(MVHub *hub) {
  NSArray<NSString *> *on = @[@"test:Two", @"add:Three", @"show:Four", @"add:Seven"];
  NSArray<NSString *> *under = @[@"test:One", @"remove:One", @"show:One", @"remove:Two", @"show:Two", @"show:Three", @"test:Seven", @"remove:Seven", @"show:Seven"];
  for (NSString *name in on) MVCheck([@"clients: a row has a button for " stringByAppendingString:name], MVPlaceHas(hub, name) && !itemOf(hub, name), nil);
  for (NSString *name in under) MVCheck([@"clients: a row has under its ⋯ " stringByAppendingString:name], !MVPlaceHas(hub, name) && itemOf(hub, name).enabled, nil);
  for (NSString *name in @[@"add:One", @"add:Two", @"test:Three", @"remove:Three", @"add:Four", @"remove:Four", @"test:Four", @"add:Five", @"test:Five", @"add:Six", @"remove:Six", @"more:Four", @"more:Six"]) MVCheck([@"clients: a row does not offer " stringByAppendingString:name], !offers(hub, name), nil);
  NSString *words = MVPlaceSays(hub);
  for (NSString *said in @[@"Last call 2 minutes ago", @"Added, restart it", @"Not added", @"Its settings file cannot be edited", @"Five"]) MVCheck([@"clients: says " stringByAppendingString:said], [words containsString:MVWord(said)], words);
  NSString *browser = MVWord(@"Runs in a browser: nothing to add here");
  BOOL shut = ![words containsString:browser];
  [hub pokeClick:@"foldBrowser"];
  MVPump(0.1);
  words = MVPlaceSays(hub);
  MVCheck(@"clients: the way from a browser is folded, and opens to its clients and the server they need", shut && [words containsString:browser] && MVPlaceHas(hub, @"test:Six") && [words containsString:MVWord(@"HTTP Server")], words);
}

/// Four buttons stood on a row, and each of them alike: which one a person needs was theirs to work out.
static void checkOneButton(MVHub *hub) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *name in @[@"One", @"Two", @"Three", @"Four", @"Seven"]) {
    NSUInteger buttons = 0;
    for (NSString *deed in @[@"undo", @"add", @"remove", @"test", @"read", @"show"]) buttons += MVPlaceHas(hub, [NSString stringWithFormat:@"%@:%@", deed, name]);
    if (buttons > 1 || (buttons == 0) != [name isEqual:@"One"]) [wrong addObject:[NSString stringWithFormat:@"%@: %lu", name, (unsigned long)buttons]];
  }
  // what ends a row stands at the card's right edge, one under another, whether that is a button or ⋯
  [hub.placeShown layoutSubtreeIfNeeded];
  NSMutableSet<NSNumber *> *ends = [NSMutableSet set];
  for (NSString *name in @[@"more:One", @"more:Two", @"more:Three", @"show:Four", @"more:Seven"]) {
    NSView *last = MVFindControl(hub.placeShown, name);
    [ends addObject:@(round(NSMaxX([last convertRect:last.bounds toView:nil])))];
    // its mark is drawn on its middle, which a ⋯ made wider takes away from the edge
    if ([name hasPrefix:@"more:"] && NSWidth(last.bounds) != 24) [wrong addObject:[NSString stringWithFormat:@"%@ is %.0f wide", name, NSWidth(last.bounds)]];
  }
  if (ends.count != 1) [wrong addObject:[NSString stringWithFormat:@"rows end at %@", [ends.allObjects componentsJoinedByString:@", "]]];
  MVCheck(@"clients: a row has one button, what its client needs now, and one in use has none; all of them end on one line", !wrong.count, [wrong componentsJoinedByString:@", "]);
}

static void checkChange(MVHub *hub) {
  NSDictionary *update = MVPlaceClicked(hub, @"add:Seven"), *add = MVPlaceClicked(hub, @"add:Three");
  MVCheck(@"clients: Update asks for its change at once", [update[@"do"] isEqual:@"change"] && [update[@"client"] isEqual:@"Seven"], update.description);
  MVCheck(@"clients: and so does Add, with nothing to go through first", [add[@"do"] isEqual:@"change"] && [add[@"client"] isEqual:@"Three"] && ![add[@"remove"] boolValue], add.description);
  NSWindow *window = hub.room.window;
  [window makeFirstResponder:MVFindControl(window.contentView, @"add:Three")];
  NSDictionary *row = @{@"name": @"Three",
                        @"state": @"added",
                        @"file": @"/x/three",
                        @"undo": @YES};
  NSDictionary *done = @{@"client": @"Three",
                         @"did": @"added",
                         @"file": @"/x/three",
                         @"lines": @[@"+ the line"],
                         @"backup": @"/x/three.backup"};
  [hub showClients:toldWith(2, row, @{@"done": done})];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: what was done says so in the place of how the client stands, with a way back", MVPlaceHas(hub, @"undo:Three") && [words containsString:MVWord(@"Added. Restart it to see the change.")], words);
  MVCheck(@"clients: the keyboard stands on Undo, where Add stood", [((NSView *)window.firstResponder).identifier isEqual:@"undo:Three"], [window.firstResponder description]);
  BOOL shut = ![words containsString:@"+ the line"] && ![words containsString:@"/x/three.backup"];
  [hub pokeClick:@"lines:Three"];
  MVPump(0.1);
  words = MVPlaceSays(hub);
  MVCheck(@"clients: the lines it wrote are a click away, with their file and its backup", shut && [words containsString:@"+ the line"] && [words containsString:@"/x/three.backup"], words);
  NSMutableDictionary *still = [row mutableCopy];
  still[@"stale"] = @YES;
  [hub showClients:toldWith(2, still, @{})];
  MVCheck(@"clients: and stay open as the rows are drawn again", [MVPlaceSays(hub) containsString:@"+ the line"], MVPlaceSays(hub));
  MVCheck(@"clients: Undo asks for it", [MVPlaceClicked(hub, @"undo:Three")[@"do"] isEqual:@"undo"], nil);
  [hub showClients:toldWith(2, @{@"name": @"Three", @"state": @"open", @"file": @"/x/three"}, @{@"done": @{@"client": @"Three", @"did": @"undone"}})];
  MVCheck(@"clients: and Add stands there again", [MVPlaceSays(hub) containsString:MVWord(@"Undone.")] && MVPlaceHas(hub, @"add:Three") && !offers(hub, @"undo:Three"), MVPlaceSays(hub));
  [hub showClients:MVTestClients()];
  NSDictionary *remove = MVPlaceClicked(hub, @"remove:Two");
  MVCheck(@"clients: Remove, under ⋯, asks for its change at once", [remove[@"do"] isEqual:@"change"] && [remove[@"client"] isEqual:@"Two"] && [remove[@"remove"] boolValue], remove.description);
}

/// Ready to copy, beside the client they are pasted into: they stood on Help, under what the app is.
static void checkPrompts(MVHub *hub) {
  MVClientsPane *pane = (MVClientsPane *)hub.placeShown;
  NSString * (^copied)(NSUInteger) = ^NSString *(NSUInteger at) {
    [hub pokeClick:[NSString stringWithFormat:@"copyPrompt:%lu", (unsigned long)at]];
    MVPump(0.1);
    return [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  };
  [pane fillDevice:@{@"name": @"A Phone, Blue"} app:@"Some, App"];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"ask: three requests stand open, and the rest under More Examples", MVPlaceHas(hub, @"copyPrompt:2") && [words containsString:MVWord(@"Find what breaks")] && ![words containsString:MVWord(@"Measure launch")], words);
  [hub pokeClick:@"foldMore"];
  MVPump(0.1);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSUInteger at = 0; at < 8; at++) {
    NSString *said = copied(at);
    // what an AI client did last names no device, and the first of the rest reads whatever is in front
    BOOL device = at == 2 || [said containsString:@"A Phone, Blue"], app = at == 2 || at == 3 || [said containsString:@"Some, App"];
    if (!device || !app || [said containsString:@"“"] || ![MVPlaceSays(hub) containsString:said]) [wrong addObject:[NSString stringWithFormat:@"%lu: %@", (unsigned long)at, said]];
  }
  MVCheck(@"ask: each is copied as it is read, with the device and the app in it", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  [pane fillDevice:nil app:nil];
  NSString *own = copied(0);
  MVCheck(@"ask: with no device a request still reads", [own containsString:MVWord(@"On my device")] && [own containsString:MVWord(@"my app")], own);
  NSString *note = MVSaid(@{@"en": @"It has 120 seconds.", @"tr": @"120 saniyesi var."});
  BOOL before = [MVPlaceSays(hub) containsString:note];
  NSDictionary *notes = @{@"notes": MVTestClients()[@"notes"]};
  [hub showClients:toldWith(5, @{@"name": @"Six", @"state": @"connected"}, notes)];
  // it stood under each of three requests that take long, word for word
  NSUInteger said = [MVPlaceSays(hub) componentsSeparatedByString:note].count - 1;
  MVCheck(@"ask: a client's own note stands under the examples, once, where a person has that client", !before && said == 1, [NSString stringWithFormat:@"before %d, then %lu times", before, (unsigned long)said]);
  [hub showClients:MVTestClients()];
  [hub pokeClick:@"foldMore"];
  MVPump(0.1);
}

/// The clients of On This Mac, top to bottom.
static NSString *rowsOf(MVHub *hub) {
  [hub.placeShown layoutSubtreeIfNeeded];
  CGFloat (^top)(NSString *) = ^CGFloat(NSString *name) {
    NSView *its = MVFindControl(hub.placeShown, [@"more:" stringByAppendingString:name]) ?: MVFindControl(hub.placeShown, [@"show:" stringByAppendingString:name]);
    return NSMaxY([its convertRect:its.bounds toView:nil]);
  };
  return [[@[@"One", @"Two", @"Three", @"Four", @"Seven"] sortedArrayUsingComparator:^(NSString *a, NSString *b) { return [@(top(b)) compare:@(top(a))]; }] componentsJoinedByString:@" "];
}

/// With a client connected the requests lead, and the clients do with none, or with one that waits for a person; neither
/// moves while it is looked at.
static void checkOrder(MVHub *hub) {
  BOOL (^asksFirst)(void) = ^BOOL {
    [hub.placeShown layoutSubtreeIfNeeded];
    NSView *ask = MVFindControl(hub.placeShown, @"copyPrompt:0"), *client = MVFindControl(hub.placeShown, @"add:Three");
    return NSMinY([ask convertRect:ask.bounds toView:nil]) > NSMaxY([client convertRect:client.bounds toView:nil]);
  };
  void (^comeBack)(void) = ^{
    [hub goTo:@"Help"];
    [hub goTo:@"AI Clients"];
    MVPumpUntil(5, ^BOOL {
      return !MVPassesDue();
    });
  };
  comeBack();
  // one of these has an entry that is old, and one a file that cannot be read
  BOOL waits = !asksFirst();
  NSString *came = rowsOf(hub);
  [hub showClients:toldWith(2, @{@"name": @"Three", @"state": @"connected", @"file": @"/x/three"}, @{})];
  MVCheck(@"clients: what waits for a person stands first, then one to restart, one to add and one that works, till the page is left", [came isEqual:@"Four Seven Two Three One"] && [rowsOf(hub) isEqual:came], [NSString stringWithFormat:@"%@, then %@", came, rowsOf(hub)]);
  NSDictionary *none = @{@"rows": @[@{@"name": @"Three", @"state": @"open", @"file": @"/x/three"}],
                         @"browser": @[],
                         @"server": @{}};
  NSMutableDictionary *one = [none mutableCopy];
  one[@"rows"] = @[@{@"name": @"One", @"state": @"connected", @"file": @"/x/one"}, @{@"name": @"Two", @"state": @"added", @"file": @"/x/two"}, [none[@"rows"] firstObject]];
  [hub showClients:one];
  BOOL stayed = !asksFirst();
  comeBack();
  BOOL connected = asksFirst();
  [hub showClients:none];
  BOOL kept = asksFirst();
  comeBack();
  BOOL alone = asksFirst();
  [hub showClients:MVTestClients()];
  MVCheck(@"ask: the requests lead where a client is connected, the clients where none is or one waits for a person, and neither moves under a person's eyes", waits && stayed && connected && kept && !alone && !asksFirst(), [NSString stringWithFormat:@"%d %d %d %d %d %d", waits, stayed, connected, kept, alone, asksFirst()]);
}

/// The views of a kind that show under a view, top to bottom as its lines stand.
NSArray *MVKindsIn(NSView *view, Class kind) {
  NSMutableArray *found = [NSMutableArray array];
  if ([view isKindOfClass:kind]) [found addObject:view];
  for (NSView *one in view.subviews) [found addObjectsFromArray:MVKindsIn(one, kind)];
  return found;
}

/// Each mark stands at its words' first line, and all the words begin at one edge, a spinner's too.
static void checkStepLines(void) {
  NSArray *steps = MVTestSteps(@"going")[@"tested"][@"steps"];
  NSView *lines = MVClientSteps(steps, nil), *room = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 300, 400)];
  NSWindow *window = [[NSWindow alloc] initWithContentRect:room.frame styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  window.releasedWhenClosed = NO;
  window.contentView = room;
  MVInsetIn(room, lines, NSEdgeInsetsZero);
  [room layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *off = [NSMutableArray array];
  NSMutableSet<NSNumber *> *edges = [NSMutableSet set];
  for (NSTextField *words in MVKindsIn(lines, NSTextField.class)) {
    if (!words.stringValue.length) continue;
    [edges addObject:@(round(NSMinX([words convertRect:words.bounds toView:nil])))];
    NSView *mark = [MVKindsIn(words.superview, MVInk.class) firstObject];
    if (!mark) continue;
    double line = words.font.ascender - words.font.descender, top = NSMaxY([words convertRect:words.bounds toView:nil]);
    double apart = NSMidY([mark convertRect:mark.bounds toView:nil]) - (top - line / 2);
    if (fabs(apart) > 1.5) [off addObject:[NSString stringWithFormat:@"%@: %.1f", words.stringValue, apart]];
  }
  MVCheck(@"clients: each step's mark stands at its words' first line", !off.count, [off componentsJoinedByString:@"; "]);
  MVCheck(@"clients: the words of every step begin at one edge, beside a mark or a spinner", edges.count == 1, [[edges.allObjects valueForKey:@"description"] componentsJoinedByString:@", "]);
}

/// A test's steps, each a line as it is found, and Test under way until the last.
static void checkSteps(MVHub *hub) {
  NSView *page = hub.room.window.contentView;
  MVPlaceClicked(hub, @"test:One");
  NSString *entry = @"Appdyno is in its settings file.", *server = @"It started, and lists 28 tools.", *call = @"Last call 2 minutes ago", *check = MVWord(@"To check:");
  NSArray *found = @[stepOf(@"ok", entry), stepOf(@"ok", server), stepOf(@"ok", call)];
  NSDictionary *going = stepOf(@"going", @"Reading the screen of iPhone 17…");
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"going": @YES, @"said": server, @"steps": [found arrayByAddingObject:going]}}];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: a test says each step as it is found, and what it does now beside a spinner", [words containsString:MVSentence(entry)] && [words containsString:MVSentence(server)] && [words containsString:MVSentence(going[@"said"])] && spinnerIn(page) != nil, words);
  MVCheck(@"clients: and is under way till its last step", !itemOf(hub, @"test:One").enabled && ![words containsString:check], words);
  NSString *none = @"iPhone 17 is free. Its screen is not read yet.";
  NSMutableDictionary *free = [stepOf(@"open", none) mutableCopy];
  free[@"read"] = @"SIM-1";
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": [found arrayByAddingObject:free]}}];
  words = MVPlaceSays(hub);
  MVCheck(@"clients: then it can be asked again, with a device whose screen is not read said as no failure", itemOf(hub, @"test:One").enabled && [words containsString:MVSentence(none)] && [words containsString:check] && spinnerIn(page) == nil, words);
  MVCheck(@"clients: a screen reader hears how it ended", [MVLastAnnounced() isEqual:MVSentence(server)], MVLastAnnounced());
  NSDictionary *asked = MVPlaceClicked(hub, @"read:One");
  MVCheck(@"clients: the screen of the device it named is read at a click, and that one alone", [asked[@"do"] isEqual:@"test"] && [asked[@"read"] isEqual:@"SIM-1"], asked.description);
  words = MVPlaceSays(hub);
  MVCheck(@"clients: with what the test found left standing, and no second click", [words containsString:MVSentence(server)] && !MVPlaceHas(hub, @"read:One") && !itemOf(hub, @"test:One").enabled, words);
  // not read, and said as what was asked for: the same device can be asked for again from there
  free[@"state"] = @"failed";
  free[@"said"] = @"The screen of iPhone 17 was not read: another session uses the device.";
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": free[@"said"], @"next": @"", @"steps": [found arrayByAddingObject:free]}}];
  words = MVPlaceSays(hub);
  MVCheck(@"clients: a screen asked for and not read says why, beside a server that stands as well as it did and the button to ask again", [words containsString:MVSentence(free[@"said"])] && [words containsString:MVSentence(server)] && ![words containsString:check] && MVPlaceHas(hub, @"read:One") && [MVLastAnnounced() isEqual:MVSentence(free[@"said"])], words);
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": [found arrayByAddingObject:stepOf(@"ok", @"It read the screen of iPhone 17.")]}}];
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  [rows addObject:@{@"name": @"Stranger", @"state": @"connected", @"lastSaid": @"2 minutes ago"}];
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"]}];
  MVCheck(@"clients: one that called and is on no list offers no Test, as it has no entry to try", [MVPlaceSays(hub) containsString:@"Stranger"] && !offers(hub, @"test:Stranger") && !offers(hub, @"more:Stranger"), nil);
  [hub showClients:MVTestClients()];
}

/// A client taken out while its test runs: the test speaks of the entry as it was, and its steps took the row's words,
/// Undo with them.
static void checkPassed(MVHub *hub) {
  MVPlaceClicked(hub, @"test:One");
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  rows[0] = @{@"name": @"One",
              @"state": @"open",
              @"file": @"/x/one",
              @"undo": @YES};
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"],
                     @"done": @{@"client": @"One", @"did": @"removed", @"file": @"/x/one", @"lines": @[@"- the line"], @"backup": @"/x/one.backup"}}];
  // of the rows One's alone has these words, once its test has said them
  NSString *step = @"Appdyno is in its settings file.", *server = @"It started, and lists 28 tools.";
  NSArray *steps = @[stepOf(@"ok", step)];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"going": @YES, @"said": server, @"steps": steps}}];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": steps}}];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: one taken out while its test runs keeps what was done, and its Undo", MVPlaceHas(hub, @"undo:One") && [words containsString:MVWord(@"Removed. Restart it to see the change.")] && MVPlaceHas(hub, @"lines:One") && ![words containsString:MVWord(step)], words);
  [hub showClients:MVTestClients()];
  MVCheck(@"clients: and can be tested again once that test is over", itemOf(hub, @"test:One").enabled, nil);
  MVPlaceClicked(hub, @"test:One");
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": steps}}];
  MVCheck(@"clients: which then says what it found", [MVPlaceSays(hub) containsString:MVWord(step)] && !MVPlaceHas(hub, @"lines:One"), MVPlaceSays(hub));
}

static void checkTest(MVHub *hub) {
  checkStepLines();
  NSDictionary *test = MVPlaceClicked(hub, @"test:One");
  MVCheck(@"clients: Test asks for that client", [test[@"do"] isEqual:@"test"] && [test[@"client"] isEqual:@"One"], nil);
  MVCheck(@"clients: a test under way says so and takes no second click", !itemOf(hub, @"test:One").enabled && [itemOf(hub, @"test:One").title isEqual:MVWord(@"Testing…")], nil);
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": @"It stopped before it answered.", @"next": @"Read what it said here, and check the connection in Help.", @"tail": @"npm error boom"}}];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: a failed test says what it found and what to do next", [words containsString:MVWord(@"It stopped before it answered.")] && [words containsString:@"npm error boom"], words);
  checkSteps(hub);
  checkPassed(hub);
  // an entry by name, which an app from the Dock cannot run: Update is on the line that says so
  NSString *byName = @"Its entry runs npx by name, and an app opened from the Dock cannot find it.";
  NSArray *failed = @[stepOf(@"ok", @"Appdyno is in its settings file."), stepOf(@"failed", byName), stepOf(@"ok", @"Last call 2 minutes ago")];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": byName, @"next": @"Update writes its full path, then restart the client.", @"fix": @YES, @"steps": failed}}];
  NSDictionary *fix = MVPlaceClicked(hub, @"add:One");
  MVCheck(@"clients: a test that Update fixes offers it there, and it writes at once", [fix[@"do"] isEqual:@"change"] && [fix[@"client"] isEqual:@"One"], [fix description]);
  NSButton *button = MVFindControl(hub.room.window.contentView, @"test:Two");
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  NSMutableDictionary *later = [rows[0] mutableCopy];
  later[@"lastSaid"] = @"3 minutes ago";
  rows[0] = later;
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"]}];
  MVCheck(@"clients: time going by draws no row again, and takes no button from a pointer", button.window != nil && [MVPlaceSays(hub) containsString:MVWord(@"Last call 3 minutes ago")], [NSString stringWithFormat:@"Test still in its window %d: %@", button.window != nil, MVPlaceSays(hub)]);
}

static void checkServer(MVHub *hub) {
  NSWindow *window = hub.room.window;
  MVCheck(@"server: Start asks for it", [MVPlaceClicked(hub, @"serverPower")[@"do"] isEqual:@"start"], nil);
  [hub showClients:@{@"rows": MVTestClients()[@"rows"],
                     @"browser": @[@"Six"],
                     @"server": @{@"starting": @YES}}];
  MVCheck(@"server: its token stands hidden", ![MVPlaceSays(hub) containsString:@"the-token"], nil);
  MVCheck(@"server: Show asks for the token", [MVPlaceClicked(hub, @"showToken")[@"do"] isEqual:@"token"], nil);
  [hub showClients:@{@"token": @"the-token"}];
  MVCheck(@"server: and shows it", [MVPlaceSays(hub) containsString:@"the-token"], nil);
  MVCheck(@"server: Hide asks nothing, and hides it", MVPlaceClicked(hub, @"showToken") == nil && ![MVPlaceSays(hub) containsString:@"the-token"], nil);
  MVCheck(@"server: Copy asks for it, and does not show it", [MVPlaceClicked(hub, @"copyToken")[@"do"] isEqual:@"copyToken"], nil);
  [hub showClients:@{@"copy": @"the-token",
                     @"concealed": @YES}];
  MVCheck(@"server: a copied token is on the board, marked not to be kept", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"the-token"] && [MVPlaceBoard() stringForType:@"org.nspasteboard.ConcealedType"] != nil && ![MVPlaceSays(hub) containsString:@"the-token"], nil);
  [hub showClients:@{@"rows": MVTestClients()[@"rows"],
                     @"browser": @[@"Six"],
                     @"server": @{@"address": @"http://127.0.0.1:1/mcp"}}];
  MVCheck(@"server: it says where it listens, in a window behind others too", [MVPlaceSays(hub) containsString:MVWord(@"Listening on http://127.0.0.1:1/mcp")], MVPlaceSays(hub));
  MVCheck(@"server: New Token asks for one", [MVPlaceClicked(hub, @"newToken")[@"do"] isEqual:@"renewToken"], nil);
  [hub pokeClick:@"copyAddress"];
  MVPump(0.1);
  MVCheck(@"server: Copy Address copies it", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"http://127.0.0.1:1/mcp"], nil);
  MVCheck(@"server: Stop asks for that", [MVPlaceClicked(hub, @"serverPower")[@"do"] isEqual:@"stop"], nil);
  [hub showClients:@{@"serverFailed": @"no port free"}];
  [hub showClients:MVTestClients()];
  [hub showClients:@{@"rows": @[@{@"name": @"", @"state": @"open", @"file": @"/x/none"}, @{@"name": @"\U0001F98A Fox", @"state": @"open", @"file": @"/x/fox"}],
                     @"browser": @[],
                     @"server": @{}}];
  MVCheck(@"clients: a client of no name, or of a letter two units long, still gets its row", MVPlaceHas(hub, @"add:") && MVPlaceHas(hub, @"add:\U0001F98A Fox"), MVPlaceSays(hub));
  [hub showClients:MVTestClients()];
  MVTestTurkish(YES);
  [hub showClients:@{@"rows": @[@{@"name": @"Four", @"state": @"refused", @"file": @"/x/four", @"why": @"not JSON: Unexpected end of JSON input"}]}];
  MVCheck(@"clients: why a settings file cannot be edited is said in Turkish, under the pointer: its reader's own words, with no act in them", [tipsOf(hub.placeShown) containsObject:@"JSON değil: Unexpected end of JSON input"] && ![MVPlaceSays(hub) containsString:@"Unexpected end"], [tipsOf(hub.placeShown) componentsJoinedByString:@"|"]);
  [hub pokeClick:@"show:Four"];
  MVPump(0.1);
  MVCheck(@"clients: Show in Finder shows that file", [MVLastOpened() isEqual:@"/x/four"], MVLastOpened());
  MVCheck(@"clients: and which file it is, with what a person does next", [MVPlaceSays(hub) containsString:@"/x/four dosyasını düzeltin; Appdyno sonra buradan eklenebilir."], MVPlaceSays(hub));
  MVTestTurkish(NO);
  [hub showClients:MVTestClients()];
  NSArray<NSString *> *alike = MVHeardAlike(hub.placeShown);
  MVCheck(@"clients: a screen reader tells each client's buttons from the others'", !alike.count, [alike componentsJoinedByString:@", "]);
  MVCheck(@"server: why it could not start outlasts the next look", [MVPlaceSays(hub) containsString:@"no port free"], MVPlaceSays(hub));
  MVCheck(@"server: and goes with the next try", [MVPlaceClicked(hub, @"serverPower")[@"do"] isEqual:@"start"], nil);
  [hub showClients:MVTestClients()];
  MVCheck(@"server: nothing of it stands in a window that is gone", window != nil, nil);
  // a person folds it away while it is off, and it opens by itself as it listens: its address is out
  [hub pokeClick:@"foldBrowser"];
  MVPump(0.1);
  BOOL shut = !MVFindControl(hub.placeShown, @"serverPower") || MVFindControl(hub.placeShown, @"serverPower").hiddenOrHasHiddenAncestor;
  [hub showClients:@{@"server": @{@"address": @"http://127.0.0.1:1/mcp"}}];
  MVPump(0.1);
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"server: while it listens its part stands open, and says so on its fold", shut && [words containsString:MVWord(@"Listening on http://127.0.0.1:1/mcp")] && [words containsString:MVWord(@"Server on")], words);
  [hub showClients:MVTestClients()];
}

void MVCheckClients(MVHub *hub) {
  checkLooking(hub);
  checkOrder(hub);
  checkStates(hub);
  checkOneButton(hub);
  checkPrompts(hub);
  checkChange(hub);
  checkTest(hub);
  checkServer(hub);
}
