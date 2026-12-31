// The hub's side of Tests: its page, and the device it has a goal, a recording or a person's own tests run on.
#import "HubParts.h"

@implementation MVHub (Tests)

- (MVTestsPane *)testsPane {
  if (_tests) return _tests;
  _tests = [MVTestsPane new];
  __weak MVHub *weak = self;
  _tests.onDevice = ^(NSDictionary *device) {
    [weak placeChose:device];
  };
  _tests.onOpen = ^(NSDictionary *ask) {
    [weak openGoal:ask];
  };
  _tests.onRecord = ^(NSDictionary *device) {
    [weak recordOn:device];
  };
  _tests.onFree = ^{
    [weak letDeviceGo];
  };
  if (_devices) _tests.devices = _devices;
  return _tests;
}

/// The device up with its Flow pane, and its recording begun there: at once where it stood behind the page.
- (void)recordOn:(NSDictionary *)device {
  _recordWaits = device[@"id"];
  [self showDevice:device];
  [self recordWaiting];
}

- (void)recordWaiting {
  MVWindow *standing = [self standing];
  if (!_recordWaits || !standing) return;
  BOOL its = [_shown[@"id"] isEqual:_recordWaits];
  _recordWaits = nil;
  // another was chosen meanwhile
  if (!its) return;
  [standing showPane:MVPaneFlow];
  // the same control stops one that goes on already
  if (!standing.inspector.flow.recording) [standing perform:@"recordFlow"];
}

/// The device's picture let go with the page still standing, for another tool's tests to drive it: chosen again, it
/// comes back.
- (void)letDeviceGo {
  _shown = nil;
  [self tellChosen:nil];
}

@end
