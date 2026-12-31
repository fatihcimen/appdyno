// The hub's side of a goal: opened on a device from Tests, its steps beside that device, each ticked by what the parent
// reads there, and the device never left for a place by it.
#import "HubParts.h"
#import "Paths.h"
#import "Viewer.h"

@implementation MVHub (Paths)

/// The steps of a goal that stand beside a device, made as one is first told of.
- (MVPathPane *)pathPane {
  if (_path) return _path;
  _path = [MVPathPane new];
  __weak MVHub *weak = self;
  _path.onPane = ^(NSInteger pane) {
    [weak openPane:pane];
  };
  return _path;
}

/// Its device comes up with the goal's steps beside it; a comparison of two builds is followed on its own page, and its
/// device is chosen behind that where it is not yet, as its window measures.
- (void)openGoal:(NSDictionary *)ask {
  BOOL stays = [ask[@"path"] isEqual:@"check_slowdown"];
  _pathOpening = stays ? nil : ask[@"serial"];
  for (NSDictionary *device in _devices)
    if (stays && ![_chosen isEqual:ask[@"serial"]] && [(device[@"serial"] ?: device[@"id"]) isEqual:ask[@"serial"]]) [self placeChose:device];
  MVEmit(ask);
}

- (void)openPane:(NSInteger)pane {
  [[self holder] showPane:pane];
}

/// The other of two took the bar: its goal's steps stand beside it, not the first one's.
- (void)askPathOf:(NSString *)serial {
  [self standPath:NO];
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"state", @"serial": serial});
}

- (void)standPath:(BOOL)on {
  MVRoomView *room = (MVRoomView *)_room;
  if (on && !_path.superview) [room addSubview:_path];
  if (!on) [_path removeFromSuperview];
  room.path = on ? _path : nil;
  room.needsLayout = YES;
}

- (void)showPath:(NSDictionary *)message {
  NSString *serial = message[@"serial"];
  BOOL asked = [serial isEqual:_pathOpening];
  if (asked) [_tests heardGoal];
  if (asked) _pathOpening = nil;
  if ([message[@"other"] isKindOfClass:NSString.class]) return [_tests heardOther:message[@"other"]];
  NSDictionary *view = [message[@"view"] isKindOfClass:NSDictionary.class] ? message[@"view"] : nil;
  [_tests showGoal:view of:serial];
  // only the answer to an open just asked for stands the device up: a goal told of otherwise takes no one from a place
  for (NSDictionary *device in _devices)
    if (asked && view && [(device[@"serial"] ?: device[@"id"]) isEqual:serial]) [self showDevice:device];
  if (![serial isEqual:_chosen]) return;
  // made as there is one to show: most devices have none
  if (view) [self.pathPane show:view serial:serial];
  else [_path show:nil serial:serial];
  [self standPath:view != nil];
}

@end
