// Tests in a hub kept behind, with no parent: what its first page shows and asks with nothing chosen, with a device and
// with results, and what a press leads to. Each press is a real click through the window's hit testing.
#import "SelfTestTestsPage.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "Words.h"

@implementation MVTestsHeard
- (nullable NSDictionary *)asked:(NSString *)what {
  for (NSDictionary *one in self.asks.reverseObjectEnumerator)
    if ([one[@"do"] isEqual:what]) return one;
  return nil;
}
- (NSArray<NSDictionary *> *)goals {
  return [self.sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'path'"]];
}
- (void)forget {
  [self.asks removeAllObjects];
  [self.sent removeAllObjects];
}
@end

MVTestsHeard *MVHearTests(void) {
  MVTestsHeard *heard = [MVTestsHeard new];
  heard.asks = [NSMutableArray array];
  heard.sent = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    [heard.asks addObject:message];
  });
  MVTapEmits(^(NSDictionary *message) {
    [heard.sent addObject:message];
  });
  return heard;
}

NSDictionary *MVTestsDevice(NSString *id, NSString *name, NSString *state) {
  return @{@"id": id, @"serial": id, @"kind": @"simulator", @"platform": @"ios", @"state": state, @"name": name};
}

void MVOpenTests(MVHub *hub) {
  [hub goTo:@"Tests"];
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  MVPump(0.05);
}

void MVPressTests(MVHub *hub, NSString *name) {
  // a page's parts come a pass each: a person presses what stands
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  [hub pokeClick:name];
  MVPump(0.1);
}

NSString *MVTestsWords(MVHub *hub) {
  return [[MVHubParts(hub) valueForKey:@"text"] componentsJoinedByString:@"|"];
}

/// In sight, whether or not it can be pressed yet.
static BOOL shows(MVHub *hub, NSString *name) {
  return [@[@"stands", @"waits"] containsObject:MVFoundAs(MVFindControl(hub.testsPane, name), hub.room.window.contentView)];
}

/// With nothing chosen the page says what to do, and what cannot be pressed says why.
static void checkEmpty(MVHub *hub, MVTestsHeard *heard) {
  MVOpenTests(hub);
  NSButton *lead = MVFindControl(hub.testsPane, @"goal:reproduce_bug"), *record = MVFindControl(hub.testsPane, @"testsRecord");
  NSString *words = MVTestsWords(hub), *why = MVWord(@"Needs a running device");
  MVCheck(@"tests: with nothing chosen it says what to choose, and its dim buttons why", [words containsString:MVWord(@"Choose the device and the app to work on.")] && lead && !lead.enabled && [lead.toolTip isEqual:why] && record && !record.enabled && [record.toolTip isEqual:why], [NSString stringWithFormat:@"%@ // %@, %@", words, lead.toolTip, record.toolTip]);
  MVCheck(@"tests: with nothing done yet there are no results, and no heading of any", ![words containsString:MVWord(@"Recent Results")] && !shows(hub, @"resultsAll"), words);
  MVCheck(@"tests: as it comes it asks for the apps measured and for what was done before", [heard asked:@"apps"] && [[heard asked:@"results"][@"by"] isEqual:@"launch"], heard.asks.description);
  MVCheck(@"tests: three jobs, the one that acts with a button, the others each one button", shows(hub, @"testsRecord") && shows(hub, @"testsRun") && shows(hub, @"testsSlower"), nil);
  // a page a person cannot act on yet asks nothing
  [heard forget];
  MVPressTests(hub, @"goal:reproduce_bug");
  MVCheck(@"tests: a goal with no device to open on asks nothing", heard.goals.count == 0, heard.sent.description);
}

/// The line under the head says what is still to do of the device and the app, and goes once nothing is.
static void checkAsks(MVHub *hub) {
  MVTestsPane *tests = hub.testsPane;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^say)(void) = ^{
    MVPump(0.05);
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    for (NSString *one in @[@"iPhone SE is not running. Start it from the sidebar.", @"iPad Air is open in a window of its own. Close that window to record here.", @"Choose the app too, or type its id."])
      if ([MVTestsWords(hub) containsString:one]) [found addObject:one];
    [said addObject:[found componentsJoinedByString:@"+"]];
  };
  NSMutableDictionary *elsewhere = [MVTestsDevice(@"SIM-B", @"iPad Air", @"running") mutableCopy];
  elsewhere[@"mirrored"] = @YES;
  [tests fillDevice:MVTestsDevice(@"SIM-C", @"iPhone SE", @"shutdown")];
  say();
  [tests fillDevice:elsewhere];
  say();
  BOOL dim = !MVFindControl(tests, @"goal:reproduce_bug").enabled;
  [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  say();
  [tests chooseApp:@"com.acme.shop" folder:@""];
  say();
  // an app seen in front that is not the one chosen is said, and changes nothing by itself
  NSString *kept = MVFrontApp(), *keptId = MVFrontAppId();
  MVNoteFrontApp(@"News", @"com.acme.news");
  [tests chooseApp:@"com.acme.shop" folder:@""];
  MVPump(0.05);
  NSString *front = MVTestsWords(hub);
  MVNoteFrontApp(kept, keptId);
  [tests chooseApp:@"com.acme.shop" folder:@""];
  MVCheck(@"tests: another app last seen in front is said, and the app chosen stays", [front containsString:@"com.acme.shop is chosen, though com.acme.news was last seen in front."] && [((NSTextField *)MVViewNamed(tests, @"app")).stringValue isEqual:@"com.acme.shop"], front);
  NSArray *want = @[@"iPhone SE is not running. Start it from the sidebar.", @"iPad Air is open in a window of its own. Close that window to record here.", @"Choose the app too, or type its id.", @""];
  MVCheck(@"tests: it says what is still to do of the device and the app, and nothing once all is chosen", [said isEqual:want] && dim, [said componentsJoinedByString:@" / "]);
}

static void checkGoal(MVHub *hub, MVTestsHeard *heard) {
  [heard forget];
  MVPressTests(hub, @"goal:reproduce_bug");
  NSDictionary *ask = heard.goals.lastObject;
  MVCheck(@"tests: Start Recording begins the goal on the device and the app chosen", heard.goals.count == 1 && [ask[@"do"] isEqual:@"begin"] && [ask[@"path"] isEqual:@"reproduce_bug"] && [ask[@"serial"] isEqual:@"SIM-A"] && [ask[@"app"] isEqual:@"com.acme.shop"], heard.sent.description);
  [hub showPath:@{@"serial": @"SIM-A", @"other": @"check_slowdown"}];
  MVPump(0.05);
  NSString *note = MVFormat(@"%@ is open on this device.", @[MVWord(@"Did this change slow it down?")]);
  MVCheck(@"tests: another goal open there is said under it, and the page stays", [MVTestsWords(hub) containsString:note] && hub.placeShown == hub.testsPane, MVTestsWords(hub));
  [heard forget];
  MVPressTests(hub, @"reopen:reproduce_bug");
  MVCheck(@"tests: Close It and Open This One closes that goal, then begins this one", [[heard.goals valueForKey:@"do"] isEqual:@[@"close", @"begin"]] && ![MVTestsWords(hub) containsString:note], heard.sent.description);
}

void MVSweepTests(MVHub *hub, void (^look)(NSString *page)) {
  [hub goTo:@"Tests"];
  for (NSString *page in @[@"run", @"slower"]) {
    [hub.testsPane openPage:page];
    for (NSString *more in @[@"on:several", @"testsRegression", @"testsMeasures"]) [MVFindControl(hub.testsPane, more) performClick:nil];
    MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
    MVPump(0.05);
    look(page);
  }
}

MVStage *MVStandTests(MVHub *hub) {
  MVStage *stage = [[MVStage alloc] initNamed:@"SIM-A" room:hub.room windowless:NO];
  stage.behind = YES;
  stage.onGone = ^{
  };
  [stage handle:@"attach"
        message:@{@"stage": @"SIM-A",
                  @"title": @"iPhone 17",
                  @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                  @"look": @{@"frame": @{@"platform": @"ios"}, @"controls": @[@"home"]}}];
  MVPump(0.2);
  return stage;
}

/// The folder chosen, as Run My Tests has it.
static NSString *folderChosen(MVHub *hub) {
  NSString *page = hub.testsPane.page;
  [hub.testsPane openPage:@"run"];
  NSString *folder = ((NSTextField *)MVViewNamed(hub.testsPane, @"folder")).stringValue;
  [hub.testsPane openPage:page];
  return folder;
}

/// A test recorded: the device comes up with its Flow pane and is asked to record once, and one that goes on already is
/// left to go on, as the same control stops it.
static void checkRecord(MVHub *hub, MVTestsHeard *heard) {
  NSUInteger (^controls)(void) = ^NSUInteger {
    return [heard.sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'control' AND name == 'recordFlow'"]].count;
  };
  [heard forget];
  MVPressTests(hub, @"testsRecord");
  BOOL waits = !hub.placeShown && controls() == 0;
  MVStage *stage = MVStandTests(hub);
  MVWindow *window = [hub holder];
  NSString *made = [NSHomeDirectory() stringByAppendingPathComponent:@"Desktop/Appdyno Tests"];
  NSString *into = [heard.sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'recordFlow'"]].lastObject[@"folder"];
  MVCheck(@"tests: with no folder chosen the test goes into one on the Desktop, which is then the chosen one", [into isEqual:made] && [folderChosen(hub) isEqual:made], into);
  [hub.testsPane chooseApp:@"com.acme.shop" folder:@"/x/flows"];
  MVCheck(@"tests: Record a Test brings the device up, and records in its Flow pane once it stands", waits && window && window.inspector.chosen == MVPaneFlow && controls() == 1, [NSString stringWithFormat:@"waits %d, stands %d, pane %ld, asked %lu", waits, window != nil, (long)window.inspector.chosen, (unsigned long)controls()]);
  [window showFlow:@{@"on": @YES}];
  MVOpenTests(hub);
  [heard forget];
  MVPressTests(hub, @"testsRecord");
  MVCheck(@"tests: a recording that goes on already goes on", !hub.placeShown && controls() == 0, heard.sent.description);
  [window showFlow:@{@"on": @NO}];
  MVOpenTests(hub);
  [heard forget];
  MVPressTests(hub, @"testsRecord");
  into = [heard.sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'recordFlow'"]].lastObject[@"folder"];
  MVCheck(@"tests: a test goes into the folder chosen in Tests", [into isEqual:@"/x/flows"], into);
  [window showFlow:@{@"on": @NO,
                     @"folder": @"/x/flows",
                     @"file": @"/x/flows/a.flow",
                     @"steps": @[@{@"says": @[@"Open the app"]}]}];
  [heard forget];
  [(NSButton *)MVFindControl(window.inspector.flow, @"flowRunTests") performClick:nil];
  MVPump(0.1);
  MVCheck(@"tests: Run It opens Run My Tests with the folder the test is in", hub.placeShown == hub.testsPane && [hub.testsPane.page isEqual:@"run"] && [folderChosen(hub) isEqual:@"/x/flows"], hub.testsPane.page);
  [hub.testsPane goBack];
  [stage handle:@"quit" message:@{}];
  MVPump(0.1);
  MVOpenTests(hub);
}

static NSDictionary *result(NSString *kind, double minutes, NSDictionary *more) {
  NSMutableDictionary *one = [@{@"kind": kind,
                                @"at": @((NSDate.date.timeIntervalSince1970 - minutes * 60 - 1) * 1000),
                                @"serial": @"SIM-A",
                                @"device": @"iPhone18,1"} mutableCopy];
  [one addEntriesFromDictionary:more];
  return one;
}

NSArray<NSDictionary *> *MVTestsResults(void) {
  return @[result(@"run", 12, @{@"file": @"/x/run/index.html",
                                @"verdict": @"PASS",
                                @"said": @"All passed",
                                @"name": @"checkout",
                                @"passed": @1,
                                @"all": @1}),
           result(@"measure", 60, @{@"app": @"com.acme.shop",
                                    @"measure": @"launch",
                                    @"verdict": @"slower",
                                    @"percent": @18,
                                    @"value": @958,
                                    @"unit": @"ms"}),
           result(@"bug", 120, @{@"file": @"/x/bug/index.html", @"happened": @"crash", @"app": @"com.acme.shop"}), result(@"run", 1500, @{@"file": @"/x/all/index.html",
                                                                                                                                          @"verdict": @"FAIL",
                                                                                                                                          @"said": @"Some failed",
                                                                                                                                          @"passed": @3,
                                                                                                                                          @"all": @4,
                                                                                                                                          @"devices": @3}),
           result(@"measure", 3000, @{@"app": @"com.acme.shop",
                                      @"measure": @"scroll",
                                      @"verdict": @"undecided",
                                      @"value": @4,
                                      @"unit": @"percent"})];
}

static NSArray<NSString *> *rowsSaid(MVHub *hub) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (int at = 0; at < 6; at++) {
    NSView *row = MVFindControl(hub.testsPane, [NSString stringWithFormat:@"result:%d", at]);
    if (row) [said addObject:row.accessibilityLabel ?: @""];
  }
  return said;
}

static void checkResults(MVHub *hub, MVTestsHeard *heard) {
  [hub showClients:@{@"results": @{@"rows": MVTestsResults(), @"flows": @{@"folder": @"/flows", @"count": @6}, @"compared": @{@"app": @"com.acme.shop", @"measure": @"launch", @"stands": @"measured", @"runs": @3, @"at": @0}}}];
  MVPump(0.1);
  NSArray *want = @[@"Passed, checkout, iPhone 17, 12 minutes ago", @"Launch got 18% slower, com.acme.shop, iPhone 17, 1 hour ago", @"The app crashed, Bug in com.acme.shop, iPhone 17, 2 hours ago", @"Some failed, 3 of 4 flows passed, 3 devices, 1 day ago", @"Could not tell: Scrolling, com.acme.shop, iPhone 17, 2 days ago"];
  MVCheck(@"tests: the newest results say how each came out, of what, where and when", [rowsSaid(hub) isEqual:want], [rowsSaid(hub) componentsJoinedByString:@" / "]);
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: a job says where it stands: the folder's flows, and a comparison half done", [words containsString:@"6 flows"] && [words containsString:@"Old build measured. The new one is next."], words);
  MVPressTests(hub, @"result:0");
  MVCheck(@"tests: a run's row opens the run's page", [MVLastOpened() isEqual:@"/x/run/index.html"], MVLastOpened());
  [heard forget];
  MVPressTests(hub, @"result:1");
  NSDictionary *of = [heard asked:@"run"];
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"started": @YES, @"command": @"appdyno perf dashboard"}}];
  NSButton *all = MVFindControl(hub.testsPane, @"resultsAll");
  BOOL waits = !all.enabled && [all.title isEqual:MVWord(@"Opening…")];
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"code": @0, @"file": @"/x/board/index.html"}}];
  MVPump(0.05);
  MVCheck(@"tests: a measure's row writes its app's page and opens it, one at a time", [of[@"name"] isEqual:@"dashboard"] && [of[@"app"] isEqual:@"com.acme.shop"] && waits && all.enabled && [MVLastOpened() isEqual:@"/x/board/index.html"], [NSString stringWithFormat:@"%@, waited %d, %@", of, waits, MVLastOpened()]);
  MVCheck(@"tests: what was done before is asked for again as a run ends", [heard asked:@"results"] != nil, heard.asks.description);
  [heard forget];
  MVPressTests(hub, @"resultsAll");
  of = [heard asked:@"run"];
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"started": @YES, @"command": @"appdyno perf dashboard"}}];
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"text": @"nothing measured here\n"}}];
  [hub showClients:@{@"run": @{@"name": @"dashboard", @"code": @2}}];
  MVPump(0.05);
  MVCheck(@"tests: Show All writes the page of every app, and says why where it could not", [of[@"name"] isEqual:@"dashboard"] && !of[@"app"] && all.enabled && [MVTestsWords(hub) containsString:@"nothing measured here"], [NSString stringWithFormat:@"%@ // %@", of, MVTestsWords(hub)]);
}

/// An app typed is asked for once it is whole, and one picked from the list at once.
static void checkApp(MVHub *hub, MVTestsHeard *heard) {
  [hub showClients:@{@"apps": @[@"com.acme.shop", @"com.acme.news"]}];
  NSMenu *menu = hub.testsPane.appMenu;
  [heard forget];
  [menu performActionForItemAtIndex:1];
  NSTextField *field = (NSTextField *)MVViewNamed(hub.testsPane, @"app");
  MVCheck(@"tests: an app picked from the list is the one it works on, and what was done before is asked of it", [field.stringValue isEqual:@"com.acme.news"] && [[heard asked:@"results"][@"app"] isEqual:@"com.acme.news"] && [field.accessibilityLabel isEqual:MVWord(@"App")], heard.asks.description);
  [heard forget];
  MVPressTests(hub, @"appList");
  MVCheck(@"tests: behind others, the list of apps opens no menu on a person's screen", heard.asks.count == 0, heard.asks.description);
}

void MVCheckTestsFits(NSString *name, NSView * (^make)(void)) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSNumber *wide in @[@520, @708]) {
      NSView *view = make();
      NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, wide.doubleValue, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
      window.releasedWhenClosed = NO;
      window.contentView = view;
      MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
      [window layoutIfNeeded];
      NSMutableArray<NSString *> *found = [NSMutableArray array];
      MVCutWords(view, view, found);
      MVCheck([NSString stringWithFormat:@"tests: %@ cuts no word at %@ wide, in %@", name, wide, turkish.boolValue ? @"Turkish" : @"English"], found.count == 0, [found componentsJoinedByString:@" | "]);
    }
  }
  MVTestTurkish(NO);
}

void MVCheckTestsPage(void) {
  MVTestsHeard *heard = MVHearTests();
  MVHub *hub = MVOpenHub(NO);
  checkEmpty(hub, heard);
  checkAsks(hub);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running"), MVTestsDevice(@"SIM-B", @"iPad Air", @"running")]}];
  [hub placeChose:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  checkGoal(hub, heard);
  checkResults(hub, heard);
  checkRecord(hub, heard);
  checkApp(hub, heard);
  MVCheckTestsFits(@"the first page", ^NSView * {
    MVTestsPane *pane = [MVTestsPane new];
    pane.devices = @[MVTestsDevice(@"SIM-A", @"iPhone 17 Pro Max (iOS 27.2)", @"running")];
    [pane fillDevice:pane.devices.firstObject];
    [pane chooseApp:@"com.acme.shop" folder:@"/flows"];
    [pane showResults:@{@"rows": MVTestsResults(),
                        @"flows": @{@"count": @6},
                        @"compared": @{@"app": @"com.acme.shop", @"stands": @"measured"}}];
    return pane;
  });
  MVTapEmits(nil);
  MVTapAsks(nil);
}
