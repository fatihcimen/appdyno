// The sample app a person tries their agent on: offered where a device can take it, on AI Clients and in the welcome.
#import "HubParts.h"
#import "HubPrompts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPlaces.h"
#import "SelfTestSweepRules.h"
#import "Wait.h"
#import "Words.h"

static NSString *const kPrompt = @"On iPhone 17, open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.";

static NSView *shown(MVHub *hub, NSString *name) {
  NSView *view = MVFindControl(hub.placeShown ?: hub.welcomePage, name);
  return view.isHiddenOrHasHiddenAncestor ? nil : view;
}

static BOOL press(MVHub *hub, NSString *name) {
  return [MVClickControl(hub.room.window, shown(hub, name), name)[@"isIt"] boolValue];
}

static NSDictionary *device(NSString *id, NSString *kind, NSDictionary *more) {
  NSMutableDictionary *one = [MVHubDevice(id, kind, @"running") mutableCopy];
  [one addEntriesFromDictionary:more];
  return one;
}

/// What the row says once `one` is the device a person looks at.
static NSString *saysOf(MVHub *hub, NSDictionary *one) {
  [hub placeChose:one];
  MVPump(0.05);
  return shown(hub, @"sample:install") ? ((NSTextField *)MVViewNamed(hub.placeShown, @"sample:words")).stringValue : @"none";
}

static void hear(MVHub *hub, NSDictionary *run) {
  NSMutableDictionary *said = [run mutableCopy];
  said[@"name"] = @"demo";
  [hub showClients:@{@"run": said}];
  MVPump(0.05);
}

static void checkWhere(MVHub *hub) {
  NSString * (^on)(NSString *) = ^(NSString *name) {
    return MVFormat(@"A small shop with a bug left in. Your agent finds it. It goes on %@.", @[name]);
  };
  NSDictionary *simulator = device(@"iPhone 17", @"simulator", @{@"platform": @"ios"});
  NSArray<NSString *> *said = @[
    saysOf(hub, device(@"Pixel 9", @"emulator", @{@"platform": @"android"})), saysOf(hub, device(@"Galaxy", @"phone", @{@"platform": @"android"})),
    saysOf(hub, device(@"My iPhone", @"phone", @{@"platform": @"ios"})), saysOf(hub, device(@"Watch", @"simulator", @{@"platform": @"ios", @"model": @"Apple Watch Series 11"})),
    saysOf(hub, MVHubDevice(@"Off", @"simulator", @"stopped")), saysOf(hub, simulator)
  ];
  MVCheck(@"sample: offered by the name of a simulator, an emulator or an Android phone that runs, and not where it cannot go", [said isEqual:@[on(@"Pixel 9"), on(@"Galaxy"), @"none", @"none", @"none", on(@"iPhone 17")]], [said componentsJoinedByString:@" | "]);
}

static void checkInstall(MVHub *hub, NSMutableArray<NSDictionary *> *asked) {
  [asked removeAllObjects];
  BOOL pressed = press(hub, @"sample:install");
  NSDictionary *want = @{@"op": @"hub", @"action": @"clients", @"do": @"run", @"name": @"demo", @"device": @"iPhone 17"};
  BOOL asks = pressed && asked.count == 1;
  for (NSString *key in @[@"do", @"name", @"device"]) asks = asks && [asked.firstObject[key] isEqual:want[key]];
  MVCheck(@"sample: Install Sample asks for it on that device", asks, asked.description);
  hear(hub, @{@"started": @YES,
              @"command": @"appdyno demo"});
  MVWaitView *wait = (MVWaitView *)MVViewNamed(hub.placeShown, @"sample:wait");
  // the device a person looks at next is not the one it goes on
  [hub placeChose:device(@"Pixel 9", @"emulator", @{@"platform": @"android"})];
  MVCheck(@"sample: while it goes on the row says where to, with Stop and nothing else to press", !wait.isHiddenOrHasHiddenAncestor && [wait.words isEqual:MVFormat(@"Installing the sample on %@…", @[@"iPhone 17"])] && !shown(hub, @"sample:install") && !shown(hub, @"sample:copy"), wait.words);
  [asked removeAllObjects];
  pressed = press(hub, @"sample:stop");
  MVCheck(@"sample: Stop asks for its end", pressed && [asked.firstObject[@"name"] isEqual:@"demo"] && [asked.firstObject[@"stop"] boolValue], asked.description);
  hear(hub, @{@"code": @130,
              @"stopped": @YES});
  MVCheck(@"sample: stopped, it is offered again and says nothing of a failure", shown(hub, @"sample:install") && !shown(hub, @"sample:failed"), nil);
}

static void checkEnds(MVHub *hub) {
  hear(hub, @{@"started": @YES});
  hear(hub, @{@"text": @"installing the sample shop on iPhone 17\n"});
  hear(hub, @{@"text": @"error TIMEOUT: the device did not answer\nhint: "});
  hear(hub, @{@"text": @"start it again\n"});
  hear(hub, @{@"code": @1});
  NSView *failed = MVViewNamed(hub.placeShown, @"sample:failed");
  NSString *why = [failed isKindOfClass:NSTextField.class] && !failed.isHiddenOrHasHiddenAncestor ? ((NSTextField *)failed).stringValue : @"";
  MVCheck(@"sample: one that failed says why and what to do, and is offered again", [why isEqual:@"error TIMEOUT: the device did not answer\nhint: start it again"] && shown(hub, @"sample:install"), why);
  hear(hub, @{@"started": @YES});
  hear(hub, @{@"code": @0,
              @"prompt": kPrompt});
  NSString *quoted = ((NSTextField *)MVViewNamed(hub.placeShown, @"sample:words")).stringValue;
  BOOL copied = press(hub, @"sample:copy");
  NSString *board = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  MVCheck(@"sample: once it is there the row is what to paste, and copies as it is read", [quoted isEqual:[NSString stringWithFormat:@"“%@”", MVSentence(kPrompt)]] && copied && [board isEqual:MVSentence(kPrompt)] && failed.isHiddenOrHasHiddenAncestor && !shown(hub, @"sample:install"), [NSString stringWithFormat:@"%@ / %@", quoted, board]);
}

void MVCheckSample(void) {
  MVPlaceBehind(YES);
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    if ([message[@"do"] isEqual:@"run"]) [asked addObject:message];
  });
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    [hub show:@{@"devices": @[MVHubDevice(@"iPhone 17", @"simulator", @"running")]}];
    [hub goTo:@"AI Clients"];
    [hub showClients:MVTestClients()];
    MVPump(0.3);
    checkWhere(hub);
    checkInstall(hub, asked);
    checkEnds(hub);
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"sample: what to paste is Turkish in a window that is", [MVInTurkish(kPrompt) containsString:@"dev.appdyno.shop"] && ![MVInTurkish(kPrompt) containsString:@"open"], MVInTurkish(kPrompt));
  MVTapAsks(nil);
}
