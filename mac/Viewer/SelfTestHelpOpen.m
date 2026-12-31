// Help opened from a pane of a device's Inspector: what the pane left open is for leads it. And from AI Clients, by a
// client just added, whose next step it is.
#import "HubHelpParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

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

/// A client just added was told to restart and no more: what to do then stands under it, with the way to the prompts, till
/// it has called. One that called had the words to restart it still, as if it had not. What was done stands all along,
/// with Undo and its backup; and a call made before it was added says nothing of a restart.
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
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    // the sidebar's rows keep the language the hub was made in
    MVTestTurkish(NO);
    [hub goTo:@"AI Clients"];
    MVTestTurkish(turkish.boolValue);
    MVPump(0.3);
    [hub showClients:told(@"open", @{})];
    if (MVFindControl(hub.placeShown, @"prompts:Newcomer")) [wrong addObject:@"offered before it was added"];
    // whether it asks before a tool now is the parent's to say, in either language
    NSDictionary *allows = @{@"en": @"It runs the tools unasked.", @"tr": @"Araçları sormadan çalıştırır."};
    [hub showClients:told(@"added", @{@"done": @{@"client": @"Newcomer", @"did": @"added", @"allows": allows}})];
    NSString *words = clientsSaid(hub);
    if (![words containsString:MVWord(@"Added. Restart it to see the change.")] || ![words containsString:MVWord(@"Then ask it for something: Help has prompts to copy.")] || ![words containsString:MVSaid(allows)]) [wrong addObject:words];
    [hub pokeClick:@"prompts:Newcomer"];
    MVPump(0.3);
    if (![hub.placeShown isKindOfClass:MVHelpPane.class] || !MVFindControl(hub.placeShown, @"copyPrompt:0")) [wrong addObject:[NSString stringWithFormat:@"led to %@", hub.placeShown.class]];
  }
  MVTestTurkish(NO);
  MVCheckRowClick(@"help: a client just added says what comes after its restart, and leads to the prompts here, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  [hub goTo:@"AI Clients"];
  MVPump(0.3);
  // one updated while it was in use has not restarted yet, whatever it called before
  [hub showClients:told(@"added", @{@"done": @{@"client": @"Regular", @"did": @"replaced"}})];
  NSString *restart = MVWord(@"Added. Restart it to see the change.");
  BOOL (^stands)(void) = ^{
    return (BOOL)(MVFindControl(hub.placeShown, @"undo:Newcomer") && [clientsSaid(hub) containsString:@"/x/new.backup"]);
  };
  BOOL (^leads)(void) = ^{
    return (BOOL)([clientsSaid(hub) containsString:restart] && MVFindControl(hub.placeShown, @"prompts:Newcomer"));
  };
  NSDictionary *done = @{@"done": @{@"client": @"Newcomer", @"did": @"added", @"backup": @"/x/new.backup"}};
  [hub showClients:told(@"added", done)];
  BOOL waited = leads() && stands();
  last = since;
  [hub showClients:told(@"connected", @{})];
  NSString *words = clientsSaid(hub);
  MVCheck(@"clients: one that has called since it was added is told no more to restart, and one updated is", waited && ![words containsString:restart] && !MVFindControl(hub.placeShown, @"prompts:Newcomer") && [words containsString:MVWord(@"Updated. Restart it to see the change.")], words);
  MVCheck(@"clients: and what was added stands, with Undo and its backup", stands() && [words containsString:MVWord(@"Added.")], words);
  // its entry was taken out by hand, and added here again: the call on record is of the time before
  last = before;
  [hub showClients:told(@"connected", done)];
  [hub showClients:told(@"connected", @{})];
  BOOL old = leads();
  last = since;
  [hub showClients:told(@"connected", @{})];
  MVCheck(@"clients: a call from before it was added is no restart, and the first one after it is", old && !leads() && stands(), clientsSaid(hub));
}

/// Help began with what appdyno is, whatever a person had open as they asked for it: the pane they left leads it, with
/// what it is for and one thing to ask of it.
void MVCheckHelpOfOpen(MVHub *hub) {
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
  checkOfAdded(hub);
}
