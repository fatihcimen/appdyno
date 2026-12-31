// The Network window's list under a row for each endpoint: off until a person asks; then how many calls each had, how
// many failed and how long they took, closed over them at first, the slowest on top where the list is sorted by how
// long; and its rows turned by the pointer and by the keyboard alone.
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "NetworkScope.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSDictionary *asked(NSInteger number, NSString *method, NSString *host, NSString *path, NSString *pattern, NSInteger status, double ms) {
  NSMutableDictionary *e = [MVNetworkRequest(number, method, [NSString stringWithFormat:@"https://%@%@", host, path], status, ms) mutableCopy];
  e[@"endpoint"] = [NSString stringWithFormat:@"%@ %@%@", method, host, pattern];
  return e;
}

/// Four endpoints of two hosts, one of them called three times with an id of its own each.
static NSArray<NSDictionary *> *calls(void) {
  return @[asked(1, @"GET", @"api.test", @"/v2/feed", @"/v2/feed", 200, 84),
           asked(2, @"GET", @"api.test", @"/v2/orders/81", @"/v2/orders/{id}", 200, 100),
           asked(3, @"POST", @"pay.test", @"/v1/intents", @"/v1/intents", 503, 1240),
           asked(4, @"GET", @"api.test", @"/v2/orders/82", @"/v2/orders/{id}", 404, 212),
           asked(5, @"PUT", @"api.test", @"/v2/orders/82", @"/v2/orders/{id}", 200, 60),
           asked(6, @"GET", @"api.test", @"/v2/orders/83", @"/v2/orders/{id}", 200, 330)];
}

/// The rows as they stand: `GET /v2/orders/{id}` with a mark where it is closed, and a request's number.
static NSString *stands(MVNetworkTable *list) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (MVRow *row in list.shown) [said addObject:row.header ? [NSString stringWithFormat:@"%@%@%@", row.closed ? @"+" : @"-", row.method, row.line] : [@"#" stringByAppendingString:row.key]];
  return [said componentsJoinedByString:@" "];
}

/// What an endpoint's row draws: its method and path, how many failed, how many there are, its host and how long.
static NSString *drawn(MVNetworkTable *list, NSUInteger at) {
  MVNetworkGroupCell *cell = [list.tableView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES];
  return [cell isKindOfClass:MVNetworkGroupCell.class] ? cell.words : @"none";
}

static void press(MVNetworkTable *list, unichar key) {
  NSString *said = [NSString stringWithCharacters:&key length:1];
  [list.tableView keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:list.window.windowNumber context:nil characters:said charactersIgnoringModifiers:said isARepeat:NO keyCode:0]];
}

static NSString *chosen(MVNetworkTable *list) {
  NSInteger at = list.tableView.selectedRow;
  if (at < 0) return @"none";
  MVRow *row = list.shown[(NSUInteger)at];
  return row.header ? row.line : row.key;
}

static void checkRows(MVNetworkPane *pane, MVNetworkTable *list, MVScopeMenu *menu) {
  NSString *first = stands(list), *said = menu.title;
  [pane choose:@"networkByEndpoint"];
  NSString *grouped = stands(list);
  MVCheck(@"endpoints: a list has no groups until a person asks for them, and then each endpoint's row stands closed over its calls", [first isEqual:@"#1 #2 #3 #4 #5 #6"] && [said isEqual:MVWord(@"Group")] && [grouped isEqual:@"+GET/v2/feed +GET/v2/orders/{id} +POST/v1/intents +PUT/v2/orders/{id}"] && pane.rows.count == 6 && [menu.title isEqual:[NSString stringWithFormat:@"%@ %@", MVWord(@"Group:"), MVWord(@"Endpoint")]], [@[first, said, grouped, menu.title] componentsJoinedByString:@" | "]);
  NSString *orders = [@[@"GET /v2/orders/{id}", MVFormat(@"%@ problem", @[@"1"]), MVFormat(@"%@ requests", @[@"3"]), @"api.test", MVFormat(@"avg %@ · max %@", @[MVNetworkTook(214), MVNetworkTook(330)])] componentsJoinedByString:@"|"];
  NSString *feed = [@[@"GET /v2/feed", @"", MVFormat(@"%@ request", @[@"1"]), @"api.test", MVNetworkTook(84)] componentsJoinedByString:@"|"];
  MVCheck(@"endpoints: a row says how many calls it had, how many failed and how long they took on average and at most, one call its own time", [drawn(list, 1) isEqual:orders] && [drawn(list, 0) isEqual:feed], [@[drawn(list, 0), drawn(list, 1)] componentsJoinedByString:@" ; "]);
  NSString *says = list.shown[1].says;
  NSString *want = [@[@"GET /v2/orders/{id}", @"api.test", MVFormat(@"%@ requests", @[@"3"]), MVFormat(@"%@ problem", @[@"1"]), MVFormat(@"average %@, longest %@", @[MVNetworkTook(214), MVNetworkTook(330)])] componentsJoinedByString:@", "];
  MVCheck(@"endpoints: a screen reader hears all of it in words", [says isEqual:want], says);
}

/// By how long, the one with the slowest call is on top, its calls in that order too; and with no groups again the order
/// a person chose stands.
static void checkSorted(MVNetworkPane *pane, MVNetworkTable *list) {
  [pane choose:@"networkSortMs"];
  NSString *slowest = stands(list);
  [list turnGroup:@"GET api.test/v2/orders/{id}"];
  NSString *open = stands(list);
  MVCheckNetworkGroupsHigh(list, @"and under one opened in the pass the list was sorted in");
  [pane choose:@"networkByNone"];
  NSString *flat = stands(list);
  [pane choose:@"networkSortAt"];
  MVCheck(@"endpoints: sorted by how long the slowest stands first, among the endpoints, in one and in a list of no groups, which keeps the order chosen", [slowest isEqual:@"+POST/v1/intents +GET/v2/orders/{id} +GET/v2/feed +PUT/v2/orders/{id}"] && [open isEqual:@"+POST/v1/intents -GET/v2/orders/{id} #6 #4 #2 +GET/v2/feed +PUT/v2/orders/{id}"] && [flat isEqual:@"#3 #6 #4 #2 #1 #5"] && [stands(list) isEqual:@"#1 #2 #3 #4 #5 #6"], [@[slowest, open, flat] componentsJoinedByString:@" | "]);
}

/// The whole capture's of each where the parent counted it, and what is listed of it where a person narrowed the list.
static void checkWhole(MVNetworkPane *pane, MVNetworkTable *list) {
  NSMutableDictionary *told = [MVNetworkProbing(calls()) mutableCopy];
  told[@"total"] = @900;
  told[@"counts"] = @{@"total": @900,
                      @"failed": @31,
                      @"hosts": @{},
                      @"endpoints": @{@"GET api.test/v2/orders/{id}": @[@420, @30, @187, @2400]}};
  [pane choose:@"networkByEndpoint"];
  [list closeAll:YES];
  [pane show:told];
  NSString *whole = drawn(list, 1);
  pane.filter.words = @"orders";
  NSString *open = stands(list), *listed = drawn(list, 0);
  pane.filter.words = @"";
  NSString *of = [@[@"GET /v2/orders/{id}", MVFormat(@"%@ problems", @[@"30"]), MVFormat(@"%@ requests", @[@"420"]), @"api.test", MVFormat(@"avg %@ · max %@", @[MVNetworkTook(187), MVNetworkTook(2400)])] componentsJoinedByString:@"|"];
  MVCheck(@"endpoints: a row counts the whole capture's, and of a list narrowed what is listed, every one open; one host's alone is not said", [whole isEqual:of] && [open isEqual:@"-GET/v2/orders/{id} #2 #4 #6 -PUT/v2/orders/{id} #5"] && [listed hasPrefix:[NSString stringWithFormat:@"GET /v2/orders/{id}|%@|%@||", MVFormat(@"%@ problem", @[@"1"]), MVFormat(@"%@ requests", @[@"3"])]] && [stands(list) hasPrefix:@"+GET/v2/feed +GET/v2/orders/{id}"], [@[whole, open, listed, stands(list)] componentsJoinedByString:@" ; "]);
  [pane show:MVNetworkProbing(calls())];
}

/// Ink is what differs from the part's top at the same place, so a ground or the line between two columns' names is none.
/// It is drawn at two pixels a point on every Mac: at one, macOS sets each letter on a whole pixel, and a word ran 2
/// points on.
double MVNetworkInkAt(NSView *drawn, NSRect box, NSView *over, BOOL ends) {
  const double scale = 2;
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:(NSInteger)ceil(NSWidth(box) * scale) pixelsHigh:(NSInteger)ceil(NSHeight(box) * scale) bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSCalibratedRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  rep.size = NSMakeSize(rep.pixelsWide / scale, rep.pixelsHigh / scale);
  [drawn cacheDisplayInRect:box toBitmapImageRep:rep];
  double from = NSMinX([drawn convertRect:box toView:over]);
  for (NSInteger i = 0; i < rep.pixelsWide; i++) {
    NSInteger x = ends ? rep.pixelsWide - 1 - i : i;
    for (NSInteger y = rep.pixelsHigh / 5; y < rep.pixelsHigh * 4 / 5; y++) {
      NSColor *at = [[rep colorAtX:x y:y] colorUsingColorSpace:NSColorSpace.sRGBColorSpace], *top = [[rep colorAtX:x y:rep.pixelsHigh / 5] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
      if (fabs(at.alphaComponent - top.alphaComponent) + fabs(at.greenComponent * at.alphaComponent - top.greenComponent * top.alphaComponent) > 0.35) return from + (x + ends) / scale;
    }
  }
  return -1;
}

/// The figures of a column end under one another: its name's, a request's, and those of the row over an endpoint's calls,
/// how long under Duration and how many under Started.
static void checkEnds(MVNetworkPane *pane, MVNetworkTable *list) {
  [pane.home setContentSize:NSMakeSize(1440, 760)];
  NSMutableArray<NSDictionary *> *begun = [NSMutableArray array];
  for (NSDictionary *one in calls()) {
    NSMutableDictionary *e = [one mutableCopy];
    e[@"at"] = [NSString stringWithFormat:@"2026-12-19T16:00:%02ld.812Z", [e[@"id"] integerValue]];
    [begun addObject:e];
  }
  [pane show:MVNetworkProbing(begun)];
  [pane choose:@"networkByEndpoint"];
  [list closeAll:NO];
  [pane.home layoutIfNeeded];
  NSTableView *table = list.tableView;
  NSInteger group = -1, row = -1;
  for (NSUInteger i = 0; i < list.shown.count; i++)
    if ([list.shown[i].line isEqual:@"/v2/orders/{id}"] && list.shown[i].header && group < 0) group = (NSInteger)i;
  if (group >= 0) row = group + 1;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  // with the list as wide as the window, and beside the card of a request
  for (NSString *open in @[@"", @"2"])
    for (NSString *key in @[@"ms", @"at"]) {
      [pane chooseRequest:open];
      [pane.home layoutIfNeeded];
      NSView *over = group < 0 ? nil : [table viewAtColumn:0 row:group makeIfNecessary:YES];
      NSInteger column = [table columnWithIdentifier:key];
      NSView *cell = row < 0 ? nil : [table viewAtColumn:column row:row makeIfNecessary:YES];
      if (!cell || !over) {
        [wrong addObject:@"no row"];
        break;
      }
      NSRect box = [table rectOfColumn:column];
      NSRect inGroup = NSIntersectionRect([over convertRect:NSMakeRect(NSMinX(box), NSMinY([table rectOfRow:group]), NSWidth(box), NSHeight([table rectOfRow:group])) fromView:table], over.bounds);
      double name = MVNetworkInkAt(table.headerView, [table.headerView headerRectOfColumn:column], table, YES), figure = MVNetworkInkAt(cell, cell.bounds, table, YES), whole = MVNetworkInkAt(over, inGroup, table, YES);
      if (name < 0 || figure < 0 || whole < 0) [wrong addObject:[key stringByAppendingString:@" has no ink"]];
      if (fabs(figure - name) > 1.5 || fabs(figure - whole) > 1.5) [wrong addObject:[NSString stringWithFormat:@"%@%@: name %.1f, figure %.1f, endpoint %.1f", key, open.length ? @" by a card" : @"", name, figure, whole]];
    }
  MVCheck(@"endpoints: the figures of a column end under its name, and an endpoint's own over those of its calls", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// With no mouse: down to a closed row, into it, and out again; and what a card shows follows.
static void checkByKeys(MVNetworkPane *pane, MVNetworkTable *list) {
  [list closeAll:YES];
  [list selectKeys:@[]];
  press(list, NSDownArrowFunctionKey);
  press(list, NSDownArrowFunctionKey);
  NSString *to = chosen(list);
  // told again as a capture runs, the row the keys are at is kept
  [pane show:MVNetworkProbing(calls())];
  NSString *kept = chosen(list);
  press(list, NSRightArrowFunctionKey);
  NSString *in = chosen(list), *open = stands(list);
  press(list, NSDownArrowFunctionKey);
  NSString *next = chosen(list);
  press(list, NSLeftArrowFunctionKey);
  NSString *out = chosen(list), *closed = stands(list);
  NSView *card = [pane valueForKey:@"_detailView"];
  BOOL gone = !card || card.isHiddenOrHasHiddenAncestor;
  press(list, 13);
  NSString *entered = chosen(list);
  MVCheck(@"endpoints: the arrow keys stop at a closed row, open it on its first call and close it again, and Return opens it", [to isEqual:@"/v2/orders/{id}"] && [kept isEqual:to] && [in isEqual:@"2"] && [open hasPrefix:@"+GET/v2/feed -GET/v2/orders/{id} #2 #4 #6"] && [next isEqual:@"4"] && [out isEqual:to] && [closed hasPrefix:@"+GET/v2/feed +GET/v2/orders/{id} +POST"] && gone && [entered isEqual:@"2"], [@[to, kept, in, next, out, entered, open, closed] componentsJoinedByString:@" | "]);
  // a click chooses no group's row, and what is opened from elsewhere opens its endpoint
  BOOL unchosen = ![list.tableView.delegate tableView:list.tableView shouldSelectRow:0];
  [list closeAll:YES];
  [pane chooseRequest:@"5"];
  MVCheck(@"endpoints: a click chooses none of their rows, and a request opened from outside the list opens its endpoint", unchosen && [chosen(list) isEqual:@"5"] && [stands(list) hasSuffix:@"-PUT/v2/orders/{id} #5"], stands(list));
  [list selectKeys:@[]];
}

/// The menu over the list and the menu bar's say how it stands, and the mark on the first puts it back.
static void checkMenu(MVNetworkPane *pane, MVNetworkTable *list, MVScopeMenu *menu) {
  NSMutableArray<NSString *> *on = [NSMutableArray array], *names = [NSMutableArray array];
  for (NSMenuItem *item in menu.list.itemArray) {
    if (!item.identifier) continue;
    [names addObject:item.identifier];
    if ([pane validateMenuItem:item] && item.state == NSControlStateValueOn) [on addObject:item.identifier];
  }
  menu.onClear();
  MVCheck(@"endpoints: the menu over the list has the groups and the orders, what holds checked, and the mark on it lists the requests with no groups", [names isEqual:(@[@"networkByNone", @"networkByHost", @"networkByEndpoint", @"networkByAct", @"networkFold", @"networkSortAt", @"networkSortMs", @"networkSortStatus", @"networkSortSize"])] && [on isEqual:(@[@"networkByEndpoint", @"networkSortAt"])] && list.grouping == MVNetworkGroupingNone && [menu.title isEqual:MVWord(@"Group")], [NSString stringWithFormat:@"%@ on %@, %@", names, on, menu.title]);
}

void MVCheckNetworkEndpoints(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:MVNetworkProbing(calls())];
  MVPump(0.05);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVScopeMenu *menu = (MVScopeMenu *)MVFindControl(pane, @"networkGroupOf");
  checkRows(pane, list, menu);
  checkSorted(pane, list);
  checkWhole(pane, list);
  checkByKeys(pane, list);
  checkMenu(pane, list, menu);
  checkEnds(pane, list);
  [pane leaveHome];
}
