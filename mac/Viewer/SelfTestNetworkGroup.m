// The Network window's list under a row for each host: each host's counted as the parent counted the whole capture, or
// as listed where a person narrowed it; and with 5,000 requests, a request opened, two compared, a body's shape and
// the list grouped and back, each in a pass of the main thread a person does not wait through.
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "SelfTest.h"
#import "Words.h"

static NSDictionary *asked(NSInteger number, NSString *host, NSInteger status) {
  return @{@"id": @(number),
           @"method": @"GET",
           @"url": [NSString stringWithFormat:@"https://%@/v1/items/%ld", host, (long)number],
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
  NSString *a = [NSString stringWithFormat:@"a.test|%@|%@", MVFormat(@"%@ failed", @[@"5"]), MVFormat(@"%@ requests", @[@"30"])];
  NSString *b = [NSString stringWithFormat:@"b.test|%@|%@", MVFormat(@"%@ failed", @[@"1"]), MVFormat(@"%@ requests", @[@"10"])];
  NSString *listed = [NSString stringWithFormat:@"a.test|%@|%@", MVFormat(@"%@ failed", @[@"1"]), MVFormat(@"%@ requests", @[@"3"])];
  MVCheck(@"group: a host's row counts the whole capture's of it where the parent counted them, and what is listed where a person narrowed the list", [whole isEqual:[NSString stringWithFormat:@"%@ ; %@", a, b]] && [narrowed isEqual:listed], [NSString stringWithFormat:@"%@ | %@", whole, narrowed]);
  NSString *wantSays = [NSString stringWithFormat:@"a.test, %@, %@", MVFormat(@"%@ requests", @[@"30"]), MVFormat(@"%@ failed", @[@"5"])];
  MVCheck(@"group: a screen reader hears a host's row in words, and is offered nothing to do to it", [says isEqual:wantSays] && !offered.count, says);
  // one request of a host is a request
  [pane show:MVNetworkProbing(@[asked(1, @"a.test", 200)])];
  MVCheck(@"group: one request is said as one", [heads(list) isEqual:[NSString stringWithFormat:@"a.test||%@", MVFormat(@"%@ request", @[@"1"])]], heads(list));
  [pane choose:@"networkByTime"];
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
  // its parts as they come, then its answer chosen, then its shape: each a pass of its own, as a person sees them
  double parts = MVNetworkTimed(home, ^{
    [pane show:detail];
  });
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  double answer = MVNetworkTimed(home, ^{
    [MVFindControl(card, @"networkResponse") performClick:nil];
  });
  double shaped = MVNetworkTimed(home, ^{
    [MVFindControl(card, @"networkShape") performClick:nil];
  });
  [MVFindControl(card, @"networkBody") performClick:nil];
  [list selectKeys:@[@"12400", @"12500"]];
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:@"12400 → 12500: 40 differ"];
  for (NSInteger i = 0; i < 40; i++) [lines addObject:[NSString stringWithFormat:@"response.items[%ld].price: %ld → %ld", (long)i, (long)i, (long)i + 1]];
  // shown as a person gets it, its sheet sliding in: each frame of the slide a pass of the main thread, the longest held
  double compared = MVLongestHold(0.5, ^{ [pane show:@{@"op": @"network",
                                                       @"compare": @{@"id": @12500, @"diff": @12400, @"lines": lines}}]; }, passes);
  if (home.attachedSheet) [home endSheet:home.attachedSheet];
  double byHost = MVNetworkTimed(home, ^{
    [pane choose:@"networkByHost"];
  });
  BOOL grouped = list.shown.count == 5000 + hosts.count && [list.selectedKeys isEqual:(@[@"12400", @"12500"])];
  double byTime = MVNetworkTimed(home, ^{
    [pane choose:@"networkByTime"];
  });
  grouped = grouped && list.shown.count == 5000;
  [list selectKeys:@[]];
  [pane show:MVNetworkProbing(@[])];
  return @{@"opened": @(MAX(opened, MAX(parts, answer))),
           @"chosen": @(opened),
           @"parts": @(parts),
           @"answer": @(answer),
           @"shape": @(shaped),
           @"compared": @(compared),
           @"byHost": @(byHost),
           @"byTime": @(byTime),
           @"grouped": @(grouped)};
}

/// A request opened and closed again: the list takes back the room its card had, its edge under Group's.
static void checkEdge(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSView *card = [pane valueForKey:@"_listCard"], *grouping = [pane valueForKey:@"_grouping"];
  [pane show:MVNetworkProbing(@[asked(1, @"a.test", 200), asked(2, @"b.test", 200)])];
  [list selectKey:@"1"];
  list.onSelect(list.selected);
  [pane.home layoutIfNeeded];
  CGFloat opened = NSMaxX([card convertRect:card.bounds toView:pane]);
  [list selectKeys:@[]];
  list.onSelect(list.selected);
  [pane.home layoutIfNeeded];
  CGFloat closed = NSMaxX([card convertRect:card.bounds toView:pane]), group = NSMaxX([grouping convertRect:grouping.bounds toView:pane]);
  MVCheck(@"group: a request opened and closed again, the list takes back its card's room, its edge under Group's", opened < closed && fabs(closed - group) < 0.5, [NSString stringWithFormat:@"list ends at %.1f opened, %.1f closed, Group at %.1f", opened, closed, group]);
}

void MVCheckNetworkGroup(MVWindow *window, MVNetworkPane *pane) {
  checkCounts(window, pane);
  checkEdge(pane);
  NSString *passes = nil;
  NSDictionary<NSString *, NSNumber *> *took = MVNetworkManyTimes(pane, &passes);
  MVCheck(@"group: with 5,000 requests a row for each host stands over its own, and the two chosen stay chosen", took[@"grouped"].boolValue, nil);
  double most = MAX(MAX(took[@"opened"].doubleValue, took[@"shape"].doubleValue), MAX(took[@"compared"].doubleValue, MAX(took[@"byHost"].doubleValue, took[@"byTime"].doubleValue)));
  MVJudgeTime(@"network: with 5,000 requests, a request opened, its body's shape, two compared and the list grouped by host and back each hold the main thread under 100 ms", most < 100, [NSString stringWithFormat:@"%@; compared, passes: %@", took, passes]);
}
