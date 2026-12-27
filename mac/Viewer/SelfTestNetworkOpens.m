// Which tab a request's card opens on in the Network window, checked in a window kept behind: the one a person was at,
// and where that has nothing of this request one that has. A GET with no body opened on a Request page that said so.
#import "NetworkCard.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Words.h"

static NSDictionary *asked(NSInteger number, NSString *method, NSString *url, NSDictionary *_Nullable more) {
  NSMutableDictionary *e = [@{@"id": @(number),
                              @"method": method,
                              @"url": url,
                              @"status": @200,
                              @"ms": @12,
                              @"at": @"2026-12-01T10:00:00.000Z"} mutableCopy];
  [e addEntriesFromDictionary:more ?: @{}];
  return e;
}

/// One that brought a body, one with none either way, one that sent a body to no server, one that sent and got one, a
/// socket, two that wait for their answers, one that asks something in its address, and one that waits and sent a body.
static NSArray<NSDictionary *> *some(void) {
  return @[
    asked(1, @"GET", @"https://a.test/feed", @{@"bytes": @8}),
    asked(2, @"GET", @"https://a.test/seen", @{@"status": @204}),
    asked(3, @"POST", @"https://a.test/pay", @{@"status": @0,
                                               @"error": @"offline",
                                               @"code": @-1009}),
    asked(4, @"PUT", @"https://a.test/cart", @{@"bytes": @8}),
    asked(5, @"GET", @"wss://a.test/live", @{@"status": @101,
                                             @"kind": @"websocket",
                                             @"messages": @{@"in": @2, @"out": @1}}),
    asked(6, @"GET", @"https://a.test/slow", @{@"status": @0,
                                               @"inFlight": @YES}),
    asked(7, @"GET", @"https://a.test/slower", @{@"status": @0,
                                                 @"inFlight": @YES}),
    asked(8, @"GET", @"https://a.test/find?q=hat", @{@"status": @204}),
    asked(9, @"POST", @"https://a.test/order", @{@"status": @0,
                                                 @"inFlight": @YES}),
  ];
}

static NSDictionary *listed(NSArray<NSDictionary *> *entries, BOOL bodies) {
  return @{@"op": @"network",
           @"capturing": @"probe",
           @"since": @1793000000000,
           @"bodies": @(bodies),
           @"entries": entries};
}

/// A request's parts as the parent gives them, these bodies in them.
static NSDictionary *parts(NSDictionary *request, NSString *_Nullable sent, NSString *_Nullable got) {
  NSMutableDictionary *parts = [@{@"id": request[@"id"],
                                  @"lines": @[],
                                  @"request": request,
                                  @"kept": @YES,
                                  @"requestHeaders": @[@{@"name": @"Accept", @"value": @"*/*"}]} mutableCopy];
  if (![request[@"inFlight"] boolValue]) parts[@"responseHeaders"] = @[@{@"name": @"Age", @"value": @"0"}];
  if (sent) [parts addEntriesFromDictionary:@{@"requestBody": sent,
                                              @"requestBodySize": @(sent.length)}];
  if (got) [parts addEntriesFromDictionary:@{@"responseBody": got,
                                             @"responseBodySize": @(got.length)}];
  return parts;
}

static void choose(MVNetworkPane *pane, NSInteger number) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKey:@(number).stringValue];
  list.onSelect(list.selected);
}

static MVNetworkDetailView *cardOf(MVNetworkPane *pane) {
  return [pane valueForKey:@"_detailView"];
}

/// The tab a request opens on, as its parts are waited for and as they came: `Request`, or `Headers Request`.
static NSString *opens(MVNetworkPane *pane, NSInteger number, NSString *_Nullable sent, NSString *_Nullable got) {
  choose(pane, number);
  NSString *first = [cardOf(pane).tab substringFromIndex:7];
  [pane show:@{@"op": @"network", @"detail": parts(some()[(NSUInteger)number - 1], sent, got)}];
  NSString *then = [cardOf(pane).tab substringFromIndex:7];
  return [first isEqual:then] ? then : [NSString stringWithFormat:@"%@ %@", first, then];
}

/// With no tab chosen, and with one: it stays the person's own through requests that have nothing on it.
static void checkOpens(MVNetworkPane *pane) {
  NSString *body = @"{\"a\":1}";
  NSArray *first = @[opens(pane, 1, nil, body), opens(pane, 2, nil, nil), opens(pane, 3, body, nil), opens(pane, 8, nil, nil), opens(pane, 4, body, body)];
  MVCheck(@"opens: a request opens on what came back, one with no answer to read on what it sent, and with neither on its headers", [first isEqual:@[@"Response", @"Headers", @"Request", @"Request", @"Response"]], [first componentsJoinedByString:@", "]);
  MVNetworkChooseTab(cardOf(pane), @"networkRequest");
  NSArray *sent = @[opens(pane, 1, nil, body), opens(pane, 2, nil, nil), opens(pane, 4, body, body)];
  MVNetworkChooseTab(cardOf(pane), @"networkTiming");
  NSString *time = opens(pane, 2, nil, nil);
  MVNetworkChooseTab(cardOf(pane), @"networkChanges");
  NSArray *none = @[opens(pane, 1, nil, body), opens(pane, 5, nil, nil)];
  MVNetworkChooseTab(cardOf(pane), @"networkResponse");
  MVCheck(@"opens: the tab a person was at comes back with the next request that has something there, and one with nothing earlier to compare opens on what came back", [sent isEqual:@[@"Response", @"Headers", @"Request"]] && [time isEqual:@"Timing"] && [none isEqual:@[@"Response", @"Messages"]], [NSString stringWithFormat:@"%@; %@; %@", [sent componentsJoinedByString:@", "], time, [none componentsJoinedByString:@", "]]);
  // its parts come late, or what was guessed of them was not so
  choose(pane, 2);
  MVNetworkChooseTab(cardOf(pane), @"networkResponse");
  [pane show:@{@"op": @"network", @"detail": parts(some()[1], nil, nil)}];
  NSString *own = cardOf(pane).tab, *guessed = opens(pane, 1, nil, nil), *less = opens(pane, 4, nil, nil);
  MVCheck(@"opens: a tab chosen before a request's parts came stays, empty or not, and one opened by itself goes to what there is", [own isEqual:@"networkResponse"] && [guessed isEqual:@"Response Headers"] && [less isEqual:@"Response Headers"], [@[own, guessed, less] componentsJoinedByString:@", "]);
}

/// What its parts say nothing of its head has from the list: when it was sent went from it as they came.
static void checkWhen(MVNetworkPane *pane) {
  NSMutableDictionary *bare = [some()[3] mutableCopy];
  [bare removeObjectForKey:@"at"];
  choose(pane, 4);
  NSString *when = [MVNetworkClock(some()[3][@"at"], YES) substringToIndex:8], *first = cardOf(pane).head;
  [pane show:@{@"op": @"network", @"detail": parts(bare, nil, @"{}")}];
  MVCheck(@"opens: when a request was sent stays in its head as its parts come, which may not say it", [first containsString:when] && [cardOf(pane).head containsString:when], [NSString stringWithFormat:@"%@; %@", first, cardOf(pane).head]);
}

/// One that waits for its answer says so till it comes, and then opens on what came.
static void checkWaits(MVNetworkPane *pane) {
  MVNetworkDetailView *card = cardOf(pane);
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  for (NSNumber *number in @[@6, @7, @9]) {
    NSUInteger at = number.unsignedIntegerValue - 1;
    NSString *sent = number.integerValue == 9 ? @"{\"b\":1}" : nil, *waits = opens(pane, number.integerValue, sent, nil), *says = card.shown;
    NSMutableArray *ended = [some() mutableCopy];
    BOOL none = number.integerValue == 7;
    ended[at] = asked(number.integerValue, some()[at][@"method"], some()[at][@"url"], none ? @{@"status": @204} : nil);
    [pane show:listed(ended, YES)];
    [pane show:@{@"op": @"network", @"detail": parts(ended[at], sent, none ? nil : @"{\"a\":1}")}];
    [went addObject:[NSString stringWithFormat:@"%@ %d %@", waits, [says isEqual:MVWord(@"No response yet")], [card.tab substringFromIndex:7]]];
  }
  [pane show:listed(some(), YES)];
  MVCheck(@"opens: one that waits for its answer says that none came yet or shows what it sent, and opens on what came as it ends", [went isEqual:@[@"Response 1 Response", @"Response 1 Headers", @"Request 0 Response"]], [went componentsJoinedByString:@", "]);
  // with nothing kept of any, the tab a person was at says why
  MVNetworkChooseTab(card, @"networkRequest");
  [pane show:listed(some(), NO)];
  choose(pane, 2);
  NSString *bare = card.tab, *why = card.shown;
  MVNetworkChooseTab(card, @"networkResponse");
  [pane show:listed(some(), YES)];
  MVCheck(@"opens: where nothing is kept of any request its card stays at the tab a person was at, and says why", [bare isEqual:@"networkRequest"] && why.length > 20, [NSString stringWithFormat:@"%@: %@", bare, why]);
}

/// A window of its own shows the page the card did; another request's opens on the tab a person was at.
static void checkOwn(MVNetworkPane *pane) {
  NSString * (^own)(NSString *) = ^NSString *(NSString *key) {
    [pane act:@"networkRequestWindow" on:key];
    for (NSView *view in pane.requestWindows[key].contentView.subviews)
      if ([view isKindOfClass:MVNetworkDetailView.class]) return [((MVNetworkDetailView *)view).tab substringFromIndex:7];
    return @"none";
  };
  opens(pane, 2, nil, nil);
  NSString *same = own(@"2"), *other = own(@"4");
  [pane closeRequests];
  MVCheck(@"opens: in a window of its own a request stands at the page its card shows, and another at the tab a person was at", [same isEqual:@"Headers"] && [other isEqual:@"Response"], [NSString stringWithFormat:@"%@, %@", same, other]);
}

void MVCheckNetworkOpens(void) {
  MVNetworkPane *pane = [[MVNetworkPane alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth - 32, 640)];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:listed(some(), YES)];
  checkOpens(pane);
  checkWhen(pane);
  checkWaits(pane);
  checkOwn(pane);
  [pane leaveHome];
}
