// Tests as the picture sweep looks at it: its first page with results, then each page behind it, its parts open and as
// work on it stands: a run under way and one that failed, an app measured, and one that got slower.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"

static NSString *const kApp = @"com.acme.shop", *const kFolder = @"/Users/me/Projects/shop/flows";

/// The one that runs of the sweep's devices, which Tests takes by itself.
static NSString *const kDevice = @"sim";

/// A page that took nothing of what it was told is a picture of another state.
static void says(MVHub *hub, NSArray<NSString *> *all) {
  NSString *words = MVTestsWords(hub);
  for (NSString *one in all) MVCheck([@"sweep: Tests shows what it was told, " stringByAppendingString:one], [words containsString:one], words);
}

static double ago(double minutes) {
  return (NSDate.date.timeIntervalSince1970 - minutes * 60 - 1) * 1000;
}

/// What the results' part of the page is told, with what was last `compared` in it.
static void showResults(MVHub *hub, NSDictionary *compared) {
  [hub showClients:@{@"results": @{@"rows": MVTestsResults(), @"flows": @{@"folder": kFolder, @"count": @6}, @"compared": compared}}];
}

static NSDictionary *measured(NSDictionary *more) {
  NSMutableDictionary *all = [@{@"app": kApp,
                                @"measure": @"launch",
                                @"stands": @"measured",
                                @"runs": @3,
                                @"at": @(ago(60))} mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

static NSDictionary *failure(int at, NSString *name, NSArray<NSString *> *says, int step) {
  return @{@"run": @"r",
           @"case": @(at),
           @"name": name,
           @"says": says,
           @"step": @(step),
           @"device": @"sim"};
}

/// A run's end, its count and the tests that failed in it.
static void endRun(MVHub *hub) {
  NSArray *failures = @[failure(1, @"checkout", @[@"“%@” is not on the screen", @"Pay"], 4),
                        failure(2, @"order-history", @[@"“%@” did not show in %@ s", @"Your orders are on their way", @"12.5"], 11),
                        failure(3, @"sign-in", @[@"The app closed"], 2)];
  [hub showClients:@{@"run": @{@"name": @"flows",
                               @"code": @1,
                               @"file": @"/x/index.html",
                               @"count": @{@"passed": @3, @"failed": @5, @"all": @8},
                               @"failures": failures}}];
}

static NSString *const kOldBuild = @"/Users/person/Projects/shop/builds/1.4.2/Acme Shop for Everyone.app";
static NSString *const kNewBuild = @"/Users/person/Projects/shop/build/Release-iphonesimulator/Acme Shop.app";

/// Two files, as the parent read them: one whose name is long, and the new one.
static void chooseBuilds(MVHub *hub, NSDictionary *new) {
  NSMutableDictionary *read = [@{@"file": kNewBuild} mutableCopy];
  [read addEntriesFromDictionary:new];
  [hub.testsPane chooseBuild:kOldBuild for:@"old"];
  [hub.testsPane chooseBuild:kNewBuild for:@"new"];
  [hub showClients:@{@"builds": @{@"of": kDevice,
                                  @"app": kApp,
                                  @"now": @{@"version": @"1.4.3 (319)"},
                                  @"old": @{@"file": kOldBuild, @"app": kApp, @"version": @"1.4.2 (318)", @"made": @1765530000000},
                                  @"new": read}}];
}

/// The same two, the old one measured and the new one refused.
static void compareBuilds(MVHub *hub) {
  chooseBuilds(hub, @{@"app": kApp,
                      @"version": @"1.5 (320)",
                      @"made": @1767000000000});
  NSMutableArray *steps = [NSMutableArray array];
  for (NSString *step in @[@"what", @"before", @"measure-before", @"install", @"measure-after", @"verdict"])
    [steps addObject:@{@"id": step,
                       @"title": step,
                       @"done": @(![@[@"install", @"measure-after", @"verdict"] containsObject:step])}];
  [hub showPath:@{@"serial": kDevice,
                  @"view": @{@"path": @"check_slowdown",
                             @"began": @"2026-12-31T10:00:00.000Z",
                             @"app": kApp,
                             @"measure": @"launch",
                             @"steps": steps,
                             @"builds": @{@"old": @{@"file": kOldBuild, @"version": @"1.4.2 (318)"}, @"new": @{@"file": kNewBuild, @"version": @"1.5 (320)"}},
                             @"failed": @{@"step": @"install", @"said": @"It is signed with another key than the app on the device.", @"fix": @"Use builds signed with the same key, or uninstall the app first, which removes its data."}}}];
}

void MVSweepTests(MVHub *hub, void (^look)(NSString *page)) {
  void (^stand)(NSString *) = ^(NSString *page) {
    MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
    MVPump(0.05);
    look(page);
  };
  [hub goTo:@"Tests"];
  [hub.testsPane chooseApp:kApp folder:kFolder];
  showResults(hub, measured(@{}));
  stand(@"front, with results");
  [hub.testsPane openPage:@"run"];
  [hub showClients:@{@"run": @{@"name": @"flows", @"started": @YES, @"command": @"appdyno test"}}];
  stand(@"run, one under way");
  endRun(hub);
  stand(@"run, one that failed");
  for (NSString *more in @[@"on:several", @"testsRegression"]) [MVFindControl(hub.testsPane, more) performClick:nil];
  stand(@"run");
  [hub.testsPane openPage:@"slower"];
  [MVFindControl(hub.testsPane, @"testsMeasures") performClick:nil];
  [MVFindControl(hub.testsPane, @"testsByHand") performClick:nil];
  stand(@"slower");
  // one this device does not take
  chooseBuilds(hub, @{@"why": @"This is a build for an iPhone, and this is a simulator.", @"fix": @"Build it for a simulator: in Xcode, choose a simulator as the destination. An .ipa is always for an iPhone."});
  says(hub, @[@"1.4.2 (318)", @"Xcode"]);
  stand(@"slower, its builds chosen");
  compareBuilds(hub);
  says(hub, @[@"1.4.2 (318)", @"1.5 (320)"]);
  stand(@"slower, its builds compared");
  [hub showPath:@{@"serial": kDevice}];
  showResults(hub, measured(@{@"stands": @"compared",
                              @"verdict": @"slower",
                              @"percent": @18,
                              @"before": @812,
                              @"now": @958,
                              @"unit": @"ms",
                              @"builds": @{@"before": @{@"version": @"1.4.2 (318)", @"runs": @3}, @"now": @{@"version": @"1.5 (320)", @"runs": @3}}}));
  says(hub, @[@"812", @"958", @"1.5 (320)"]);
  stand(@"slower, its answer");
}
