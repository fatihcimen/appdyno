// The first run's pictures, in each look and language the sweep takes: the welcome and the room under it by what this Mac
// holds, nothing, a simulator made lean and shut down, an emulator so, one that runs with an AI client that called; a tip
// under the sidebar's search, and what that search says where it finds nothing or leaves out the device shown; and Connect a Phone looking for a phone, with one found, and building appdyno's helper
// app. Each sets the first run it shows, so that no picture hangs on what this Mac's defaults met.
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"

static NSDictionary *simulator(NSString *state, BOOL lean) {
  NSMutableDictionary *device = [@{@"id": @"sim", @"serial": @"sim", @"kind": @"simulator", @"state": state, @"name": @"iPhone 17 Pro (iOS 27.2)", @"platform": @"ios", @"detail": @""} mutableCopy];
  if (lean) device[@"lean"] = @YES;
  device[@"made"] = @1.7e12;
  return device;
}

static NSDictionary *step(NSString *id, BOOL done) {
  return @{@"id": id,
           @"done": @(done),
           @"sees": @YES};
}

/// The welcome as it stands over the room, then the room under it, each under `state`'s name.
static void lookAtBoth(MVHub *hub, NSString *state) {
  [hub openWelcome:nil];
  MVPump(0.1);
  MVSweepLook(hub.room.window, [@"first run: welcome, " stringByAppendingString:state]);
  [hub skipWelcome:nil];
  MVPump(0.1);
  MVSweepLook(hub.room.window, [@"first run: room, " stringByAppendingString:state]);
}

static void lookAtConnect(MVHub *hub, NSString *state, NSDictionary *_Nullable guide) {
  if (guide) [hub showClients:@{@"connect": guide}];
  MVPump(0.1);
  MVSweepLook(hub.room.window, [@"first run: connect, " stringByAppendingString:state]);
}

void MVSweepFirstRun(NSAppearanceName appearance, NSSize size, NSURL *_Nullable dragon) {
  MVTapEmits(^(__unused NSDictionary *message){});
  MVHub *hub = MVOpenHub(YES);
  NSWindow *window = hub.room.window;
  window.appearance = [NSAppearance appearanceNamed:appearance];
  [window setContentSize:size];
  NSArray *kinds = @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}];
  MVResetFirstRun();
  [hub show:@{@"devices": @[],
              @"kinds": kinds}];
  lookAtBoth(hub, @"no device");
  MVResetFirstRun();
  [hub show:@{@"devices": @[simulator(@"stopped", YES)],
              @"kinds": kinds}];
  lookAtBoth(hub, @"a shut-down simulator");
  MVResetFirstRun();
  NSDictionary *emulator = @{@"id": @"appdyno_pixel_7",
                             @"kind": @"emulator",
                             @"state": @"stopped",
                             @"name": @"appdyno_pixel_7",
                             @"platform": @"android",
                             @"model": @"Pixel 7",
                             @"detail": @"Pixel 7",
                             @"lean": @YES,
                             @"made": @1.7e12};
  [hub show:@{@"devices": @[emulator],
              @"kinds": kinds}];
  lookAtBoth(hub, @"a shut-down emulator");
  MVResetFirstRun();
  [hub show:@{@"devices": @[simulator(@"running", NO)],
              @"kinds": kinds,
              @"started": @{@"client": @YES, @"tried": @NO}}];
  [hub openWelcome:nil];
  MVPump(0.1);
  MVSweepLook(window, @"first run: welcome, a device running and a client that called");
  // its second step by what this Mac has, and its third with a client just added
  MVResetFirstRun();
  [hub show:@{@"devices": @[simulator(@"running", NO)],
              @"kinds": kinds,
              @"started": @{@"client": @NO, @"tried": @NO}}];
  for (NSArray *one in @[@[@"open", @"welcome, the clients to add"], @[@"added", @"welcome, a client added"]]) {
    [hub showClients:@{@"rows": @[@{@"name": @"One", @"state": one[0], @"file": @"/x/one"}, @{@"name": @"Two", @"state": @"open", @"file": @"/x/two"}, @{@"name": @"Three", @"state": @"refused", @"file": @"/x/three"}],
                       @"browser": @[]}];
    MVPump(0.1);
    MVSweepLook(window, [@"first run: " stringByAppendingString:one[1]]);
  }
  [hub skipWelcome:nil];
  if (dragon) {
    // as a person sees it: the sweep holds still, so the stage shows the movie's last frame, taken as a person who asked
    // for less motion gets it
    MVWelcomeMovie(dragon);
    [hub openWelcome:nil];
    BOOL drawn = MVPumpUntil(2, ^BOOL {
      return [[[hub.welcomePage valueForKey:@"_stage"] valueForKey:@"_dragon"] contents] != nil;
    });
    MVSweepLook(window, @"first run: welcome, the dragon landed beside its word");
    MVCheck(@"first run: the welcome's picture has its dragon", drawn, nil);
    [hub skipWelcome:nil];
    MVWelcomeMovie(nil);
  }
  // the tip a second device brings, on a day of the test's own
  MVResetFirstRun();
  MVFirstRunToday([NSDate dateWithTimeIntervalSince1970:1.9e9]);
  MVTipsBehind(YES);
  NSMutableDictionary *other = [simulator(@"stopped", YES) mutableCopy];
  other[@"id"] = @"other";
  other[@"serial"] = @"other";
  other[@"name"] = @"iPhone Duo (iOS 27.2)";
  [hub show:@{@"devices": @[simulator(@"running", NO), other],
              @"kinds": kinds}];
  MVPump(0.2);
  MVSweepLook(window, @"first run: a tip under the search");
  [hub closeTip:nil];
  MVTipsBehind(NO);
  MVFirstRunToday(nil);
  NSSearchField *search = [hub valueForKey:@"_search"];
  for (NSArray<NSString *> *one in @[@[@"Pixel 99", @"hub: a search that finds nothing"], @[@"27.2 duo", @"hub: a search that leaves out the device shown"], @[@"", @""]]) {
    search.stringValue = one[0];
    [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:search];
    MVPump(0.1);
    if (one[1].length) MVSweepLook(window, one[1]);
  }
  MVResetFirstRun();
  [hub show:@{@"devices": @[],
              @"kinds": kinds}];
  [hub goTo:@"Connect a Phone"];
  lookAtConnect(hub, @"looking for a phone", @{@"steps": @[],
                                               @"ready": @NO,
                                               @"plans": @[@{@"hand": @"ios",
                                                             @"steps": @[step(@"trust", NO), step(@"developer-mode", NO)]},
                                                           @{@"hand": @"android",
                                                             @"steps": @[step(@"get-adb", NO), step(@"developer-options", NO), step(@"usb-debugging", NO), step(@"allow", NO)]}]});
  lookAtConnect(hub, @"a phone found", @{@"hand": @"ios",
                                         @"maker": @"apple",
                                         @"ready": @NO,
                                         @"steps": @[step(@"trust", NO), step(@"developer-mode", NO)]});
  NSDictionary *signing = @{@"hand": @"ios",
                            @"maker": @"apple",
                            @"ready": @NO,
                            @"serial": @"00008140-000A",
                            @"name": @"Test iPhone",
                            @"steps": @[step(@"trust", YES), step(@"developer-mode", YES), step(@"signing", NO)],
                            @"teams": @[@{@"id": @"AAAAAAAAAA",
                                          @"free": @YES,
                                          @"name": @"Test Person (Personal Team)"},
                                        @{@"id": @"BBBBBBBBBB",
                                          @"free": @NO,
                                          @"name": @"Test Company"}],
                            @"team": @"BBBBBBBBBB"};
  [hub showClients:@{@"connect": signing}];
  [hub showClients:@{@"run": @{@"name": @"runner", @"started": @YES, @"command": @"appdyno ios build"}}];
  [hub showClients:@{@"run": @{@"name": @"runner", @"text": @"simulator: built\n"}}];
  lookAtConnect(hub, @"building the helper app", nil);
  [hub showClients:@{@"run": @{@"name": @"runner", @"code": @0}}];
  [hub goTo:@"AI Clients"];
  [hub showClients:@{@"rows": @[@{@"name": @"One", @"state": @"absent"}, @{@"name": @"Two", @"state": @"absent"}],
                     @"browser": @[],
                     @"server": @{}}];
  MVSweepLook(window, @"first run: no AI client on this Mac");
  MVResetFirstRun();
  MVTapEmits(nil);
  [window orderOut:nil];
}
