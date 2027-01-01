// Tests in a hub kept behind, with no parent: what its first page shows and asks with nothing chosen, with a device and
// with results, and what a press leads to. Each press is a real click through the window's hit testing.
#import "SelfTestTestsPage.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestSweepRules.h"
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
  MVCheck(@"tests: as it comes it asks for what was done before, and for no device's apps with none chosen", ![heard asked:@"apps"] && [[heard asked:@"results"][@"by"] isEqual:@"launch"], heard.asks.description);
  MVCheck(@"tests: three jobs, the one that acts with a button, the others each one button", shows(hub, @"testsRecord") && shows(hub, @"testsRun") && shows(hub, @"testsSlower"), nil);
  double leads = NSMaxX([lead convertRect:lead.bounds toView:nil]), records = NSMaxX([record convertRect:record.bounds toView:nil]);
  MVCheck(@"tests: the buttons of its cards end on one line", lead && fabs(leads - records) < 0.5, [NSString stringWithFormat:@"%.1f and %.1f", leads, records]);
  // a page a person cannot act on yet asks nothing
  [heard forget];
  MVPressTests(hub, @"goal:reproduce_bug");
  MVCheck(@"tests: a goal with no device to open on asks nothing", heard.goals.count == 0, heard.sent.description);
}

/// The apps of a device as the parent tells them, two of the person's and one of the system's, with `more` of it.
static void apps(MVHub *hub, NSString *device, NSDictionary *more) {
  NSMutableDictionary *told = [@{@"of": device,
                                 @"own": @[@{@"id": @"com.acme.shop", @"name": @"Acme Shop"}, @{@"id": @"com.acme.news", @"name": @"Acme News"}],
                                 @"listed": @[@{@"id": @"com.system.settings", @"name": @"Settings"}]} mutableCopy];
  [told addEntriesFromDictionary:more];
  [hub showClients:@{@"apps": told}];
  MVPump(0.05);
}

static NSTextField *appField(MVHub *hub) {
  return (NSTextField *)MVViewNamed(hub.testsPane, @"app");
}

/// The line under the head says what is still to do of the device and the app, and goes once nothing is.
static void checkAsks(MVHub *hub) {
  MVTestsPane *tests = hub.testsPane;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^say)(void) = ^{
    MVPump(0.05);
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    for (NSString *one in @[@"iPhone SE is not running. Start it from the sidebar.", @"iPad Air is open in a window of its own. Close that window to record here.", MVWord(@"With no app chosen, the one in front is used.")])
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
  apps(hub, @"SIM-A", @{@"front": @"com.acme.news"});
  NSString *front = MVTestsWords(hub);
  MVCheck(@"tests: another app last seen in front is said by its name, and the app chosen stays", [front containsString:MVFormat(@"%@ is chosen, though %@ was last seen in front.", @[@"Acme Shop", @"Acme News"])] && [appField(hub).stringValue isEqual:@"Acme Shop"], front);
  apps(hub, @"SIM-A", @{});
  NSArray *want = @[@"iPhone SE is not running. Start it from the sidebar.", @"iPad Air is open in a window of its own. Close that window to record here.", MVWord(@"With no app chosen, the one in front is used."), @""];
  MVCheck(@"tests: it says what is still to do of the device and the app, and nothing once all is chosen", [said isEqual:want] && dim, [said componentsJoinedByString:@" / "]);
}

static void checkGoal(MVHub *hub, MVTestsHeard *heard) {
  [heard forget];
  MVPressTests(hub, @"goal:reproduce_bug");
  NSDictionary *ask = heard.goals.lastObject;
  MVCheck(@"tests: Start Recording begins the goal on the device and the app chosen", heard.goals.count == 1 && [ask[@"do"] isEqual:@"begin"] && [ask[@"path"] isEqual:@"reproduce_bug"] && [ask[@"serial"] isEqual:@"SIM-A"] && [ask[@"app"] isEqual:@"com.acme.shop"], heard.sent.description);
  [hub showPath:@{@"serial": @"SIM-A", @"other": @"check_slowdown"}];
  MVPump(0.05);
  NSString *note = MVFormat(@"%@ is open on this device.", @[MVWord(@"Did the App Get Slower?")]);
  MVCheck(@"tests: another goal open there is said under it, and the page stays", [MVTestsWords(hub) containsString:note] && hub.placeShown == hub.testsPane, MVTestsWords(hub));
  [heard forget];
  MVPressTests(hub, @"reopen:reproduce_bug");
  MVCheck(@"tests: Close It and Open This One closes that goal, then begins this one", [[heard.goals valueForKey:@"do"] isEqual:@[@"close", @"begin"]] && ![MVTestsWords(hub) containsString:note], heard.sent.description);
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
  NSView *pane = window.inspector.flow;
  if (pane) [(NSButton *)MVFindControl(pane, @"flowRunTests") performClick:nil];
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
                                    @"unit": @"ms",
                                    @"builds": @{@"before": @{@"version": @"1.4.2 (318)", @"runs": @3}, @"now": @{@"version": @"1.5 (320)", @"runs": @3}}}),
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
  [hub showClients:@{@"results": @{@"rows": MVTestsResults(), @"flows": @{@"folder": @"/flows", @"count": @6}, @"compared": @{@"app": @"com.acme.shop", @"measure": @"launch", @"stands": @"measured", @"at": @0}}}];
  MVPump(0.1);
  NSArray *want = @[@"Passed, checkout, iPhone 17, 12 minutes ago", @"Launch got 18% slower, com.acme.shop, Old build 1.4.2 (318), New build 1.5 (320), 3 runs each, iPhone 17, 1 hour ago", @"The app crashed, Bug in com.acme.shop, iPhone 17, 2 hours ago", @"Some failed, 3 of 4 flows passed, 3 devices, 1 day ago", @"Could not tell: Scrolling, com.acme.shop, iPhone 17, 2 days ago"];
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

/// What the list of apps says, each app by its name alone.
static NSString *listed(MVHub *hub) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSMenuItem *item in hub.testsPane.appMenu.itemArray) [said addObject:[item.title componentsSeparatedByString:@"  "].firstObject];
  return [said componentsJoinedByString:@"|"];
}

/// A measure has the device to itself: a list of its apps would be read over the agent it waits to be gone.
static void checkMeasuredAlone(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  NSDictionary *ipad = MVTestsDevice(@"SIM-E", @"iPad", @"running"), *phone = MVTestsDevice(@"SIM-D", @"iPhone 16", @"running");
  NSString *after = MVWord(@"The apps are read once the measure ends.");
  // around the tests of another runner, begun by the page's own button, which needs an app
  [tests chooseApp:@"com.acme.news" folder:@""];
  [tests openPage:@"slower"];
  MVPressTests(hub, @"testsMeasures");
  [heard forget];
  MVPressTests(hub, @"run:measure");
  BOOL began = [[heard asked:@"run"][@"name"] isEqual:@"measure"];
  [hub showClients:@{@"run": @{@"name": @"measure", @"started": @YES, @"command": @"appdyno measure"}}];
  [tests openPage:@"front"];
  [heard forget];
  MVPressTests(hub, @"appList");
  BOOL alone = ![heard asked:@"apps"];
  [tests fillDevice:phone];
  BOOL other = [[heard asked:@"apps"][@"device"] isEqual:@"SIM-D"];
  [heard forget];
  [tests fillDevice:ipad];
  BOOL back = ![heard asked:@"apps"] && [listed(hub) isEqual:after];
  [hub showClients:@{@"run": @{@"name": @"measure", @"code": @0}}];
  BOOL ended = [[heard asked:@"apps"][@"device"] isEqual:@"SIM-E"];
  MVCheck(@"tests: a device is not asked for its apps while it is measured, another is, and it is once the measure ends", began && alone && other && back && ended, [NSString stringWithFormat:@"%d %d %d %d %d %@", began, alone, other, back, ended, listed(hub)]);
  // one of a comparison's two builds
  NSMutableDictionary *view = [@{@"path": @"check_slowdown",
                                 @"title": @"Did the App Get Slower?",
                                 @"dir": @"/x",
                                 @"steps": @[],
                                 @"doing": @"measure-before"} mutableCopy];
  [hub showPath:@{@"serial": @"SIM-E", @"view": view}];
  [heard forget];
  MVPressTests(hub, @"appList");
  alone = ![heard asked:@"apps"];
  [view removeObjectForKey:@"doing"];
  [hub showPath:@{@"serial": @"SIM-E", @"view": view}];
  ended = [[heard asked:@"apps"][@"device"] isEqual:@"SIM-E"];
  [hub showPath:@{@"serial": @"SIM-E"}];
  MVCheck(@"tests: nor while a comparison measures a build on it", alone && ended, [NSString stringWithFormat:@"%d %d", alone, ended]);
}

/// The apps are the chosen device's own, by their names, and nothing a person chose is changed by a list that comes late.
static void checkApp(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  NSString *reads = [MVWord(@"Reading the apps") stringByAppendingString:@"…"];
  [heard forget];
  [tests fillDevice:MVTestsDevice(@"SIM-D", @"iPhone 16", @"running")];
  MVCheck(@"tests: a device chosen is asked for its apps, and the list says that they are read", [[heard asked:@"apps"][@"device"] isEqual:@"SIM-D"] && [listed(hub) isEqual:reads] && !appField(hub).stringValue.length, listed(hub));
  [heard forget];
  apps(hub, @"SIM-D", @{@"front": @"com.acme.news"});
  NSString *want = [@[MVWord(@"In Front"), @"Acme News", @"", MVWord(@"Your Apps"), @"Acme Shop", @"", MVWord(@"Other Apps"), @"Settings"] componentsJoinedByString:@"|"];
  MVCheck(@"tests: they are listed by name, the one in front first, which is taken where none was chosen", [listed(hub) isEqual:want] && [appField(hub).stringValue isEqual:@"Acme News"] && [appField(hub).toolTip isEqual:@"com.acme.news"] && [[heard asked:@"results"][@"app"] isEqual:@"com.acme.news"], listed(hub));
  [heard forget];
  NSMenu *menu = tests.appMenu;
  [menu performActionForItemAtIndex:[menu indexOfItemWithRepresentedObject:@"com.acme.shop"]];
  BOOL picked = [appField(hub).stringValue isEqual:@"Acme Shop"] && [[heard asked:@"results"][@"app"] isEqual:@"com.acme.shop"] && [appField(hub).accessibilityLabel isEqual:MVWord(@"App")];
  apps(hub, @"SIM-D", @{@"front": @"com.acme.news"});
  apps(hub, @"SIM-A", @{@"front": @"com.acme.news",
                        @"own": @[]});
  MVCheck(@"tests: an app picked is the one it works on, by its id, and neither a list that comes late nor another device's changes it", picked && [appField(hub).stringValue isEqual:@"Acme Shop"] && [tests.appMenu indexOfItemWithRepresentedObject:@"com.acme.shop"] > 0, [NSString stringWithFormat:@"%@ %@", appField(hub).stringValue, heard.asks]);
  [tests fillDevice:MVTestsDevice(@"SIM-E", @"iPad", @"running")];
  apps(hub, @"SIM-E", @{});
  BOOL none = !appField(hub).stringValue.length;
  [tests fillDevice:MVTestsDevice(@"SIM-D", @"iPhone 16", @"running")];
  BOOL waits = !appField(hub).stringValue.length;
  apps(hub, @"SIM-D", @{});
  BOOL last = [appField(hub).stringValue isEqual:@"Acme Shop"];
  [tests fillDevice:MVTestsDevice(@"SIM-E", @"iPad", @"running")];
  [tests fillDevice:MVTestsDevice(@"SIM-D", @"iPhone 16", @"running")];
  apps(hub, @"SIM-D", @{@"own": @[]});
  MVCheck(@"tests: with none in front it is the last one used on the device, where that still has it, or none", none && waits && last && !appField(hub).stringValue.length, [NSString stringWithFormat:@"%d %d %d %@", none, waits, last, appField(hub).stringValue]);
  apps(hub, @"SIM-D", @{@"more": @YES});
  BOOL more = [listed(hub) hasSuffix:reads] && [listed(hub) hasPrefix:MVWord(@"Your Apps")];
  [tests fillDevice:MVTestsDevice(@"SIM-E", @"iPad", @"running")];
  [hub showClients:@{@"apps": @{@"of": @"SIM-E", @"unread": @YES}}];
  BOOL unread = [listed(hub) isEqual:MVWord(@"The device did not answer. Try again.")];
  [heard forget];
  [tests fillDevice:MVTestsDevice(@"SIM-E", @"iPad", @"shutdown")];
  BOOL off = [listed(hub) isEqual:MVWord(@"Start the device to see its apps.")] && ![heard asked:@"apps"];
  MVCheck(@"tests: the list says what is still to come, that the device did not answer, and that one that is off has to run", more && unread && off, [NSString stringWithFormat:@"%d %d %d %@", more, unread, off, listed(hub)]);
  [heard forget];
  [tests fillDevice:MVTestsDevice(@"SIM-E", @"iPad", @"running")];
  BOOL now = [[heard asked:@"apps"][@"device"] isEqual:@"SIM-E"];
  [heard forget];
  MVPressTests(hub, @"appList");
  MVCheck(@"tests: a device that comes to run is asked for its apps, and the list opened asks again", now && [[heard asked:@"apps"][@"device"] isEqual:@"SIM-E"] && heard.asks.count == 1, heard.asks.description);
  checkMeasuredAlone(hub, heard);
  [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  [tests chooseApp:@"com.acme.news" folder:@""];
}

/// A page in a window of its own, held as wide as it is told: a window left to itself takes the page's whole width.
static NSLayoutConstraint *standAlone(NSView *page, CGFloat wide) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, wide, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  window.releasedWhenClosed = NO;
  window.contentView = page;
  NSLayoutConstraint *held = [page.widthAnchor constraintEqualToConstant:wide];
  held.active = YES;
  return held;
}

void MVCheckTestsFits(NSString *name, NSView * (^make)(void)) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSNumber *wide in @[@520, @708]) {
      NSView *view = make();
      standAlone(view, wide.doubleValue);
      MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
      [view.window layoutIfNeeded];
      NSMutableArray<NSString *> *found = [NSMutableArray array];
      MVCutWords(view, view, found);
      MVSweepHints(view, found);
      MVCheck([NSString stringWithFormat:@"tests: %@ cuts no word at %@ wide, in %@", name, wide, turkish.boolValue ? @"Turkish" : @"English"], found.count == 0 && NSWidth(view.frame) == wide.doubleValue, [found componentsJoinedByString:@" | "]);
    }
  }
  MVTestTurkish(NO);
}

/// The device's choice and the app's in a page's card: in a line where both have room, one under the other where not.
static void checkChoices(void) {
  MVTestsPane *pane = [MVTestsPane new];
  pane.devices = @[MVTestsDevice(@"SIM-A", @"iPhone 17 Pro Max", @"running"), MVTestsDevice(@"SIM-B", @"Samsung Galaxy S25 Ultra", @"running")];
  [pane fillDevice:pane.devices.firstObject];
  NSLayoutConstraint *held = standAlone(pane, 708);
  NSMutableArray<NSString *> *stood = [NSMutableArray array], *cut = [NSMutableArray array];
  // narrow, and wide again: a window is dragged both ways
  for (NSNumber *wide in @[@708, @520, @708]) {
    held.constant = wide.doubleValue;
    MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
    [pane.window layoutIfNeeded];
    NSView *device = MVFindControl(pane, @"deviceChoice"), *app = MVViewNamed(pane, @"app").superview;
    NSRect first = [device convertRect:device.bounds toView:pane], second = [app convertRect:app.bounds toView:pane];
    BOOL under = !NSIntersectsRect(NSInsetRect(first, -1000, 0), second), level = fabs(NSMidY(first) - NSMidY(second)) < 2;
    [stood addObject:under && NSMinX(second) < NSMidX(first) ? @"under" : level && NSMinX(second) > NSMaxX(first) ? @"beside"
                                                                                                                  : NSStringFromRect(second)];
    MVSweepHints(pane, cut);
  }
  MVCheck(@"tests: the app's choice stands beside the device's where both have room, and under it in a narrow window, its hint whole", [stood isEqual:@[@"beside", @"under", @"beside"]] && !cut.count, [NSString stringWithFormat:@"%@; cut: %@; %@", [stood componentsJoinedByString:@" "], [cut componentsJoinedByString:@", "], NSStringFromRect(pane.frame)]);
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
  checkChoices();
  MVTapEmits(nil);
  MVTapAsks(nil);
}
