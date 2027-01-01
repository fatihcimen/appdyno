// A device's window as it stands still in the hub's room, chosen again: its last picture, before a stream comes.
#import "HubParts.h"
#import "StageParts.h"
#import "WindowParts.h"

/// Each hub device's last picture, by its stage's name, with what showed it: what stands for it as it is chosen again.
static NSMutableDictionary<NSString *, NSDictionary *> *gStills;

@implementation MVWindow (Still)

- (void)standStill:(NSDictionary *)attach {
  _name = attach[@"title"] ?: @"appdyno";
  _root.stage = attach[@"stage"];
  _look = [attach[@"look"] isKindOfClass:NSDictionary.class] ? attach[@"look"] : @{};
  _kind = attach[@"source"][@"kind"];
  _standsStill = YES;
}

@end

@implementation MVStage (Still)

/// A hub device's picture as its stream leaves it, with what showed it, for when it is chosen again.
- (void)keepStill {
  id last = self.latest;
  if (!_name || !_attach || !last || _stats.size.width <= 0) return;
  if (!gStills) gStills = [NSMutableDictionary dictionary];
  gStills[_name] = @{@"attach": _attach, @"picture": last, @"size": [NSValue valueWithSize:_stats.size], @"turns": @(_turns)};
}

+ (BOOL)hasStill:(NSString *)name {
  return gStills[name] != nil;
}

/// A device that stopped or left the list keeps no still: chosen again, it starts anew.
+ (void)keepStillsOf:(NSArray<NSDictionary *> *)devices {
  NSMutableSet<NSString *> *running = [NSMutableSet set];
  for (NSDictionary *device in devices)
    if ([device isKindOfClass:NSDictionary.class] && [device[@"state"] isEqual:@"running"]) [running addObject:[device[@"serial"] ?: device[@"id"] description] ?: @""];
  for (NSString *name in gStills.allKeys)
    if (![running containsObject:name]) [gStills removeObjectForKey:name];
}

/// The device as its stream last left it, at once, dimmed under the words that it connects: the parent, which starts its
/// stream, attaches here, and the stream's pictures take its place. Until then it has no bar, no Inspector and no input of
/// its own, and asks the parent for nothing.
- (void)showStill {
  NSDictionary *still = gStills[_name ?: @""];
  if (!still || _windowless) return;
  MV_PROBE(MVProbeAction(@"still", MVNowMs()));
  _still = YES;
  // the device chosen away from stands until the parent ends its stream: it leaves the room now, as it would then, so
  // that the two do not share it
  MVWindow *was = ((MVRoomView *)_room).holder;
  if (was != _window) [was leave];
  if (!_window) [self makeWindow];
  [_window standStill:still[@"attach"]];
  [_window setTurns:[still[@"turns"] intValue]];
  [_window setPicture:[still[@"size"] sizeValue]];
  [_window showImage:(__bridge CVImageBufferRef)still[@"picture"]];
  [_window setStatus:@{@"state": @"connecting", @"title": @"Connecting"}];
}

- (BOOL)isStill {
  return _still;
}

/// Its window's Inspector's panes and then its window, each let go of in a pass: a window whose Inspector had shown six
/// panes held the pass it went in 69 ms. The window goes in its step though the stage is held still: a wait on the main
/// queue that held the stage let go of it 0.2 to 0.4 s after that step, as libdispatch let go of the wait, in whatever pass
/// came then.
- (NSArray<dispatch_block_t> *)lettingGo {
  NSMutableArray<dispatch_block_t> *steps = [NSMutableArray array];
  __weak MVInspector *inspector = _window.inspector;
  for (NSInteger at = 0; at < MVPanes; at++)
    if ([inspector madePane:at]) [steps addObject:^{
      [inspector letGoOfPane:at];
    }];
  __weak MVStage *weak = self;
  [steps addObject:^{
    [weak letGoOfWindow];
  }];
  return steps;
}

- (void)letGoOfWindow {
  // under the lock a source's thread reads it by, and freed past it
  os_unfair_lock_lock(&_taking);
  MVWindow *window = _window;
  _window = nil;
  os_unfair_lock_unlock(&_taking);
  (void)window;
}

/// A still whose stream never came goes, and nothing is said: the parent has no stage of this name to hear of.
- (void)putAway {
  [_window leave];
}

@end
