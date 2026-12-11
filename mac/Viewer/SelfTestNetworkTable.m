// The Network window's table with many requests in it: the one chosen stays in sight beside what opens of it and is kept
// as the list is read again; the latest 200 a capture tells are read again as each comes, and a HAR's thousands scroll,
// each in a time a person does not wait through, by the few rows that stand in sight.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "Words.h"

/// A request to api.test, by its number, the place in its path, and how long it took.
static NSDictionary *item(NSInteger number, NSInteger at, NSInteger ms) {
  return @{@"id": @(number),
           @"method": @"GET",
           @"url": [NSString stringWithFormat:@"https://api.test/v1/items/%ld", (long)at],
           @"status": @200,
           @"ms": @(ms),
           @"bytes": @(512 + at)};
}

NSDictionary *MVNetworkProbing(NSArray<NSDictionary *> *entries) {
  return @{@"op": @"network",
           @"capturing": @"probe",
           @"since": @1793000000000,
           @"bodies": @YES,
           @"entries": entries};
}

/// How long `step` takes, drawn, in milliseconds.
double MVNetworkTimed(NSWindow *window, void (^step)(void)) {
  CFTimeInterval began = CACurrentMediaTime();
  step();
  [window displayIfNeeded];
  return (CACurrentMediaTime() - began) * 1000;
}

/// A request by its number, method, path and status, on its own host.
static NSDictionary *asked(NSInteger number, NSString *method, NSString *path, NSInteger status) {
  return @{@"id": @(number),
           @"method": method,
           @"url": [@"https://other.test" stringByAppendingString:path],
           @"status": @(status),
           @"ms": @(number * 10)};
}

/// The path, method, status and host each row shows as it is drawn, a row a line.
static NSString *drawn(NSTableView *table) {
  NSMutableArray<NSString *> *rows = [NSMutableArray array];
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    NSMutableArray<NSString *> *words = [NSMutableArray array];
    for (NSInteger c = 0; c < 4; c++) [words addObject:((MVNetworkCell *)[table viewAtColumn:c row:at makeIfNecessary:YES]).words ?: @""];
    [rows addObject:[words componentsJoinedByString:@"|"]];
  }
  return [rows componentsJoinedByString:@" ; "];
}

/// A Clear, or a capture begun again, numbers its requests from 1 again: the same numbers read again with other requests
/// show the new ones in each cell, read in sight and read while the list stood behind the rules.
static void checkSameNumbers(MVNetworkPane *pane) {
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  NSArray *first = @[asked(1, @"GET", @"/v1/a", 200), asked(2, @"POST", @"/v1/b", 201), asked(3, @"GET", @"/v1/c", 404)];
  NSArray *then = @[asked(1, @"DELETE", @"/v2/x", 500), asked(2, @"PUT", @"/v2/y", 204), asked(3, @"PATCH", @"/v2/z", 409)];
  NSString *want = @"/v2/x|DELETE|500|other.test ; /v2/y|PUT|204|other.test ; /v2/z|PATCH|409|other.test";
  NSString * (^reread)(BOOL) = ^(BOOL behind) {
    [pane show:MVNetworkProbing(first)];
    [table scrollRowToVisible:0];
    [pane.home displayIfNeeded];
    if (behind) [pane sectionChosen:1];
    [pane show:MVNetworkProbing(then)];
    if (behind) [pane sectionChosen:0];
    [pane.home layoutIfNeeded];
    [pane.home displayIfNeeded];
    return drawn(table);
  };
  NSString *inSight = reread(NO), *behind = reread(YES);
  MVCheck(@"rows: the same numbers read again with other requests, as after a Clear, show the new ones in each cell, in sight or behind the rules", [inSight isEqual:want] && [behind isEqual:want], [NSString stringWithFormat:@"in sight: %@ | behind: %@", inSight, behind]);
}

void MVCheckNetworkTable(MVWindow *window, MVNetworkPane *pane) {
  checkSameNumbers(pane);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  NSWindow *home = pane.home;
  // one chosen far down: the detail that opens beside the list takes room, and the row stays in sight
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < 60; i++) [many addObject:item(100 + i, i, i)];
  [pane show:MVNetworkProbing(many)];
  MVPokeListRow(list, @"GET /v1/items/40");
  MVPump(0.2);
  [home layoutIfNeeded];
  NSRect chosen = [table rectOfRow:table.selectedRow];
  MVCheck(@"rows: the one chosen stays in sight beside what opens of it, every column with it", table.selectedRow >= 0 && NSMinY(chosen) >= NSMinY(table.visibleRect) - 1 && NSMaxY(chosen) <= NSMaxY(table.visibleRect) + 1 && NSWidth(table.frame) <= NSWidth(table.visibleRect) + 1 && pane.detail.length > 0, [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(chosen), NSStringFromRect(table.visibleRect)]);
  MVLook(window, @"rows-chosen");
  many[40] = item(140, 40, 999);
  [pane show:MVNetworkProbing(many)];
  MVCheck(@"rows: read again, the same rows keep the one chosen, and only what changed is drawn again", [list.selected.key isEqual:@"140"] && [list.selected.ends isEqual:@"999 ms"], list.selected.ends);
  list.onKey(@"escape");
  MVCheck(@"rows: Esc in the list leaves the request, and what showed of it closes", !list.selected && !pane.detail.length, pane.detail);

  // the latest 200, as the parent tells a capture that runs, read again as each comes while a person watches the end
  NSMutableArray<NSDictionary *> *live = [NSMutableArray array];
  for (NSInteger i = 0; i < 200; i++) [live addObject:item(1000 + i, i, 40)];
  [pane show:MVNetworkProbing(live)];
  [table scrollRowToVisible:table.numberOfRows - 1];
  double slowest = 0, all = 0;
  for (NSInteger i = 200; i < 260; i++) {
    [live removeObjectAtIndex:0];
    [live addObject:item(1000 + i, i, 40)];
    double took = MVNetworkTimed(home, ^{
      [pane show:MVNetworkProbing(live)];
    });
    slowest = MAX(slowest, took);
    all += took;
  }
  BOOL follows = NSIntersectsRect(table.visibleRect, [table rectOfRow:table.numberOfRows - 1]);
  NSString *newest = ((MVNetworkCell *)[table viewAtColumn:0 row:table.numberOfRows - 1 makeIfNecessary:NO]).words;
  MVCheck(@"many: the latest 200 read again as each request comes take under 25 ms each, drawn, and the list follows the newest", all / 60 < 25 && follows && [newest isEqual:@"/v1/items/259"], [NSString stringWithFormat:@"%.1f ms a read, the slowest %.1f; newest %@", all / 60, slowest, newest]);

  // a HAR's thousands, shown at once and scrolled through a screen at a time
  NSMutableArray<NSDictionary *> *har = [NSMutableArray array];
  for (NSInteger i = 0; i < 3000; i++) [har addObject:item(5000 + i, i, i % 900)];
  // as many as these are made into rows off the main thread, and shown once they are
  double shown = MVNetworkTimed(home, ^{
    [pane show:MVNetworkProbing(har)];
    for (NSInteger i = 0; i < 400 && table.numberOfRows != 3000; i++) MVPump(0.005);
  });
  NSInteger screen = MAX((NSInteger)(NSHeight(table.visibleRect) / table.rowHeight) - 1, 1), steps = 0;
  double scrolled = 0;
  for (NSInteger row = 0; row < table.numberOfRows; row += screen, steps++)
    scrolled += MVNetworkTimed(home, ^{
      [table scrollRowToVisible:row];
    });
  NSUInteger made = 0;
  for (NSView *view in table.subviews) made += [view isKindOfClass:NSTableRowView.class];
  // a shared runner of GitHub's takes its time over what a Mac does at once: there, how long is only bounded, and the
  // main thread's hold is judged by the walk of the Mac app
  BOOL runner = getenv("CI") != NULL;
  double showMs = runner ? 2000 : 400, scrollMs = runner ? 60 : 25;
  MVCheck(@"many: 3,000 requests show in under 400 ms and scroll a screen at a time in under 25 ms, drawn by the rows in sight alone", shown < showMs && scrolled / MAX(steps, 1) < scrollMs && made < 100 && table.numberOfRows == 3000, [NSString stringWithFormat:@"shown in %.0f ms, %.1f ms a screen over %ld, %lu row views", shown, scrolled / MAX(steps, 1), (long)steps, (unsigned long)made]);
  [pane show:MVNetworkProbing(@[])];
}
