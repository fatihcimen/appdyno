// What a pane does with a message it cannot use: each key of a real one gone in turn, or holding a value of another
// kind, an empty list, or a number that no one can have measured. A phone, a file or an older parent may send any of
// them, and none may stop the app.
#import "SelfTestTold.h"
#import "DataPane.h"
#import "FlowPane.h"
#import "Inspector.h"
#import "Outline.h"
#import "Present.h"
#import "SelfTest.h"
#import "Words.h"

/// What stands where a value was: none of them is what a pane reads there, or it is the least or the most of it.
static NSArray *wrongs(void) {
  return @[NSNull.null, @"", @"x", @(NAN), @(INFINITY), @(-INFINITY), @1e300, @(-1), @[], @{}, @[NSNull.null, @5, @"x", @{}, @[]]];
}

/// `value` with each part of it wrong in turn, and gone.
static void eachWrong(id value, void (^take)(id wrong)) {
  if ([value isKindOfClass:NSDictionary.class]) {
    for (NSString *key in [[value allKeys] sortedArrayUsingSelector:@selector(compare:)]) {
      NSMutableDictionary *other = [value mutableCopy];
      [other removeObjectForKey:key];
      take(other);
      for (id wrong in wrongs()) {
        other[key] = wrong;
        take([other copy]);
      }
      eachWrong(value[key], ^(id wrong) {
        other[key] = wrong;
        take([other copy]);
      });
    }
  } else if ([value isKindOfClass:NSArray.class]) {
    for (NSUInteger i = 0; i < [value count]; i++) {
      NSMutableArray *other = [value mutableCopy];
      for (id wrong in wrongs()) {
        other[i] = wrong;
        take([other copy]);
      }
      eachWrong(value[i], ^(id wrong) {
        other[i] = wrong;
        take([other copy]);
      });
    }
  }
}

/// Each of `messages` told to `pane` as it is and with each part of it wrong, `tell` telling it; the pane laid out after
/// each and drawn after each message's last, and the message as it is said by the pane as before.
static void tellWrong(NSString *name, NSView *pane, NSArray<NSDictionary *> *messages, void (^tell)(NSDictionary *message)) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:pane.frame styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  window.contentView = pane;
  __block NSUInteger told = 0;
  NSMutableArray<NSString *> *threw = [NSMutableArray array];
  void (^one)(NSDictionary *) = ^(NSDictionary *message) {
    @autoreleasepool {
      told++;
      @try {
        tell(message);
        [pane layoutSubtreeIfNeeded];
      } @catch (NSException *problem) {
        if (threw.count < 5) [threw addObject:[NSString stringWithFormat:@"%@: %@", problem.reason, message]];
      }
    }
  };
  for (NSDictionary *message in messages) {
    one(message);
    eachWrong(message, one);
    [pane displayIfNeeded];
    one(message);
  }
  MVCheck([name stringByAppendingString:@": a message with a key gone, of another kind, or with a number no one can measure, leaves it standing"], !threw.count && told > messages.count * 12, threw.count ? [threw componentsJoinedByString:@"\n"] : @(told).stringValue);
}

/// What the parent answers the Data pane by its name, `more` of it.
static NSDictionary *answered(NSDictionary *more) {
  NSMutableDictionary *message = [@{@"op": @"answer", @"name": @"data", @"app": @"dev.app", @"appName": @"Dev App"} mutableCopy];
  [message addEntriesFromDictionary:more];
  return message;
}

static void checkData(void) {
  MVDataPane *pane = [[MVDataPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 700)];
  pane.reveals = NO;
  NSDictionary *table = @{@"name": @"notes",
                          @"rows": @3};
  NSArray *parts = @[
    @{@"part": @"files",
      @"more": @2,
      @"reveal": @YES,
      @"groups": @[@"group.dev.app"],
      @"entries": @[@{@"path": @"Library",
                      @"size": @"2 KB",
                      @"folder": @YES,
                      @"files": @1},
                    @{@"path": @"Library/a.json", @"size": @"26 B"}]},
    @{@"part": @"prefs",
      @"hidden": @1,
      @"unread": @[@"a.pb: DataStore"],
      @"files": @[@{@"name": @"dev.app",
                    @"prefs": @[@{@"key": @"greeting", @"type": @"string", @"value": @"hello"}]}]},
    @{@"part": @"sql",
      @"databases": @[@{@"path": @"databases/a.db",
                        @"system": @NO,
                        @"tables": @[table]}]},
  ];
  NSMutableArray<NSDictionary *> *messages = [NSMutableArray array];
  for (NSDictionary *part in parts) [messages addObject:answered(part)];
  for (NSDictionary *more in @[
         @{@"part": @"closed"},
         @{@"line": @"copying"},
         @{@"opened": @"a.json",
           @"size": @"26 B",
           @"text": @"{}",
           @"cut": @YES},
         @{@"opened": @"a.db",
           @"size": @"40 KB",
           @"tables": @[table]},
         @{@"opened": @"a.png", @"size": @"2 KB", @"picture": @"/no/such.png"},
         @{@"table": @{@"path": @"a.db", @"name": @"notes"},
           @"columns": @[@"id", @"title"],
           @"rows": @[@[@"1", @"milk"], @[@2, NSNull.null]],
           @"more": @YES},
         @{@"ok": @NO,
           @"text": @"no such column",
           @"hint": @"it has id"},
       ])
    [messages addObject:answered(more)];
  tellWrong(@"data", pane, messages, ^(NSDictionary *message) {
    NSString *part = message[@"part"];
    if ([part isEqual:@"prefs"]) [pane choosePart:MVDataPrefs];
    if ([part isEqual:@"sql"]) [pane choosePart:MVDataSql];
    [pane show:message];
    NSString *key = pane.rows.firstObject.key;
    if (key) [pane choose:key];
  });
  [pane choosePart:MVDataFiles];
  [pane show:messages[0]];
  MVCheck(@"data: and what it is told after them shows as ever", [[pane.rows valueForKey:@"title"] isEqual:@[@"Library"]], [[pane.rows valueForKey:@"title"] description]);
}

/// What more than one pane says by one function: a null, or a list where a word belongs, threw in each of them.
static void checkShared(void) {
  NSMutableArray<NSString *> *threw = [NSMutableArray array];
  void (^tries)(NSString *, BOOL (^)(void)) = ^(NSString *name, BOOL (^stands)(void)) {
    NSString *why = @"another answer";
    BOOL stood = NO;
    @try {
      stood = stands();
    } @catch (NSException *problem) {
      why = problem.reason;
    }
    if (!stood) [threw addObject:[NSString stringWithFormat:@"%@: %@", name, why]];
  };
  tries(@"an answer's band", ^{
    MVAnswerView *band = [MVAnswerView new];
    [band show:@{@"ok": NSNull.null, @"text": @"saved"}];
    BOOL quiet = band.hidden;
    [band show:@{@"ok": @YES,
                 @"caution": NSNull.null,
                 @"text": @[],
                 @"hint": NSNull.null}];
    return (BOOL)(quiet && band.tone == MVAnswerDone);
  });
  tries(@"the frames' state", ^{
    return (BOOL)(MVFramesState(@{@"framesDrawn": NSNull.null,
                                  @"jankyFrames": @2}) == MVLiveNeutral &&
                  MVFramesState(@{@"framesDrawn": @(NAN),
                                  @"jankyFrames": @2}) == MVLiveNeutral);
  });
  tries(@"a recording's line", ^{
    return [MVRecordingSaid(@[NSNull.null, @5, @{@"note": @"look"}], nil) isEqual:MVFormat(@"Recording this device: %@ steps, %@ to look at", @[@"3", @"1"])];
  });
  MVCheck(@"panes: an answer, a count of frames and a recording's steps of another kind are as none given", !threw.count, [threw componentsJoinedByString:@"\n"]);
}

void MVCheckTold(void) {
  checkShared();
  checkData();
}
