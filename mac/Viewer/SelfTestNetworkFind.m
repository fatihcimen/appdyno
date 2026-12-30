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

/// A capture that runs as the parent tells it, begun at `since`: its latest 200 requests, the first of them `first`, one in
/// fifty a POST, of all those before them too.
static void tellLatest(MVNetworkPane *pane, long long since, NSInteger first, NSDictionary *more) {
  NSMutableArray<NSDictionary *> *latest = [NSMutableArray array];
  for (NSInteger i = first; i < first + 200; i++) [latest addObject:MVNetworkRequest(i, i % 50 ? @"GET" : @"POST", [NSString stringWithFormat:@"https://a.test/item/%ld", (long)i], 200, 9)];
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": @"probe",
                              @"since": @(since),
                              @"bodies": @YES,
                              @"entries": latest,
                              @"total": @(first + 200)} mutableCopy];
  [m addEntriesFromDictionary:more];
  [pane show:m];
}

static NSString *chosenIn(MVNetworkPane *pane) {
  return [[[pane valueForKey:@"_list"] selectedKeys] componentsJoinedByString:@" "];
}

/// Words in a capture that runs: what stands is said as the least there are where the op cannot count it, and nothing is
/// said to be nowhere before the op has looked, nor without where it did not look.
static void checkPast(MVWindow *window, MVNetworkPane *pane) {
  static const long long since = 1793000500000;
  MVFilterField *filter = pane.filter;
  tellLatest(pane, since, 2800, @{});
  filter.words = @"post";
  NSString *atOnce = pane.note;
  MVPump(0.5);
  tellLatest(pane, since, 2800, @{@"found": @[],
                                  @"matched": @0,
                                  @"sought": @{@"words": @"post"}});
  NSString *least = MVFormat(@"At least %@ of %@ match", @[@"4", @"3,000"]);
  MVCheck(@"past: a method, which only the latest are looked in for, is said to match at least those that stand", [atOnce isEqual:least] && [pane.note isEqual:least] && [least isEqual:@"At least 4 of 3,000 match"], [NSString stringWithFormat:@"%@ | %@", atOnce, pane.note]);
  filter.words = @"nowhere";
  atOnce = pane.note;
  MVPump(0.5);
  NSString *looking = MVWord(@"Searching headers and bodies");
  MVCheck(@"past: until the op has looked, no request is said not to match", [atOnce isEqual:looking] && [pane.note isEqual:looking], [NSString stringWithFormat:@"%@ | %@", atOnce, pane.note]);
  tellLatest(pane, since, 2800, @{@"found": @[],
                                  @"inside": @[@{}],
                                  @"partly": @2,
                                  @"sought": @{@"words": @"nowhere"}});
  NSArray<NSString *> *says = @[MVFormat(@"No request has “%@”", @[@"nowhere"]), MVWord(@"Headers and bodies were searched too."), MVFormat(@"Requests with headers or a body not saved whole: %@", @[@"2"])];
  MVCheck(@"past: nothing found in a capture that runs says what was looked in, and how many may hold it all the same", [pane.note isEqual:[says componentsJoinedByString:@"\n"]], pane.note);
  MVLook(window, @"find none live");
  filter.words = @"";
  MVPump(0.5);
}

/// Words in the headers and bodies of a capture that runs, as the parent finds them with each list it tells: each request
/// that holds them stands in the list with where, an older one too, while the list is told again and while more is typed.
static void checkInside(MVWindow *window, MVNetworkPane *pane) {
  static const long long since = 1793000550000;
  MVFilterField *filter = pane.filter;
  NSString *header = MVWord(@"in the response headers"), *body = MVWord(@"in the response body");
  NSDictionary *old = MVNetworkRequest(12, @"GET", @"https://a.test/item/12", 500, 9);
  NSDictionary *found = @{@"found": @[old],
                          @"matched": @2,
                          @"inside": @[@{@"12": @"gotHeaders", @"2801": @"got"}],
                          @"sought": @{@"words": @"trace-0"}};
  tellLatest(pane, since, 2800, @{});
  filter.words = @"trace-0";
  MVPump(0.5);
  tellLatest(pane, since, 2800, found);
  MVCheck(@"inside: a trace in the headers and bodies of a capture that runs brings each request that has it, an older one too, with where", [keys(pane) isEqual:@"12 2801"] && [pathCell(pane, @"12").aside isEqual:header] && [pathCell(pane, @"2801").aside isEqual:body] && !filter.searching && [pane.note isEqual:MVFormat(@"%@ of %@ match", @[@"2", @"3,000"])], [NSString stringWithFormat:@"%@ | %@ | %@", keys(pane), pathCell(pane, @"12").aside, pane.note]);
  MVLook(window, @"find inside");
  tellLatest(pane, since, 2801, found);
  filter.words = @"trace-09";
  MVCheck(@"inside: they stand as the list is told again, and as more of the word is typed until it is looked for", [keys(pane) isEqual:@"12 2801"], keys(pane));
  MVPump(0.5);
  NSMutableDictionary *part = [found mutableCopy];
  part[@"sought"] = @{@"words": @"trace-09"};
  part[@"inside"] = @[@{@"12": @"messages"}];
  part[@"searching"] = @YES;
  tellLatest(pane, since, 2801, part);
  MVCheck(@"inside: what a socket said is found, and while some is still to be looked in the search goes on", [keys(pane) isEqual:@"12"] && [pathCell(pane, @"12").aside isEqual:MVWord(@"in its messages")] && filter.searching, [NSString stringWithFormat:@"%@ | %@", keys(pane), pathCell(pane, @"12").aside]);
  filter.words = @"";
  filter.words = @"other";
  MVCheck(@"inside: words typed once a search was cleared show nothing it found", !pane.rows.count, keys(pane));
  MVPump(0.5);
  tellLatest(pane, since, 2801, @{@"found": @[],
                                  @"unread": @YES,
                                  @"sought": @{@"words": @"other"}});
  MVCheck(@"inside: bodies that could not be read are said not to have been searched", [pane.note isEqual:[@[MVFormat(@"No request has “%@”", @[@"other"]), MVWord(@"Headers and bodies could not be searched.")] componentsJoinedByString:@"\n"]], pane.note);
  // a capture that keeps none: what was looked in, and no more
  filter.words = @"nowhere";
  MVPump(0.5);
  tellLatest(pane, since, 2801, @{@"bodies": @NO,
                                  @"found": @[],
                                  @"sought": @{@"words": @"nowhere"}});
  MVCheck(@"inside: a capture that keeps no headers and bodies says that only the address and the status were searched", [pane.note isEqual:[@[MVFormat(@"No request has “%@”", @[@"nowhere"]), MVWord(@"This capture keeps no headers or bodies. Only the address and the status were searched.")] componentsJoinedByString:@"\n"]], pane.note);
  filter.words = @"#2805";
  NSString *whole = keys(pane);
  filter.words = @"#280";
  MVCheck(@"inside: a number finds that request alone, and none it is a part of", [whole isEqual:@"2805"] && !pane.rows.count, [NSString stringWithFormat:@"%@ | %@", whole, keys(pane)]);
  filter.words = @"";
  MVPump(0.5);
}

/// The request a person reads, or a draft of it, stays as newer ones take its place among the latest, and as the filter
/// that found it is cleared; not in another capture, nor in a list cleared.
static void checkChosenStays(MVNetworkPane *pane) {
  static const long long since = 1793000600000;
  MVFilterField *filter = pane.filter;
  tellLatest(pane, since, 2800, @{});
  filter.words = @"item/12";
  MVPump(0.5);
  tellLatest(pane, since, 2800, @{@"found": @[MVNetworkRequest(12, @"GET", @"https://a.test/item/12", 500, 9)],
                                  @"matched": @1,
                                  @"sought": @{@"words": @"item/12"}});
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /item/12");
  NSString *card = pane.detail;
  filter.words = @"";
  MVPump(0.5);
  tellLatest(pane, since, 2800, @{});
  tellLatest(pane, since, 2900, @{});
  MVCheck(@"past: an older request found and opened stays open once the filter that found it is cleared", card.length && [chosenIn(pane) isEqual:@"12"] && [pane.detail isEqual:card], [NSString stringWithFormat:@"%@ | %@", chosenIn(pane), pane.detail]);
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /item/2950");
  [pane choose:@"networkEditRepeat"];
  [pane show:@{@"op": @"network",
               @"repeat": @{@"id": @2950,
                            @"at": @"request",
                            @"method": @"POST",
                            @"url": @"https://a.test/item/2950",
                            @"headers": @[],
                            @"body": @"{}",
                            @"size": @2,
                            @"until": @0}}];
  NSTextView *body = (NSTextView *)MVViewNamed(pane, @"networkHeldBody");
  body.string = @"typed";
  tellLatest(pane, since, 3000, @{});
  tellLatest(pane, since, 3300, @{});
  MVCheck(@"past: a draft of a request stands as typed while 200 newer ones come", [chosenIn(pane) isEqual:@"2950"] && MVStands(body, pane) && [body.string isEqual:@"typed"], [NSString stringWithFormat:@"%@ | %@", chosenIn(pane), body.string]);
  // the same number in a capture begun since is another request
  tellLatest(pane, since + 60000, 3300, @{});
  MVCheck(@"past: a request chosen in one capture is not kept in the next", !chosenIn(pane).length && ![[pane.rows valueForKey:@"key"] containsObject:@"2950"], chosenIn(pane));
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /item/3301");
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @(since + 60000),
               @"bodies": @YES,
               @"entries": @[],
               @"total": @0}];
  MVCheck(@"past: a list cleared keeps no request, chosen or not", !pane.rows.count && !pane.detail.length, keys(pane));
  // the list has the closed card's room, and its Type column, from the next layout on
  MVPump(0.1);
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
  BOOL whole = [said containsString:MVFormat(@"No request has “%@”", @[@"nowhere"])] && [said containsString:MVWord(@"Headers and bodies were searched too.")] && [said containsString:MVFormat(@"Requests without a saved body: %@", @[@"2"])];
  MVCheck(@"find: nothing found says what was looked in and what could not be, with Clear Search under it", whole && MVStands(none, pane) && MVStands(clear, pane), said);
  MVLook(window, @"find none");
  // the file changed, or could not be read: it is not said to have been looked in
  filter.words = @"elsewhere";
  MVPump(0.5);
  [pane show:@{@"op": @"network",
               @"inside": @[],
               @"unread": @YES,
               @"sought": @{@"words": @"elsewhere"}}];
  said = pane.note;
  MVCheck(@"find: a file that could not be looked in is said so, and not that it was", [said containsString:MVWord(@"Headers and bodies could not be searched.")] && ![said containsString:MVWord(@"Headers and bodies were searched too.")], said);
  [sent removeAllObjects];
  [clear performClick:nil];
  MVPump(0.5);
  MVCheck(@"find: Clear Search brings every request back, the one chosen before still chosen, and asks nothing", !filter.words.length && [keys(pane) isEqual:@"7 8 9 14"] && [[[pane valueForKey:@"_list"] selected].key isEqual:chosen] && none.isHiddenOrHasHiddenAncestor && !asked(sent).count && !pathCell(pane, @"8").aside.length, [NSString stringWithFormat:@"%@ | %@", keys(pane), [[pane valueForKey:@"_list"] selected].key]);
  // the one chosen among what a filter left is the choice from then on
  filter.words = @"feed";
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /feed");
  filter.words = @"";
  MVCheck(@"find: a request chosen while the list was narrowed stays the choice as it widens", [[[pane valueForKey:@"_list"] selectedKeys] isEqual:@[@"14"]], [[[pane valueForKey:@"_list"] selectedKeys] description]);
  // the scope of what failed is of the rows, all of which the file gave
  [MVFindControl(pane, @"networkFailed") performClick:nil];
  MVPump(0.5);
  MVCheck(@"find: what failed in a file is known without asking, and counted of the whole", [keys(pane) isEqual:@"7 8"] && !asked(sent).count && [pane.note isEqual:MVFormat(@"%@ of %@ match", @[@"2", @"4"])], pane.note);
  // words none of those has: Clear Search takes the words away, and what the list was narrowed to stays
  filter.words = @"nowhere";
  MVPump(0.5);
  told(pane, @"nowhere", @[@{}], 0);
  [clear performClick:nil];
  MVPump(0.5);
  MVCheck(@"find: Clear Search leaves the list narrowed to what failed, as it was", !filter.words.length && filter.failedOnly && [keys(pane) isEqual:@"7 8"], [NSString stringWithFormat:@"%@ | failed only %d", keys(pane), filter.failedOnly]);
  [MVFindControl(pane, @"networkFailed") performClick:nil];
  // a search under way as the file closes is its own, and the capture's list is not waiting for it
  filter.words = @"trace-09";
  MVPump(0.5);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"find: a file that closes takes its search with it", !filter.searching, nil);
  filter.words = @"";
  checkPast(window, pane);
  checkInside(window, pane);
  checkChosenStays(pane);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
}
