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
  _tests.onMeasure = ^(NSDictionary *device, NSString *measure) {
    // a flow's times are read in its own pane
    [weak show:device
          then:^(MVWindow *window) {
            [window showPane:[measure hasSuffix:@".flow"] ? MVPaneFlow : MVPanePerf];
          }];
  };
  if (_devices) _tests.devices = _devices;
  return _tests;
}

/// The device up with its Flow pane, and its recording begun there.
- (void)recordOn:(NSDictionary *)device {
  [self show:device
        then:^(MVWindow *window) {
          [window showPane:MVPaneFlow];
          // the same control stops one that goes on already
          if (!window.inspector.flow.recording) [window perform:@"recordFlow"];
        }];
}

/// The device up, and `then` in its window: at once where it stood behind the page.
- (void)show:(NSDictionary *)device then:(void (^)(MVWindow *window))then {
  _standWaits = device[@"id"];
  _whenStands = then;
  [self showDevice:device];
  [self standWaiting];
}

- (void)standWaiting {
  MVWindow *standing = [self standing];
  if (!_standWaits || !standing) return;
  // another may have been chosen meanwhile
  BOOL its = [_shown[@"id"] isEqual:_standWaits];
  _standWaits = nil;
  if (its) _whenStands(standing);
  _whenStands = nil;
}

/// The device's picture let go with the page still standing, for another tool's tests to drive it: chosen again, it
/// comes back.
- (void)letDeviceGo {
  _shown = nil;
  [self tellChosen:nil];
}

@end
