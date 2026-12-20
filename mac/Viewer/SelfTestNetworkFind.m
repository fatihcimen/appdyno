// A search in an open HAR: at once by what its rows say, then in the headers and bodies the parent looks in; which part
// held it said on the row, how many of the file's match, and an empty result that says why and has a way out.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "Words.h"

static void openShop(MVNetworkPane *pane) {
  [pane show:@{@"op": @"network",
               @"har": @"shop.har",
               @"entries": @[MVNetworkRequest(7, @"POST", @"https://a.test/checkout", 401, 96), MVNetworkRequest(8, @"POST", @"https://a.test/checkout", 500, 2367), MVNetworkRequest(9, @"POST", @"https://a.test/checkout", 201, 96), MVNetworkRequest(14, @"GET", @"https://a.test/feed", 200, 96)]}];
}

static NSString *keys(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
}

/// What the parent told it found for those words, each word's requests by the part that holds it.
static void told(MVNetworkPane *pane, NSString *words, NSArray *inside, NSUInteger bare) {
  [pane show:@{@"op": @"network",
               @"inside": inside,
               @"bare": @(bare),
               @"sought": @{@"words": words}}];
}

static NSArray<NSDictionary *> *asked(NSMutableArray<NSDictionary *> *sent) {
  return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkFind'"]];
}

/// The path's cell of the row of that key, as the table shows it.
static MVNetworkCell *_Nullable pathCell(MVNetworkPane *pane, NSString *key) {

  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSUInteger at = [list.shown indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return [row.key isEqual:key];
  }];
  NSTableView *table = list.documentView;
  NSInteger column = [table columnWithIdentifier:@"path"];
  return at == NSNotFound || column < 0 ? nil : [table viewAtColumn:column row:(NSInteger)at makeIfNecessary:YES];
}

void MVCheckNetworkFind(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  openShop(pane);
  MVFilterField *filter = pane.filter;
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /checkout");
  NSString *chosen = [[pane valueForKey:@"_list"] selected].key;
  [sent removeAllObjects];
  filter.words = @"checkout";
  MVCheck(@"find: what rows say is found at once, and how many of the file's match is said", [keys(pane) isEqual:@"7 8 9"], keys(pane));
  filter.words = @"post 500";
  MVCheck(@"find: a method and a status leave the one request", [keys(pane) isEqual:@"8"], keys(pane));
  filter.words = @"trace-09";
  NSView *none = MVViewNamed(pane, @"networkNone");
  MVPumpUntil(3, ^{
    return (BOOL)(asked(sent).count > 0);
  });
  MVCheck(@"find: once typing stops, the parent is asked to look in the file's headers and bodies, once", [asked(sent) isEqual:(@[@{@"op": @"control",
                                                                                                                                    @"name": @"networkFind",
                                                                                                                                    @"words": @"trace-09"}])],
          sent.description);
  MVCheck(@"find: while it looks nothing is said to match or not", filter.searching && [pane.note isEqual:MVWord(@"Searching headers and bodies")], pane.note);
  told(pane, @"trace-0", @[@{@"9": @"got"}], 0);
  MVCheck(@"find: what an earlier search found is not taken for this one's", !pane.rows.count && filter.searching, keys(pane));
  told(pane, @"trace-09", @[@{@"8": @"gotHeaders"}], 0);
  MVNetworkCell *cell = pathCell(pane, @"8");
  NSString *where = MVWord(@"in the response headers");
  MVCheck(@"find: a trace in a header brings its request, the row saying where it is, and the count of the whole", [keys(pane) isEqual:@"8"] && !filter.searching && [cell.aside isEqual:where] && [cell.accessibilityValue hasSuffix:where] && [pane.note isEqual:MVFormat(@"%@ of %@ match", @[@"1", @"4"])], [NSString stringWithFormat:@"%@ | %@ | %@", keys(pane), cell.accessibilityValue, pane.note]);
  NSSearchField *field = [filter valueForKey:@"_field"];
  CGFloat needs = [@"CARD_DECLINED_DEMO" sizeWithAttributes:@{NSFontAttributeName: field.font}].width, room = NSWidth([(NSSearchFieldCell *)field.cell searchTextRectForBounds:field.bounds]);
  MVCheck(@"find: over a file the search has the room for an error's code whole", room >= needs, [NSString stringWithFormat:@"%.0f of %.0f", room, needs]);
  // a word in the row and one in its body: each may stand anywhere in the request
  filter.words = @"checkout card_declined";
  MVPump(0.5);
  told(pane, @"checkout card_declined", @[@{}, @{@"8": @"got"}], 0);
  MVCheck(@"find: one word of an address and one of a body find the request that has both", [keys(pane) isEqual:@"8"] && [pathCell(pane, @"8").aside isEqual:MVWord(@"in the response body")], keys(pane));
  // nothing anywhere: why, what could not be looked in, and the way back
  filter.words = @"nowhere";
  MVPump(0.5);
  told(pane, @"nowhere", @[@{}], 2);
  NSString *said = pane.note;
  NSButton *clear = MVFindControl(pane, @"networkUnfilter");
  BOOL whole = [said containsString:MVWord(@"No request here matches the filter.")] && [said containsString:MVWord(@"Its headers and bodies were searched too.")] && [said containsString:MVFormat(@"Requests whose bodies the file left out: %@", @[@"2"])];
  MVCheck(@"find: nothing found says what was looked in and what could not be, with Clear Filter beside it", whole && MVStands(none, pane) && MVStands(clear, pane), said);
  MVLook(window, @"find none");
  [sent removeAllObjects];
  [clear performClick:nil];
  MVPump(0.5);
  MVCheck(@"find: Clear Filter brings every request back, the one chosen before still chosen, and asks nothing", !filter.words.length && [keys(pane) isEqual:@"7 8 9 14"] && [[[pane valueForKey:@"_list"] selected].key isEqual:chosen] && none.isHiddenOrHasHiddenAncestor && !asked(sent).count && !pathCell(pane, @"8").aside.length, [NSString stringWithFormat:@"%@ | %@", keys(pane), [[pane valueForKey:@"_list"] selected].key]);
  // the one chosen among what a filter left is the choice from then on
  filter.words = @"feed";
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /feed");
  filter.words = @"";
  MVCheck(@"find: a request chosen while the list was narrowed stays the choice as it widens", [[[pane valueForKey:@"_list"] selectedKeys] isEqual:@[@"14"]], [[[pane valueForKey:@"_list"] selectedKeys] description]);
  // the scope of what failed is of the rows, all of which the file gave
  [MVFindControl(filter, @"networkFailed") performClick:nil];
  MVPump(0.5);
  MVCheck(@"find: what failed in a file is known without asking, and counted of the whole", [keys(pane) isEqual:@"7 8"] && !asked(sent).count && [pane.note isEqual:MVFormat(@"%@ of %@ match", @[@"2", @"4"])], pane.note);
  [MVFindControl(filter, @"networkFailed") performClick:nil];
  // a search under way as the file closes is its own, and the capture's list is not waiting for it
  filter.words = @"trace-09";
  MVPump(0.5);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"find: a file that closes takes its search with it", !filter.searching, nil);
  filter.words = @"";
}
