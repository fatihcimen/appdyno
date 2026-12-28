// In what order the parts of a window take Settings' text size, and that a list waits for its own turn: the pass each takes
// is judged with 5,000 requests listed (SelfTestNetworkGroup.m), and was half as long again where the list came first.
#import "Choices.h"
#import "Network.h"
#import "NetworkPane.h"
#import "NetworkSources.h"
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

/// A row's cells, each laid out where it stands.
@interface MVLaidCell : NSView
@property(nonatomic) NSInteger laid;
@end

@implementation MVLaidCell
- (void)layout {
  [super layout];
  self.laid++;
}
@end

/// A row being made lays nothing out: AppKit asks it to for each, to put its cells in the keyboard's order, and in a
/// window of constraints gave each cell its own, a third of what a list of ten columns took to come.
static void checkRowsMade(void) {
  MVNetworkRowView *row = [[MVNetworkRowView alloc] initWithFrame:NSMakeRect(0, 0, 200, 22)];
  MVLaidCell *cell = [[MVLaidCell alloc] initWithFrame:row.bounds];
  [row addSubview:cell];
  [row layoutSubtreeIfNeeded];
  NSInteger made = cell.laid;
  NSView *list = [[NSView alloc] initWithFrame:row.bounds];
  [list addSubview:row];
  [row layoutSubtreeIfNeeded];
  MVCheck(@"network: a row is laid out once it stands in the list, and not as it is made", made == 0 && cell.laid > 0, [NSString stringWithFormat:@"%ld as made, %ld in the list", (long)made, (long)cell.laid]);
}

/// The sidebar's rows are as high as the size asks in the pass that takes it: AppKit moved them there a frame at a time,
/// each frame drawing them all again beside the list, which had its own rows to make.
static void checkSidebarAtOnce(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/1", 200, 12), MVNetworkRequest(2, @"GET", @"https://b.test/2", 200, 12)])];
  // room for the sidebar at Large too
  [pane.home setContentSize:NSMakeSize(1800, 700)];
  taken();
  NSTableView *rows = (NSTableView *)MVViewNamed(pane.home.contentView, @"networkSources");
  NSMutableSet<NSNumber *> *stood = [NSMutableSet set];
  void (^look)(void) = ^{
    [rows enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, __unused NSInteger at) {
      [stood addObject:@(NSHeight(view.frame))];
    }];
  };
  look();
  NSUInteger was = stood.count;
  for (NSNumber *text in @[@(MVPaneTextLarge), @(MVPaneTextSmall)]) {
    MVSetPaneText((MVPaneText)text.integerValue);
    for (int frame = 0; frame < 40; frame++) {
      MVPump(0.01);
      look();
    }
  }
  NSString *said = [[stood.allObjects sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@" "];
  MVCheck(@"sources: the sidebar's rows stand at a text size chosen in the pass that takes it, none moved there by frames", rows.numberOfRows > 1 && was > 0 && stood.count == 2 * was, [NSString stringWithFormat:@"%lu heights at Small, then %@ pt high", (unsigned long)was, said]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  [pane leaveHome];
}

/// One that holds another at the same corner takes it before that one, with other windows' parts at that corner too: told
/// only from each other, the two came in any order where one of those was sorted between them.
static void checkHolderFirst(void) {
  NSMutableArray<NSString *> *took = [NSMutableArray array];
  NSMutableArray<NSWindow *> *windows = [NSMutableArray array];
  for (int at = 0; at < 24; at++) {
    MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(MVOffscreenAt, MVOffscreenAt, 200, 200) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    window.offscreen = YES;
    window.releasedWhenClosed = NO;
    MVSizedPart *holds = [[MVSizedPart alloc] initWithFrame:NSMakeRect(0, 0, 200, 200)], *held = [[MVSizedPart alloc] initWithFrame:holds.bounds];
    for (MVSizedPart *part in @[held, holds]) {
      part.identifier = [NSString stringWithFormat:@"%d%@", at, part == holds ? @"" : @" in it"];
      part.onTake = ^(MVSizedPart *taking) {
        [took addObject:taking.identifier];
      };
      MVTakeTextSizes(part);
    }
    [holds addSubview:held];
    [window.contentView addSubview:holds];
    [window orderBack:nil];
    [windows addObject:window];
  }
  MVSetPaneText(MVPaneTextLarge);
  taken();
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (int at = 0; at < 24; at++) {
    NSString *name = [NSString stringWithFormat:@"%d", at];
    if ([took indexOfObject:name] > [took indexOfObject:[name stringByAppendingString:@" in it"]]) [wrong addObject:name];
  }
  MVCheck(@"network: a part that holds another takes a text size before it, whatever other windows have at its corner", took.count == 48 && !wrong.count, [NSString stringWithFormat:@"%lu took it; before what holds them: %@", (unsigned long)took.count, [wrong componentsJoinedByString:@" "]]);
  for (NSWindow *window in windows) [window orderOut:nil];
  MVSetPaneText(MVPaneTextSmall);
  taken();
}

/// One that goes as it takes the size, for want of room, has its rows at the old one: it takes it again once it is seen.
static void checkGoneTakesAgain(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(MVOffscreenAt, MVOffscreenAt, 200, 200) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.offscreen = YES;
  window.releasedWhenClosed = NO;
  __block int went = 0, stayed = 0;
  MVSizedPart *goes = [[MVSizedPart alloc] initWithFrame:NSMakeRect(0, 100, 200, 100)], *stays = [[MVSizedPart alloc] initWithFrame:NSMakeRect(0, 0, 200, 100)];
  goes.onTake = ^(MVSizedPart *taking) {
    taking.hidden = !went++;
  };
  stays.onTake = ^(__unused MVSizedPart *taking) {
    stayed++;
  };
  for (MVSizedPart *part in @[goes, stays]) {
    [window.contentView addSubview:part];
    MVTakeTextSizes(part);
  }
  [window orderBack:nil];
  MVSetPaneText(MVPaneTextLarge);
  taken();
  int hidden = went;
  goes.hidden = NO;
  for (MVSizedPart *part in @[goes, stays]) MVTakeTextSizesNow(part);
  MVCheck(@"network: a part that goes as it takes a text size takes it again as it comes back, and one that stays once", hidden == 1 && went == 2 && stayed == 1, [NSString stringWithFormat:@"%d gone, %d back; %d stayed", hidden, went, stayed]);
  [window orderOut:nil];
  MVSetPaneText(MVPaneTextSmall);
  taken();
}

/// A window with no room for its sidebar at Large: its button leaves the toolbar in a pass before the sidebar goes. Both
/// in one, with the rows of a sidebar no one saw any more, held it longer than the list's own did.
static void checkSwitchFirst(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/1", 200, 12), MVNetworkRequest(2, @"GET", @"https://b.test/2", 200, 12)])];
  taken();
  NSMutableArray<NSString *> *stood = [NSMutableArray array];
  void (^look)(void) = ^{
    BOOL button = [[pane.home.toolbar.items valueForKey:@"itemIdentifier"] containsObject:@"networkSidebar"];
    NSString *now = [NSString stringWithFormat:@"%@%@", button ? @"button " : @"", pane.sourcesStand ? @"sidebar" : @""];
    if (![now isEqual:stood.lastObject]) [stood addObject:now];
  };
  CFRunLoopObserverRef asleep = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopBeforeWaiting, YES, 0, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    look();
  });
  [pane.home setContentSize:NSMakeSize(1280, 700)];
  taken();
  look();
  CFRunLoopAddObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  MVSetPaneText(MVPaneTextLarge);
  taken();
  MVSetPaneText(MVPaneTextSmall);
  taken();
  look();
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  CFRelease(asleep);
  NSString *said = [stood componentsJoinedByString:@", "];
  MVCheck(@"sources: a text size the sidebar has no room at takes its button a pass before it, and back so too", [said isEqual:@"button sidebar, sidebar, , button , button sidebar"], said);
  [pane leaveHome];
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
  checkHolderFirst();
  checkGoneTakesAgain();
  checkRowsMade();
  checkSidebarAtOnce();
  checkSwitchFirst();
  checkColumnsWait();
}
