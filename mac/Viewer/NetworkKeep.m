// What a person pins and marks of the Network window's requests: in the list past the latest it holds and past Clear List, until
// they let it go or another capture begins, whose start still offers to save them. The parent holds them beside the
// capture, so that a window closed loses none, and tells them with each list. And the requests chosen, saved as a HAR of
// their own.
#import "NetworkMark.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

@implementation MVNetworkPane (Keep)

- (void)takePins:(NSDictionary *)m {
  NSArray *pins = [m[@"pins"] isKindOfClass:NSArray.class] ? m[@"pins"] : @[], *past = [m[@"past"] isKindOfClass:NSArray.class] ? m[@"past"] : @[];
  NSMutableSet<NSString *> *keys = [NSMutableSet setWithCapacity:pins.count];
  for (NSNumber *id in pins)
    if ([id isKindOfClass:NSNumber.class]) [keys addObject:id.stringValue];
  _pins = keys;
  _past = past;
  // told by themselves, pins say nothing of marks
  if (m[@"entries"] || m[@"marks"] || !m[@"pins"]) [self takeMarks:m];
}

- (void)takeMarks:(NSDictionary *)m {
  _marks = [m[@"marks"] isKindOfClass:NSDictionary.class] ? m[@"marks"] : nil;
}

- (void)showMarks:(NSDictionary *)m {
  [self takeMarks:m];
  [self showTold];
}

- (nullable NSDictionary *)markOf:(nullable NSString *)key {
  return key ? _marks[key] : nil;
}

- (void)mark:(NSArray<NSString *> *)keys with:(NSDictionary<NSString *, NSString *> *)mark {
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkMark", @"ids": [keys valueForKey:@"integerValue"]} mutableCopy];
  if (mark[@"color"]) m[@"color"] = mark[@"color"];
  if (mark[@"note"]) m[@"note"] = mark[@"note"];
  MVPaneSend(self, m);
}

- (void)noteOn:(NSArray<NSString *> *)keys at:(NSView *)view {
  __weak MVNetworkPane *weak = self;
  _noteForm = _noteForm ?: [[MVNetworkNote alloc] init];
  // of several, the first note there is
  NSString *note = nil;
  for (NSString *key in keys) note = note ?: _marks[key][@"note"];
  [_noteForm openOn:note
                 at:view
               then:^(NSString *said) {
                 [weak mark:keys with:@{@"note": said}];
               }];
}

- (void)showPins:(NSDictionary *)m {
  // one let go while it is open stays till another is chosen, as one no longer among the latest does
  [self keepChosen];
  [self takePins:m];
  [self showTold];
}

- (BOOL)holds:(NSArray<NSString *> *)keys {
  return keys.count && [[NSSet setWithArray:keys] isSubsetOfSet:_pins ?: NSSet.set];
}

- (NSArray<NSString *> *)deedKeys:(nullable NSString *)key {
  NSArray<NSString *> *chosen = _list.selectedKeys;
  return !key ? @[] : [chosen containsObject:key] ? chosen
                                                  : @[key];
}

- (nullable NSString *)endedOf:(nullable NSString *)key {
  for (NSString *one in [self deedKeys:key])
    if (![[self entryOf:one][@"inFlight"] boolValue]) return one;
  return key;
}

- (NSString *)titleOf:(NSString *)name on:(nullable NSString *)key {
  if ([name isEqual:@"networkPin"] && [self holds:[self deedKeys:key]]) return MVWord(@"Unpin");
  // two chosen are those compared
  return [name isEqual:@"networkCompare"] && [self chosenBeside:key] ? MVWord(@"Compare") : MVNetworkDeedTitle(name, _real);
}

- (void)turnKept:(NSArray<NSString *> *)keys {
  if (!keys.count || [self whyOff:@"networkPin" on:keys.firstObject]) return;
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkPin", @"ids": [keys valueForKey:@"integerValue"], @"on": @(![self holds:keys])});
}

/// To a file a person names, as the whole capture is; a window kept behind opens no panel, and what it saves goes to the
/// Desktop.
- (void)saveSome:(NSArray<NSString *> *)keys as:(NSString *)name on:(nullable NSWindow *)window {
  NSArray<NSNumber *> *ids = [keys valueForKey:@"integerValue"];
  BOOL api = [name isEqual:@"networkApi"];
  __weak MVNetworkPane *weak = self;
  void (^send)(NSString *) = ^(NSString *file) {
    NSMutableDictionary *m = [@{@"op": @"control", @"name": api ? @"networkApi" : @"networkSave", @"ids": ids} mutableCopy];
    if (file) m[@"file"] = file;
    MVPaneSend(weak, m);
  };
  if (MVPlaceIsBehind() || !window) return send(nil);
  [self pick:api ? @"appdyno openapi.json" : @"appdyno network.har" on:window then:send];
}

@end
