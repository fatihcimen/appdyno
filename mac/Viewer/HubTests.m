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
  _tests.onRecord = ^(NSDictionary *device, NSString *folder) {
    [weak recordOn:device into:folder];
  };
  _tests.onFree = ^{
    [weak letDeviceGo];
  };
  _tests.onStep = ^(NSDictionary *device, NSDictionary *step) {
    [weak show:device step:step];
  };
  if (_devices) _tests.devices = _devices;
  return _tests;
}

/// The device up with its Flow pane, and its recording begun there, to be saved in the folder of a person's tests.
- (void)recordOn:(NSDictionary *)device into:(NSString *)folder {
  [self show:device
        then:^(MVWindow *window) {
          [window showPane:MVPaneFlow];
          // the same control stops one that goes on already
          if (!window.inspector.flow.recording) MVEmitFrom(window.screenView, @{@"op": @"control", @"name": @"recordFlow", @"folder": folder});
        }];
}

/// The device up with its Flow pane, and in it the step of a run's test that failed, as the parent finds it.
- (void)show:(NSDictionary *)device step:(NSDictionary *)step {
  [self show:device
        then:^(MVWindow *window) {
          [window showPane:MVPaneFlow];
          MVEmitFrom(window.screenView, @{@"op": @"control", @"name": @"failedStep", @"folder": step[@"folder"], @"run": step[@"run"], @"case": step[@"case"]});
        }];
}

/// A test just recorded is run where a person's tests are, in the folder it was saved in: asked by the Flow pane, which
/// finds the hub as its window's delegate.
- (void)runRecordedTest:(id)sender {
  [self goTo:@"Tests"];
  [self.testsPane openPage:@"run"];
}

/// The device up, and `then` in its window: at once where it stood behind the page.
- (void)show:(NSDictionary *)device then:(void (^)(MVWindow *window))then {
  _standWaits = device[@"id"];
  _whenStands = then;
  [self showDevice:device];
  [self standWaiting];
}

- (void)standWaiting {
  MVWindow *window = [self holder];
  if (!_standWaits || !window) return;
  // another may have been chosen meanwhile
  BOOL its = [_shown[@"id"] isEqual:_standWaits];
  _standWaits = nil;
  if (its) _whenStands(window);
  _whenStands = nil;
}

/// The device's picture let go with the page still standing, for another tool's tests to drive it: chosen again, it
/// comes back.
- (void)letDeviceGo {
  _shown = nil;
  [self tellChosen:nil];
}

@end
