// The finish of the panes: a card with no reading is a line, a measure's row answers the pointer, a finding's words come
// before its details, and no button is as wide as its pane.
#import "AuditPane.h"
#import "DataGrid.h"
#import "DataPane.h"
#import "FirstRun.h"
#import "HubParts.h"
#import "Inspector.h"
#import "Readings.h"
#import "SelfTestAudit.h"
#import "SelfTestFinish.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

/// Every view of a kind in sight under `view`.
static NSArray *all(Class kind, NSView *view) {
  NSMutableArray *found = [NSMutableArray array];
  if (view.hidden) return found;
  if ([view isKindOfClass:kind]) [found addObject:view];
  for (NSView *inside in view.subviews) [found addObjectsFromArray:all(kind, inside)];
  return found;
}

/// Every Android device wears one symbol: the pool's had a keypad phone where the sidebar's has a phone of today.
static void checkPoolMark(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub goTo:@"Tools"];
  [hub showClients:@{@"pool": @{@"devices": @[@{@"serial": @"E1", @"name": @"appdyno-pool-a1", @"platform": @"android", @"state": @"stopped"}],
                                @"waiting": @[],
                                @"bases": @[],
                                @"running": @[]}}];
  MVPump(0.1);
  [hub.room.window layoutIfNeeded];
  MVInk *mark = [all(MVInk.class, hub.toolsPane.poolPane.view) firstObject];
  MVInk *wants = [[MVInk alloc] initWithSymbol:@"smartphone" color:MVQuietColor() size:mark.size];
  // a symbol's own shape has its own size
  MVCheck(@"pool: an emulator of it wears the phone each Android device does", mark && NSEqualSizes(mark.intrinsicContentSize, wants.intrinsicContentSize), [NSString stringWithFormat:@"%@ for %@", NSStringFromSize(mark.intrinsicContentSize), NSStringFromSize(wants.intrinsicContentSize)]);
  [hub.room.window orderOut:nil];
}

void MVCheckFinishPanes(void) {
  checkPoolMark();
}
