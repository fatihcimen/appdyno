// What a person keeps of the Network window's requests: in the list past the latest it holds and past Clear List, until
// they let it go or another capture begins. The parent holds them beside the capture, so that a window closed loses
// none, and tells them with each list; and a new capture asks first, as it lets go of them. And the requests chosen,
// saved as a HAR of their own.
#import "NetworkPane.h"
#import "Place.h"
#import "Updates.h"
#import "Words.h"

static NSString *const kSheet = @"networkStart";

@implementation MVNetworkPane (Keep)

- (void)takePins:(NSDictionary *)m {
  NSArray *pins = [m[@"pins"] isKindOfClass:NSArray.class] ? m[@"pins"] : @[], *past = [m[@"past"] isKindOfClass:NSArray.class] ? m[@"past"] : @[];
  NSMutableSet<NSString *> *keys = [NSMutableSet setWithCapacity:pins.count];
  for (NSNumber *id in pins)
    if ([id isKindOfClass:NSNumber.class]) [keys addObject:id.stringValue];
  _pins = keys;
  _past = past;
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
  if ([name isEqual:@"networkPin"] && [self holds:[self deedKeys:key]]) return MVWord(@"Stop Keeping");
  // two chosen are those compared
  return [name isEqual:@"networkCompare"] && [self chosenBeside:key] ? MVWord(@"Compare") : MVNetworkDeedTitle(name, _real);
}

- (void)turnKept:(NSArray<NSString *> *)keys {
  if (!keys.count || [self whyOff:@"networkPin" on:keys.firstObject]) return;
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkPin", @"ids": [keys valueForKey:@"integerValue"], @"on": @(![self holds:keys])});
}

- (void)askStart {
  // a file open in the list has its own kept requests, and closes with no capture started
  NSWindow *home = self.window;
  if (!_pins.count || _har || !home) return [self start];
  if ([home.attachedSheet.identifier isEqual:kSheet]) return;
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(@"Start a new capture?");
  alert.informativeText = _pins.count == 1 ? MVWord(@"This removes the request you keep from the list.") : MVFormat(@"This removes the %@ requests you keep from the list.", @[MVCount(_pins.count)]);
  [alert addButtonWithTitle:MVWord(@"Save…")].identifier = @"networkSaveStart";
  NSButton *now = [alert addButtonWithTitle:MVWord(@"Start Without Saving")];
  now.identifier = @"networkStartNow";
  now.hasDestructiveAction = YES;
  MVAlertCancel(alert, @"networkStartCancel");
  alert.window.identifier = kSheet;
  __weak MVNetworkPane *weak = self;
  [alert beginSheetModalForWindow:home
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertSecondButtonReturn) [weak start];
                  if (answer != NSAlertFirstButtonReturn) return;
                  // the question's sheet ends first: one sheet stands on a window at a time
                  dispatch_async(dispatch_get_main_queue(), ^{
                    [weak saveThenStart];
                  });
                }];
}

- (void)saveThenStart {
  NSArray<NSString *> *kept = [_pins.allObjects sortedArrayUsingSelector:@selector(localizedStandardCompare:)];
  __weak MVNetworkPane *weak = self;
  [self save:kept
          on:self.window
        then:^{
          MVNetworkPane *pane = weak;
          if (pane) pane->_startsSaved = YES;
        }];
}

- (void)answered:(NSDictionary *)m {
  BOOL well = [m[@"ok"] boolValue];
  // a save done names its file: another deed's answer that comes before it is not its
  if (!_startsSaved || (well && !m[@"file"])) return;
  _startsSaved = NO;
  if (well) [self start];
}

- (void)saveSome:(NSArray<NSString *> *)keys on:(nullable NSWindow *)window {
  [self save:keys on:window then:nil];
}

/// To a file a person names, as the whole capture is, and `then` once it is asked for; a window kept behind opens no panel,
/// and what it saves goes to the Desktop.
- (void)save:(NSArray<NSString *> *)keys on:(nullable NSWindow *)window then:(void (^_Nullable)(void))then {
  NSArray<NSNumber *> *ids = [keys valueForKey:@"integerValue"];
  __weak MVNetworkPane *weak = self;
  void (^send)(NSString *) = ^(NSString *file) {
    NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkSave", @"ids": ids} mutableCopy];
    if (file) m[@"file"] = file;
    if (then) then();
    MVPaneSend(weak, m);
  };
  if (MVPlaceIsBehind() || !window) return send(nil);
  [self pickHarTo:window then:send];
}

@end
