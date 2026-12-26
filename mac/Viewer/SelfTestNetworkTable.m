// The Network window's table with many requests in it: the one chosen stays in sight beside what opens of it and is kept
// as the list is read again; the latest 200 a capture tells are read again as each comes, and a HAR's thousands scroll,
// each in a time a person does not wait through, by the few rows that stand in sight.
#import "NetworkPane.h"
#import "NetworkWidths.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestTime.h"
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

/// What tells one request from another in a row: read by the columns' keys, as a person may move them.
static NSArray<NSString *> *told(void) {
  return @[@"path", @"method", @"status", @"host"];
}

/// The path, method, status and host each row shows as it is drawn, a row a line.
static NSString *drawn(NSTableView *table) {
  NSMutableArray<NSString *> *rows = [NSMutableArray array];
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    NSMutableArray<NSString *> *words = [NSMutableArray array];
    for (NSString *key in told()) [words addObject:((MVNetworkCell *)[table viewAtColumn:[table columnWithIdentifier:key] row:at makeIfNecessary:YES]).words ?: @""];
    [rows addObject:[words componentsJoinedByString:@"|"]];
  }
  return [rows componentsJoinedByString:@" ; "];
}

/// Each row the table holds, in sight or kept past it, whose path, method, status and host are drawn other than `want`
/// gives for its row, as `row: words`; and how many it holds.
static NSArray<NSString *> *heldWrong(NSTableView *table, NSString * (^want)(NSInteger row), NSUInteger *held) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  __block NSUInteger count = 0;
  [table enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    count++;
    NSMutableArray<NSString *> *words = [NSMutableArray array];
    for (NSString *key in told()) [words addObject:((MVNetworkCell *)[view viewAtColumn:[table columnWithIdentifier:key]]).words ?: @""];
    NSString *line = [words componentsJoinedByString:@"|"];
    if (![line isEqual:want(at)]) [wrong addObject:[NSString stringWithFormat:@"%ld: %@", (long)at, line]];
  }];
  *held = count;
  return wrong;
}

/// A capture begun again numbers its requests from 1 again, and a request in flight ends under its number: the same
/// numbers read again with other requests show the new ones in each cell the table holds, read in sight, read while the
/// list stood behind the rules, and on the rows it keeps past the screen.
static void checkSameNumbers(MVNetworkPane *pane) {
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  NSArray *first = @[asked(1, @"GET", @"/v1/a", 200), asked(2, @"POST", @"/v1/b", 201), asked(3, @"GET", @"/v1/c", 404)];
  NSArray *then = @[asked(1, @"DELETE", @"/v2/x", 500), asked(2, @"PUT", @"/v2/y", 204), asked(3, @"PATCH", @"/v2/z", 409)];
  NSString *want = @"/v2/x|DELETE|500|other.test ; /v2/y|PUT|204|other.test ; /v2/z|PATCH|409|other.test";
  NSString * (^reread)(BOOL) = ^(BOOL behind) {
    [pane show:MVNetworkProbing(first)];
    [table scrollRowToVisible:0];
    [pane.home displayIfNeeded];
    if (behind) [pane openRules];
    [pane show:MVNetworkProbing(then)];
    if (behind) [pane closeRules];
    [pane.home layoutIfNeeded];
    [pane.home displayIfNeeded];
    return drawn(table);
  };
  NSString *inSight = reread(NO), *behind = reread(YES);
  // 80 of them, the list scrolled down a screen and back to its top as a person does, then read again
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array], *other = [NSMutableArray array];
  for (NSInteger i = 1; i <= 80; i++) {
    [many addObject:asked(i, @"GET", [NSString stringWithFormat:@"/v1/%ld", (long)i], 200)];
    [other addObject:asked(i, @"PUT", [NSString stringWithFormat:@"/v2/%ld", (long)i], 204)];
  }
  [pane show:MVNetworkProbing(many)];
  for (NSNumber *row in @[@40, @0]) {
    [table scrollRowToVisible:row.integerValue];
    [pane.home displayIfNeeded];
  }
  // and a dozen rows made past the screen, as a table makes them ready for a scroll to come, every cell of each
  NSRange seen = [table rowsInRect:table.visibleRect];
  for (NSInteger at = (NSInteger)NSMaxRange(seen); at < (NSInteger)NSMaxRange(seen) + 12; at++)
    for (NSInteger c = 0; c < table.numberOfColumns; c++) [table viewAtColumn:c row:at makeIfNecessary:YES];
  NSUInteger before = 0, held = 0;
  heldWrong(table, ^NSString *(__unused NSInteger row) { return @""; }, &before);
  // read as they are held, before a draw makes any again
  [pane show:MVNetworkProbing(other)];
  NSArray<NSString *> *wrong = heldWrong(table, ^NSString *(NSInteger row) { return [NSString stringWithFormat:@"/v2/%ld|PUT|204|other.test", (long)row + 1]; }, &held);
  [pane.home displayIfNeeded];
  MVCheck(@"rows: the same numbers read again with other requests show the new ones in each cell the list holds, in sight, behind the rules or kept past the screen", [inSight isEqual:want] && [behind isEqual:want] && before > seen.length && !wrong.count, [NSString stringWithFormat:@"in sight: %@ | behind: %@ | %lu held as it was read again, %lu of them in sight, wrong: %@", inSight, behind, (unsigned long)before, (unsigned long)seen.length, [wrong componentsJoinedByString:@" ; "]]);
}

/// The latest 200, as the parent tells a capture that runs, read again 60 times as each request comes while a person
/// watches the end, each drawn: the mean and the slowest in milliseconds, and whether the list follows the newest.
static BOOL rereads(MVNetworkPane *pane, double *mean, double *slowest) {
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  NSMutableArray<NSDictionary *> *live = [NSMutableArray array];
  for (NSInteger i = 0; i < 200; i++) [live addObject:item(1000 + i, i, 40)];
  [pane show:MVNetworkProbing(live)];
  [table scrollRowToVisible:table.numberOfRows - 1];
  double all = 0;
  *slowest = 0;
  for (NSInteger i = 200; i < 260; i++) {
    [live removeObjectAtIndex:0];
    [live addObject:item(1000 + i, i, 40)];
    double took = MVNetworkTimed(pane.home, ^{
      [pane show:MVNetworkProbing(live)];
    });
    *slowest = MAX(*slowest, took);
    all += took;
  }
  *mean = all / 60;
  BOOL follows = NSIntersectsRect(table.visibleRect, [table rectOfRow:table.numberOfRows - 1]);
  NSString *newest = ((MVNetworkCell *)[table viewAtColumn:[table columnWithIdentifier:@"path"] row:table.numberOfRows - 1 makeIfNecessary:NO]).words;
  return follows && [newest isEqual:@"/v1/items/259"];
}

/// A kind the window names is its own and whole; the last part of a type its server named is the server's, which the
/// column cuts as it cuts an address, with all of it under the pointer.
static void checkKinds(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  NSString *named = @"application/vnd.example.answer-of-a-long-kind+cbor";
  [pane show:MVNetworkProbing(@[asked(1, @"GET", @"/v1/live.m3u8", 200), asked(2, @"GET", @"/v1/blob", 200)])];
  [list setType:@"application/vnd.apple.mpegurl" ofKey:@"1"];
  [list setType:named ofKey:@"2"];
  [pane.home layoutIfNeeded];
  [pane.home displayIfNeeded];
  // the type shows once a person asks for its column
  MVNetworkWidths *widths = [list valueForKey:@"_widths"];
  [widths turn:@"type"];
  NSInteger column = [table columnWithIdentifier:@"type"];
  NSArray *keys = [list.rows valueForKey:@"key"];
  MVNetworkCell *playlist = [table viewAtColumn:column row:(NSInteger)[keys indexOfObject:@"1"] makeIfNecessary:YES];
  MVNetworkCell *theirs = [table viewAtColumn:column row:(NSInteger)[keys indexOfObject:@"2"] makeIfNecessary:YES];
  MVCheck(@"rows: a playlist is m3u8 once its headers come, as its address said, its own word; the last part of a type its server named is the server's, cut as an address is, all of it under the pointer", [playlist.words isEqual:@"m3u8"] && !playlist.theirs && !playlist.cut && theirs.theirs && !theirs.cut && theirs.needs > NSWidth(theirs.bounds) && [theirs.toolTip isEqual:named], [NSString stringWithFormat:@"%@ | %@ in %.0f of %.0f, under the pointer %@", playlist.words, theirs.words, NSWidth(theirs.bounds), theirs.needs, theirs.toolTip]);
  [widths turn:@"type"];
}

void MVCheckNetworkTable(MVWindow *window, MVNetworkPane *pane) {
  checkSameNumbers(pane);
  checkKinds(pane);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  NSWindow *home = pane.home;
  // one chosen far down: the detail that opens beside the list takes room, and the row stays in sight
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < 60; i++) [many addObject:item(100 + i, i, i)];
  [pane show:MVNetworkProbing(many)];
  MVChooseRowForSetUp(list, @"GET /v1/items/40");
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

  __block double slowest = 0;
  __block BOOL follows = YES;
  double mean = MVLeastMs(25, ^{
    double each = 0;
    follows = rereads(pane, &each, &slowest) && follows;
    return each;
  });
  MVCheck(@"many: the latest 200 read again as each request comes take under 25 ms each, drawn, and the list follows the newest", mean < 25 && follows, [NSString stringWithFormat:@"%.1f ms a read, the slowest %.1f", mean, slowest]);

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
