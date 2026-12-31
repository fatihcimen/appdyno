// The Network window's list under a row for each host: each host's counted as the parent counted the whole capture, or
// as listed where a person narrowed it; and with 5,000 requests, a request opened, two compared, a body's shape and
// the list grouped and back, each in a pass of the main thread a person does not wait through.
#import "Choices.h"
#import "Inspector.h"
#import "NetworkColumns.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSDictionary *asked(NSInteger number, NSString *host, NSInteger status) {
  return @{@"id": @(number),
           @"method": @"GET",
           @"url": [NSString stringWithFormat:@"https://%@/v1/items/%ld", host, (long)number],
           @"endpoint": [NSString stringWithFormat:@"GET %@/v1/items/{id}", host],
           @"status": @(status),
           @"ms": @(number % 300),
           @"bytes": @512};
}

/// Each host's row as it is drawn: its name, the failed and the whole it says.
static NSString *heads(MVNetworkTable *list) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  [list.shown enumerateObjectsUsingBlock:^(MVRow *row, NSUInteger at, __unused BOOL *stop) {
    if (row.header) [said addObject:((MVNetworkGroupCell *)[list.tableView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES]).words];
  }];
  return [said componentsJoinedByString:@" ; "];
}

static void checkCounts(MVWindow *window, MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMutableDictionary *told = [MVNetworkProbing(@[asked(1, @"a.test", 200), asked(2, @"b.test", 500), asked(3, @"a.test", 404), asked(4, @"a.test", 200)]) mutableCopy];
  told[@"total"] = @40;
  told[@"counts"] = @{@"total": @40,
                      @"failed": @6,
                      @"hosts": @{@"a.test": @[@30, @5], @"b.test": @[@10, @1]}};
  [pane show:told];
  [pane choose:@"networkByHost"];
  NSString *whole = heads(list);
  NSString *says = list.shown[0].says;
  // what a screen reader is offered to do to it, as its row stands in the table
  NSArray<NSAccessibilityCustomAction *> *offered = [list.tableView rowViewAtRow:0 makeIfNecessary:YES].accessibilityCustomActions;
  MVLook(window, @"by-host-counted");
  pane.filter.words = @"a.test";
  NSString *narrowed = heads(list);
  pane.filter.words = @"";
  NSString *a = [NSString stringWithFormat:@"a.test|%@|%@", MVFormat(@"%@ problems", @[@"5"]), MVFormat(@"%@ requests", @[@"30"])];
  NSString *b = [NSString stringWithFormat:@"b.test|%@|%@", MVFormat(@"%@ problem", @[@"1"]), MVFormat(@"%@ requests", @[@"10"])];
  NSString *listed = [NSString stringWithFormat:@"a.test|%@|%@", MVFormat(@"%@ problem", @[@"1"]), MVFormat(@"%@ requests", @[@"3"])];
  MVCheck(@"group: a host's row counts the whole capture's of it where the parent counted them, and what is listed where a person narrowed the list", [whole isEqual:[NSString stringWithFormat:@"%@ ; %@", a, b]] && [narrowed isEqual:listed], [NSString stringWithFormat:@"%@ | %@", whole, narrowed]);
  NSString *wantSays = [NSString stringWithFormat:@"a.test, %@, %@", MVFormat(@"%@ requests", @[@"30"]), MVFormat(@"%@ problems", @[@"5"])];
  MVCheck(@"group: a screen reader hears a host's row in words, and is offered nothing to do to it", [says isEqual:wantSays] && !offered.count, says);
  // the parent counts what ended: what is under way stands under the row too, and is counted here
  NSMutableDictionary *open = [asked(5, @"b.test", 200) mutableCopy];
  open[@"inFlight"] = @YES;
  told[@"entries"] = [told[@"entries"] arrayByAddingObject:open];
  [pane show:told];
  NSString *under = heads(list);
  [pane choose:@"networkByEndpoint"];
  NSString *calls = heads(list);
  [pane choose:@"networkByHost"];
  MVCheck(@"group: a request under way is counted with those of its host or its endpoint that ended", [under hasSuffix:MVFormat(@"%@ requests", @[@"11"])] && [calls containsString:MVFormat(@"%@ requests", @[@"2"])], [NSString stringWithFormat:@"%@ | %@", under, calls]);
  // one request of a host is a request
  [pane show:MVNetworkProbing(@[asked(1, @"a.test", 200)])];
  MVCheck(@"group: one request is said as one", [heads(list) isEqual:[NSString stringWithFormat:@"a.test||%@", MVFormat(@"%@ request", @[@"1"])]], heads(list));
  [pane choose:@"networkByNone"];
}

NSDictionary<NSString *, NSNumber *> *MVNetworkCardAhead(void) {
  // a pane of its own, its window open, with a capture and no request yet: no card is made for it
  MVNetworkPane *fresh = [MVNetworkPane new];
  fresh.onSend = ^(__unused NSDictionary *message) {
  };
  [fresh openWindow:YES];
  [fresh show:MVNetworkProbing(@[])];
  MVPump(0.2);
  BOOL none = ![fresh valueForKey:@"_cardAhead"] && ![fresh valueForKey:@"_detailView"];
  // its first row, laid out and drawn in its own pass: the card is made in a pass after, which is timed
  NSWindow *home = fresh.home;
  [fresh show:MVNetworkProbing(@[asked(1, @"a.test", 200)])];
  [home layoutIfNeeded];
  [home displayIfNeeded];
  [CATransaction flush];
  double before = [[MVStats new].report[@"footprintMb"] doubleValue], ms = -1;
  for (int pass = 0; pass < 100 && ![fresh valueForKey:@"_cardAhead"]; pass++) {
    double took = MVNetworkTimed(home, ^{
      CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.0001, false);
    });
    if ([fresh valueForKey:@"_cardAhead"]) ms = took;
  }
  double after = [[MVStats new].report[@"footprintMb"] doubleValue];
  // out of the window till a request opens on it, and then the card it shows
  MVNetworkDetailView *card = [fresh valueForKey:@"_cardAhead"];
  BOOL apart = card && !card.window && ![fresh valueForKey:@"_detailView"];
  MVNetworkTable *list = [fresh valueForKey:@"_list"];
  [list selectKey:@"1"];
  list.onSelect(list.selected);
  BOOL taken = card && [fresh valueForKey:@"_detailView"] == card && card.window == home && !card.hidden;
  // what a side does as its device goes: a pane of its own has none, and it and its window would hold each other
  [fresh leaveHome];
  return @{@"none": @(none),
           @"made": @(apart && taken),
           @"ms": @(ms),
           @"beforeMb": @(before),
           @"afterMb": @(after)};
}

/// The open list's row height, the size of the path in its first row in sight and the height of a row of its card's body: a
/// chosen row scrolled out of sight as the rows grew has no cell to read.
static NSArray<NSNumber *> *sizes(MVNetworkTable *list, MVNetworkDetailView *card) {
  NSTableView *table = list.tableView;
  NSInteger first = (NSInteger)[table rowsInRect:table.visibleRect].location;
  MVNetworkCell *cell = first < table.numberOfRows ? [table viewAtColumn:[table columnWithIdentifier:@"path"] row:first makeIfNecessary:YES] : nil;
  return @[@(table.rowHeight), @(cell.font.pointSize), @([(NSTableView *)MVViewNamed(MVNetworkPageOf(card, @"networkResponse"), @"networkTreeRows") rowHeight])];
}

NSDictionary<NSString *, NSNumber *> *MVNetworkManyTimes(MVNetworkPane *pane, NSString *_Nullable __autoreleasing *_Nullable passes) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSArray<NSString *> *hosts = @[@"api.test", @"cdn.test", @"pay.test", @"img.test", @"auth.test"];
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < 5000; i++) [many addObject:asked(10000 + i, hosts[(NSUInteger)i % hosts.count], i % 17 ? 200 : 503)];
  [pane show:MVNetworkProbing(many)];
  MVPumpUntil(5, ^BOOL {
    return list.tableView.numberOfRows >= 5000;
  });
  NSWindow *home = pane.home;
  double opened = MVNetworkTimed(home, ^{
    [list selectKey:@"12500"];
    list.onSelect(list.selected);
  });
  NSString *body = @"{\"items\":[{\"id\":1,\"name\":\"one\"}],\"next\":\"•••\"}";
  NSDictionary *detail = @{@"op": @"network",
                           @"detail": @{@"id": @12500,
                                        @"lines": @[],
                                        @"request": many[2500],
                                        @"kept": @YES,
                                        @"requestHeaders": @[],
                                        @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
                                        @"responseBody": body,
                                        @"responseBodySize": @(body.length),
                                        @"responseShape": @"{items: [1 × {id: number, name: string}], next: string}"}};
  // its parts as they come, then its answer chosen by a click as a mouse's comes, then its body's shape: each a pass of
  // its own, as a person sees them; and each chosen anew by a key's press, as Space gives one, another chosen between
  double parts = MVNetworkTimed(home, ^{
    [pane show:detail];
  });
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSButton *response = MVFindControl(card, @"networkResponse");
  // the card opens on Response: another tab first, so that its click brings the answer
  [MVFindControl(card, @"networkHeaders") performClick:nil];
  BOOL was = [card.tab isEqual:@"networkResponse"];
  double answer = MVNetworkTimed(home, ^{
    MVClickControl(home, response, @"networkResponse");
  });
  BOOL came = !was && [card.tab isEqual:@"networkResponse"];
  [MVFindControl(card, @"networkHeaders") performClick:nil];
  // by a key's press, the app's own work in it: AppKit's wait for the next event as it shows the press is the system's
  double pressed = MVPressOwnMs(^{ MVNetworkTimed(home, ^{ [response performClick:nil]; }); }, NULL, NULL, NULL);
  NSButton *shape = MVFindControl(card, @"networkShape"), *text = MVFindControl(card, @"networkText");
  was = [shape.accessibilityValue isEqual:@YES];
  double shaped = MVNetworkTimed(home, ^{
    MVClickControl(home, shape, @"networkShape");
  });
  BOOL shapeCame = !was && [shape.accessibilityValue isEqual:@YES];
  [text performClick:nil];
  // the shape's, the longest the main thread stays awake in it
  double shapeAwake = 0, shapePressed = MVPressOwnMs(^{ MVNetworkTimed(home, ^{ [shape performClick:nil]; }); }, NULL, NULL, &shapeAwake);
  [MVFindControl(card, @"networkTree") performClick:nil];
  [list selectKeys:@[@"12400", @"12500"]];
  NSDictionary *compare = MVNetworkComparison(many[2400], many[2500], 40);
  // as a person gets it, its tab opened and then its rows: the longest pass that held the main thread
  double compared = MVLongestHold(0.5, ^{
    [pane choose:@"networkCompare"];
    [pane show:@{@"op": @"network", @"compare": compare}]; }, passes);
  NSInteger rows = MVNetworkComparedRows(pane);
  MVNetworkChooseTab(card, @"networkResponse");
  double byHost = MVNetworkTimed(home, ^{
    [pane choose:@"networkByHost"];
  });
  BOOL grouped = list.shown.count == 5000 + hosts.count && [list.selectedKeys isEqual:(@[@"12400", @"12500"])];
  double byEndpoint = MVNetworkTimed(home, ^{
    [pane choose:@"networkByEndpoint"];
  });
  // closed but for the one the two chosen are of
  grouped = grouped && list.shown.count == hosts.count + 1000 && [list.selectedKeys isEqual:(@[@"12400", @"12500"])];
  double byTime = MVNetworkTimed(home, ^{
    [pane choose:@"networkByNone"];
  });
  grouped = grouped && list.shown.count == 5000;
  // Settings' text size chosen with the capture open and a request beside it: rows, cells and its card set again, each
  // in a pass of its own, the longest timed
  [list selectKey:@"12500"];
  list.onSelect(list.selected);
  [pane show:detail];
  [response performClick:nil];
  NSArray<NSNumber *> *small = sizes(list, card);
  // what was chosen for it drawn first, in passes of its own
  MVPump(0.2);
  double sized = MVLongestHold(0.5, ^{ MVSetPaneText(MVPaneTextLarge); }, NULL);
  MVPumpUntil(2, ^BOOL {
    return !MVPassesDue();
  });
  NSArray<NSNumber *> *big = sizes(list, card);
  BOOL large = big[0].doubleValue > small[0].doubleValue * 1.5 && small[1].doubleValue > 0 && big[1].doubleValue == small[1].doubleValue * 2 && small[2].doubleValue > 0 && big[2].doubleValue == small[2].doubleValue * 2;
  MVSetPaneText(MVPaneTextSmall);
  MVPumpUntil(2, ^BOOL {
    return !MVPassesDue();
  });
  [list selectKeys:@[]];
  [pane show:MVNetworkProbing(@[])];
  return @{@"opened": @(MAX(opened, MAX(parts, answer))),
           @"chosen": @(opened),
           @"parts": @(parts),
           @"answer": @(answer),
           @"came": @(came),
           @"pressed": @(pressed),
           @"shape": @(shaped),
           @"shapeCame": @(shapeCame),
           @"shapePressed": @(shapePressed),
           @"shapeAwake": @(shapeAwake),
           @"compared": @(compared),
           @"comparedRows": @(rows),
           @"byHost": @(byHost),
           @"byEndpoint": @(byEndpoint),
           @"byTime": @(byTime),
           @"sized": @(sized),
           @"large": @(large),
           @"rowWas": small[0],
           @"rowIs": big[0],
           @"pathWas": small[1],
           @"pathIs": big[1],
           @"cardWas": small[2],
           @"cardIs": big[2],
           @"grouped": @(grouped)};
}

/// A request opened and closed again: the list takes back the room its card had, to the window's edge.
static void checkEdge(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:MVNetworkProbing(@[asked(1, @"a.test", 200), asked(2, @"b.test", 200)])];
  [list selectKey:@"1"];
  list.onSelect(list.selected);
  [pane.home layoutIfNeeded];
  CGFloat opened = NSMaxX([list convertRect:list.bounds toView:pane]);
  [list selectKeys:@[]];
  list.onSelect(list.selected);
  [pane.home layoutIfNeeded];
  CGFloat closed = NSMaxX([list convertRect:list.bounds toView:pane]);
  MVCheck(@"group: a request opened and closed again, the list takes back its card's room, to the window's edge", opened < closed && fabs(closed - NSMaxX(pane.bounds)) < 0.5, [NSString stringWithFormat:@"list ends at %.1f opened, %.1f closed, the pane at %.1f", opened, closed, NSMaxX(pane.bounds)]);
}

void MVCheckNetworkGroup(MVWindow *window, MVNetworkPane *pane) {
  checkCounts(window, pane);
  checkEdge(pane);
  NSString *passes = nil;
  NSDictionary<NSString *, NSNumber *> *took = MVNetworkManyTimes(pane, &passes);
  MVCheck(@"group: with 5,000 requests a row for each host stands over its own, and one for each endpoint, and the two chosen stay chosen", took[@"grouped"].boolValue, nil);
  MVCheck(@"network: Settings' Large reaches the open list and the request beside it, its rows as tall as a line of it", took[@"large"].boolValue, took.description);
  double most = MAX(MAX(took[@"opened"].doubleValue, took[@"shape"].doubleValue), MAX(took[@"compared"].doubleValue, MAX(took[@"byEndpoint"].doubleValue, MAX(took[@"byHost"].doubleValue, took[@"byTime"].doubleValue))));
  MVJudgeTime(@"network: with 5,000 requests, a request opened, its body's shape, two compared and the list grouped by host, by endpoint and back each hold the main thread under 100 ms", most < 100, [NSString stringWithFormat:@"%@; compared, passes: %@", took, passes]);
  // in windows of their own, after what is timed in this one: a window come and gone leaves this one where a button
  // pressed by a test draws its press, held a tenth of a second
  MVCheckCardAheadStands();
  NSDictionary<NSString *, NSNumber *> *ahead = MVNetworkCardAhead();
  MVCheck(@"network: the request's card is made in a pass after a capture's first rows show, not while it has none, and stays out of the window till a request opens on it", ahead[@"none"].boolValue && ahead[@"made"].boolValue, ahead.description);
}
