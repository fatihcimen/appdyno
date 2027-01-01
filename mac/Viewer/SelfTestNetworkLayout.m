// The Network window's regions: how far down its first request stands, the size it opens at and the least it takes, and
// the list and the card a person reads beside it, each with the room it needs.
#import "NetworkSources.h"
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

/// The list and the card as they stand in their window: which way they are parted, and how large each is.
typedef struct {
  BOOL under;
  NSSize list, card;
} Stands;

static Stands stands(MVNetworkPane *pane) {
  [pane.home layoutIfNeeded];
  NSSplitView *split = [pane valueForKey:@"_split"];
  NSView *list = split.subviews.firstObject, *card = pane.detailView;
  NSRect one = [list convertRect:list.bounds toView:nil], two = [card convertRect:card.bounds toView:nil];
  return (Stands){.under = NSMaxY(two) <= NSMinY(one) + 0.5, .list = one.size, .card = card.hidden ? NSZeroSize : two.size};
}

static NSString *told(Stands s) {
  return [NSString stringWithFormat:@"%@, list %.0f x %.0f, card %.0f x %.0f", s.under ? @"under" : @"right", s.list.width, s.list.height, s.card.width, s.card.height];
}

/// The card stands right of the list with 46 percent of the room beside the sidebar, at least 420 pt; under it where the
/// window is under 900 pt wide, or where a person puts it there; and each has the room it needs at the window's least size.
static void checkCard(MVNetworkPane *pane) {
  NSWindow *home = pane.home;
  [home setContentSize:NSMakeSize(1240, 760)];
  [pane chooseRequest:@"2"];
  Stands wide = stands(pane);
  double share = wide.card.width / pane.listRoom;
  MVCheck(@"layout: at 1240 pt the card stands right of the list, with 46 percent of the room beside the sidebar", !wide.under && share > 0.45 && share < 0.47 && wide.list.height == wide.card.height, told(wide));
  [home setContentSize:NSMakeSize(900, 640)];
  Stands edge = stands(pane);
  [home setContentSize:NSMakeSize(899, 640)];
  Stands narrow = stands(pane);
  MVCheck(@"layout: at 900 pt the card is 420 pt wide beside the list, and under 900 pt it goes under the list, as wide as the window", !edge.under && edge.card.width >= 419.5 && narrow.under && narrow.list.width == 899 && narrow.card.width == 899, [NSString stringWithFormat:@"%@ / %@", told(edge), told(narrow)]);
  [home setContentSize:NSMakeSize(760, 480)];
  Stands least = stands(pane);
  [pane chooseRequest:@""];
  [pane chooseRequest:@"2"];
  Stands opened = stands(pane);
  BOOL both = YES;
  for (NSValue *one in @[[NSValue valueWithSize:least.list], [NSValue valueWithSize:opened.list]]) both = both && one.sizeValue.height >= 160;
  for (NSValue *one in @[[NSValue valueWithSize:least.card], [NSValue valueWithSize:opened.card]]) both = both && one.sizeValue.height >= 239.5;
  MVCheck(@"layout: at 760 x 480 the list keeps 160 pt of height and the card 240, made that small or opened there", both && least.under && opened.under && NSEqualSizes(home.contentView.frame.size, NSMakeSize(760, 480)), [NSString stringWithFormat:@"%@ / %@ in %@", told(least), told(opened), NSStringFromSize(home.contentView.frame.size)]);
  // the line between them, moved by hand, stops where either would have too little
  NSSplitView *split = [pane valueForKey:@"_split"];
  double low = [pane splitView:split constrainMinCoordinate:0 ofSubviewAt:0], high = [pane splitView:split constrainMaxCoordinate:NSHeight(split.bounds) ofSubviewAt:0];
  MVCheck(@"layout: the line between the two, moved up and down, leaves the list 160 pt and the card 240", low == 160 && fabs(NSHeight(split.bounds) - split.dividerThickness - high - 240) < 0.5, [NSString stringWithFormat:@"%.0f to %.0f of %.0f", low, high, NSHeight(split.bounds)]);
  NSMenuItem *item = MVNetworkBarItem(@"networkLayout", pane);
  BOOL offThere = ![pane validateMenuItem:item] && item.state == NSControlStateValueOn && item.toolTip.length;
  [home setContentSize:NSMakeSize(1240, 760)];
  Stands again = stands(pane);
  BOOL onHere = [pane validateMenuItem:item] && item.state == NSControlStateValueOff && !item.toolTip.length;
  MVCheck(@"layout: with room again the card is back beside the list as wide as it was", !again.under && fabs(again.card.width - wide.card.width) < 1, told(again));
  MVCheck(@"layout: the Network menu's Details Under the List is checked and off with why where the window has no room beside it, and a person's to choose where it has", offThere && onHere, [NSString stringWithFormat:@"narrow %d, wide %d, %@", offThere, onHere, item.toolTip]);
  [pane menuChosen:item];
  Stands chosen = stands(pane);
  BOOL host = !((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView.tableColumns[4].hidden, checked = [pane validateMenuItem:item] && item.state == NSControlStateValueOn;
  MVCheck(@"layout: put under the list by a person it stands there at any width, and the list has its wide columns again", chosen.under && chosen.list.width == pane.listRoom && chosen.card.height >= 300 && chosen.list.height >= 160 && host && checked, [NSString stringWithFormat:@"%@, host %d, checked %d", told(chosen), host, checked]);
  [pane menuChosen:item];
  Stands back = stands(pane);
  MVCheck(@"layout: and beside it again as they choose", !back.under && fabs(back.card.width - wide.card.width) < 1, told(back));
  [pane chooseRequest:@""];
}

/// A rule's form under the list, in a window too low for both: it has the room of all but four requests, and the list its
/// own again as the form closes.
static void checkForm(MVNetworkPane *pane) {
  NSWindow *home = pane.home;
  [home setContentSize:NSMakeSize(760, 480)];
  [pane openRules];
  [home layoutIfNeeded];
  NSSplitView *split = [pane valueForKey:@"_split"];
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  double (^list)(void) = ^double {
    [home layoutIfNeeded];
    return NSHeight(split.subviews.firstObject.frame);
  };
  double before = list(), four = NSHeight(table.headerView.frame) + 4 * table.rowHeight;
  [(NSButton *)MVFindControl(pane.rules, @"networkRuleNew") performClick:nil];
  double open = list();
  [pane.rules leave:^{}];
  double after = list();
  MVCheck(@"layout: a rule's form under the list leaves it four requests, and closed gives it its room again", before >= 160 && fabs(open - four) < 1 && fabs(after - before) < 1, [NSString stringWithFormat:@"%.0f, then %.0f of %.0f, then %.0f", before, open, four, after]);
  [pane closeRules];
}

/// A refusal at the window's foot, by the width the window has for it: at the Inspector's it took five lines of a
/// window 1,180 points wide.
static void checkFoot(MVNetworkPane *pane) {
  NSString *why = @"nothing listens on 127.0.0.1:8888: start your proxy first, or choose another way under the list of ways this device has";
  [pane show:@{@"op": @"answer",
               @"ok": @NO,
               @"text": why}];
  [pane.home layoutIfNeeded];
  NSTextField *said = [pane.answer valueForKey:@"_words"];
  double high = NSHeight(said.frame), line = said.font.ascender - said.font.descender + said.font.leading;
  MVCheck(@"window: a refusal at its foot takes the width it has, not the Inspector's", [said.stringValue isEqual:why] && high < 2.5 * line && NSWidth(said.frame) > 400, [NSString stringWithFormat:@"%.0f wide, %.0f high, a line %.0f: %@", NSWidth(said.frame), high, line, said.stringValue]);
  [pane.answer clear];
}

void MVCheckNetworkLayout(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  checkRegions(pane);
  checkCard(pane);
  checkForm(pane);
  checkFoot(pane);
  [pane leaveHome];
}

void MVCheckNetworkParts(void) {
  MVCheckNetworkLayout();
  MVCheckNetworkBar();
  MVCheckNetworkFolds();
  MVCheckNetworkEndpoints();
  MVCheckNetworkCame();
  MVCheckNetworkScope();
  MVCheckNetworkWhere();
  MVCheckNetworkColumns();
  MVCheckNetworkOwn();
  MVCheckNetworkSpread();
  MVCheckNetworkCurl();
  MVCheckNetworkRuns();
  MVCheckNetworkMarks();
  MVCheckNetworkTimeline();
  MVCheckNetworkKeep();
  MVCheckNetworkRoom();
  MVCheckNetworkEditor();
  MVCheckNetworkNew();
}
