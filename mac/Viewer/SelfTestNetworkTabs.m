// The tabs of a request's card in the Network window, checked in a window kept behind: which there are, which one opens,
// what each holds, and the row they stand in as the card narrows.
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Viewer.h"
#import "Words.h"

static NSDictionary *asked(NSNumber *number, NSString *method, NSString *url) {
  return @{@"id": number,
           @"method": method,
           @"url": url,
           @"status": @200,
           @"ms": @12,
           @"at": @"2026-12-01T10:00:00.000Z"};
}

/// A request's parts as the parent gives them, a body sent and another come back.
static NSDictionary *parts(NSDictionary *request, NSString *_Nullable sent) {
  NSMutableDictionary *parts = [@{@"id": request[@"id"],
                                  @"lines": @[],
                                  @"request": request,
                                  @"kept": @YES,
                                  @"requestHeaders": @[@{@"name": @"Accept", @"value": @"*/*"}],
                                  @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/json"}, @{@"name": @"Age", @"value": @"0"}],
                                  @"responseBody": [NSString stringWithFormat:@"{\"of\":%@}", request[@"id"]],
                                  @"responseBodySize": @8} mutableCopy];
  if (sent) {
    parts[@"requestBody"] = sent;
    parts[@"requestBodySize"] = @(sent.length);
  }
  return parts;
}

static NSArray<NSDictionary *> *some(void) {
  NSMutableDictionary *socket = [asked(@3, @"GET", @"wss://a.test/live") mutableCopy];
  socket[@"kind"] = @"websocket";
  socket[@"messages"] = @{@"in": @2,
                          @"out": @1};
  return @[asked(@1, @"GET", @"https://a.test/x?q=caf%C3%A9+au&page=2&empty="), asked(@2, @"POST", @"https://a.test/graphql"), socket, asked(@4, @"GET", @"https://a.test/y")];
}

static NSDictionary *listed(void) {
  return @{@"op": @"network",
           @"capturing": @"probe",
           @"since": @1793000000000,
           @"bodies": @YES,
           @"entries": some()};
}

static void choose(MVNetworkPane *pane, NSString *number) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKey:number];
  list.onSelect(list.selected);
}

static MVCardTabs *tabsOf(MVNetworkDetailView *card) {
  return [card valueForKey:@"_tabs"];
}

/// A fresh pane in its window, these requests in its list.
static MVNetworkPane *fresh(void) {
  MVNetworkPane *pane = [[MVNetworkPane alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth - 32, 640)];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:listed()];
  return pane;
}

/// Which tabs a request has and which one opens: the one a person was at, a socket's its own.
static void checkWhich(MVNetworkPane *pane, MVNetworkDetailView *card) {
  choose(pane, @"1");
  MVCardTabs *tabs = tabsOf(card);
  NSString *first = tabs.chosen;
  NSArray *has = tabs.offered;
  [pane show:@{@"op": @"network", @"detail": parts(some()[0], nil)}];
  MVNetworkChooseTab(card, @"networkHeaders");
  choose(pane, @"4");
  NSString *stays = tabs.chosen, *waits = card.shown;
  // the first one's parts come again, late: they are not the request's that shows
  [pane show:@{@"op": @"network", @"detail": parts(some()[0], nil)}];
  NSString *late = card.shown;
  [pane show:@{@"op": @"network", @"detail": parts(some()[3], nil)}];
  MVNetworkChooseTab(card, @"networkResponse");
  NSString *own = card.shown;
  MVCheck(@"tabs: a request opens on what came back, then on the tab last read, never with an earlier request's answer", [first isEqual:@"networkResponse"] && [has isEqual:@[@"networkRequest", @"networkResponse", @"networkHeaders", @"networkTiming", @"networkChanges"]] && [stays isEqual:@"networkHeaders"] && [waits isEqual:MVWord(@"Reading")] && [late isEqual:waits] && [own isEqual:@"of: 4"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@ | %@", first, stays, waits, late, own]);
  MVNetworkChooseTab(card, @"networkTiming");
  choose(pane, @"3");
  NSArray *socket = tabs.offered;
  NSString *opens = tabs.chosen;
  MVNetworkChooseTab(card, @"networkHeaders");
  choose(pane, @"1");
  NSString *back = tabs.chosen;
  choose(pane, @"3");
  MVCheck(@"tabs: a socket's are its messages first, its headers, its time and its changes, and the last one read of each kind stays its own", [socket isEqual:@[@"networkMessages", @"networkHeaders", @"networkTiming", @"networkChanges"]] && [opens isEqual:@"networkMessages"] && [back isEqual:@"networkTiming"] && [tabs.chosen isEqual:@"networkHeaders"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", socket, opens, back, tabs.chosen]);
  MVNetworkChooseTab(card, @"networkMessages");
}

/// Words the list was searched by and found in a part open that part, till a person goes to another request without them.
static void checkFound(MVNetworkPane *pane, MVNetworkDetailView *card) {
  choose(pane, @"1");
  MVNetworkChooseTab(card, @"networkResponse");
  NSString *was = card.tab;
  // as the parent tells what the search found, and where
  NSMutableDictionary *told = [listed() mutableCopy];
  told[@"sought"] = @{@"words": @"max-age"};
  told[@"inside"] = @[@{@"2": @"gotHeaders"}];
  pane.filter.words = @"max-age";
  [pane show:told];
  choose(pane, @"2");
  NSString *found = card.tab;
  pane.filter.words = @"";
  choose(pane, @"4");
  MVCheck(@"tabs: a request found by what is in its headers opens there, and the next on the tab a person was at", [was isEqual:@"networkResponse"] && [found isEqual:@"networkHeaders"] && [card.tab isEqual:@"networkResponse"], [NSString stringWithFormat:@"%@ | %@ | %@", was, found, card.tab]);
}

/// What was sent: what an address asks, decoded, and what a GraphQL one does, set out, over the body.
static void checkSent(MVNetworkPane *pane, MVNetworkDetailView *card) {
  choose(pane, @"1");
  [pane show:@{@"op": @"network", @"detail": parts(some()[0], nil)}];
  MVNetworkChooseTab(card, @"networkRequest");
  NSString *query = card.shown, *wants = [NSString stringWithFormat:@"%@ 3\nq: café au\npage: 2\nempty: \n%@", MVWord(@"Query"), MVWord(@"It sent no body.")];
  // a search looks in the address as it was sent
  NSTableView *rows = (NSTableView *)MVViewNamed(card, @"networkQueryRows");
  [rows selectRowIndexes:[NSIndexSet indexSetWithIndex:1] byExtendingSelection:NO];
  [NSApp sendAction:NSSelectorFromString(@"showOnly") to:rows from:nil];
  NSString *sought = pane.filter.words;
  pane.filter.words = @"";
  MVCheck(@"tabs: Show Only Requests With This Value looks for a query's value as its address has it", [sought isEqual:@"caf%C3%A9+au"], sought);
  choose(pane, @"2");
  NSString *body = @"{\"operationName\":\"GetCart\",\"query\":\"query GetCart($id: ID!) { cart(id: $id) { items { name price } total } }\",\"variables\":{\"id\":\"7\"}}";
  [pane show:@{@"op": @"network", @"detail": parts(some()[1], body)}];
  NSString *graph = card.shown, *set = @"query GetCart($id: ID!) {\n  cart(id: $id) {\n    items {\n      name\n      price\n    }\n    total\n  }\n}";
  MVCheck(@"tabs: Request says what an address asks as a person reads it, and that no body was sent", [query isEqual:wants], query);
  // one line of every kind of thing a query has
  [pane show:@{@"op": @"network", @"detail": parts(some()[1], @"{\"query\":\"{ me: user(note: \\\"a ) b\\\") { ...Named ... on Admin @include(if: $all) { level } } } fragment Named on User { name }\"}")}];
  NSString *fragments = card.shown, *lines = @"{\n  me: user(note: \"a ) b\") {\n    ...Named\n    ... on Admin @include(if: $all) {\n      level\n    }\n  }\n}\nfragment Named on User {\n  name\n}";
  MVCheck(@"tabs: a query's aliases, arguments, directives and fragments each stand on the line they belong to", [fragments containsString:lines], fragments);
  MVCheck(@"tabs: a GraphQL request says its operation and its query, a field to a line, over the body as it was sent", [graph hasPrefix:@"GraphQL\n"] && [graph containsString:@"GetCart"] && [graph containsString:set] && [graph containsString:@"operationName: \"GetCart\""], graph);
}

/// How its time was spent and how it was connected; and, where nothing measured it, that.
static void checkTiming(MVNetworkPane *pane, MVNetworkDetailView *card) {
  choose(pane, @"1");
  NSMutableDictionary *told = [parts(some()[0], nil) mutableCopy];
  told[@"timings"] = @{@"dns": @1,
                       @"connect": @2,
                       @"wait": @5,
                       @"receive": @4,
                       @"proto": @"h2",
                       @"reused": @NO,
                       @"ip": @"203.0.113.7",
                       @"wire": @2048};
  [pane show:@{@"op": @"network", @"detail": told}];
  MVNetworkChooseTab(card, @"networkTiming");
  NSString *measured = card.shown;
  choose(pane, @"4");
  [pane show:@{@"op": @"network", @"detail": parts(some()[3], nil)}];
  NSString *bare = card.shown;
  BOOL facts = YES;
  for (NSString *fact in @[@"HTTP/2", MVWord(@"New connection"), @"203.0.113.7", MVNetworkSize(2048), MVNetworkTook(12)]) facts = facts && [measured containsString:fact];
  MVCheck(@"tabs: Timing says each phase, when it was made and how it was connected, and where nothing measured it says so", facts && [bare containsString:MVWord(@"This way of capturing measures none")] && ![bare containsString:@"HTTP/2"], [NSString stringWithFormat:@"%@ / %@", measured, bare]);
}

/// The row: as wide as its words and no wider, counts where they say something; where it is narrow the counts go first,
/// then the last tabs into a menu, and never the one that shows.
static void checkRow(MVNetworkPane *pane, MVNetworkDetailView *card) {
  choose(pane, @"1");
  [pane show:@{@"op": @"network", @"detail": parts(some()[0], nil)}];
  MVNetworkChooseTab(card, @"networkResponse");
  [pane.home layoutIfNeeded];
  NSButton *headers = MVFindControl(card, @"networkHeaders"), *response = MVFindControl(card, @"networkResponse");
  BOOL packed = NSMinX(headers.frame) < 220 && NSHeight(tabsOf(card).frame) == 24 && NSWidth(response.frame) < 90;
  MVCheck(@"tabs: they stand in one row of 24 points, each as wide as its words, with how many headers there are", packed && [headers.accessibilityLabel isEqual:[NSString stringWithFormat:@"%@, 3", MVWord(@"Headers")]], [NSString stringWithFormat:@"%@ %@ %@", NSStringFromRect(headers.frame), NSStringFromRect(tabsOf(card).frame), headers.accessibilityLabel]);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVCardTabs *tabs = [MVCardTabs new];
    [tabs offer:@[@"networkRequest", @"networkResponse", @"networkHeaders", @"networkTiming", @"networkChanges"]];
    [tabs setCount:@"23" of:@"networkHeaders"];
    [tabs setCount:@"14" of:@"networkChanges"];
    tabs.chosen = @"networkTiming";
    for (int wide = 420; wide >= 120; wide -= 20) {
      tabs.frame = NSMakeRect(0, 0, wide, 24);
      [tabs layoutSubtreeIfNeeded];
      NSView *chosen = MVViewNamed(tabs, @"networkTiming"), *more = MVViewNamed(tabs, @"networkMoreTabs");
      NSUInteger hidden = 0;
      CGFloat end = 0;
      for (NSString *name in tabs.offered) {
        NSView *tab = MVViewNamed(tabs, name);
        hidden += tab.hidden;
        if (!tab.hidden) end = MAX(end, NSMaxX(tab.frame));
      }
      if (!more.hidden) end = MAX(end, NSMaxX(more.frame) - 4);
      if (chosen.hidden || end > wide || more.hidden != !hidden) [wrong addObject:[NSString stringWithFormat:@"%@ %d: %lu hidden, to %.0f", turkish, wide, (unsigned long)hidden, end]];
    }
  }
  MVTestTurkish(NO);
  BOOL answers = ((MVBarButton *)headers).answersPointer && !((MVBarButton *)response).answersPointer;
  MVNetworkChooseTab(card, @"networkHeaders");
  [tabsOf(card) layoutSubtreeIfNeeded];
  MVCheck(@"tabs: each but the one that shows answers the pointer", answers && !((MVBarButton *)headers).answersPointer && ((MVBarButton *)response).answersPointer, @"");
  MVNetworkChooseTab(card, @"networkResponse");
  MVCheck(@"tabs: in a narrow card the last ones go into a menu at the row's end, never the one that shows, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  [card stepTab:1];
  NSString *next = card.tab;
  [card stepTab:-3];
  MVCheck(@"tabs: the next and the one before go round", [next isEqual:@"networkHeaders"] && [card.tab isEqual:@"networkChanges"], [NSString stringWithFormat:@"%@ %@", next, card.tab]);
}

/// One opened while it waits for its answer is asked for once more when the list says it ended, and not again; what a
/// person reads of it meanwhile stays.
static void checkEnds(MVNetworkPane *pane, MVNetworkDetailView *card) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  void (^before)(NSDictionary *) = pane.onSend;
  pane.onSend = ^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"networkDetail"]) [sent addObject:message];
  };
  NSMutableDictionary *waits = [asked(@5, @"POST", @"https://a.test/slow") mutableCopy], *told = [listed() mutableCopy];
  [waits removeObjectForKey:@"status"];
  waits[@"inFlight"] = @YES;
  told[@"entries"] = [some() arrayByAddingObject:waits];
  [pane show:told];
  choose(pane, @"5");
  NSMutableDictionary *half = [parts(waits, @"{\"a\":{\"b\":1}}") mutableCopy];
  [half removeObjectsForKeys:@[@"responseBody", @"responseBodySize", @"responseHeaders"]];
  [pane show:@{@"op": @"network", @"detail": half}];
  MVNetworkChooseTab(card, @"networkRequest");
  NSString *reads = card.shown, *waiting = card.head;
  NSUInteger first = sent.count;
  NSDictionary *ended = asked(@5, @"POST", @"https://a.test/slow");
  told[@"entries"] = [some() arrayByAddingObject:ended];
  [pane show:told];
  NSString *head = card.head, *still = card.shown;
  NSUInteger second = sent.count;
  [pane show:@{@"op": @"network", @"detail": parts(ended, @"{\"a\":{\"b\":1}}")}];
  [pane show:told];
  MVNetworkChooseTab(card, @"networkResponse");
  NSString *answer = card.shown;
  pane.onSend = before;
  MVCheck(@"tabs: a request opened as it waits is asked for once more when it ends, what is read of it staying", first == 1 && second == 2 && sent.count == 2 && ![waiting containsString:@"200"] && [head containsString:@"200"] && [reads containsString:@"b"] && [still isEqual:reads] && [answer containsString:@"5"], [NSString stringWithFormat:@"%lu, %lu, %lu asked | %@ | %@ | %@ | %@ | %@", (unsigned long)first, (unsigned long)second, (unsigned long)sent.count, waiting, head, reads, still, answer]);
  [pane show:listed()];
}

void MVCheckNetworkTabs(void) {
  MVNetworkPane *pane = fresh();
  choose(pane, @"1");
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  checkWhich(pane, card);
  checkFound(pane, card);
  checkSent(pane, card);
  checkTiming(pane, card);
  checkRow(pane, card);
  checkEnds(pane, card);
  MVNetworkChooseTab(card, @"networkResponse");
  [pane leaveHome];
}
