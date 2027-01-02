// Rows of one method and path told apart without opening them: by what of their queries differs, by the GraphQL operation
// and its errors beside a 200, and by why one never had an answer; each request's type there from the first.
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "NetworkWidths.h"
#import "Place.h"
#import "SelfTest.h"
#import "Words.h"

static NSDictionary *with(NSDictionary *entry, NSDictionary *more) {
  NSMutableDictionary *all = [entry mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

static NSDictionary<NSString *, MVRow *> *byKey(MVNetworkPane *pane) {
  return [NSDictionary dictionaryWithObjects:pane.rows forKeys:[pane.rows valueForKey:@"key"]];
}

static NSString *shownColumns(NSTableView *table) {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  for (NSTableColumn *column in table.tableColumns)
    if (!column.hidden) [keys addObject:column.identifier];
  return [keys componentsJoinedByString:@" "];
}

/// Each column's least width, and its own.
static NSArray<NSDictionary *> *roomOfColumns(NSTableView *table) {
  NSMutableDictionary *least = [NSMutableDictionary dictionary], *wide = [NSMutableDictionary dictionary];
  for (NSTableColumn *column in table.tableColumns) {
    least[column.identifier] = @(round(column.minWidth));
    wide[column.identifier] = @(round(column.width));
  }
  return @[least, wide];
}

/// Whether anything is drawn of the table's own ground at a point of it.
static BOOL painted(NSTableView *table, NSRect box) {
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:8 pixelsHigh:(NSInteger)NSHeight(box) bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  [NSGraphicsContext saveGraphicsState];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
  NSAffineTransform *to = [NSAffineTransform transform];
  [to translateXBy:-NSMinX(box) yBy:-NSMinY(box)];
  [to concat];
  [table drawBackgroundInClipRect:box];
  [NSGraphicsContext restoreGraphicsState];
  for (NSInteger y = 0; y < rep.pixelsHigh; y++)
    if ([rep colorAtX:4 y:y].alphaComponent > 0) return YES;
  return NO;
}

/// A request open under a narrow list: the path and what tells it apart have the room, and the list is as it was after.
static void checkNarrow(MVNetworkPane *pane, NSArray *told) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *table = list.tableView;
  NSWindow *home = pane.window;
  NSRect was = home.frame;
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": told}];
  [pane chooseRequest:@""];
  [home setContentSize:NSMakeSize(1500, 700)];
  MVPump(0.1);
  NSString *wide = shownColumns(table);
  MVNetworkCell * (^cell)(NSString *, NSString *) = ^(NSString *key, NSString *column) {
    NSInteger row = (NSInteger)[[list.shown valueForKey:@"key"] indexOfObject:key];
    return (MVNetworkCell *)[table viewAtColumn:[table columnWithIdentifier:column] row:row makeIfNecessary:YES];
  };
  NSString *lasted = cell(@"16", @"ms").words;
  MVCheck(@"apart: a request that timed out says how long it waited", [lasted isEqual:MVNetworkTook(10000)], lasted);
  NSRect last = [table rectOfRow:table.numberOfRows - 1];
  BOOL rows = painted(table, NSMakeRect(0, 0, 8, NSMaxY(last))), past = painted(table, NSMakeRect(0, NSMaxY(last), 8, 200));
  MVCheck(@"apart: the stripes end with the last request", rows && !past, [NSString stringWithFormat:@"rows %d, past %d", rows, past]);
  // said, so that AppKit works it out by no constraint at each event: its own answer was the same width
  NSSize half = home.minFullScreenContentSize, most = home.maxFullScreenContentSize;
  MVCheck(@"apart: half of a full screen holds the window as narrow as its least, and as wide as it likes", half.width == home.contentMinSize.width && most.width >= 10000, [NSString stringWithFormat:@"%.0f of %.0f, to %.0f", half.width, home.contentMinSize.width, most.width]);
  [home setContentSize:home.contentMinSize];
  [pane chooseRequest:@"15"];
  MVPump(0.1);
  NSString *narrow = shownColumns(table);
  double path = [table tableColumnWithIdentifier:@"path"].width;
  MVCheck(@"apart: over a request open in the narrowest window the path has the room of the number and the host", [wide isEqual:@"mark id status method path host at ms size timeline"] && [narrow isEqual:@"mark status method path at ms size"] && path >= 300, [NSString stringWithFormat:@"%@ | %@ | path %.0f", wide, narrow, path]);
  [pane chooseRequest:@""];
  [home setContentSize:NSMakeSize(1500, 700)];
  MVPump(0.1);
  MVCheck(@"apart: and the columns are as they were once there is room", [shownColumns(table) isEqual:wide], shownColumns(table));
  // in a window of its own size the request takes the list's room: columns wider than their words, as a person left them
  [home setContentSize:NSMakeSize(1100, 700)];
  MVPump(0.1);
  [table tableColumnWithIdentifier:@"method"].width = 70;
  [table tableColumnWithIdentifier:@"size"].width = 80;
  NSArray<NSDictionary *> *room = roomOfColumns(table);
  [pane chooseRequest:@"15"];
  MVPump(0.1);
  narrow = shownColumns(table);
  [pane chooseRequest:@""];
  MVPump(0.1);
  MVCheck(@"apart: a request opened and left gives each column back the width a person left it, and how narrow it may be", ![narrow containsString:@"size"] && [roomOfColumns(table) isEqual:room], [NSString stringWithFormat:@"%@ | %@ | %@", narrow, room, roomOfColumns(table)]);
  [home setFrame:was display:NO];
  MVPump(0.05);
}

/// The list's order against its plain meaning, each two rows compared: words as a person orders them, those that read the
/// same as each began, both ways. Of names with figures, accents written either way, none at all and many alike.
static void checkOrder(void) {
  NSArray<NSString *> *names = @[@"item2", @"item10", @"Item2", @"\u00e9clair", @"e\u0301clair", @"zebra", @"", @"item02"];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSInteger i = 0; i < 300; i++) {
    NSInteger mixed = (i * 7919) % 1013;
    NSDictionary *entry = MVNetworkRequest(mixed % 211, mixed % 3 ? @"GET" : @"post", [NSString stringWithFormat:@"https://h%ld.test/p%ld", (long)(mixed % 12), (long)(mixed % 40)], mixed % 5 ? 200 : 503, (mixed % 17) * 30);
    [rows addObject:MVNetworkRow(entry, (NSUInteger)i)];
  }
  NSString * (^told)(MVRow *) = ^(MVRow *row) { return names[(NSUInteger)(row.key.integerValue % (NSInteger)names.count)]; };
  NSDictionary<NSString *, id (^)(MVRow *)> *says = @{
    @"host": ^(MVRow *row){return MVNetworkHostOf(row);
}
,
    @"path" : ^(MVRow *row) { return MVNetworkPathOf(row); },
              @"method" : ^(MVRow *row) { return row.method ?: @""; },
                          @"header:X-Name" : told,
                                             @"status" : ^(MVRow *row) { return @([row.entry[@"status"] integerValue]); },
                                                         @"ms" : ^(MVRow *row) { return @([row.entry[@"ms"] doubleValue]); },
                                                                 @"at" : ^(MVRow *row) { return @(row.key.integerValue); },
}
;
NSMutableArray<NSString *> *wrong = [NSMutableArray array];
for (NSString *key in says)
  for (NSNumber *up in @[@YES, @NO]) {
    NSArray<MVRow *> *plain = [rows sortedArrayWithOptions:NSSortStable
                                           usingComparator:^NSComparisonResult(MVRow *a, MVRow *b) {
                                             id x = says[key](a), y = says[key](b);
                                             NSComparisonResult said = [x isKindOfClass:NSString.class] ? [x localizedStandardCompare:y] : [x compare:y];
                                             if (said == NSOrderedSame) said = [@(a.key.integerValue) compare:@(b.key.integerValue)];
                                             return up.boolValue ? said : -said;
                                           }];
    // the same rows, and not only rows that are equal: two of one number keep the order they came in
    NSArray<MVRow *> *ours = MVNetworkSorted(rows, key, up.boolValue, told);
    BOOL same = ours.count == plain.count;
    for (NSUInteger i = 0; same && i < plain.count; i++) same = ours[i] == plain[i];
    if (!same) [wrong addObject:[key stringByAppendingString:up.boolValue ? @" up" : @" down"]];
  }
MVCheck(@"apart: each column sorts its requests as comparing every two would, those alike as each began, both ways", !wrong.count, [wrong componentsJoinedByString:@", "]);
}

void MVCheckNetworkApart(MVNetworkPane *pane) {
  checkOrder();
  NSDictionary *json = @{@"mime": @"application/json; charset=utf-8"};
  NSArray *told = @[
    with(MVNetworkRequest(2, @"GET", @"https://a.test/v1/cart?market=34", 200, 96), @{@"apart": @"market=34", @"mime": @"application/json"}),
    with(MVNetworkRequest(3, @"GET", @"https://a.test/v1/cart?market=06", 200, 1520), @{@"apart": @"market=06", @"mime": @"application/json"}),
    with(MVNetworkRequest(5, @"POST", @"https://a.test/graphql", 200, 96), with(json, @{@"operation": @"GetCart"})),
    with(MVNetworkRequest(6, @"POST", @"https://b.test/graphql", 200, 96), with(json, @{@"operation": @"GetProfile"})),
    with(MVNetworkRequest(15, @"POST", @"https://a.test/graphql", 200, 96), with(json, @{@"operation": @"GetCart",
                                                                                         @"graphqlErrors": @YES,
                                                                                         @"at": @"2026-12-19T16:00:06.225Z"})),
    with(MVNetworkRequest(16, @"GET", @"https://a.test/v1/delivery", 0, 10000), @{@"error": @"The request timed out."}),
  ];
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": told}];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSDictionary<NSString *, MVRow *> *rows = byKey(pane);
  NSString *errors = MVWord(@"GraphQL errors");
  MVCheck(@"apart: a query's differing value and an operation stand after the path", [rows[@"2"].aside isEqual:@"market=34"] && [rows[@"3"].aside isEqual:@"market=06"] && [rows[@"5"].aside isEqual:@"GetCart"], [NSString stringWithFormat:@"%@ | %@ | %@", rows[@"2"].aside, rows[@"3"].aside, rows[@"5"].aside]);
  MVRow *wrong = rows[@"15"];
  MVCheck(@"apart: a GraphQL answer's errors are marked beside its 200, said to a screen reader, and make it a problem that did not fail", [wrong.aside isEqual:[@"GetCart · " stringByAppendingString:errors]] && [wrong.code isEqual:@"200"] && wrong.symbol.length && wrong.bad && [wrong.says containsString:errors] && ![wrong.says containsString:@"failed"] && pane.filter.failed == 2, [NSString stringWithFormat:@"%@ | %@ | %@ | %lu", wrong.aside, wrong.symbol, wrong.says, (unsigned long)pane.filter.failed]);
  NSDictionary *late = rows[@"16"].entry;
  MVRow *partial = MVNetworkRow(with(late, @{@"status": @200}), 0);
  MVCheck(@"apart: a response that timed out after the headers keeps its HTTP status and explains the failure beside its path", partial.bad && [partial.code isEqual:@"200"] && [partial.aside isEqual:MVWord(@"Timed out")] && [partial.finds containsString:partial.aside], partial.says);
  NSMutableArray<NSString *> *why = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSDictionary *one in @[late, with(late, @{@"error": @"Ein Fehler",
                                                   @"code": @-1009}),
                                with(late, @{@"error": @"socket hang up"})]) [why addObject:MVNetworkRow(one, 0).aside ?: @""];
  }
  MVTestTurkish(NO);
  MVCheck(@"apart: one that never had an answer says why in a few words where the others say what they asked, by the transport's number or its words, in Turkish too; one not known as it came", [why isEqual:@[@"Timed out", @"No internet connection", @"socket hang up", @"Zaman aşımı", @"İnternet bağlantısı yok", @"socket hang up"]], [why componentsJoinedByString:@" | "]);
  MVCheck(@"apart: the search and the card have the reason whole, as it came", [rows[@"16"].finds containsString:@"The request timed out."] && [rows[@"16"].detail containsString:@"The request timed out."], rows[@"16"].finds);
  // the type has a column once a person asks for it
  MVNetworkWidths *widths = [list valueForKey:@"_widths"];
  [widths turn:@"type"];
  NSMutableArray<NSString *> *types = [NSMutableArray array];
  for (NSInteger at = 0; at < list.tableView.numberOfRows; at++) [types addObject:((MVNetworkCell *)[list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"type"] row:at makeIfNecessary:YES]).words];
  MVCheck(@"apart: each answer's type stands in its column with no request opened", [types isEqual:(@[@"json", @"json", @"json", @"json", @"json", @""])], [types componentsJoinedByString:@"|"]);
  pane.filter.words = @"getcart";
  NSUInteger carts = pane.rows.count;
  pane.filter.words = @"GetProfile";
  NSUInteger profiles = pane.rows.count;
  pane.filter.words = @"graphql errors";
  NSString *broken = [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  pane.filter.words = @"";
  MVCheck(@"apart: an operation and GraphQL errors are found by the filter at once", carts == 2 && profiles == 1 && [broken isEqual:@"15"], [NSString stringWithFormat:@"%lu %lu %@", (unsigned long)carts, (unsigned long)profiles, broken]);
  // sorted by how long, then under its host: the request chosen is the one chosen
  [pane chooseRequest:@"15"];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSString *head = [[card valueForKey:@"_top"] valueForKey:@"said"];
  [card showParts:@{@"id": @15,
                    @"request": MVNetworkRequest(15, @"POST", @"https://a.test/graphql", 200, 96),
                    @"lines": @[]}];
  NSString *after = [[card valueForKey:@"_top"] valueForKey:@"said"];
  MVCheck(@"apart: the card says the errors beside the 200, and still once its parts have come", [head containsString:errors] && [head hasPrefix:@"200"] && [after containsString:errors], [NSString stringWithFormat:@"%@ / %@", head, after]);
  NSString *before = [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  [list sortBy:@"path"];
  MVCheck(@"apart: the path sorts by itself, whatever stands after it", [[[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "] isEqual:@"5 6 15 2 3 16"], [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "]);
  [list sortBy:@"ms"];
  [pane choose:@"networkByHost"];
  MVCheck(@"apart: sorted by duration and grouped by host, the request chosen stays the one chosen", [list.selected.key isEqual:@"15"] && [[list.selected.entry[@"id"] description] isEqual:@"15"], list.selected.key);
  [pane choose:@"networkByNone"];
  [list sortBy:@"at"];
  MVCheck(@"apart: and back by time the list is as it was", [[[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "] isEqual:before], before);
  NSString *cut = @"The file is incomplete. Some requests may be missing.";
  [pane show:@{@"op": @"network",
               @"har": @"cut.har",
               @"entries": @[MVNetworkRequest(0, @"GET", @"https://a.test/x", 200, 96)],
               @"note": cut}];
  NSString *noted = pane.note;
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": told}];
  MVCheck(@"apart: a file cut short says requests may be missing, and the next file does not", [noted isEqual:MVWord(cut)] && !pane.note.length, [NSString stringWithFormat:@"%@ | %@", noted, pane.note]);
  // with no request open beside it: in a narrow list its name would ask for it in any
  [pane chooseRequest:@""];
  MVPump(0.05);
  [widths turn:@"type"];
  checkNarrow(pane, told);
  [widths turn:@"type"];
  // its type as the request's headers name it, said once and then again with no more to say: the second moves nothing of
  // a row, not the rows' order, what is chosen or scrolled to, nor a cell drawn, its Type among them. Its place alone was
  // no sign: every row is as high as the next, and the type had come but once
  NSTableView *table = list.tableView;
  [list setType:@"application/json" ofKey:@"6"];
  NSInteger at = (NSInteger)[[list.shown valueForKey:@"key"] indexOfObject:@"6"], chosen = table.selectedRow;
  NSString *order = [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  NSPoint scrolled = table.enclosingScrollView.contentView.bounds.origin;
  NSView *path = [table viewAtColumn:[table columnWithIdentifier:@"path"] row:at makeIfNecessary:NO];
  MVNetworkCell *type = [table viewAtColumn:[table columnWithIdentifier:@"type"] row:at makeIfNecessary:NO];
  NSRect where = [table rectOfRow:at], pathAt = path.frame;
  NSString *typed = type.words, *tip = type.toolTip, *mark = NSUUID.UUID.UUIDString;
  // a cell said again is the same cell, filled anew, and reads as it read: a mark left on it stays only where nothing said
  // it again
  type.toolTip = mark;
  [list setType:@"application/json" ofKey:@"6"];
  NSView *pathAfter = [table viewAtColumn:[table columnWithIdentifier:@"path"] row:at makeIfNecessary:NO];
  MVNetworkCell *typeAfter = [table viewAtColumn:[table columnWithIdentifier:@"type"] row:at makeIfNecessary:NO];
  NSString *orderAfter = [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  BOOL unsaid = [typeAfter.toolTip isEqual:mark];
  type.toolTip = tip;
  BOOL still = path && type && [orderAfter isEqual:order] && table.selectedRow == chosen && NSEqualPoints(scrolled, table.enclosingScrollView.contentView.bounds.origin) && NSEqualRects(where, [table rectOfRow:at]) && pathAfter == path && NSEqualRects(pathAt, pathAfter.frame) && typeAfter == type && [typeAfter.words isEqual:typed] && unsaid;
  MVCheck(@"apart: a type that comes again moves no row", still, [NSString stringWithFormat:@"%@ then %@; chosen %ld then %ld; scrolled to %@ then %@; path's cell %p at %@ then %p at %@; Type's %p '%@' then %p '%@', said again %d", order, orderAfter, (long)chosen, (long)table.selectedRow, NSStringFromPoint(scrolled), NSStringFromPoint(table.enclosingScrollView.contentView.bounds.origin), path, NSStringFromRect(pathAt), pathAfter, NSStringFromRect(pathAfter.frame), type, typed, typeAfter, typeAfter.words, !unsaid]);
  [widths turn:@"type"];
}
