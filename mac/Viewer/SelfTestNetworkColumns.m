// The columns of the Network window's list: which stand in a wide list and which in a narrow one, what a person shows,
// hides, moves and widens, that it stands so in the next window, and the path with whatever room is left.
#import "NetworkColumns.h"
#import "NetworkSources.h"
#import "NetworkWidths.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSString *shown(NSTableView *table) {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  for (NSTableColumn *column in table.tableColumns)
    if (!column.hidden) [keys addObject:column.identifier];
  return [keys componentsJoinedByString:@" "];
}

/// The columns that show take the table's width, the last of them ending its figures 14 points in from its end.
static BOOL fills(NSTableView *table) {
  double wide = 0;
  for (NSTableColumn *column in table.tableColumns)
    if (!column.hidden) wide += column.width + table.intercellSpacing.width;
  double left = NSWidth(table.enclosingScrollView.contentView.bounds) - wide + table.intercellSpacing.width / 2 + MVNetworkFigureEnd;
  return fabs(left - MVNetworkEdge) < 0.6;
}

static MVNetworkCell *cell(MVNetworkPane *pane, NSString *request, NSString *column) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSInteger row = (NSInteger)[[list.shown valueForKey:@"key"] indexOfObject:request];
  return (MVNetworkCell *)[list.tableView viewAtColumn:[list.tableView columnWithIdentifier:column] row:row makeIfNecessary:YES];
}

/// The window as wide as leaves the list and what is open beside it this room: the sidebar's own is besides.
static void size(MVNetworkPane *pane, double wide) {
  [pane.home setContentSize:NSMakeSize(wide, 700)];
  [pane.home setContentSize:NSMakeSize(wide + pane.home.contentView.frame.size.width - pane.listRoom, 700)];
  [pane.home layoutIfNeeded];
}

static void checkRoom(MVNetworkPane *pane) {
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  size(pane, 1240);
  NSString *wide = shown(table);
  BOOL filled = fills(table);
  NSArray<NSString *> *said = @[cell(pane, @"12", @"id").words, cell(pane, @"12", @"path").words, cell(pane, @"12", @"path").query ?: @"", cell(pane, @"12", @"at").words];
  MVCheck(@"columns: in a wide list a request's mark, number, status, method, path, host, start, duration and size stand in that order and their timeline after them, the path taking what is left", [wide isEqual:@"mark id status method path host at ms size timeline"] && filled && [said[0] isEqual:@"#12"] && [said[1] isEqual:@"/v2/feed"] && [said[2] isEqual:@"?page=2"] && [said[3] hasSuffix:@".8"] && said[3].length == 10, [NSString stringWithFormat:@"%@ | filled %d | %@", wide, filled, [said componentsJoinedByString:@" "]]);
  [pane chooseRequest:@"12"];
  MVPump(0.05);
  NSString *beside = shown(table);
  BOOL besideFills = fills(table);
  [pane chooseRequest:@""];
  size(pane, 890);
  NSString *narrow = shown(table);
  BOOL narrowFills = fills(table);
  size(pane, 1240);
  MVCheck(@"columns: beside a request open its start stands yet, in a narrow window its size too, and the rest come back with the room", [beside isEqual:@"mark status method path at ms"] && besideFills && [narrow isEqual:@"mark status method path at ms size"] && narrowFills && [shown(table) isEqual:wide] && fills(table), [@[beside, narrow, shown(table)] componentsJoinedByString:@" | "]);
  [pane choose:@"networkByHost"];
  NSString *grouped = shown(table);
  [pane choose:@"networkByNone"];
  MVCheck(@"columns: under a row for each host the host has no column", ![grouped containsString:@"host"] && [shown(table) isEqual:wide], grouped);
}

/// A real press in the 6 points between each two columns, where the table has no cell, in a window that is not in front: a
/// row is one thing to a person, and one press in fourteen only brought the window forward.
static void checkBetween(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  NSMutableArray<NSString *> *missed = [NSMutableArray array];
  for (NSUInteger i = 0; i + 1 < table.tableColumns.count; i++) {
    if (table.tableColumns[i].hidden) continue;
    [pane chooseRequest:@""];
    MVPump(0.02);
    [pane.home layoutIfNeeded];
    [pane.home displayIfNeeded];
    NSRect row = [table rectOfRow:0], cell = [table frameOfCellAtColumn:(NSInteger)i row:0];
    MVRealClick(pane.home, [table convertPoint:NSMakePoint(NSMaxX(cell) + table.intercellSpacing.width / 2, NSMidY(row)) toView:nil]);
    MVPump(0.02);
    if (table.selectedRow != 0) [missed addObject:table.tableColumns[i].identifier];
  }
  [pane chooseRequest:@""];
  MVPump(0.05);
  [pane.home layoutIfNeeded];
  MVCheckRowClick(@"columns: a press between two columns chooses the row as one on its words does", !missed.count, [@"nothing after " stringByAppendingString:[missed componentsJoinedByString:@", "]]);
}

/// The menu of the columns' names, as it opens; and one of its items chosen.
static NSMenuItem *item(NSTableView *table, NSString *title) {
  NSMenu *menu = table.headerView.menu;
  [menu.delegate menuNeedsUpdate:menu];
  return [menu itemWithTitle:MVWord(title)];
}

static void choose(NSTableView *table, NSString *title) {
  NSMenuItem *one = item(table, title);
  if (one) [table.headerView.menu performActionForItemAtIndex:[table.headerView.menu indexOfItem:one]];
}

static void checkChosen(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  MVNetworkWidths *widths = [list valueForKey:@"_widths"];
  NSMutableArray<NSDictionary *> *kept = [NSMutableArray array];
  __weak MVNetworkWidths *weak = widths;
  widths.onChoose = ^{
    [kept addObject:weak.chosen];
  };
  BOOL off = item(table, @"Type").state == NSControlStateValueOff, on = item(table, @"Host").state == NSControlStateValueOn, stays = !item(table, @"Path");
  choose(table, @"Type");
  choose(table, @"Host");
  NSString *turned = shown(table);
  // moved as the table moves one for a drag in its header: the mark stays first
  id<NSTableViewDelegate> says = table.delegate;
  BOOL leads = ![says tableView:table shouldReorderColumn:0 toColumn:3] && ![says tableView:table shouldReorderColumn:3 toColumn:0] && [says tableView:table shouldReorderColumn:3 toColumn:5];
  [table moveColumn:[table columnWithIdentifier:@"ms"] toColumn:1];
  [table tableColumnWithIdentifier:@"method"].width = 90;
  NSString *moved = shown(table);
  BOOL filled = fills(table);
  MVCheck(@"columns: the menu of their names shows and hides each but the path, and one moved or widened keeps the path filling the rest", off && on && stays && leads && [turned isEqual:@"mark id status method path at ms size type timeline"] && [moved isEqual:@"mark ms id status method path at size type timeline"] && filled && kept.count >= 4, [NSString stringWithFormat:@"%d%d%d%d | %@ | %@ | filled %d | kept %lu", off, on, stays, leads, turned, moved, filled, (unsigned long)kept.count]);
  // in a window of its own, set as it was kept; and one from a hand that wrote what no version kept
  MVNetworkTable *next = [[MVNetworkTable alloc] initWithFrame:NSMakeRect(0, 0, 1240, 400)];
  MVNetworkWidths *nexts = [next valueForKey:@"_widths"];
  nexts.chosen = kept.lastObject;
  BOOL same = [shown(next.tableView) isEqual:moved] && [next.tableView tableColumnWithIdentifier:@"method"].width == 90;
  nexts.chosen = @{@"shown": @[@"x"],
                   @"order": @[@3, @"gone", @"size"],
                   @"widths": @{@"method": @"wide"},
                   @"sort": @"gone"};
  BOOL sound = [shown(next.tableView) hasPrefix:@"mark size "] && next.tableView.numberOfColumns == table.numberOfColumns;
  MVCheck(@"columns: what a person chose stands in the next window, and what was kept wrong is passed over", same && sound, shown(next.tableView));
  choose(table, @"Restore Default Columns");
  MVCheck(@"columns: Restore Default Columns brings back those of the first window", [shown(table) isEqual:@"mark id status method path host at ms size timeline"] && [table tableColumnWithIdentifier:@"method"].width == MVNetworkColumnStart(@"method"), shown(table));
  widths.onChoose = nil;
}

/// A list by itself, as wide as it is made: which columns stand in it.
static NSString *atWide(MVNetworkTable *list, double wide) {
  [list setFrameSize:NSMakeSize(wide, 400)];
  return shown(list.tableView);
}

/// Each column has a width of the list it comes at; one a person asked for where it has no room of its own stands in any.
static void checkSteps(void) {
  MVNetworkTable *list = [[MVNetworkTable alloc] initWithFrame:NSMakeRect(0, 0, 1000, 400)];
  MVNetworkWidths *widths = [list valueForKey:@"_widths"];
  NSArray<NSString *> *steps = @[atWide(list, 599), atWide(list, 600), atWide(list, 720), atWide(list, 899), atWide(list, 900), atWide(list, 1079), atWide(list, 1080)];
  double least = widths.least;
  atWide(list, 500);
  [widths turn:@"size"];
  NSString *asked = atWide(list, 420);
  // hidden where it has room and shown there again, it stands as at first
  atWide(list, 1000);
  [widths turn:@"at"];
  [widths turn:@"at"];
  NSString *again = atWide(list, 599);
  [widths turn:@"size"];
  NSString *none = atWide(list, 1000);
  BOOL sound = [steps isEqual:@[@"mark status method path ms", @"mark status method path at ms", @"mark status method path at ms size", @"mark status method path at ms size", @"mark id status method path host at ms size", @"mark id status method path host at ms size", @"mark id status method path host at ms size timeline"]];
  MVCheck(@"columns: the start, the size, then the number and the host, and the timeline each come as the list has room for them", sound && least < 420, [NSString stringWithFormat:@"%@ | least %.0f", [steps componentsJoinedByString:@" | "], least]);
  MVCheck(@"columns: one asked for in a list too narrow for it stands in any, and one hidden and shown again as at first", [asked isEqual:@"mark status method path ms size"] && [again isEqual:asked] && [none isEqual:@"mark id status method path host at ms"], [@[asked, again, none] componentsJoinedByString:@" | "]);
}

static void checkFit(MVNetworkPane *pane) {
  // the column moved above slid to its place, and one set as it slides comes to its width with it
  MVPump(0.4);
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  NSInteger host = [table columnWithIdentifier:@"host"];
  double fit = [table.delegate tableView:table sizeToFitWidthOfColumn:host];
  table.tableColumns[(NSUInteger)host].width = fit;
  // a cell takes its column's new width as the table lays its rows out
  [table layoutSubtreeIfNeeded];
  [pane.home displayIfNeeded];
  MVPump(0.05);
  MVNetworkCell *longest = cell(pane, @"12", @"host");
  MVCheck(@"columns: a double click on a column's edge makes it as wide as its widest words", [longest needs] <= NSWidth(longest.bounds) + 0.5 && fit < [longest needs] + 8, [NSString stringWithFormat:@"%.0f for %.0f", fit, [longest needs]]);
}

void MVCheckNetworkColumns(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  NSMutableDictionary *far = [MVNetworkRequest(12, @"GET", @"https://images-from-far.cdn.shop.test/v2/feed?page=2", 200, 84) mutableCopy];
  far[@"at"] = @"2026-12-19T16:00:15.812Z";
  [pane show:MVNetworkProbing(@[MVNetworkRequest(11, @"GET", @"https://api.shop.test/v2/cart", 404, 5), far])];
  checkRoom(pane);
  checkBetween(pane);
  checkSteps();
  // the number an agent names a request by, whole after a long capture
  [pane show:MVNetworkProbing(@[MVNetworkRequest(99999, @"GET", @"https://api.shop.test/v2/cart", 200, 5)])];
  MVNetworkCell *number = cell(pane, @"99999", @"id");
  MVCheck(@"columns: a request's number stands whole in its column as it starts, to five figures", [number.words isEqual:@"#99999"] && !number.cut, [NSString stringWithFormat:@"%@, %.0f of %.0f", number.words, NSWidth(number.frame), number.needs]);
  [pane show:MVNetworkProbing(@[MVNetworkRequest(13, @"GET", @"https://api.shop.test/v2/me?key=•••&page=2#top", 200, 5)])];
  NSString *asked = cell(pane, @"13", @"path").query;
  MVCheck(@"columns: a hidden value of a query stands as its dots after the path, as in the address itself", [asked isEqual:@"?key=•••&page=2"], asked);
  [pane show:MVNetworkProbing(@[MVNetworkRequest(11, @"GET", @"https://api.shop.test/v2/cart", 404, 5), far])];
  checkChosen(pane);
  checkFit(pane);
  [pane leaveHome];
  MVCheckNetworkLead();
}
