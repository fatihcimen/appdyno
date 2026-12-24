// The Network window's regions: how far down its first request stands, the size it opens at and the least it takes, and
// the list and the card a person reads beside it, each with the room it needs.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

/// The toolbar over a window's content, as tall as the system makes a unified one.
static double barHigh(NSWindow *home) {
  return NSHeight(home.frame) - NSHeight(home.contentView.frame);
}

/// How far under its window's top a part of it begins.
static double under(NSView *part, NSRect box) {
  return NSHeight(part.window.frame) - NSMaxY([part convertRect:box toView:nil]);
}

/// A few requests to a few hosts, as a capture lists them.
static NSArray<NSDictionary *> *few(void) {
  NSArray *paths = @[@"/v2/cart", @"/v2/orders/81", @"/v2/pay", @"/v2/feed?page=2", @"/v2/profile"], *statuses = @[@200, @404, @201, @200, @503];
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSUInteger i = 0; i < paths.count; i++) [all addObject:MVNetworkRequest((NSInteger)i + 1, i == 2 ? @"POST" : @"GET", [(i == 3 ? @"https://cdn.shop.test" : @"https://api.shop.test") stringByAppendingString:paths[i]], [statuses[i] integerValue], 80 + (NSInteger)i)];
  return all;
}

/// The toolbar, the scope bar and the columns' names take 110 pt of the window's top, and the rows the rest.
static void checkRegions(MVNetworkPane *pane) {
  NSWindow *home = pane.home;
  [home setContentSize:NSMakeSize(1240, 760 - barHigh(home))];
  [pane show:MVNetworkProbing(few())];
  MVPump(0.05);
  [home layoutIfNeeded];
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  double first = under(table, [table rectOfRow:0]), names = NSHeight(table.headerView.frame);
  MVCheck(@"layout: the first request starts 110 pt under the window's top, its columns' names 26 pt high over it", fabs(first - 110) < 0.6 && fabs(names - 26) < 0.6 && fabs([table rectOfRow:0].size.height - 22) < 0.6, [NSString stringWithFormat:@"%.1f under the top, names %.1f, a row %.1f, the bar %.1f", first, names, [table rectOfRow:0].size.height, barHigh(home)]);
}

void MVCheckNetworkLayout(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  checkRegions(pane);
  [pane leaveHome];
}
