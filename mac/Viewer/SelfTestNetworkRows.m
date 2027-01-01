// The Network window's rows: one for each way a request can stand, with its mark and its figures; its columns, sorted
// as a person clicks them; and what a screen reader has of a row and offers to do to it.
#import "NetworkColumns.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// A colour as its three parts, in the look it is asked in: two colours made apart are one hue where these are alike.
static NSString *hue(NSColor *color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return [NSString stringWithFormat:@"%.2f %.2f %.2f", plain.redComponent, plain.greenComponent, plain.blueComponent];
}

/// An address with a hidden value in it is read as one on every Mac: one below 14 escapes nothing by itself, which is asked
/// for here. What is escaped already stays as it is.
static void checkHidden(void) {
  if (@available(macOS 14, *)) {
    NSURL *url = [NSURL URLWithString:MVNetworkPlain(@"https://a.test:8443/v1/•••/x%20y?token=•••&q={1}|2") encodingInvalidCharacters:NO];
    MVCheck(@"rows: an address with a hidden value is read as an address, its host and its path, on a Mac below 14 too", [url.host isEqual:@"a.test"] && url.port.intValue == 8443 && [url.path isEqual:@"/v1/•••/x y"], url.absoluteString);
  }
}

/// A row for each way a request can stand: its mark and its figures, with nothing that is no figure; its columns, sorted
/// as a person clicks them; and what a screen reader has of it.
/// Its host is read as its row is made, off the main thread for thousands: read as a list was grouped, they held that
/// pass 16 ms.
static void checkHosts(void) {
  MVRow *ported = MVNetworkRow(@{@"id": @1,
                                 @"method": @"GET",
                                 @"url": @"https://a.test:8443/x"},
                               0),
        *flow = MVNetworkRow(@{@"direction": @"out", @"host": @"b.test"}, 1);
  ported.entry = nil;
  flow.entry = nil;
  NSString *said = [@[MVNetworkHostOf(ported), MVNetworkHostOf(flow), MVNetworkHostOf([MVRow headerNamed:@"c.test"])] componentsJoinedByString:@"|"];
  MVCheck(@"rows: a request's host, with the port its address names, is read as its row is made", [said isEqual:@"a.test:8443|b.test|"], said);
}

/// One request of each way an answer that began can end, and what its status then says: a cross after the figure where the
/// connection broke, and none where all of it came, where the app itself let go, or where a rule gave it whole.
static void checkBroken(MVNetworkPane *pane) {
  NSDictionary * (^ended)(NSInteger, NSInteger, NSDictionary *) = ^(NSInteger at, NSInteger status, NSDictionary *more) {
    NSMutableDictionary *all = [MVNetworkRequest(at, @"GET", [NSString stringWithFormat:@"https://a.test/%ld", (long)at], status, 30012) mutableCopy];
    [all addEntriesFromDictionary:more];
    return all;
  };
  NSString *lost = @"The network connection was lost.";
  NSArray<NSArray *> *ways = @[
    @[ended(1, 200, @{}), @"200 plain"],
    @[ended(2, 200, @{@"error": lost,
                      @"code": @-1005}),
      @"200, cut off red x"],
    @[ended(3, 503, @{@"error": lost,
                      @"code": @-1005}),
      @"503, cut off red x"],
    // a rule changed or slowed it, and its connection broke all the same
    @[ended(4, 200, @{@"how": @"changed",
                      @"error": lost,
                      @"code": @-1005}),
      @"200, cut off red x"],
    // a rule cut it half way; one failed before an answer has no status; and one a rule answered came whole
    @[ended(5, 200, @{@"how": @"failed",
                      @"error": lost,
                      @"code": @-1005}),
      @"200, cut off purple x"],
    @[ended(6, 0, @{@"how": @"failed", @"error": lost}), @"Failed purple"],
    @[ended(7, 200, @{@"how": @"mocked"}), @"200 purple"],
    @[ended(8, 0, @{@"error": lost,
                    @"code": @-1005}),
      @"Failed red"],
    // the app let go of it: by the transport's number, or as the proxy tells it
    @[ended(9, 200, @{@"error": @"cancelled",
                      @"code": @-999}),
      @"200 plain"],
    @[ended(10, 200, @{@"error": @"the app closed the connection before the end"}), @"200 plain"],
    // a socket and a stream that ended as they should, a socket that did not, and a request whose status came first
    @[ended(11, 101, @{@"kind": @"ws"}), @"101 plain"],
    @[ended(12, 200, @{@"kind": @"sse"}), @"200 plain"],
    @[ended(13, 101, @{@"kind": @"ws", @"error": @"closed with 1011"}), @"101, cut off red x"],
    @[ended(14, 200, @{@"inFlight": @YES}), @"200 plain"],
  ];
  NSMutableArray<NSDictionary *> *requests = [NSMutableArray array];
  for (NSArray *way in ways) [requests addObject:way[0]];
  [pane show:MVNetworkProbing(requests)];
  [pane.home layoutIfNeeded];
  NSTableView *table = ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  MVNetworkCell * (^status)(NSUInteger) = ^(NSUInteger at) {
    return (MVNetworkCell *)[table viewAtColumn:[table columnWithIdentifier:@"status"] row:(NSInteger)at makeIfNecessary:YES];
  };
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  [ways enumerateObjectsUsingBlock:^(NSArray *way, NSUInteger at, __unused BOOL *stop) {
    MVNetworkCell *cell = status(at);
    NSString *ink = !cell.chip ? @"plain" : [hue(cell.ink) isEqual:hue(MVMarkRed())] ? @"red"
                                        : [hue(cell.ink) isEqual:hue(MVAgent())]     ? @"purple"
                                                                                     : hue(cell.ink);
    NSString *said = [NSString stringWithFormat:@"%@ %@%@", cell.accessibilityValue, ink, cell.broken ? @" x" : @""];
    if (![said isEqual:way[1]]) [wrong addObject:[NSString stringWithFormat:@"%lu %@", (unsigned long)at + 1, said]];
  }];
  MVCheck(@"rows: a status whose answer then broke off has a chip and a cross after it, heard as cut off, a rule's doing too; one that came whole, that the app let go of or that ended as a stream does has none", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  MVRow *broke = pane.rows[1], *changed = pane.rows[3], *cut = pane.rows[4], *left = pane.rows[8];
  MVCheck(@"rows: a screen reader hears of the whole row that it was cut off, before its figures", [broke.says isEqual:@"GET /2, failed, cut off, 200, 30.0 s, Failed: The network connection was lost."] && [changed.says hasPrefix:@"GET /4, failed, cut off, 200, "] && [cut.says isEqual:@"GET /5, cut off, 200, Failed by a rule"] && ![left.says containsString:@"cut off"] && ![pane.rows[0].says containsString:@"cut off"], [@[broke.says, changed.says, cut.says, left.says] componentsJoinedByString:@" | "]);
  // the least its column may be, in either language, holds the figure and its cross
  NSTableColumn *column = [table tableColumnWithIdentifier:@"status"];
  double was = column.width;
  NSMutableArray<NSString *> *tight = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [pane show:MVNetworkProbing(requests)];
    column.width = column.minWidth;
    [pane.home layoutIfNeeded];
    MVNetworkCell *cell = status(1);
    if (cell.cut || cell.needs <= status(0).needs) [tight addObject:[NSString stringWithFormat:@"%@ needs %.0f, plain %.0f, of %.0f", turkish, cell.needs, status(0).needs, NSWidth(cell.bounds)]];
    if (turkish.boolValue && ![cell.accessibilityValue isEqual:@"200, yarıda kesildi"]) [tight addObject:cell.accessibilityValue];
  }
  MVTestTurkish(NO);
  column.width = was;
  MVCheck(@"rows: the cross has its own room beside the figure in the narrowest column a status may have, in English and Turkish", !tight.count, [tight componentsJoinedByString:@" | "]);
}

void MVCheckNetworkRows(MVWindow *window, MVNetworkPane *pane) {
  checkHosts();
  checkHidden();
  checkBroken(pane);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSArray<NSDictionary *> *all = @[
    MVNetworkRequest(1, @"GET", @"https://api.test:8443/v1/items", 200, 23),
    MVNetworkRequest(2, @"GET", @"https://api.test:8443/assets/hero.png?w=640&size=large", 304, 37296),
    MVNetworkRequest(3, @"DELETE", @"https://api.test:8443/v1/coupons/SPRING", 404, 12),
    MVNetworkRequest(4, @"POST", @"https://pay.test/v1/pay", 500, 8),
    @{@"id": @5,
      @"method": @"GET",
      @"url": @"https://pay.test/v1/health",
      @"ms": @8,
      @"bytes": @0,
      @"error": @"Could not connect to the server."},
    @{@"id": @6,
      @"method": @"GET",
      @"url": @"https://pay.test/v1/profile",
      @"status": @200,
      @"ms": @1,
      @"bytes": @29,
      @"how": @"mocked"},
    @{@"id": @7,
      @"method": @"GET",
      @"url": @"https://pay.test/v1/ads/banner",
      @"status": @0,
      @"ms": @0,
      @"bytes": @0,
      @"error": @"The operation couldn’t be completed. (NSURLErrorDomain error -1009.)",
      @"how": @"failed"},
    @{@"id": @8,
      @"method": @"GET",
      @"url": @"https://pay.test/v1/feed",
      @"ms": @1743,
      @"inFlight": @YES},
  ];
  [pane show:MVNetworkProbing(all)];
  MVLook(window, @"rows");
  NSArray<MVRow *> *rows = pane.rows;
  NSString * (^line)(MVRow *) = ^(MVRow *row) {
    return [@[row.symbol ?: @"-", row.code ?: @"-", row.method ?: @"-", row.line ?: @"-", row.ends ?: @"-"] componentsJoinedByString:@" "];
  };
  NSArray<NSString *> *want = @[@"- 200 GET /v1/items 23 ms", @"arrow.turn.down.right 304 GET /assets/hero.png 37.3 s", @"- 404 DELETE /v1/coupons/SPRING 12 ms", @"- 500 POST /v1/pay 8 ms", @"wifi.slash - GET /v1/health 8 ms", @"arrow.triangle.turn.up.right.diamond.fill 200 GET /v1/profile 1 ms", @"xmark.diamond.fill - GET /v1/ads/banner \u2014", @"hourglass - GET /v1/feed 1.7 s"];
  NSMutableArray<NSString *> *got = [NSMutableArray array];
  for (MVRow *row in rows) [got addObject:line(row)];
  MVCheck(@"rows: each is one line of a mark, a status, a method, a path and how long it took, in seconds past a second", [got isEqual:want], [got componentsJoinedByString:@" | "]);
  MVCheck(@"rows: what went well has no mark and a quiet status; what did not has its status in the main ink", !rows[0].symbol && !rows[0].strong && !rows[0].tint && !rows[1].tint && rows[2].strong && rows[3].strong, nil);
  MVCheck(@"rows: one hue for what failed, the app's fault, the server's or the way's, and one for a rule's doing", [hue(rows[2].tint) isEqual:hue(MVMarkRed())] && [hue(rows[3].tint) isEqual:hue(rows[2].tint)] && [hue(rows[3].tint) isEqual:hue(rows[4].tint)] && [hue(rows[5].tint) isEqual:hue(MVAgent())] && [hue(rows[6].tint) isEqual:hue(MVAgent())] && ![hue(rows[3].tint) isEqual:hue(rows[6].tint)], [@[hue(rows[2].tint), hue(rows[3].tint), hue(rows[5].tint)] componentsJoinedByString:@" | "]);
  MVCheck(@"rows: one a rule failed says only that, with no status of 0, no time, no size and no cut error", [rows[6].detail isEqual:MVWord(@"Failed by a rule")] && !rows[6].bad && rows[4].bad && [rows[4].detail isEqual:@"8 ms · Failed: Could not connect to the server."], [NSString stringWithFormat:@"%@ | %@", rows[6].detail, rows[4].detail]);
  MVCheck(@"rows: a screen reader hears how each stands in words, as its mark is none", [rows[3].says isEqual:@"POST /v1/pay, failed, 500, 8 ms"] && [rows[5].says isEqual:@"GET /v1/profile, 200, 1 ms, 29 B, Answered by a rule"] && [rows[7].says isEqual:@"GET /v1/feed, In flight for 1.7 s"], [@[rows[3].says, rows[5].says, rows[7].says] componentsJoinedByString:@" | "]);
  // what each column shows of a row, as it is drawn, in a list that has the room for all beside the sidebar
  NSSize was = pane.home.contentView.frame.size;
  [pane.home setContentSize:NSMakeSize(1440, was.height)];
  [pane.home layoutIfNeeded];
  NSString * (^cells)(NSUInteger) = ^(NSUInteger at) {
    NSMutableArray<NSString *> *words = [NSMutableArray array];
    for (NSInteger c = 0; c < list.tableView.numberOfColumns; c++) [words addObject:((MVNetworkCell *)[list.tableView viewAtColumn:c row:(NSInteger)at makeIfNecessary:YES]).words ?: @"hidden"];
    return [words componentsJoinedByString:@"|"];
  };
  NSArray<NSString *> *named = @[@"", MVWord(@"ID"), MVWord(@"Status"), MVWord(@"Method"), MVWord(@"Path"), MVWord(@"Host"), MVWord(@"Started"), MVWord(@"Duration"), MVWord(@"Size"), MVWord(@"Type"), @"Timeline · 60 s"];
  NSString *hero = cells(1), *mocked = cells(5);
  // read after its cells, as the timeline's name says the scale they are drawn at
  NSArray<NSString *> *columns = [list.tableView.tableColumns valueForKey:@"title"];
  // a mark says what the status does not: that no answer came, and not again that one was a 500
  MVNetworkCell * (^led)(NSInteger) = ^(NSInteger row) {
    return (MVNetworkCell *)[list.tableView viewAtColumn:0 row:row makeIfNecessary:YES];
  };
  MVNetworkCell *failed = [list.tableView viewAtColumn:2 row:3 makeIfNecessary:YES];
  MVCheck(@"rows: a 4xx or 5xx is said by its status in a chip and by no mark beside it, and what has no status by a mark", !led(2).mark && !led(3).mark && failed.chip && [failed.words isEqual:@"500"] && led(4).mark.size.width > 0 && led(6).mark.size.width > 0, [NSString stringWithFormat:@"%@ %@ %d %@", led(2).mark, led(3).mark, failed.chip, led(4).mark]);
  MVCheck(@"columns: a request's mark, number, status, method, path to its file's name, host with its port, start, duration and size each stand in a column of their own, its type in one a person asks for", [columns isEqual:named] && [hero isEqual:@"|#2|304|GET|/assets/hero.png|api.test:8443||37.3 s||hidden|"] && [mocked isEqual:@"|#6|200|GET|/v1/profile|pay.test||1 ms|29 B|hidden|"], [NSString stringWithFormat:@"%@ ; %@ ; %@", hero, mocked, columns.lastObject]);
  [pane.home setContentSize:was];
  list.tableView.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:@"status" ascending:NO]];
  NSString *byStatus = MVNetworkTitles(pane);
  [pane choose:@"networkByHost"];
  NSString *byHost = MVNetworkTitles(pane);
  // each host's row, by what its cell shows: what was listed of it, the list as it stands narrowed by nothing the parent counted
  NSMutableArray<NSString *> *heads = [NSMutableArray array];
  [list.shown enumerateObjectsUsingBlock:^(MVRow *row, NSUInteger at, __unused BOOL *stop) {
    if (row.header) [heads addObject:[NSString stringWithFormat:@"%lu %@", (unsigned long)at, ((MVNetworkGroupCell *)[list.tableView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES]).words]];
  }];
  BOOL unchosen = ![list.tableView.delegate tableView:list.tableView shouldSelectRow:0] && [list.tableView.delegate tableView:list.tableView isGroupRow:0];
  MVLook(window, @"rows-by-host");
  [pane choose:@"networkByNone"];
  NSString *flat = MVNetworkTitles(pane);
  [pane choose:@"networkSortAt"];
  NSArray<NSString *> *wantHeads = @[[NSString stringWithFormat:@"0 api.test:8443|%@|%@", MVFormat(@"%@ problem", @[@"1"]), MVFormat(@"%@ requests", @[@"3"])], [NSString stringWithFormat:@"4 pay.test|%@|%@", MVFormat(@"%@ problems", @[@"2"]), MVFormat(@"%@ requests", @[@"5"])]];
  MVCheck(@"columns: a column clicked sorts by it, also under each host's row, which says how many it has and how many failed and is never chosen; with no groups again they stand by the same column, and by Started as they began", [byStatus hasPrefix:@"POST /v1/pay|DELETE /v1/coupons/SPRING|GET /assets/hero.png|"] && [byHost hasPrefix:@"DELETE /v1/coupons/SPRING|GET /assets/hero.png|GET /v1/items|POST /v1/pay|GET /v1/profile|"] && [heads isEqual:wantHeads] && unchosen && [flat isEqual:byStatus] && [MVNetworkTitles(pane) hasPrefix:@"GET /v1/items|GET /assets/hero.png"], [NSString stringWithFormat:@"%@ ; %@ ; %@ ; %@", byStatus, flat, byHost, [heads componentsJoinedByString:@" , "]]);
  pane.filter.words = @"#4";
  MVCheck(@"rows: a request is found by the number an agent names it by", [MVNetworkTitles(pane) isEqual:@"POST /v1/pay"], MVNetworkTitles(pane));
  pane.filter.words = @"";
  // asked for as a screen reader asks, and not by the rows made as the list is read again
  NSArray<NSAccessibilityCustomAction *> * (^offers)(MVRow *) = list.rowActions;
  __block NSUInteger asked = 0;
  list.rowActions = ^(MVRow *row) {
    asked++;
    return offers(row);
  };
  [pane show:MVNetworkProbing(all)];
  NSTableRowView *fourth = [list.tableView rowViewAtRow:3 makeIfNecessary:YES];
  NSUInteger listed = asked;
  NSArray<NSString *> *offered = [fourth.accessibilityCustomActions valueForKey:@"name"];
  MVCheck(@"rows: what a row offers is made as a screen reader asks for it, not as thousands are listed", listed == 0 && asked == 1, [NSString stringWithFormat:@"%lu, then %lu", (unsigned long)listed, (unsigned long)asked]);
  list.rowActions = offers;
  // all that acts on it now, as its card's Actions and its menu have them: two are compared, and one is chosen here
  NSArray<NSString *> *deeds = @[MVWord(@"Copy Address"), MVWord(@"Copy as cURL"), MVWord(@"Copy as fetch"), MVWord(@"Copy as URLSession"), MVWord(@"Copy as Kotlin"), MVWord(@"Copy as Python"), MVWord(@"Show Only This Host"), MVWord(@"Hide This Host"), MVWord(@"Repeat"), MVWord(@"Edit and Repeat…"), MVWord(@"Repeat Several Times…"), MVWord(@"Answer It Yourself…"), MVWord(@"Pause Requests Like This"), MVWord(@"Pause Answers Like This"), MVWord(@"Pin"), MVWord(@"Note…"), MVWord(@"Save as HAR…"), MVWord(@"Save as OpenAPI…"), MVWord(@"Open in Window")];
  MVCheck(@"rows: what is done to a request is offered on its row, to a screen reader as in its menu", [offered isEqual:deeds] && list.rowMenu.delegate == (id)pane, [offered componentsJoinedByString:@"|"]);
  [list.rowActions(rows[3])[[deeds indexOfObject:MVWord(@"Copy Address")]] handler]();
  MVCheck(@"rows: Copy Address copies the request's address", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"https://pay.test/v1/pay"], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
  [list.rowActions(rows[3])[[deeds indexOfObject:MVWord(@"Show Only This Host")]] handler]();
  MVCheck(@"rows: Show Only This Host narrows the list to it", [pane.filter.words isEqual:@"pay.test"] && pane.rows.count == 5, pane.filter.words);
  pane.filter.words = @"";
}
