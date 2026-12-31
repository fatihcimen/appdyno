// A page has one main act at most, the filled button, and it is what a person does next; one act has one name on every
// page; and what a page says stands in a person's words, whole: Connect a Phone, Goals, Help, the welcome and AI Clients.
#import "FirstRun.h"
#import "HubHelpParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

static NSArray<NSView *> *shownUnder(NSView *view) {
  NSMutableArray<NSView *> *all = [NSMutableArray arrayWithObject:view];
  for (NSUInteger at = 0; at < all.count; at++)
    for (NSView *sub in all[at].subviews)
      if (!sub.hidden) [all addObject:sub];
  return all;
}

/// The names of the filled buttons that show under a view.
static NSString *filledIn(NSView *view) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSView *one in shownUnder(view))
    if ([one isKindOfClass:MVAccentButton.class] && !((MVAccentButton *)one).quiet) [names addObject:one.identifier ?: @"?"];
  return [names componentsJoinedByString:@" "];
}

static NSString *wordsIn(NSView *view) {
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  for (NSView *one in shownUnder(view))
    if ([one isKindOfClass:NSTextField.class]) [words addObject:((NSTextField *)one).stringValue];
  return [words componentsJoinedByString:@"|"];
}

static NSDictionary *step(NSString *id, BOOL done) {
  return @{@"id": id,
           @"done": @(done),
           @"sees": @YES};
}

/// Build Helper App had the colour while the phone still waited to trust this Mac: pressed first, it could not end.
static void checkConnect(MVHub *hub) {
  [hub goTo:@"Connect a Phone"];
  NSArray<NSString *> *all = @[@"trust", @"developer-mode", @"signing", @"trust-developer"];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSUInteger now = 0; now <= all.count; now++) {
    NSMutableArray<NSDictionary *> *steps = [NSMutableArray array];
    [all enumerateObjectsUsingBlock:^(NSString *id, NSUInteger at, __unused BOOL *stop) {
      [steps addObject:step(id, at < now)];
    }];
    [hub showClients:@{@"connect": @{@"hand": @"ios",
                                     @"maker": @"apple",
                                     @"ready": @(now == all.count),
                                     @"name": @"Test iPhone",
                                     @"steps": steps}}];
    [said addObject:[NSString stringWithFormat:@"%@: %@", now < all.count ? all[now] : @"ready", filledIn(hub.placeShown)]];
  }
  NSString *found = [said componentsJoinedByString:@", "];
  MVCheck(@"acts: Connect a Phone fills Build Helper App at its own step, Open once the phone is ready, and nothing while the act is on the phone", [found isEqual:@"trust: , developer-mode: , signing: run:runner, trust-developer: , ready: openPhone"], found);
  [hub showClients:@{@"connect": @{@"steps": @[]}}];
}

static void checkGoals(MVHub *hub) {
  [hub goTo:@"Goals"];
  MVPumpUntil(5, ^BOOL {
    return MVFindControl(hub.placeShown, @"goal:make_regression_test") != nil;
  });
  NSString *found = filledIn(hub.placeShown);
  MVCheck(@"acts: Goals is a page of equal choices, and fills none of their buttons", MVFindControl(hub.placeShown, @"goal:make_regression_test") && !found.length, found);
}

/// Copy was blue, violet and pink by its card, a colour that said nothing, over a line of an agent's tools.
static void checkHelp(MVHub *hub) {
  [hub goTo:@"Help"];
  // its cards come a pass each, which a busy Mac takes longer over than any fixed wait
  MVPump(0.3);
  MVPumpUntil(5, ^BOOL {
    return !MVPassesDue();
  });
  MVHelpPane *help = (MVHelpPane *)hub.placeShown;
  NSUInteger copies = 0, coloured = 0;
  for (NSView *one in shownUnder(help)) {
    if (![one.identifier hasPrefix:@"copyPrompt:"]) continue;
    copies++;
    if (((MVAccentButton *)one).hue) coloured++;
  }
  NSString *words = wordsIn(help);
  NSRange tool = [words rangeOfString:@"\\b[a-z]+_[a-z_]+\\b" options:NSRegularExpressionSearch];
  MVCheck(@"acts: Help's Copy looks the same on each card", copies == 5 && !coloured, [NSString stringWithFormat:@"%lu, %lu of them in a colour of their own", (unsigned long)copies, (unsigned long)coloured]);
  MVCheck(@"acts: Help names no tool of an agent's", tool.location == NSNotFound, tool.location == NSNotFound ? nil : [words substringWithRange:tool]);
  // Doctor's line in full, and as it said it, in Turkish too
  NSString *detail = @"/Applications/Some Folder of a Person/Another Folder/Android/sdk/platform-tools/adb is version 34.0.4, and 35.0.0 or later is needed";
  MVTestTurkish(YES);
  [hub showClients:@{@"doctor": @[@{@"name": @"adb",
                                    @"ok": @NO,
                                    @"detail": detail,
                                    @"fix": @""}]}];
  MVPump(0.1);
  [help layoutSubtreeIfNeeded];
  MVTestTurkish(NO);
  NSString *line = [@"adb: " stringByAppendingString:detail];
  NSTextField *field = nil;
  for (NSView *one in shownUnder(help))
    if ([one isKindOfClass:NSTextField.class] && [((NSTextField *)one).stringValue isEqual:line]) field = (NSTextField *)one;
  double needs = [field.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(field.bounds), 10000)].height, high = NSHeight(field.bounds);
  MVCheck(@"acts: what Doctor found stands whole, past one line, in its own words", field && high >= needs - 0.5 && high > 20 && field.maximumNumberOfLines == 0, [NSString stringWithFormat:@"%.0f of %.0f pt, %ld lines at most", high, needs, (long)field.maximumNumberOfLines]);
}

/// The way to AI Clients goes by one name wherever it stands, and the welcome says what the app is for.
static void checkNames(MVHub *hub) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  [hub goTo:@"Connect a Phone"];
  for (NSString *name in @[@"startClients", @"toClients"]) [names addObject:MVFindControl(hub.placeShown, name).title ?: @"none"];
  [hub openWelcome:nil];
  NSView *page = hub.placeShown;
  [names addObject:MVFindControl(page, @"welcomeClients").title ?: @"none"];
  BOOL alike = names.count == 3;
  for (NSString *name in names) alike = alike && [name isEqual:MVWord(@"Open AI Clients")];
  MVCheck(@"acts: the way to AI Clients has one name on every page", alike, [names componentsJoinedByString:@" | "]);
  NSString *words = wordsIn(page);
  MVCheck(@"acts: the welcome says what the app is for, over its steps", [words containsString:MVWord(@"Your simulators, emulators and phones in one window, for you and your AI client.")] && [words containsString:MVWord(@"Get Started")] && ![words containsString:@"three steps"], words);
  [hub skipWelcome:nil];
}

/// With no client on this Mac the page says so where they would stand; what is not here stands by its names, never empty.
static void checkNoClients(MVHub *hub) {
  [hub goTo:@"AI Clients"];
  // the page's parts come a pass after another, its server last: on a slow Mac not within a fifth of a second
  MVPumpUntil(5, ^BOOL {
    return [wordsIn(hub.placeShown) containsString:MVWord(@"HTTP Server")];
  });
  NSString *none = MVWord(@"No AI client found on this Mac."), *here = MVWord(@"On This Mac"), *away = MVWord(@"Not on This Mac");
  [hub showClients:@{@"rows": @[@{@"name": @"Five", @"state": @"absent"}],
                     @"browser": @[],
                     @"server": @{}}];
  NSString *some = wordsIn(hub.placeShown);
  [hub showClients:@{@"rows": @[],
                     @"browser": @[],
                     @"server": @{}}];
  NSString *nothing = wordsIn(hub.placeShown);
  [hub showClients:MVTestClients()];
  NSString *found = wordsIn(hub.placeShown);
  MVCheck(@"acts: with no AI client found the page says so under its heading, and names those it knows of", [some containsString:none] && [some containsString:here] && [some containsString:away] && [some containsString:@"Five"], some);
  MVCheck(@"acts: a group with nothing to name does not stand, nor its note alone", [nothing containsString:none] && ![nothing containsString:away] && ![nothing containsString:MVWord(@"Open one once, and it comes up above.")], nothing);
  MVCheck(@"acts: with clients found it says no more that there is none", ![found containsString:none] && [found containsString:here], found);
  MVCheck(@"acts: the server has a name", [found containsString:MVWord(@"HTTP Server")], found);
}

/// One press adds this server to every client that has it not: offered where there are several, and it shows the lines
/// first. It stood on Tools, two pages from the clients it is about.
static void checkAddAll(MVHub *hub) {
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    if ([message[@"do"] isEqual:@"run"]) [asked addObject:message];
  });
  NSDictionary * (^client)(NSString *, NSString *) = ^(NSString *name, NSString *state) {
    return @{@"name": name,
             @"state": state,
             @"file": [@"/x/" stringByAppendingString:name]};
  };
  NSButton * (^button)(void) = ^NSButton * {
    NSButton *found = MVFindControl(hub.placeShown, @"run:clients-preview");
    return found.hiddenOrHasHiddenAncestor ? nil : found;
  };
  [hub goTo:@"AI Clients"];
  [hub showClients:@{@"rows": @[client(@"One", @"open"), client(@"Two", @"connected")],
                     @"browser": @[],
                     @"server": @{}}];
  BOOL one = button() == nil;
  [hub showClients:@{@"rows": @[client(@"One", @"open"), client(@"Two", @"open")],
                     @"browser": @[],
                     @"server": @{}}];
  MVPump(0.05);
  [hub pokeClick:@"run:clients-preview"];
  MVPump(0.05);
  MVCheck(@"acts: Add to All stands under the clients where more than one waits to be added, and shows the lines first", one && button() && [asked.lastObject[@"name"] isEqual:@"clients-preview"], [asked.lastObject description]);
  [hub showClients:@{@"run": @{@"name": @"clients-preview", @"started": @YES, @"command": @"appdyno install --dry-run"}}];
  [hub showClients:@{@"run": @{@"name": @"clients-preview", @"text": @"+ a line\n", @"code": @0}}];
  MVPump(0.05);
  BOOL shows = [wordsIn(hub.placeShown) containsString:@"+ a line"] && [button().title isEqual:MVWord(@"Add to All")];
  [hub pokeClick:@"run:clients-preview"];
  MVPump(0.05);
  MVCheck(@"acts: the same button then adds them", shows && [asked.lastObject[@"name"] isEqual:@"clients"], [asked.lastObject description]);
  [hub showClients:@{@"run": @{@"name": @"clients", @"started": @YES, @"command": @"appdyno install --yes"}}];
  [hub showClients:@{@"run": @{@"name": @"clients", @"code": @0}}];
  [hub showClients:@{@"rows": @[client(@"One", @"added"), client(@"Two", @"added")],
                     @"browser": @[],
                     @"server": @{}}];
  MVPump(0.05);
  BOOL told = button() && [wordsIn(hub.placeShown) containsString:MVWord(@"Added to your clients.")];
  [hub goTo:@"Help"];
  [hub goTo:@"AI Clients"];
  [hub showClients:@{@"rows": @[client(@"One", @"added"), client(@"Two", @"added")],
                     @"browser": @[],
                     @"server": @{}}];
  MVCheck(@"acts: what came of it stands while the page does, and with none left to add the row goes", told && !button(), nil);
  MVTapAsks(nil);
}

void MVCheckOneAct(void) {
  MVTapEmits(^(__unused NSDictionary *message){});
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"off", @"simulator", @"stopped")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  MVResetFirstRun();
  checkConnect(hub);
  checkGoals(hub);
  checkHelp(hub);
  checkNames(hub);
  checkNoClients(hub);
  checkAddAll(hub);
  MVResetFirstRun();
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}
