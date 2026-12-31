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
  if (failed) [tested addEntriesFromDictionary:used ? @{@"next": @"It is free when that session ends. Then read its screen."} : @{@"next": @"Read what it said here, and run Doctor in Help.", @"tail": @"DEVICE_CLAIMED: another process holds it"}];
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

/// Before the parent's first answer the page stood with an empty card under On This Mac and another under Not on This Mac.
static void checkLooking(MVHub *hub) {
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: till the first answer the page says it looks, and names no group that would stand empty", [words containsString:MVWord(@"Looking for AI clients on this Mac…")] && ![words containsString:MVWord(@"Not on This Mac")] && ![words containsString:MVWord(@"In a Browser")], words);
  NSProgressIndicator *spins = spinnerIn(hub.placeShown);
  MVCheck(@"clients: a spinner stands beside those words, and is heard as them", [spins.accessibilityLabel isEqual:MVWord(@"Looking for AI clients on this Mac…")], spins.accessibilityLabel);
  [hub showClients:MVTestClients()];
  MVPump(0.1);
  words = MVPlaceSays(hub);
  MVCheck(@"clients: the answer takes its place", ![words containsString:MVWord(@"Looking for AI clients on this Mac…")] && [words containsString:MVWord(@"Not on This Mac")] && [words containsString:MVWord(@"In a Browser")], words);
}

static void checkStates(MVHub *hub) {
  for (NSString *name in @[@"test:One", @"remove:One", @"test:Two", @"remove:Two", @"add:Three", @"test:Six", @"add:Seven"]) MVCheck([@"clients: a row offers " stringByAppendingString:name], MVPlaceHas(hub, name), nil);
  for (NSString *name in @[@"add:One", @"add:Two", @"test:Three", @"remove:Three", @"add:Four", @"remove:Four", @"test:Four", @"add:Five", @"test:Five", @"add:Six", @"remove:Six"]) MVCheck([@"clients: a row does not offer " stringByAppendingString:name], !MVPlaceHas(hub, name), nil);
  NSString *words = MVPlaceSays(hub);
  for (NSString *said in @[@"Last call 2 minutes ago", @"Added, restart it", @"Not added", @"Its settings file cannot be edited", @"Runs in a browser: nothing to add here", @"Five"]) MVCheck([@"clients: says " stringByAppendingString:said], [words containsString:MVWord(said)], words);
}

static void checkChange(MVHub *hub) {
  MVCheck(@"clients: Update goes by the lines too", [MVPlaceClicked(hub, @"add:Seven")[@"do"] isEqual:@"preview"], nil);
  MVCheck(@"clients: Add asks for the change first", [MVPlaceClicked(hub, @"add:Three")[@"do"] isEqual:@"preview"], nil);
  NSDictionary *preview = @{@"client": @"Three",
                            @"remove": @NO,
                            @"file": @"/x/three",
                            @"did": @"added",
                            @"backup": @YES,
                            @"lines": @[@"+ the line"]};
  [hub showClients:@{@"preview": preview}];
  MVCheck(@"clients: the lines stand before anything is done", [MVPlaceSays(hub) containsString:@"+ the line"] && MVPlaceHas(hub, @"apply:Three"), nil);
  MVCheck(@"clients: Cancel asks nothing, and takes the lines away", MVPlaceClicked(hub, @"cancel:Three") == nil && !MVPlaceHas(hub, @"apply:Three"), nil);
  MVPlaceClicked(hub, @"add:Three");
  [hub showClients:@{@"preview": preview}];
  NSDictionary *change = MVPlaceClicked(hub, @"apply:Three");
  MVCheck(@"clients: the second click makes the change", [change[@"do"] isEqual:@"change"] && [change[@"client"] isEqual:@"Three"] && ![change[@"remove"] boolValue], nil);
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  rows[2] = @{@"name": @"Three",
              @"state": @"added",
              @"file": @"/x/three",
              @"undo": @YES};
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"],
                     @"done": @{@"client": @"Three", @"did": @"added", @"backup": @"/x/three.backup"}}];
  MVCheck(@"clients: what was done says so, with a way back", MVPlaceHas(hub, @"undo:Three") && [MVPlaceSays(hub) containsString:@"/x/three.backup"], MVPlaceSays(hub));
  MVCheck(@"clients: Undo asks for it", [MVPlaceClicked(hub, @"undo:Three")[@"do"] isEqual:@"undo"], nil);
  [hub showClients:MVTestClients()];
  MVPlaceClicked(hub, @"remove:Two");
  [hub showClients:@{@"preview": @{@"client": @"Two", @"remove": @YES, @"file": @"/x/two", @"did": @"removed", @"lines": @[@"- the line"]}}];
  MVCheck(@"clients: Remove goes by the lines too", [MVPlaceClicked(hub, @"apply:Two")[@"remove"] boolValue], nil);
  [hub showClients:@{@"done": @{@"client": @"Two", @"did": @"removed"}}];
}

/// The views of a kind that show under a view, top to bottom as its lines stand.
static NSArray *kindsIn(NSView *view, Class kind) {
  NSMutableArray *found = [NSMutableArray array];
  if ([view isKindOfClass:kind]) [found addObject:view];
  for (NSView *one in view.subviews) [found addObjectsFromArray:kindsIn(one, kind)];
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
  for (NSTextField *words in kindsIn(lines, NSTextField.class)) {
    if (!words.stringValue.length) continue;
    [edges addObject:@(round(NSMinX([words convertRect:words.bounds toView:nil])))];
    NSView *mark = [kindsIn(words.superview, MVInk.class) firstObject];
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
  MVCheck(@"clients: and is under way till its last step", !((NSButton *)MVFindControl(page, @"test:One")).enabled && ![words containsString:check], words);
  NSString *none = @"iPhone 17 is free. Its screen is not read yet.";
  NSMutableDictionary *free = [stepOf(@"open", none) mutableCopy];
  free[@"read"] = @"SIM-1";
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": [found arrayByAddingObject:free]}}];
  words = MVPlaceSays(hub);
  MVCheck(@"clients: then it can be asked again, with a device whose screen is not read said as no failure", ((NSButton *)MVFindControl(page, @"test:One")).enabled && [words containsString:MVSentence(none)] && [words containsString:check] && spinnerIn(page) == nil, words);
  MVCheck(@"clients: a screen reader hears how it ended", [MVLastAnnounced() isEqual:MVSentence(server)], MVLastAnnounced());
  NSDictionary *asked = MVPlaceClicked(hub, @"read:One");
  MVCheck(@"clients: the screen of the device it named is read at a click, and that one alone", [asked[@"do"] isEqual:@"test"] && [asked[@"read"] isEqual:@"SIM-1"], asked.description);
  words = MVPlaceSays(hub);
  MVCheck(@"clients: with what the test found left standing, and no second click", [words containsString:MVSentence(server)] && !MVPlaceHas(hub, @"read:One") && !((NSButton *)MVFindControl(page, @"test:One")).enabled, words);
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
  MVCheck(@"clients: one that called and is on no list offers no Test, as it has no entry to try", [MVPlaceSays(hub) containsString:@"Stranger"] && !MVPlaceHas(hub, @"test:Stranger"), nil);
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
                     @"done": @{@"client": @"One", @"did": @"removed", @"backup": @"/x/one.backup"}}];
  // of the rows One's alone has these words, once its test has said them
  NSString *step = @"Appdyno is in its settings file.", *server = @"It started, and lists 28 tools.";
  NSArray *steps = @[stepOf(@"ok", step)];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"going": @YES, @"said": server, @"steps": steps}}];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": steps}}];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: one taken out while its test runs keeps what was done, and its Undo", MVPlaceHas(hub, @"undo:One") && [words containsString:MVWord(@"Removed. Restart it to see the change.")] && [words containsString:@"/x/one.backup"] && ![words containsString:MVWord(step)], words);
  [hub showClients:MVTestClients()];
  NSButton *button = MVFindControl(hub.room.window.contentView, @"test:One");
  MVCheck(@"clients: and can be tested again once that test is over", button.enabled, nil);
  MVPlaceClicked(hub, @"test:One");
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": steps}}];
  MVCheck(@"clients: which then says what it found", [MVPlaceSays(hub) containsString:MVWord(step)] && ![MVPlaceSays(hub) containsString:@"/x/one.backup"], MVPlaceSays(hub));
}

static void checkTest(MVHub *hub) {
  checkStepLines();
  NSDictionary *test = MVPlaceClicked(hub, @"test:One");
  MVCheck(@"clients: Test asks for that client", [test[@"do"] isEqual:@"test"] && [test[@"client"] isEqual:@"One"], nil);
  NSButton *button = MVFindControl(hub.room.window.contentView, @"test:One");
  MVCheck(@"clients: a test under way says so and takes no second click", !button.enabled, nil);
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": @"It stopped before it answered.", @"next": @"Read what it said here, and run Doctor in Help.", @"tail": @"npm error boom"}}];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"clients: a failed test says what it found and what to do next", [words containsString:MVWord(@"It stopped before it answered.")] && [words containsString:@"npm error boom"], words);
  checkSteps(hub);
  checkPassed(hub);
  // an entry by name, which an app from the Dock cannot run: Update is on the line that says so, and shows what it writes
  NSString *byName = @"Its entry runs npx by name, and an app opened from the Dock cannot find it.";
  NSArray *failed = @[stepOf(@"ok", @"Appdyno is in its settings file."), stepOf(@"failed", byName), stepOf(@"ok", @"Last call 2 minutes ago")];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": byName, @"next": @"Update writes its full path, then restart the client.", @"fix": @YES, @"steps": failed}}];
  NSDictionary *fix = MVPlaceClicked(hub, @"add:One");
  MVCheck(@"clients: a test that Update fixes offers it there, and it shows the lines first", [fix[@"do"] isEqual:@"preview"] && [fix[@"client"] isEqual:@"One"], [fix description]);
  button = MVFindControl(hub.room.window.contentView, @"test:Two");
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
}

void MVCheckClients(MVHub *hub) {
  checkLooking(hub);
  checkStates(hub);
  checkChange(hub);
  checkTest(hub);
  checkServer(hub);
}
