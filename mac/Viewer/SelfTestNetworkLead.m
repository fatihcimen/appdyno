// What the Network window's list begins with: one line down its left, as far in as the scope bar over it, the column of
// marks, which stands only where the list has one, and where each request went, said before its path in a list that has
// no other place for it.
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSDictionary *with(NSDictionary *entry, NSDictionary *more) {
  NSMutableDictionary *e = [entry mutableCopy];
  [e addEntriesFromDictionary:more];
  return e;
}

/// Requests to two hosts, which all came back: none has a mark, one was refused.
static NSArray<NSDictionary *> *plain(void) {
  return @[
    MVNetworkRequest(1, @"GET", @"https://api.shop.test/v2/orders/81?expand=items", 200, 84),
    MVNetworkRequest(2, @"GET", @"https://api.shop.test/", 404, 212),
    MVNetworkRequest(3, @"POST", @"https://pay.shop.test:8443/", 202, 38),
    MVNetworkRequest(4, @"GET", @"https://api.shop.test/v2/feed", 200, 61),
  ];
}

static NSTableView *tableOf(MVNetworkPane *pane) {
  return ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
}

static void stand(MVNetworkPane *pane, double wide, NSString *open) {
  [pane.home setContentSize:NSMakeSize(wide, 700)];
  [pane chooseRequest:open];
  MVPump(0.05);
  [pane.home layoutIfNeeded];
}

/// Where the names, each row and the scope bar's parts begin, or end, from the list's own edge, each of them that is not
/// 14 points in; chosen rows are drawn on a ground of their own and are passed over.
static NSArray<NSString *> *offLine(MVNetworkPane *pane, BOOL ends) {
  NSTableView *table = tableOf(pane);
  NSView *list = table.enclosingScrollView, *scope = [pane valueForKey:@"_scope"];
  double wide = NSWidth(list.bounds);
  NSMutableArray<NSString *> *off = [NSMutableArray array];
  void (^judge)(NSString *, double) = ^(NSString *name, double at) {
    double in = ends ? wide - at : at;
    // a letter's own side is no more than a point and a half
    if (at < 0 || in < 13.4 || in > 15.6) [off addObject:[NSString stringWithFormat:@"%@ %.1f in", name, in]];
  };
  judge(@"names", MVNetworkInkAt(table.headerView, table.headerView.visibleRect, list, ends));
  for (NSInteger row = 0; row < table.numberOfRows; row++) {
    if (row == table.selectedRow) continue;
    NSView *view = [table rowViewAtRow:row makeIfNecessary:YES];
    judge([NSString stringWithFormat:@"row %ld", (long)row], MVNetworkInkAt(view, view.bounds, list, ends));
  }
  double first = INFINITY, last = 0;
  for (NSView *part in scope.subviews) {
    if (part.hidden) continue;
    first = MIN(first, NSMinX(part.frame));
    last = MAX(last, NSMaxX(part.frame));
  }
  judge(@"scope bar", ends ? NSMinX(list.frame) + wide - (NSWidth(scope.bounds) - last) : first);
  return off;
}

/// The list beside a card and without one, narrow and wide, by each and under its hosts' rows.
static void checkLine(MVNetworkPane *pane) {
  NSMutableArray<NSString *> *off = [NSMutableArray array];
  for (NSNumber *wide in @[@760, @900, @1240, @1600])
    for (NSString *open in @[@"", @"4"]) {
      stand(pane, wide.doubleValue, open);
      NSTableColumn *last = nil;
      for (NSTableColumn *column in tableOf(pane).tableColumns)
        if (!column.hidden) last = column;
      NSMutableArray<NSString *> *here = [offLine(pane, NO) mutableCopy];
      // a bar ends where its request did, and beside a card the scope bar is over both
      if ([last.identifier isEqual:@"ms"] && !open.length) [here addObjectsFromArray:offLine(pane, YES)];
      if (here.count) [off addObject:[NSString stringWithFormat:@"%@%@: %@", wide, open.length ? @" by a card" : @"", [here componentsJoinedByString:@", "]]];
    }
  MVCheck(@"lead: the names, the rows and the scope bar begin on one line, 14 points in from the window's edge, at every width", !off.count, [off componentsJoinedByString:@" | "]);
  stand(pane, 760, @"");
  [pane choose:@"networkByHost"];
  [pane.home layoutIfNeeded];
  NSTableView *table = tableOf(pane);
  NSView *view = [table rowViewAtRow:0 makeIfNecessary:YES];
  double from = MVNetworkInkAt(view, view.bounds, table, NO);
  [pane choose:@"networkByNone"];
  MVCheck(@"lead: a host's row begins on that line", fabs(from - 14.5) < 1.5, [NSString stringWithFormat:@"%.1f", from]);
}

/// How wide the column of marks stands and the path.
static NSString *wides(MVNetworkPane *pane) {
  [pane.home layoutIfNeeded];
  NSTableView *table = tableOf(pane);
  return [NSString stringWithFormat:@"%.0f %.0f", [table tableColumnWithIdentifier:@"mark"].width, [table tableColumnWithIdentifier:@"path"].width];
}

/// The marks' column is there for a mark: with none in the list its room is the path's.
static void checkMarks(MVNetworkPane *pane) {
  stand(pane, 760, @"");
  NSTableView *table = tableOf(pane);
  double (^wide)(NSString *) = ^(NSString *key) {
    [pane.home layoutIfNeeded];
    return [table tableColumnWithIdentifier:key].width;
  };
  double none = wide(@"mark"), path = wide(@"path");
  // under way, a request says so in its status, and one comes every second: the list does not move with each
  NSDictionary *flying = @{@"id": @5,
                           @"method": @"GET",
                           @"url": @"https://api.shop.test/v2/live",
                           @"ms": @20,
                           @"inFlight": @YES};
  [pane show:MVNetworkProbing([plain() arrayByAddingObject:flying])];
  NSString *under = wides(pane);
  NSDictionary *mocked = with(MVNetworkRequest(5, @"GET", @"https://api.shop.test/v2/live", 200, 1), @{@"how": @"mocked"});
  [pane show:MVNetworkProbing([plain() arrayByAddingObject:mocked])];
  double some = wide(@"mark"), less = wide(@"path");
  NSView *row = [table rowViewAtRow:4 makeIfNecessary:YES], *other = [table rowViewAtRow:0 makeIfNecessary:YES];
  double led = MVNetworkInkAt(row, row.bounds, table, NO), words = MVNetworkInkAt(other, other.bounds, table, NO);
  pane.filter.words = @"feed";
  NSString *found = wides(pane);
  pane.filter.words = @"";
  NSString *again = wides(pane);
  [pane show:MVNetworkProbing(plain())];
  NSString *back = wides(pane), *first = [NSString stringWithFormat:@"%.0f %.0f", none, path];
  MVCheck(@"lead: with no mark in the list the path has their room, and with one it stands on the line the words stood on, they past it", none < 1 && some > 20 && fabs(path - less - some + none) < 1 && fabs(led - 14.5) < 1.6 && words > led + 16 && words < led + 28, [NSString stringWithFormat:@"%.0f, %.0f then %.0f, %.0f; the mark at %.1f, words at %.1f", none, path, some, less, led, words]);
  MVCheck(@"lead: the column of marks comes and goes with the marks listed, and not with a request under way", [under isEqual:first] && [found isEqual:first] && [again isEqual:[NSString stringWithFormat:@"%.0f %.0f", some, less]] && [back isEqual:first], [@[first, under, found, again, back] componentsJoinedByString:@" | "]);
}

/// A list too narrow for the columns a person made wide, with a mark in it: each gives its part, of which the marks' has
/// none to give, so that the last one's figures still end 14 points in.
static void checkTight(MVNetworkPane *pane) {
  NSTableView *table = tableOf(pane);
  NSMutableArray<NSString *> *past = [NSMutableArray array];
  [pane show:MVNetworkProbing([plain() arrayByAddingObject:with(MVNetworkRequest(5, @"GET", @"https://api.shop.test/v2/live", 200, 1), @{@"how": @"mocked"})])];
  NSDictionary *was = [pane valueForKeyPath:@"_list._widths.chosen"];
  stand(pane, 1240, @"");
  for (NSString *key in @[@"status", @"method", @"ms"]) [table tableColumnWithIdentifier:key].width = 1000;
  MVSetPaneText(MVPaneTextLarge);
  for (NSNumber *wide in @[@860, @880, @900, @920, @940]) {
    stand(pane, wide.doubleValue, @"4");
    double sum = 0;
    for (NSTableColumn *column in table.tableColumns)
      if (!column.hidden) sum += column.width + table.intercellSpacing.width;
    double left = table.enclosingScrollView.contentSize.width - sum + table.intercellSpacing.width / 2 + MVNetworkFigureEnd;
    if (fabs(left - MVNetworkEdge) > 1) [past addObject:[NSString stringWithFormat:@"%@: %.1f in", wide, left]];
  }
  MVSetPaneText(MVPaneTextSmall);
  [[pane valueForKeyPath:@"_list._widths"] setValue:was forKey:@"chosen"];
  [pane show:MVNetworkProbing(plain())];
  MVCheck(@"lead: with marks in a list too narrow for its columns the last figures still end 14 points in", !past.count, [past componentsJoinedByString:@" | "]);
}

/// Each path as the list draws it, whole, and as a screen reader has it, by its number.
static NSString *paths(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  // those the list holds, as they stand: one made as it is asked for would be right by itself
  [pane.home layoutIfNeeded];
  [table enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    MVNetworkCell *cell = at < 0 || list.shown[(NSUInteger)at].header ? nil : [view viewAtColumn:[table columnWithIdentifier:@"path"]];
    if (cell) [said addObject:[NSString stringWithFormat:@"%@ %@", list.shown[(NSUInteger)at].key, cell.accessibilityValue]];
  }];
  return [[said sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@" | "];
}

/// Two requests of a real capture read only `/`, with nothing to say where each went: beside a card the list has no
/// column for its host.
static void checkHosts(MVNetworkPane *pane) {
  NSString *bare = @"1 /v2/orders/81?expand=items | 2 / | 3 / | 4 /v2/feed";
  NSString *led = @"1 api.shop.test/v2/orders/81?expand=items | 2 api.shop.test/ | 3 pay.shop.test:8443/ | 4 api.shop.test/v2/feed";
  stand(pane, 1240, @"");
  [pane.home displayIfNeeded];
  NSString *wide = paths(pane);
  stand(pane, 1240, @"4");
  NSString *beside = paths(pane);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVNetworkCell *cell = [list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"path"] row:2 makeIfNecessary:YES];
  NSString *words = cell.words, *whole = cell.toolTip;
  [list sortBy:@"path"];
  NSString *order = [[list.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  [list sortBy:@"at"];
  double needs = cell.needs, alone = [cell.words sizeWithAttributes:@{NSFontAttributeName: cell.font}].width;
  stand(pane, 1240, @"");
  NSString *closed = paths(pane);
  MVCheck(@"lead: beside a card, where the list has no column for it, a path is led by its host, port and all, and with the column by none", [wide isEqual:bare] && [beside isEqual:led] && [closed isEqual:bare], [@[wide, beside, closed] componentsJoinedByString:@" ; "]);
  MVCheck(@"lead: the path stays a path: sorted by it the hosts are not read, it is measured with its host, and all of the address is under the pointer", [words isEqual:@"/"] && [order isEqual:@"2 3 4 1"] && needs > alone + 60 && [whole isEqual:@"https://pay.shop.test:8443/"], [NSString stringWithFormat:@"%@, %@, %.0f over %.0f, %@", words, order, needs, alone, whole]);
  stand(pane, 760, @"");
  NSString *narrow = paths(pane);
  [pane choose:@"networkByHost"];
  [pane.home layoutIfNeeded];
  [pane.home displayIfNeeded];
  NSString *under = paths(pane);
  [pane choose:@"networkByNone"];
  pane.filter.words = @"feed";
  NSString *one = paths(pane);
  pane.filter.words = @"";
  // a connection that names only its host has it for its words
  NSDictionary *tunnel = @{@"id": @3,
                           @"direction": @"out",
                           @"host": @"far.test"};
  [pane show:MVNetworkProbing(@[plain()[0], plain()[3], tunnel])];
  NSString *same = paths(pane);
  [pane show:MVNetworkProbing(plain())];
  NSString *more = paths(pane);
  MVCheck(@"lead: under a row for each host, and with one host listed, the path stands alone", [narrow isEqual:led] && [under isEqual:bare] && [one isEqual:@"4 /v2/feed"] && [same hasPrefix:@"1 /v2/orders/81?expand=items | 3 "] && ![same containsString:@"api.shop.test"] && [more isEqual:led], [@[narrow, under, one, same, more] componentsJoinedByString:@" ; "]);
}

void MVCheckNetworkLead(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(plain())];
  checkLine(pane);
  checkMarks(pane);
  checkTight(pane);
  checkHosts(pane);
  [pane leaveHome];
}
