// Help opened from a pane of a device's Inspector: what the pane left open is for leads it. And from AI Clients, by a
// client just added, whose next step it is.
#import "HelpSearch.h"
#import "HubHelpParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPlaces.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

/// The search of the menu bar's Help: "mock", which no menu says, finds what it is called here and opens its page.
static void checkSearch(void) {
  id<NSUserInterfaceItemSearching> search = MVHelpSearch();
  NSArray * (^found)(NSString *) = ^(NSString *typed) {
    __block NSArray *items = nil;
    [search searchForItemsWithSearchString:typed
                               resultLimit:10
                        matchedItemHandler:^(NSArray *all) {
                          items = all;
                        }];
    return items;
  };
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *typed in @[@"mock", @"Mock ", @"MOC", @"sahte"])
    if (found(typed).count != 1) [wrong addObject:typed];
  for (NSString *typed in @[@"", @"m", @"mockery", @"rule"])
    if (!found(typed) || found(typed).count) [wrong addObject:[NSString stringWithFormat:@"`%@` found", typed]];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    id item = found(@"mock").firstObject;
    NSString *title = [search localizedTitlesForItem:item].firstObject;
    [search performActionForItem:item];
    NSURL *page = MVLastOpened() ? [NSURL URLWithString:MVLastOpened()] : nil;
    if (![title isEqual:turkish.boolValue ? @"Bir İsteği Kendiniz Yanıtlayın (Mock)" : @"Answer a Request Yourself (Mock)"] || ![page.lastPathComponent isEqual:turkish.boolValue ? @"network-window.tr.md" : @"network-window.md"] || !page.fragment.length) [wrong addObject:[NSString stringWithFormat:@"%@ opens %@", title, MVLastOpened()]];
  }
  MVTestTurkish(NO);
  MVCheck(@"help: the menu bar's search finds how to answer a request yourself by the word mock, and opens its page, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

static void wordsUnder(NSView *view, NSMutableArray<NSString *> *into) {
  if ([view isKindOfClass:NSTextField.class]) [into addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) wordsUnder(sub, into);
}

/// The words of AI Clients as it stands.
static NSString *clientsSaid(MVHub *hub) {
  NSMutableArray<NSString *> *read = [NSMutableArray array];
  if (hub.placeShown) wordsUnder(hub.placeShown, read);
  return [read componentsJoinedByString:@"\n"];
}

/// A client just added was told to restart and no more: what to do then stands under it till it has called. One that called
/// had the words to restart it still, as if it had not. A call made before it was added says nothing of a restart.
static void checkOfAdded(MVHub *hub) {
  NSString *before = @"2026-12-01T09:00:00.000Z", *since = @"2026-12-02T09:00:00.000Z";
  __block NSString *last = nil;
  NSDictionary * (^told)(NSString *, NSDictionary *) = ^(NSString *state, NSDictionary *more) {
    NSMutableDictionary *all = [@{@"rows": @[@{@"name": @"Newcomer",
                                               @"state": state,
                                               @"file": @"/x/new",
                                               @"last": last ?: NSNull.null,
                                               @"check": @{@"en": @"See its log.", @"tr": @"Log'una bakın."},
                                               @"undo": @YES},
                                             @{@"name": @"Regular", @"state": @"connected", @"file": @"/x/regular", @"lastSaid": @"1 hour ago"}],
                                  @"browser": @[],
                                  @"server": @{}} mutableCopy];
    [all addEntriesFromDictionary:more];
    return all;
  };
  NSString *next = @"Then paste one of the requests on this page into it.", *restart = MVWord(@"Added. Restart it to see the change.");
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  [hub goTo:@"AI Clients"];
  MVPump(0.3);
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [hub showClients:told(@"open", @{})];
    if ([clientsSaid(hub) containsString:MVWord(next)]) [wrong addObject:@"said before it was added"];
    // whether it asks before a tool now is the parent's to say, in either language
    NSDictionary *allows = @{@"en": @"It runs the tools unasked.", @"tr": @"Araçları sormadan çalıştırır."};
    [hub showClients:told(@"added", @{@"done": @{@"client": @"Newcomer", @"did": @"added", @"allows": allows}})];
    NSString *words = clientsSaid(hub);
    if (![words containsString:MVWord(@"Added. Restart it to see the change.")] || ![words containsString:MVWord(next)] || ![words containsString:MVSaid(allows)]) [wrong addObject:words];
  }
  MVTestTurkish(NO);
  MVCheck(@"clients: one just added says what comes after its restart, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  // one updated while it was in use has not restarted yet, whatever it called before
  [hub showClients:told(@"added", @{@"done": @{@"client": @"Regular", @"did": @"replaced"}})];
  BOOL (^leads)(void) = ^{
    NSString *words = clientsSaid(hub);
    return (BOOL)([words containsString:restart] && [words containsString:MVWord(next)] && MVFindControl(hub.placeShown, @"undo:Newcomer"));
  };
  NSDictionary *done = @{@"done": @{@"client": @"Newcomer", @"did": @"added"}};
  [hub showClients:told(@"added", done)];
  BOOL waited = leads();
  last = since;
  [hub showClients:told(@"connected", @{})];
  NSString *words = clientsSaid(hub);
  MVCheck(@"clients: one that has called since it was added is told no more to restart, and one updated is", waited && ![words containsString:restart] && ![words containsString:MVWord(next)] && [words containsString:MVWord(@"Updated. Restart it to see the change.")], words);
  MVCheck(@"clients: and its Undo stands under its ⋯ from then on", !MVFindControl(hub.placeShown, @"undo:Newcomer") && MVFindMenuItem(hub.placeShown, @"undo:Newcomer").enabled, nil);
  // its entry was taken out by hand, and added here again: the call on record is of the time before
  last = before;
  [hub showClients:told(@"connected", done)];
  [hub showClients:told(@"connected", @{})];
  BOOL old = leads();
  last = since;
  [hub showClients:told(@"connected", @{})];
  MVCheck(@"clients: a call from before it was added is no restart, and the first one after it is", old && !leads(), clientsSaid(hub));
  // a person comes back to the page: what still asks a restart of them stands, and what is over does not
  [hub showClients:told(@"connected", @{@"tested": @{@"client": @"Newcomer", @"ok": @YES, @"said": @"It started, and lists 28 tools."}})];
  BOOL tested = [clientsSaid(hub) containsString:MVWord(@"It started, and lists 28 tools.")];
  [hub goTo:@"Help"];
  [hub goTo:@"AI Clients"];
  MVPump(0.3);
  words = clientsSaid(hub);
  MVCheck(@"clients: come back to, the page has a restart still to do, and no test that is over", tested && ![words containsString:MVWord(@"It started, and lists 28 tools.")] && [words containsString:MVWord(@"Updated. Restart it to see the change.")], words);
}

/// Help was one page of everything it had to say, some fifty lines to read for one: its topics are rows of their names
/// now, and what a topic says stands under it once it is opened.
static void checkTopics(MVHub *hub) {
  NSArray<NSArray<NSString *> *> *topics = @[
    @[@"helpPhone", @"My phone is not in the list", @"Connect a Phone looks at the phone as you plug it in, and shows the next step."],
    @[@"helpDrops", @"The connection drops", @"If a phone keeps dropping, try another cable, or another port of this Mac."],
    @[@"helpRequests", @"Requests do not show", @"Only the host is shown"],
    @[@"helpClient", @"The AI does not see the device", @"no connected device this server may drive"],
    @[@"helpPanels", @"What each panel shows", @"The app's own views in 3D, and what places the one chosen."],
    @[@"helpNumbers", @"What the numbers mean", @"The share of frames that came late while scrolling."],
    @[@"helpKeys", @"Keyboard shortcuts", @"Edit › Search Devices. Return chooses the first one found."],
    @[@"helpApp", @"What Appdyno does", @"Everything runs on this Mac, with no account and no telemetry."],
  ];
  [hub goTo:@"Help"];
  MVPump(0.3);
  MVPumpUntil(5, ^BOOL {
    return !MVPassesDue();
  });
  NSString *closed = MVPlaceSays(hub);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray<NSString *> *topic in topics) {
    if (![closed containsString:MVWord(topic[1])]) [wrong addObject:[@"not named: " stringByAppendingString:topic[1]]];
    if ([closed containsString:MVWord(topic[2])]) [wrong addObject:[@"said while closed: " stringByAppendingString:topic[2]]];
  }
  MVCheck(@"help: its topics stand closed, each by its name", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  [wrong removeAllObjects];
  for (NSArray<NSString *> *topic in topics) {
    [hub pokeClick:topic[0]];
    MVPump(0.05);
    if (![MVPlaceSays(hub) containsString:MVWord(topic[2])]) [wrong addObject:[@"not said: " stringByAppendingString:topic[2]]];
  }
  MVCheck(@"help: one opened says what it holds, in place", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  NSArray<NSString *> *alike = MVHeardAlike(hub.placeShown);
  MVCheck(@"help: with every topic open a screen reader still tells each button from the others", !alike.count, [alike componentsJoinedByString:@", "]);
  for (NSArray<NSString *> *topic in topics) [hub pokeClick:topic[0]];
  MVPump(0.05);
  MVCheck(@"help: and closed again they are names alone", [MVPlaceSays(hub) isEqual:closed], MVPlaceSays(hub));
  // where a topic's answer is a page of the app's, the way there stands in it
  NSDictionary<NSString *, NSArray *> *ways = @{@"helpPhone": @[@"helpConnect", MVConnectPane.class],
                                                @"helpClient": @[@"helpClients", MVClientsPane.class]};
  for (NSString *topic in ways) {
    [hub goTo:@"Help"];
    MVPump(0.1);
    [hub pokeClick:topic];
    MVPump(0.05);
    [hub pokeClick:ways[topic][0]];
    MVPump(0.2);
    MVCheckRowClick([@"help: a topic leads to the page that answers it: " stringByAppendingString:topic], [hub.placeShown isKindOfClass:ways[topic][1]], hub.placeShown.className);
    [hub goTo:@"Help"];
    MVPump(0.1);
    [hub pokeClick:topic];
  }
}

/// What a check of this Mac found: what is wrong first, and what is fine put away under one line.
static void checkFound(MVHub *hub) {
  [hub goTo:@"Help"];
  MVPump(0.3);
  NSDictionary *node = @{@"name": @"node",
                         @"ok": @YES,
                         @"detail": @"v22.1.0"},
               *xcode = @{@"name": @"xcode",
                          @"ok": @YES,
                          @"detail": @"Xcode 27.2"};
  NSDictionary *disk = @{@"name": @"disk",
                         @"ok": @NO,
                         @"warn": @YES,
                         @"detail": @"4 GB free"},
               *adb = @{@"name": @"adb",
                        @"ok": @NO,
                        @"detail": @"not found",
                        @"fix": @"get it"};
  [hub showClients:@{@"doctor": @[node, disk, xcode, adb]}];
  MVPump(0.1);
  NSString *words = MVPlaceSays(hub);
  NSUInteger wrong = [words rangeOfString:@"adb: not found"].location, warned = [words rangeOfString:@"disk: 4 GB free"].location;
  MVCheck(@"help: what is wrong leads what was found, then what is only warned of", wrong < warned && warned != NSNotFound, words);
  MVCheck(@"help: and what is fine is one line of names", [words containsString:@"node, xcode"] && ![words containsString:@"v22.1.0"] && ![words containsString:MVWord(@"Nothing is missing.")], words);
  [hub pokeClick:@"foldFine"];
  MVPump(0.05);
  MVCheck(@"help: which opens to each in full", [MVPlaceSays(hub) containsString:@"node: v22.1.0"], MVPlaceSays(hub));
  [hub showClients:@{@"doctor": @[node, xcode]}];
  MVPump(0.1);
  MVCheck(@"help: with nothing wrong it says so", [MVPlaceSays(hub) containsString:MVWord(@"Nothing is missing.")], MVPlaceSays(hub));
}

/// Help began with what appdyno is, whatever a person had open as they asked for it: the pane they left leads it, with
/// what it is for and one thing to ask of it.
void MVCheckHelpOfOpen(MVHub *hub) {
  MVWindow *window = [[MVWindow alloc] initInRoom:hub.room];
  [window configure:@{@"title": @"Another Simulator",
                      @"stage": @"u",
                      @"look": @{}}];
  [window useToolbar];
  checkSearch();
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
    NSView *open = MVViewNamed(help, @"helpOpen"), *doctor = MVFindControl(help, @"runDoctor");
    NSMutableArray<NSString *> *read = [NSMutableArray array];
    if (open) wordsUnder(open, read);
    NSString *words = [read componentsJoinedByString:@"\n"];
    NSString *asked = MVFormat(@"%@, list the requests that failed %@ and what each was answered.", @[MVFormat(@"On %@", @[@"Another Simulator"]), MVWord(@"in my app")]);
    BOOL first = open && doctor && NSMinY([open convertRect:open.bounds toView:nil]) > NSMaxY([doctor convertRect:doctor.bounds toView:nil]);
    MVCheck([NSString stringWithFormat:@"help: the pane left open leads it, with what it is for and a thing to ask, in %@", turkish.boolValue ? @"Turkish" : @"English"], first && !open.hidden && [words containsString:MVWord(@"Network")] && [words containsString:MVWord(@"The app's requests as it makes them. Where this device cannot show them, it says what it needs.")] && [words containsString:[NSString stringWithFormat:@"“%@”", asked]], words);
    [hub pokeClick:@"copyPrompt:open"];
    MVPump(0.1);
    MVCheckRowClick(@"help: and its thing to ask is copied without the quotes it stands in", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:asked], nil);
  }
  MVTestTurkish(NO);
  [window leave];
  MVNoteFrontApp(kept, keptId);
  // another page is no pane: Help says nothing of one left before it
  MVChooseHubRowForSetUp(hub, @"Tests");
  MVPump(0.3);
  [hub openHelp:nil];
  MVPump(0.3);
  MVCheck(@"help: opened from another page it leads with no pane", MVViewNamed(hub.placeShown, @"helpOpen").hiddenOrHasHiddenAncestor, nil);
  NSMutableArray<NSString *> *unsaid = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++)
    if ([MVHelpPanels() indexOfObjectPassingTest:^BOOL(NSArray<NSString *> *pair, __unused NSUInteger at, __unused BOOL *stop) {
          return [pair.firstObject isEqual:MVWord(MVPaneTitle(pane))];
        }] == NSNotFound) [unsaid addObject:MVPaneTitle(pane)];
  MVCheck(@"help: says what each of the Inspector's panes is for", !unsaid.count, [unsaid componentsJoinedByString:@", "]);
  checkTopics(hub);
  checkFound(hub);
  checkOfAdded(hub);
}

void MVSweepTopics(MVHub *hub, NSWindow *window) {
  for (NSString *topic in @[@"helpPhone", @"helpNumbers"]) [hub pokeClick:topic];
  MVPump(0.05);
  MVSweepLook(window, @"hub: Help, two topics open");
}
