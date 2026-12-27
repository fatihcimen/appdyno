// In what order the parts of a window take Settings' text size, and that a list waits for its own turn: the pass each takes
// is judged with 5,000 requests listed (SelfTestNetworkGroup.m), and was half as long again where the list came first.
#import "Choices.h"
#import "Network.h"
#import "NetworkPane.h"
#import "Present.h"
#import "SelfTest.h"
#import "SelfTestSettings.h"

/// A view that says when it takes the size.
@interface MVSizedPart : NSView <MVTakesTextSize>
@property(nonatomic, copy) void (^onTake)(MVSizedPart *part);
@property(nonatomic) BOOL takesTextSizeLast;
@end

@implementation MVSizedPart
- (void)takeTextSize {
  self.onTake(self);
}
@end

/// The passes in which the size is taken, gone by.
static void taken(void) {
  MVPumpUntil(3, ^BOOL {
    return !MVPassesDue();
  });
}

/// The parts of a window take the size from its top down, in whatever order they were made, and the one that asks for it
/// last: a list that took it before the bar over it and the card beside it laid them out in its own pass too, and which
/// came first went by where each stood in memory.
static void checkFromTheTop(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(MVOffscreenAt, MVOffscreenAt, 200, 400) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.offscreen = YES;
  window.releasedWhenClosed = NO;
  NSMutableArray<NSString *> *took = [NSMutableArray array];
  for (NSNumber *row in @[@3, @0, @5, @1, @7, @2, @6, @4]) {
    MVSizedPart *part = [[MVSizedPart alloc] initWithFrame:NSMakeRect(0, 350 - 50 * row.doubleValue, 200, 50)];
    part.identifier = row.stringValue;
    part.onTake = ^(MVSizedPart *taking) {
      [took addObject:taking.identifier];
    };
    part.takesTextSizeLast = row.integerValue == 2;
    [window.contentView addSubview:part];
    MVTakeTextSizes(part);
  }
  [window orderBack:nil];
  MVSetPaneText(MVPaneTextLarge);
  taken();
  NSString *order = [took componentsJoinedByString:@" "];
  MVCheck(@"network: the parts of a window take a text size chosen from its top down, the one that gives the others their room last", [order isEqual:@"0 1 3 4 5 6 7 2"], order);
  [window orderOut:nil];
  MVSetPaneText(MVPaneTextSmall);
  taken();
}

/// The columns a list has room for go as the list takes the size, not as another part's pass moves it: the bar over it
/// grew first, and that pass held the columns of every row in it too.
static void checkColumnsWait(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(@[@{@"id": @1,
                                  @"method": @"GET",
                                  @"url": @"https://api.test/v1/items/1",
                                  @"status": @200,
                                  @"ms": @12}])];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSString * (^stand)(void) = ^{
    NSMutableArray<NSString *> *keys = [NSMutableArray array];
    for (NSTableColumn *column in list.tableView.tableColumns)
      if (!column.hidden) [keys addObject:column.identifier];
    return [keys componentsJoinedByString:@" "];
  };
  [pane.home layoutIfNeeded];
  NSString *small = stand();
  NSSize size = list.frame.size;
  MVSetPaneText(MVPaneTextLarge);
  [list setFrameSize:NSMakeSize(size.width, size.height - 12)];
  NSString *moved = stand();
  taken();
  NSString *large = stand();
  MVCheck(@"network: a list keeps its columns till it takes the text size chosen, whatever moves it before", size.width > 0 && [moved isEqual:small] && ![large isEqual:small], [NSString stringWithFormat:@"%.0f pt wide: %@; moved %@; taken %@", size.width, small, moved, large]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  [pane leaveHome];
}

void MVCheckSizedOrder(void) {
  checkFromTheTop();
  checkColumnsWait();
}
