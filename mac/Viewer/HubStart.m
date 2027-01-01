// What the room offers with no device chosen, by what this Mac holds: the newest shut-down simulator made lean started,
// else the newest such emulator, else a new simulator, else a new emulator, else a phone connected. And the first steps a person takes, each ticked by
// what is so, wherever it was done: a device runs, an AI client has Appdyno, a prompt was tried. The parent says what a
// client did with the device list, and which has it with the clients; a device that runs is in the list itself. Each is
// kept once done.
#import "FirstRun.h"
#import "HubParts.h"
#import "Words.h"

/// Each step: what it is called, what it says under that, and what is kept once it is done.
static NSArray<NSArray<NSString *> *> *steps(void) {
  return @[
    @[@"Run a device", @"Pick a device and see your app in action.", @"ran"],
    @[@"Connect your AI client", @"Your agent sees the device and uses it.", @"client"],
    @[@"Try a prompt", @"Copy one, and paste it into your AI client.", @"tried"],
  ];
}

@implementation MVHub (Start)

/// The newest shut-down simulator made lean, by when it was made: one made last is the one a person meant to use. Where
/// no simulator is so, the newest emulator that is.
- (nullable NSDictionary *)leanToStart {
  for (NSString *kind in @[@"simulator", @"emulator"]) {
    NSDictionary *newest;
    for (NSDictionary *device in _devices) {
      BOOL lean = [device[@"kind"] isEqual:kind] && [device[@"state"] isEqual:@"stopped"] && [device[@"lean"] boolValue];
      if (lean && (!newest || [device[@"made"] doubleValue] > [newest[@"made"] doubleValue])) newest = device;
    }
    if (newest) return newest;
  }
  return nil;
}

- (nullable NSDictionary *)firstRunning {
  for (NSDictionary *device in _devices)
    // a phone is a person's: it is touched only when they choose it
    if ([device[@"state"] isEqual:@"running"] && ![device[@"kind"] isEqual:@"phone"]) return device;
  return nil;
}

- (BOOL)listWhole {
  for (NSDictionary *kind in _kinds)
    if ([kind isKindOfClass:NSDictionary.class] && [kind[@"waiting"] boolValue]) return NO;
  return YES;
}

- (BOOL)makes:(NSString *)kind {
  for (NSDictionary *one in _kinds)
    if ([one isKindOfClass:NSDictionary.class] && [one[@"kind"] isEqual:kind]) return one[@"problem"] == nil;
  return NO;
}

- (nullable NSString *)newDeviceKind {
  if ([self makes:@"simulator"]) return @"simulator";
  if ([self makes:@"emulator"]) return @"emulator";
  return nil;
}

- (nullable NSString *)otherDeviceKind {
  NSString *primary = [self leanToStart][@"kind"] ?: self.newDeviceKind;
  NSString *other = [primary isEqual:@"simulator"] ? @"emulator" : @"simulator";
  return [self makes:other] ? other : nil;
}

- (BOOL)primaryConnects {
  return ![self leanToStart] && !self.newDeviceKind;
}

- (NSString *)primaryTitle {
  NSDictionary *lean = [self leanToStart];
  if (lean) return MVFormat(@"Start %@", @[MVNamedParts(lean[@"name"] ?: @"")[0]]);
  NSString *kind = self.newDeviceKind;
  if (kind) return MVWord([kind isEqual:@"simulator"] ? @"New Simulator…" : @"New Emulator…");
  return MVWord(@"Connect a Phone");
}

- (void)doPrimary:(id)sender {
  NSDictionary *lean = [self leanToStart];
  if (lean) {
    [self showDevice:lean];
    return [self start:lean];
  }
  NSString *kind = self.newDeviceKind;
  if (kind) return [self ask:kind];
  [self goTo:@"Connect a Phone"];
}

- (void)heardClients:(NSDictionary *)message {
  // one that has called is the one a person has, before one that was only added
  for (NSString *state in @[@"connected", @"added"])
    for (NSDictionary *row in message[@"rows"]) {
      if (![row[@"state"] isEqual:state]) continue;
      NSString *name = row[@"name"] ?: @"";
      _clientAdded = YES;
      _clientNamed = MVSaid(@{@"en": name, @"tr": row[@"tr"] ?: name});
      return;
    }
}

- (void)heardStarted:(NSDictionary *)started {
  if ([started isKindOfClass:NSDictionary.class]) _started = started;
}

/// A simulator or an emulator, or a phone that needs nothing more of a person: the one chosen before another.
- (nullable NSDictionary *)runsNow {
  NSDictionary *first = nil;
  for (NSDictionary *device in _devices) {
    if (![device[@"state"] isEqual:@"running"] || device[@"need"]) continue;
    if ([device[@"id"] isEqual:_shown[@"id"]]) return device;
    first = first ?: device;
  }
  return first;
}

- (nullable NSString *)startingSaid {
  NSDictionary *starting = [self deviceKeyed:_starting];
  if (starting) return MVFormat(@"Starting %@…", @[MVNamedParts(starting[@"name"] ?: @"")[0]]);
  NSString *made = [self makingNow];
  return made ? MVFormat(@"%@: the download goes on in the sidebar", @[made]) : nil;
}

- (nullable NSDate *)startingSince {
  return _starting ? _startingSince : nil;
}

- (BOOL)canStopStart {
  return [self deviceKeyed:_starting] != nil;
}

- (NSArray<NSNumber *> *)startedDone {
  NSArray<NSNumber *> *now = @[@(self.runsNow != nil), @(_clientAdded || [_started[@"client"] boolValue]), @([_started[@"tried"] boolValue])];
  NSMutableArray<NSNumber *> *done = [NSMutableArray array];
  [steps() enumerateObjectsUsingBlock:^(NSArray<NSString *> *step, NSUInteger at, __unused BOOL *stop) {
    // a client taken out, a device shut down: what was done stays done
    if (now[at].boolValue) MVFirstRunMeet(step[2]);
    [done addObject:@(MVFirstRunMet(step[2]))];
  }];
  return done;
}

- (NSArray<NSDictionary *> *)startedItems {
  NSArray<NSNumber *> *done = self.startedDone;
  NSUInteger now = [done indexOfObject:@NO];
  NSMutableArray<NSDictionary *> *items = [NSMutableArray array];
  [steps() enumerateObjectsUsingBlock:^(NSArray<NSString *> *step, NSUInteger at, __unused BOOL *stop) {
    // one done has nothing left to say of what it is for: the client's has its name, as the welcome gives the device's
    NSString *named = at == 1 ? self->_clientNamed : nil;
    if (done[at].boolValue) [items addObject:named ? @{@"title": step[0], @"state": @"done", @"detail": named} : @{@"title": step[0], @"state": @"done"}];
    else [items addObject:@{@"title": step[0], @"state": at == now ? @"now" : @"later", @"detail": MVWord(step[1])}];
  }];
  return items;
}

@end
