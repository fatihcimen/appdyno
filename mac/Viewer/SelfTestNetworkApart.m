// Rows of one method and path told apart without opening them: by what of their queries differs, by the GraphQL operation
// and its errors beside a 200, and by why one never had an answer; each request's type there from the first.
#import "NetworkPane.h"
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

void MVCheckNetworkApart(MVNetworkPane *pane) {
  NSDictionary *json = @{@"mime": @"application/json; charset=utf-8"};
  NSArray *told = @[
    with(MVNetworkRequest(2, @"GET", @"https://a.test/v1/cart?market=34", 200, 96), @{@"apart": @"market=34", @"mime": @"application/json"}),
    with(MVNetworkRequest(3, @"GET", @"https://a.test/v1/cart?market=06", 200, 1520), @{@"apart": @"market=06", @"mime": @"application/json"}),
    with(MVNetworkRequest(5, @"POST", @"https://a.test/graphql", 200, 96), with(json, @{@"operation": @"GetCart"})),
    with(MVNetworkRequest(6, @"POST", @"https://b.test/graphql", 200, 96), with(json, @{@"operation": @"GetProfile"})),
    with(MVNetworkRequest(15, @"POST", @"https://a.test/graphql", 200, 96), with(json, @{@"operation": @"GetCart",
                                                                                         @"graphqlErrors": @YES})),
    with(MVNetworkRequest(16, @"GET", @"https://a.test/v1/delivery", 0, 10000), @{@"error": @"The request timed out."}),
  ];
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": told}];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSDictionary<NSString *, MVRow *> *rows = byKey(pane);
  NSString *errors = MVWord(@"GraphQL errors");
  MVCheck(@"apart: a query's differing value and an operation stand after the path", [rows[@"2"].aside isEqual:@"market=34"] && [rows[@"3"].aside isEqual:@"market=06"] && [rows[@"5"].aside isEqual:@"GetCart"], [NSString stringWithFormat:@"%@ | %@ | %@", rows[@"2"].aside, rows[@"3"].aside, rows[@"5"].aside]);
  MVRow *wrong = rows[@"15"];
  MVCheck(@"apart: a GraphQL answer's errors are marked beside its 200, said to a screen reader, and not counted as failed", [wrong.aside isEqual:[@"GetCart · " stringByAppendingString:errors]] && [wrong.code isEqual:@"200"] && wrong.symbol.length && !wrong.bad && [wrong.says containsString:errors] && pane.filter.failed == 1, [NSString stringWithFormat:@"%@ | %@ | %@ | %lu", wrong.aside, wrong.symbol, wrong.says, (unsigned long)pane.filter.failed]);
  MVCheck(@"apart: one that never had an answer says why where the others say what they asked", [rows[@"16"].aside isEqual:@"The request timed out."], rows[@"16"].aside);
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
  [pane choose:@"networkByTime"];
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
  // read again with no more to say, nothing of a row moves
  NSRect where = [list.tableView rectOfRow:3];
  [list setType:@"application/json" ofKey:@"6"];
  MVCheck(@"apart: a type that comes again moves no row", NSEqualRects(where, [list.tableView rectOfRow:3]), NSStringFromRect(where));
}
