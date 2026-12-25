// AI Clients and Help with no parent: what each real click asks of it, and what its answers show. A device run has the parent.
#import "HubHelpParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gAsked;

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
  NSString *said = @{@"going": @"Reading the screen of iPhone 17 Pro Max…", @"open": @"iPhone 17 Pro Max is free. Its screen is not read yet.", @"failed": @"It could not read the screen of iPhone 17 Pro Max."}[screen];
  NSMutableDictionary *last = [stepOf(screen, said) mutableCopy];
  if ([screen isEqual:@"open"]) last[@"read"] = @"sim";
  NSArray *steps = @[stepOf(@"ok", @"Appdyno is in its settings file."), stepOf(@"ok", server), stepOf(@"open", @"It has not called a tool yet."), last];
  BOOL failed = [screen isEqual:@"failed"];
  NSMutableDictionary *tested = [@{@"client": @"Two",
                                   @"ok": @(!failed),
                                   @"said": failed ? said : server,
                                   @"steps": steps} mutableCopy];
  if ([screen isEqual:@"going"]) tested[@"going"] = @YES;
  if (failed) [tested addEntriesFromDictionary:@{@"next": @"Read what it said here, and run Doctor in Help.", @"tail": @"DEVICE_CLAIMED: another process holds it"}];
  return @{@"tested": tested};
}

NSArray<NSDictionary *> *MVHubParts(MVHub *hub) {
  return MVWindowParts([hub windowNamed:nil]);
}

/// Every button of a page that says the same word as another is heard apart: six of Help's said Copy, and no more.
static NSArray<NSString *> *heardAlike(NSView *view) {
  NSCountedSet<NSString *> *heard = [NSCountedSet set];
  NSMutableArray<NSView *> *left = [NSMutableArray arrayWithObject:view];
  while (left.count) {
    NSView *at = left.lastObject;
    [left removeLastObject];
    if ([at isKindOfClass:NSButton.class] && !at.hiddenOrHasHiddenAncestor) [heard addObject:at.accessibilityLabel ?: ((NSButton *)at).title];
    [left addObjectsFromArray:at.subviews];
  }
  NSMutableArray<NSString *> *alike = [NSMutableArray array];
  for (NSString *one in heard)
    if ([heard countForObject:one] > 1) [alike addObject:one];
  return alike;
}

static NSString *wordsOf(MVHub *hub) {
  return [[MVHubParts(hub) valueForKey:@"text"] componentsJoinedByString:@"|"];
}

static BOOL has(MVHub *hub, NSString *name) {
  return MVFindControl(hub.room.window.contentView, name) != nil;
}

/// A real click, and the one word it asked of the parent.
static NSDictionary *clicked(MVHub *hub, NSString *name) {
  [gAsked removeAllObjects];
  [hub pokeClick:name];
  MVPump(0.1);
  return gAsked.lastObject;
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
  NSString *words = wordsOf(hub);
  MVCheck(@"clients: till the first answer the page says it looks, and names no group that would stand empty", [words containsString:MVWord(@"Looking for AI clients on this Mac…")] && ![words containsString:MVWord(@"Not on This Mac")] && ![words containsString:MVWord(@"In a Browser")], words);
  NSProgressIndicator *spins = spinnerIn(hub.placeShown);
  MVCheck(@"clients: a spinner stands beside those words, and is heard as them", [spins.accessibilityLabel isEqual:MVWord(@"Looking for AI clients on this Mac…")], spins.accessibilityLabel);
  [hub showClients:MVTestClients()];
  MVPump(0.1);
  words = wordsOf(hub);
  MVCheck(@"clients: the answer takes its place", ![words containsString:MVWord(@"Looking for AI clients on this Mac…")] && [words containsString:MVWord(@"Not on This Mac")] && [words containsString:MVWord(@"In a Browser")], words);
}

static void checkStates(MVHub *hub) {
  for (NSString *name in @[@"test:One", @"remove:One", @"test:Two", @"remove:Two", @"add:Three", @"test:Six", @"add:Seven"]) MVCheck([@"clients: a row offers " stringByAppendingString:name], has(hub, name), nil);
  for (NSString *name in @[@"add:One", @"add:Two", @"test:Three", @"remove:Three", @"add:Four", @"remove:Four", @"test:Four", @"add:Five", @"test:Five", @"add:Six", @"remove:Six"]) MVCheck([@"clients: a row does not offer " stringByAppendingString:name], !has(hub, name), nil);
  NSString *words = wordsOf(hub);
  for (NSString *said in @[@"Last call 2 minutes ago", @"Added, restart it", @"Not added", @"Its settings file cannot be edited", @"Runs in a browser: nothing to add here", @"Five"]) MVCheck([@"clients: says " stringByAppendingString:said], [words containsString:MVWord(said)], words);
}

static void checkChange(MVHub *hub) {
  MVCheck(@"clients: Update goes by the lines too", [clicked(hub, @"add:Seven")[@"do"] isEqual:@"preview"], nil);
  MVCheck(@"clients: Add asks for the change first", [clicked(hub, @"add:Three")[@"do"] isEqual:@"preview"], nil);
  NSDictionary *preview = @{@"client": @"Three",
                            @"remove": @NO,
                            @"file": @"/x/three",
                            @"did": @"added",
                            @"backup": @YES,
                            @"lines": @[@"+ the line"]};
  [hub showClients:@{@"preview": preview}];
  MVCheck(@"clients: the lines stand before anything is done", [wordsOf(hub) containsString:@"+ the line"] && has(hub, @"apply:Three"), nil);
  MVCheck(@"clients: Cancel asks nothing, and takes the lines away", clicked(hub, @"cancel:Three") == nil && !has(hub, @"apply:Three"), nil);
  clicked(hub, @"add:Three");
  [hub showClients:@{@"preview": preview}];
  NSDictionary *change = clicked(hub, @"apply:Three");
  MVCheck(@"clients: the second click makes the change", [change[@"do"] isEqual:@"change"] && [change[@"client"] isEqual:@"Three"] && ![change[@"remove"] boolValue], nil);
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  rows[2] = @{@"name": @"Three",
              @"state": @"added",
              @"file": @"/x/three",
              @"undo": @YES};
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"],
                     @"done": @{@"client": @"Three", @"did": @"added", @"backup": @"/x/three.backup"}}];
  MVCheck(@"clients: what was done says so, with a way back", has(hub, @"undo:Three") && [wordsOf(hub) containsString:@"/x/three.backup"], wordsOf(hub));
  MVCheck(@"clients: Undo asks for it", [clicked(hub, @"undo:Three")[@"do"] isEqual:@"undo"], nil);
  [hub showClients:MVTestClients()];
  clicked(hub, @"remove:Two");
  [hub showClients:@{@"preview": @{@"client": @"Two", @"remove": @YES, @"file": @"/x/two", @"did": @"removed", @"lines": @[@"- the line"]}}];
  MVCheck(@"clients: Remove goes by the lines too", [clicked(hub, @"apply:Two")[@"remove"] boolValue], nil);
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
  clicked(hub, @"test:One");
  NSString *entry = @"Appdyno is in its settings file.", *server = @"It started, and lists 28 tools.", *call = @"Last call 2 minutes ago", *check = MVWord(@"To check:");
  NSArray *found = @[stepOf(@"ok", entry), stepOf(@"ok", server), stepOf(@"ok", call)];
  NSDictionary *going = stepOf(@"going", @"Reading the screen of iPhone 17…");
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"going": @YES, @"said": server, @"steps": [found arrayByAddingObject:going]}}];
  NSString *words = wordsOf(hub);
  MVCheck(@"clients: a test says each step as it is found, and what it does now beside a spinner", [words containsString:MVSentence(entry)] && [words containsString:MVSentence(server)] && [words containsString:MVSentence(going[@"said"])] && spinnerIn(page) != nil, words);
  MVCheck(@"clients: and is under way till its last step", !((NSButton *)MVFindControl(page, @"test:One")).enabled && ![words containsString:check], words);
  NSString *none = @"iPhone 17 is free. Its screen is not read yet.";
  NSMutableDictionary *free = [stepOf(@"open", none) mutableCopy];
  free[@"read"] = @"SIM-1";
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": [found arrayByAddingObject:free]}}];
  words = wordsOf(hub);
  MVCheck(@"clients: then it can be asked again, with a device whose screen is not read said as no failure", ((NSButton *)MVFindControl(page, @"test:One")).enabled && [words containsString:MVSentence(none)] && [words containsString:check] && spinnerIn(page) == nil, words);
  MVCheck(@"clients: a screen reader hears how it ended", [MVLastAnnounced() isEqual:MVSentence(server)], MVLastAnnounced());
  NSDictionary *asked = clicked(hub, @"read:One");
  MVCheck(@"clients: the screen of the device it named is read at a click, and that one alone", [asked[@"do"] isEqual:@"test"] && [asked[@"read"] isEqual:@"SIM-1"], asked.description);
  words = wordsOf(hub);
  MVCheck(@"clients: with what the test found left standing, and no second click", [words containsString:MVSentence(server)] && !has(hub, @"read:One") && !((NSButton *)MVFindControl(page, @"test:One")).enabled, words);
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @YES, @"said": server, @"next": @"", @"steps": [found arrayByAddingObject:stepOf(@"ok", @"It read the screen of iPhone 17.")]}}];
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  [rows addObject:@{@"name": @"Stranger", @"state": @"connected", @"lastSaid": @"2 minutes ago"}];
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"]}];
  MVCheck(@"clients: one that called and is on no list offers no Test, as it has no entry to try", [wordsOf(hub) containsString:@"Stranger"] && !has(hub, @"test:Stranger"), nil);
  [hub showClients:MVTestClients()];
}

static void checkTest(MVHub *hub) {
  checkStepLines();
  NSDictionary *test = clicked(hub, @"test:One");
  MVCheck(@"clients: Test asks for that client", [test[@"do"] isEqual:@"test"] && [test[@"client"] isEqual:@"One"], nil);
  NSButton *button = MVFindControl(hub.room.window.contentView, @"test:One");
  MVCheck(@"clients: a test under way says so and takes no second click", !button.enabled, nil);
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": @"It stopped before it answered.", @"next": @"Read what it said here, and run Doctor in Help.", @"tail": @"npm error boom"}}];
  NSString *words = wordsOf(hub);
  MVCheck(@"clients: a failed test says what it found and what to do next", [words containsString:MVWord(@"It stopped before it answered.")] && [words containsString:@"npm error boom"], words);
  checkSteps(hub);
  // an entry by name, which an app from the Dock cannot run: Update is on the line that says so, and shows what it writes
  NSString *byName = @"Its entry runs npx by name, and an app opened from the Dock cannot find it.";
  NSArray *failed = @[stepOf(@"ok", @"Appdyno is in its settings file."), stepOf(@"failed", byName), stepOf(@"ok", @"Last call 2 minutes ago")];
  [hub showClients:@{@"tested": @{@"client": @"One", @"ok": @NO, @"said": byName, @"next": @"Update writes its full path, then restart the client.", @"fix": @YES, @"steps": failed}}];
  NSDictionary *fix = clicked(hub, @"add:One");
  MVCheck(@"clients: a test that Update fixes offers it there, and it shows the lines first", [fix[@"do"] isEqual:@"preview"] && [fix[@"client"] isEqual:@"One"], [fix description]);
  button = MVFindControl(hub.room.window.contentView, @"test:Two");
  NSMutableArray *rows = [MVTestClients()[@"rows"] mutableCopy];
  NSMutableDictionary *later = [rows[0] mutableCopy];
  later[@"lastSaid"] = @"3 minutes ago";
  rows[0] = later;
  [hub showClients:@{@"rows": rows,
                     @"browser": @[@"Six"]}];
  MVCheck(@"clients: time going by draws no row again, and takes no button from a pointer", button.window != nil && [wordsOf(hub) containsString:MVWord(@"Last call 3 minutes ago")], [NSString stringWithFormat:@"Test still in its window %d: %@", button.window != nil, wordsOf(hub)]);
}

static void checkServer(MVHub *hub) {
  NSWindow *window = hub.room.window;
  MVCheck(@"server: Start asks for it", [clicked(hub, @"serverPower")[@"do"] isEqual:@"start"], nil);
  [hub showClients:@{@"rows": MVTestClients()[@"rows"],
                     @"browser": @[@"Six"],
                     @"server": @{@"starting": @YES}}];
  MVCheck(@"server: its token stands hidden", ![wordsOf(hub) containsString:@"the-token"], nil);
  MVCheck(@"server: Show asks for the token", [clicked(hub, @"showToken")[@"do"] isEqual:@"token"], nil);
  [hub showClients:@{@"token": @"the-token"}];
  MVCheck(@"server: and shows it", [wordsOf(hub) containsString:@"the-token"], nil);
  MVCheck(@"server: Hide asks nothing, and hides it", clicked(hub, @"showToken") == nil && ![wordsOf(hub) containsString:@"the-token"], nil);
  MVCheck(@"server: Copy asks for it, and does not show it", [clicked(hub, @"copyToken")[@"do"] isEqual:@"copyToken"], nil);
  [hub showClients:@{@"copy": @"the-token",
                     @"concealed": @YES}];
  MVCheck(@"server: a copied token is on the board, marked not to be kept", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"the-token"] && [MVPlaceBoard() stringForType:@"org.nspasteboard.ConcealedType"] != nil && ![wordsOf(hub) containsString:@"the-token"], nil);
  [hub showClients:@{@"rows": MVTestClients()[@"rows"],
                     @"browser": @[@"Six"],
                     @"server": @{@"address": @"http://127.0.0.1:1/mcp"}}];
  MVCheck(@"server: it says where it listens, in a window behind others too", [wordsOf(hub) containsString:MVWord(@"Listening on http://127.0.0.1:1/mcp")], wordsOf(hub));
  MVCheck(@"server: New Token asks for one", [clicked(hub, @"newToken")[@"do"] isEqual:@"renewToken"], nil);
  [hub pokeClick:@"copyAddress"];
  MVPump(0.1);
  MVCheck(@"server: Copy Address copies it", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"http://127.0.0.1:1/mcp"], nil);
  MVCheck(@"server: Stop asks for that", [clicked(hub, @"serverPower")[@"do"] isEqual:@"stop"], nil);
  [hub showClients:@{@"serverFailed": @"no port free"}];
  [hub showClients:MVTestClients()];
  [hub showClients:@{@"rows": @[@{@"name": @"", @"state": @"open", @"file": @"/x/none"}, @{@"name": @"\U0001F98A Fox", @"state": @"open", @"file": @"/x/fox"}],
                     @"browser": @[],
                     @"server": @{}}];
  MVCheck(@"clients: a client of no name, or of a letter two units long, still gets its row", has(hub, @"add:") && has(hub, @"add:\U0001F98A Fox"), wordsOf(hub));
  [hub showClients:MVTestClients()];
  MVTestTurkish(YES);
  [hub showClients:@{@"rows": @[@{@"name": @"Four", @"state": @"refused", @"file": @"/x/four", @"why": @"not JSON: Unexpected end of JSON input"}]}];
  MVCheck(@"clients: why a settings file cannot be edited is said in Turkish, with what the file's reader said", [wordsOf(hub) containsString:@"JSON değil: Unexpected end of JSON input"], wordsOf(hub));
  MVCheck(@"clients: and which file it is, with what a person does next", [wordsOf(hub) containsString:@"/x/four dosyasını düzeltin; Appdyno sonra buradan eklenebilir."], wordsOf(hub));
  MVTestTurkish(NO);
  [hub showClients:MVTestClients()];
  NSArray<NSString *> *alike = heardAlike(hub.placeShown);
  MVCheck(@"clients: a screen reader tells each client's buttons from the others'", !alike.count, [alike componentsJoinedByString:@", "]);
  MVCheck(@"server: why it could not start outlasts the next look", [wordsOf(hub) containsString:@"no port free"], wordsOf(hub));
  MVCheck(@"server: and goes with the next try", [clicked(hub, @"serverPower")[@"do"] isEqual:@"start"], nil);
  [hub showClients:MVTestClients()];
  MVCheck(@"server: nothing of it stands in a window that is gone", window != nil, nil);
}

static void checkHelp(MVHub *hub) {
  NSSplitViewItem *inspector = ((MVRoomView *)hub.room).slot.item;
  // where macOS posts no click, Help is chosen for what is read of it after
  if (!MVPokeRow(hub, @"Help")) MVChooseHubRowForSetUp(hub, @"Help");
  MVPump(0.2);
  MVCheckRowClick(@"help: a real click on its row takes the room", [hub.placeShown isKindOfClass:MVHelpPane.class], nil);
  MVCheck(@"help: it has no Inspector beside it", inspector.collapsed, nil);
  MVHelpPane *help = (MVHelpPane *)hub.placeShown;
  [help fillDevice:@{@"name": @"A Phone, Blue"} app:@"Some, App"];
  for (int card = 0; card < 5; card++) {
    [hub pokeClick:[NSString stringWithFormat:@"copyPrompt:%d", card]];
    MVPump(0.1);
    NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
    MVCheck([NSString stringWithFormat:@"help: card %d copies its prompt, with the device in it", card], [copied containsString:@"A Phone, Blue"], copied);
    if (card) MVCheck([NSString stringWithFormat:@"help: card %d names the app too", card], [copied containsString:@"Some, App"], copied);
  }
  [help fillOpen:MVPaneNetwork];
  NSArray<NSString *> *alike = heardAlike(help);
  MVCheck(@"help: a screen reader tells each of its buttons from the others", !alike.count, [alike componentsJoinedByString:@", "]);
  [help fillOpen:-1];
  [help fillDevice:nil app:nil];
  [hub pokeClick:@"copyPrompt:2"];
  MVPump(0.1);
  MVCheck(@"help: with no device a prompt still reads", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] containsString:MVWord(@"of my app")], nil);
  [hub showClients:MVTestClients()];
  NSString *words = wordsOf(hub);
  MVCheck(@"help: a client's own note stands on the cards it touches", [words containsString:MVSaid(@{@"en": @"It has 120 seconds.", @"tr": @"120 saniyesi var."})], words);
  for (NSString *word in @[@"could not judge", @"noisy", @"mirrored", @"modelled"]) MVCheck([@"help: says what this means: " stringByAppendingString:word], [words containsString:MVWord(word)], nil);
  MVCheck(@"help: Run Doctor asks for it", [clicked(hub, @"runDoctor")[@"do"] isEqual:@"doctor"], nil);
  [hub showClients:@{@"doctor": @[@{@"name": @"adb",
                                    @"ok": @NO,
                                    @"detail": @"not found",
                                    @"fix": @"get it"},
                                  @{@"name": @"node",
                                    @"ok": @YES,
                                    @"detail": @"22"}]}];
  MVPump(0.1);
  MVCheck(@"help: its checks stand there, with what to do", [wordsOf(hub) containsString:@"get it"], nil);
  NSMenu *bar = MVHubMenu(hub);
  NSMenuItem *item = [bar.itemArray.lastObject.submenu itemAtIndex:0];
  MVCheck(@"help: command-? opens it", [item.keyEquivalent isEqual:@"?"] && item.action == @selector(openHelp:), nil);
}

static void wordsUnder(NSView *view, NSMutableArray<NSString *> *into) {
  if ([view isKindOfClass:NSTextField.class]) [into addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) wordsUnder(sub, into);
}

/// Help began with what appdyno is, whatever a person had open as they asked for it: the pane they left leads it, with
/// what it is for and one thing to ask of it.
static void checkHelpOfOpen(MVHub *hub) {
  MVWindow *window = [[MVWindow alloc] initInRoom:hub.room];
  [window configure:@{@"title": @"Another Simulator",
                      @"look": @{}}];
  [window useToolbar];
  // the app a check before this one saw in front, which a prompt would name
  NSString *kept = MVFrontApp(), *keptId = MVFrontAppId();
  MVNoteFrontApp(nil, nil);
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVChooseHubRowForSetUp(hub, @"Another Simulator");
    MVPump(0.3);
    [hub.holder showPane:MVPaneNetwork];
    MVPump(0.1);
    [hub openHelp:nil];
    MVPump(0.3);
    MVHelpPane *help = (MVHelpPane *)hub.placeShown;
    NSView *open = MVViewNamed(help, @"helpOpen"), *prompts = MVFindControl(help, @"copyPrompt:0");
    NSMutableArray<NSString *> *read = [NSMutableArray array];
    if (open) wordsUnder(open, read);
    NSString *words = [read componentsJoinedByString:@"\n"];
    NSString *asked = MVFormat(@"%@, list the requests that failed %@ and what each was answered.", @[MVFormat(@"On %@", @[@"Another Simulator"]), MVWord(@"in my app")]);
    BOOL first = open && prompts && NSMinY([open convertRect:open.bounds toView:nil]) > NSMaxY([prompts convertRect:prompts.bounds toView:nil]);
    MVCheck([NSString stringWithFormat:@"help: the pane left open leads it, with what it is for and a thing to ask, in %@", turkish.boolValue ? @"Turkish" : @"English"], first && !open.hidden && [words containsString:MVWord(@"Network")] && [words containsString:MVWord(@"The app's requests as it makes them. Where this device cannot show them, it says what it needs.")] && [words containsString:asked], words);
    [hub pokeClick:@"copyPrompt:open"];
    MVPump(0.1);
    MVCheckRowClick(@"help: and its thing to ask is copied as it is read", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:asked], nil);
  }
  MVTestTurkish(NO);
  [window leave];
  MVNoteFrontApp(kept, keptId);
  // another page is no pane: Help says nothing of one left before it
  MVChooseHubRowForSetUp(hub, @"Goals");
  MVPump(0.3);
  [hub openHelp:nil];
  MVPump(0.3);
  MVCheck(@"help: opened from another page it leads with no pane", MVViewNamed(hub.placeShown, @"helpOpen").hiddenOrHasHiddenAncestor, nil);
  NSMutableArray<NSString *> *unsaid = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++)
    if ([MVHelpMeanings() indexOfObjectPassingTest:^BOOL(NSArray<NSString *> *pair, __unused NSUInteger at, __unused BOOL *stop) {
          return [pair.firstObject isEqual:MVWord(MVPaneTitle(pane))];
        }] == NSNotFound) [unsaid addObject:MVPaneTitle(pane)];
  MVCheck(@"help: says what each of the Inspector's panes is for", !unsaid.count, [unsaid componentsJoinedByString:@", "]);
}

static void checkSidebar(MVHub *hub) {
  NSSplitViewItem *inspector = ((MVRoomView *)hub.room).slot.item;
  NSDictionary *off = @{@"id": @"s", @"serial": @"s", @"kind": @"simulator", @"state": @"stopped", @"name": @"A Simulator"};
  NSDictionary *up = @{@"id": @"u", @"serial": @"u", @"kind": @"simulator", @"state": @"running", @"name": @"Another Simulator"};
  [hub show:@{@"devices": @[off, up]}];
  MVPump(0.3);
  MVCheck(@"sidebar: a list changing behind a place leaves it standing", hub.placeShown != nil && hub.chosen == nil, nil);
  MVChooseHubRowForSetUp(hub, @"Another Simulator");
  MVPump(0.3);
  MVCheck(@"sidebar: a device takes the room back, with its Inspector", hub.placeShown == nil && [hub.chosen isEqual:@"u"] && !inspector.collapsed, hub.chosen);
  checkHelpOfOpen(hub);
}

/// A test's click on a row, as the device suites send it to a hub that is never key: it chooses the row as a person's
/// does, and the answer says whether it did, which a row of a kind with none does not.
static void checkRowClick(MVHub *hub) {
  if (!MVMayClick()) return MVSkip(@"sidebar: a real click on a row of a window that is not key chooses it, and its answer says so", MVClicksRefusedWhy);
  __block NSDictionary *said;
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"clicked"]) said = message;
  });
  BOOL (^answered)(void) = ^BOOL {
    return said != nil;
  };
  NSWindow *window = [hub valueForKey:@"_window"];
  BOOL key = window.isKeyWindow;
  [hub poke:@{@"clickRow": @"Help"}];
  MVPumpUntil(4, answered);
  BOOL keyChosen = window.isKeyWindow;
  MVCheck(@"sidebar: a real click on a row of a window that is not key chooses it, and its answer says so", [said[@"chosen"] isEqual:@YES] && [hub.placeShown isKindOfClass:MVHelpPane.class], said.description);
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVPump(0.3);
  said = nil;
  [hub poke:@{@"clickRow": @"No emulator yet"}];
  MVPumpUntil(4, answered);
  MVCheck(@"sidebar: a click that leaves its row unchosen answers so", [said[@"found"] isEqual:@YES] && [said[@"chosen"] isEqual:@NO] && [hub.placeShown isKindOfClass:MVHelpPane.class], said.description);
  MVCheck(@"sidebar: a row's click leaves the window key or not as it found it, whether it chose the row or ran out of time", keyChosen == key && window.isKeyWindow == key, nil);
  MVTapEmits(nil);
}

void MVCheckPlaces(void) {
  MVPlaceBehind(YES);
  gAsked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    if (![@[@"list", @"connect", @"apps", @"pool"] containsObject:message[@"do"]]) [gAsked addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[]}];
  MVPump(0.2);
  if (!MVPokeRow(hub, @"AI Clients")) MVChooseHubRowForSetUp(hub, @"AI Clients");
  MVPump(0.2);
  MVCheckRowClick(@"clients: a real click on its row takes the room", [hub.placeShown isKindOfClass:MVClientsPane.class], nil);
  checkLooking(hub);
  checkStates(hub);
  checkChange(hub);
  checkTest(hub);
  checkServer(hub);
  checkHelp(hub);
  checkSidebar(hub);
  checkRowClick(hub);
  MVTapAsks(nil);
  MVCheckOneAct();
  MVCheckHubPages();
}
