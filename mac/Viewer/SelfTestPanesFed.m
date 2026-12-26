// Panes fed messages that are wrong: a key that is missing, a value of another type, a number no clock and no count can
// hold, a list with nothing in it. Each pane stays up, and shows the next message that is right.
#import "SelfTestPanesFed.h"
#import "List.h"
#import "Paths.h"
#import "SelfTest.h"
#import "Words.h"

/// What no parent should say under any key.
static NSArray *oddValues(void) {
  return @[NSNull.null, @"", @"odd", @0, @-1, @YES, @(NAN), @(INFINITY), @(-INFINITY), @1e300, @(LLONG_MAX), @(LLONG_MIN), @[], @{}, @[@1, @"odd", NSNull.null, @[], @{}], @{@"odd": @1}];
}

/// `value` with one thing wrong in it, for each thing that can be: a key left out, a value or an item replaced by each odd
/// one, and the same inside what it holds.
static NSArray *spoiled(id value) {
  NSMutableArray *all = [NSMutableArray array];
  if ([value isKindOfClass:NSDictionary.class]) {
    for (NSString *key in value) {
      NSMutableDictionary *without = [value mutableCopy];
      [without removeObjectForKey:key];
      [all addObject:without];
      for (id odd in [oddValues() arrayByAddingObjectsFromArray:spoiled(value[key])]) {
        NSMutableDictionary *with = [value mutableCopy];
        with[key] = odd;
        [all addObject:with];
      }
    }
  } else if ([value isKindOfClass:NSArray.class]) {
    for (NSUInteger at = 0; at < [value count]; at++)
      for (id odd in [oddValues() arrayByAddingObjectsFromArray:spoiled(value[at])]) {
        NSMutableArray *with = [value mutableCopy];
        with[at] = odd;
        [all addObject:with];
      }
  }
  return all;
}

/// Each spoiled telling of `message`, shown; how many there were.
static NSUInteger feed(NSDictionary *message, void (^show)(NSDictionary *message)) {
  NSArray *all = spoiled(message);
  for (NSDictionary *one in all) @autoreleasepool {
      show(one);
    }
  return all.count;
}

void MVCheckLogsFed(void) {
  MVLogPane *pane = [MVLogPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  void (^show)(NSDictionary *) = ^(NSDictionary *message) {
    [pane show:message];
  };
  NSDictionary *line = @{@"text": @"first\nsecond",
                         @"level": @"warn",
                         @"at": @1795000000000};
  NSUInteger fed = feed(@{@"op": @"logs",
                          @"reset": @YES,
                          @"app": @"Dev App",
                          @"note": @"",
                          @"none": @NO,
                          @"lines": @[line, line]},
                        show);
  fed += feed(@{@"op": @"logs",
                @"lines": @[line]},
              show);
  show(@{@"op": @"logs",
         @"reset": @YES,
         @"app": @"Dev App",
         @"note": @""});
  show(@{@"op": @"logs",
         @"lines": @[line, @{}, @{@"text": @"at no time",
                                  @"at": @(NAN)}]});
  NSString *drawn = ((NSTextView *)[pane valueForKey:@"_text"]).string;
  MVCheck(@"logs: fed lines with a key missing, of another type or at no time, it stays up and shows the next that are right", fed > 200 && [pane.shownLines isEqual:@[@"first\nsecond", @"", @"at no time"]] && [drawn containsString:@" W  first\nsecond\n"] && [drawn hasSuffix:@"\n   at no time\n"], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, drawn]);
  NSDictionary *report = @{@"at": @"2026-11-09 12:00", @"reason": @"SIGABRT", @"detail": @"0 abort", @"file": @"/tmp/dev.ips", @"symbolicated": @"/tmp/dev.txt"};
  void (^list)(NSDictionary *) = ^(NSDictionary *message) {
    [pane showCrashes:message];
    [(MVSegments *)[pane valueForKey:@"_sections"] onChoose](1);
    [(MVSegments *)[pane valueForKey:@"_sections"] onChoose](0);
  };
  fed = feed(@{@"op": @"crashes",
               @"reports": @[report, report],
               @"note": @"none"},
             list);
  list(@{@"op": @"crashes",
         @"reports": @[report]});
  NSString *open = ((NSTextView *)[pane valueForKey:@"_report"]).string;
  MVCheck(@"crashes: fed reports with a key missing or of another type, it stays up, and the next that is right opens whole", fed > 150 && pane.crashRows.count == 1 && [pane.crashRows[0].title isEqual:@"SIGABRT"] && [open hasPrefix:@"SIGABRT\n\n2026-11-09 12:00\n\n0 abort"] && [open containsString:@"/tmp/dev.txt"], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, open]);
}

void MVCheckLinksFed(void) {
  MVLinkPane *pane = [MVLinkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  void (^show)(NSDictionary *) = ^(NSDictionary *message) {
    [pane show:message];
    [pane showApps:message];
  };
  NSDictionary *app = @{@"id": @"dev.app", @"name": @"Dev"}, *link = @{@"url": @"https://dev.test/*", @"kind": @"domain", @"state": @"1024"};
  NSUInteger fed = feed(@{@"op": @"answer",
                          @"name": @"links",
                          @"app": @"dev.app",
                          @"apps": @[app, app],
                          @"recent": @[@"dev://a", @"dev://b"],
                          @"suggested": @[link, link],
                          @"linksWhy": @"it cannot say"},
                        show);
  show(@{@"op": @"answer",
         @"app": @"dev.app",
         @"apps": @[app],
         @"recent": @[@"dev://a"],
         @"suggested": @[link]});
  NSArray<NSString *> *titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"links: fed links and apps with a key missing or of another type, it stays up and lists the next that are right", fed > 300 && [titles isEqual:@[MVWord(@"Recent"), @"dev://a", MVWord(@"This app's links"), @"https://dev.test/*"]] && [pane.rows[3].detail isEqual:MVWord(@"Failed verification: opens in the browser")], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, titles]);
}

void MVCheckPathFed(void) {
  MVPathPane *pane = [MVPathPane new];
  NSDictionary *step = @{@"id": @"replay",
                         @"title": @"Replay it",
                         @"done": @NO,
                         @"optional": @NO,
                         @"why": @"It is the proof",
                         @"said": @"flow",
                         @"act": @"Replay It",
                         @"command": @"appdyno test",
                         @"pane": @"flow",
                         @"seen": @{@"what": @"Replaying", @"verified": @YES, @"date": @"2026-11-18"}};
  NSUInteger fed = feed(@{@"path": @"reproduce_bug",
                          @"title": @"Reproduce a bug",
                          @"dir": @"/x/appdyno-repro",
                          @"doing": @"record",
                          @"steps": @[step, step]},
                        ^(NSDictionary *view) { [pane show:view serial:@"u"]; });
  [pane show:@{@"path": @"reproduce_bug",
               @"title": @"Reproduce a bug",
               @"steps": @[step]}
      serial:@"u"];
  NSDictionary *item = pane.items.firstObject;
  MVCheck(@"goals: fed steps with a key missing or of another type, the pane stays up and shows the next that are right", fed > 300 && pane.items.count == 1 && [item[@"title"] isEqual:@"Replay it"] && [item[@"state"] isEqual:@"now"] && [item[@"detail"] hasSuffix:@"\nappdyno test"], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, item]);
}

void MVCheckPoolFed(void) {
  MVPoolPane *pane = [MVPoolPane new];
  NSDictionary *by = @{@"pid": @4121,
                       @"tool": @"appdyno test",
                       @"since": @"10:02"};
  NSDictionary *device = @{@"serial": @"C1", @"name": @"appdyno-pool-1", @"platform": @"ios", @"state": @"running", @"heldBy": by};
  NSDictionary *base = @{@"id": @"Pixel_9", @"name": @"Pixel_9", @"platform": @"android"}, *wait = @{@"for": @"pool:ios",
                                                                                                     @"pid": @4130,
                                                                                                     @"tool": @"appdyno mcp",
                                                                                                     @"since": @"10:05"};
  NSDictionary *host = @{@"freeMb": @18432,
                         @"load": @2.5,
                         @"cores": @10,
                         @"mostUp": @5};
  NSUInteger fed = feed(@{@"devices": @[device, device],
                          @"waiting": @[wait],
                          @"bases": @[base, base],
                          @"host": host},
                        ^(NSDictionary *pool) {
    [pane show:pool];
    [pane asked]; });
  [pane show:@{@"devices": @[device],
               @"bases": @[base],
               @"host": host}];
  MVCheck(@"pool: fed devices and figures with a key missing, of another type or past any count, it stays up and shows the next that are right", fed > 400 && pane.size == 1 && [pane.asked isEqual:@{@"ios": @"2"}] && !pane.lacks, [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, pane.asked]);
  fed = feed(@{@"started": @YES,
               @"text": @"[lane 1] C1:\n",
               @"line": @"[C1] a.flow"},
             ^(NSDictionary *run) { [pane heard:run]; });
  [pane heard:@{@"started": @YES}];
  [pane heard:@{@"text": @"[lane 1] C1:\n[C1] a.flow\n[] none\n[C1]\nlane\n"}];
  MVCheck(@"lanes: fed a run's words of another type, it stays up and shows the next that are right", fed > 40 && [pane.laneLines isEqual:@[@"C1 a.flow"]], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, pane.laneLines]);
}

void MVCheckPushFed(void) {
  MVPushPane *pane = [MVPushPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  NSDictionary *app = @{@"id": @"dev.app", @"name": @"Dev"};
  NSDictionary *type = @{@"type": @"rich",
                         @"route": @"APNs' sandbox",
                         @"fields": @[@"title", @"data"],
                         @"template": @"{\"aps\":{}}",
                         @"tokens": @[@"device", @"start"]};
  NSDictionary *refused = @{@"type": @"voip", @"why": @"it takes no push with nothing to see"};
  NSDictionary *right = @{@"op": @"answer",
                          @"name": @"push",
                          @"asked": @"dev.app",
                          @"app": @"dev.app",
                          @"platform": @"ios",
                          @"apps": @[app],
                          @"types": @[type, refused]};
  NSUInteger fed = feed(right, ^(NSDictionary *message) {
    [pane show:message];
    [pane showApps:message];
    [pane pick:message];
    [pane state];
  });
  fed += feed(@{@"app": @"dev.app", @"type": @"rich"}, ^(NSDictionary *what) {
    [pane pick:what];
  });
  [pane fill:@{@"app": @"dev.app"}];
  [pane show:right];
  NSDictionary *state = pane.state;
  MVCheck(@"push: fed types and apps with a key missing or of another type, it stays up and offers the next that are right", fed > 400 && [state[@"chosen"] isEqual:@"rich"] && [state[@"fields"] isEqual:@[@"title", @"data"]] && [state[@"cannot"] length] && [state[@"send"] boolValue], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, state]);
}

void MVCheckApprovalFed(MVWindow *window) {
  NSDictionary *right = @{@"id": @"q9", @"doing": @"Clear the data of dev.app", @"lost": @"All it keeps there is lost for good", @"device": @"Fake Phone", @"client": @"Test Client"};
  // a sound is a number told as one, and one fed at odds would be heard on the Mac this runs on
  NSUInteger fed = feed(right, ^(NSDictionary *question) {
    [window askApproval:question];
    [window askApproval:@{}];
  });
  [window askApproval:right];
  MVSheetIn(window.nsWindow, NULL);
  NSUInteger sheets = window.nsWindow.sheets.count;
  NSButton *deny = MVFindControl(window.nsWindow.attachedSheet.contentView, @"approvalDeny");
  [window askApproval:@{}];
  MVPump(0.2);
  MVCheck(@"approval: fed questions with a key missing or of another type, the window stays up and asks the next that is right, alone", fed > 60 && sheets == 1 && deny && !window.nsWindow.attachedSheet, [NSString stringWithFormat:@"%lu fed; %lu sheets", (unsigned long)fed, (unsigned long)sheets]);
}

/// A window that has a sheet laid out and slides none in: over a hundred of them, each half a second in and out, held the
/// self test's lines back for near two minutes, past which it is taken for one that hangs.
@interface MVUnslidWindow : NSWindow
@end

@implementation MVUnslidWindow
- (void)beginSheet:(NSWindow *)sheet completionHandler:(nullable void (^)(NSModalResponse))handler {
  [sheet layoutIfNeeded];
}
@end

void MVCheckRunSheetFed(NSWindow *window) {
  NSDictionary *right = @{@"devices": @[@{@"platform": @"ios"}, @{@"platform": @"android"}],
                          @"running": @[@{@"serial": @"emulator-5554", @"name": @"Pixel 9"}]};
  MVRunSheet *sheet = [MVRunSheet new];
  __block NSDictionary *asked;
  NSWindow *unslid = [[MVUnslidWindow alloc] initWithContentRect:NSMakeRect(0, 0, 600, 400) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
  unslid.releasedWhenClosed = NO;
  NSUInteger fed = feed(right, ^(NSDictionary *pool) {
    [[MVRunSheet new] askIn:unslid folder:@"/flows" pool:pool done:^(__unused NSDictionary *what){}];
  });
  [sheet askIn:window
        folder:@"/flows"
          pool:right
          done:^(NSDictionary *what) {
            asked = what;
          }];
  [(NSButton *)MVFindControl(window.attachedSheet.contentView, @"runSheetStart") performClick:nil];
  MVCheck(@"lanes: the sheet fed a pool with a key missing or of another type stays up, and asks for the next that is right", fed > 100 && [asked isEqual:@{@"name": @"lanes", @"folder": @"/flows", @"devices": @"pool:ios:1"}], [NSString stringWithFormat:@"%lu fed; %@", (unsigned long)fed, asked]);
}
