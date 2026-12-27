// The Network pane's views beside a request's text, and a HAR file in its list, each checked in a window kept behind.
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Viewer.h"
#import "WindowParts.h"
#import "Words.h"

/// Whether two parts of a whole are the same, to what a pixel shows.
static BOOL near(NSNumber *a, double b) {
  return fabs(a.doubleValue - b) < 0.001;
}

static NSString *plain(NSString *text) {
  return [text stringByReplacingOccurrencesOfString:@"\u00A0" withString:@" "];
}

/// The phases a row each, where each began on one scale; a handshake within its connection, at its end.
static void checkWaterfall(MVNetworkDetailView *card) {
  MVWaterfall *fall = ((MVTimingPage *)MVNetworkPageOf(card, @"networkTiming")).fall;
  NSArray<NSArray<NSNumber *> *> *spans = fall.spans;
  // DNS 1, Connect 2, no TLS, Wait 5, Receive 1250: each from where the one before ended
  MVCheck(@"waterfall: each phase stands a row of its own, from where the one before ended, on one scale", spans.count == 4 && near(spans[1][0], 1 / 1258.0) && near(spans[2][0], 3 / 1258.0) && near(spans[3][0], 8 / 1258.0) && near(spans[3][1], 1250 / 1258.0) && MVStands(fall, card) && NSHeight(fall.frame) >= 4 * 12 - 0.5, spans.description);
  MVWaterfall *alone = [MVWaterfall new];
  [alone showTimings:@{@"dns": @10,
                       @"connect": @40,
                       @"tls": @30,
                       @"wait": @20,
                       @"receive": @30}];
  spans = alone.spans;
  MVCheck(@"waterfall: a handshake measured within its connection stands at its end, and the wait follows the connection", spans.count == 5 && near(spans[1][0], 0.1) && near(spans[1][1], 0.4) && near(spans[2][0], 0.2) && near(spans[2][1], 0.3) && near(spans[3][0], 0.5) && near(spans[4][0], 0.7), spans.description);
  [alone showTimings:@{@"connect": @5,
                       @"tls": @30,
                       @"wait": @15}];
  spans = alone.spans;
  MVCheck(@"waterfall: one longer than its connection was measured apart, and follows it", spans.count == 3 && near(spans[1][0], 0.1) && near(spans[2][0], 0.7), spans.description);
  [alone showTimings:@{@"dns": @-1,
                       @"connect": @-1,
                       @"tls": @-1,
                       @"wait": @20,
                       @"receive": @5,
                       @"reused": @YES}];
  MVCheck(@"waterfall: a connection there already has the wait and what came, and no row for what it did not make, each a row of 20 points", alone.spans.count == 2 && [plain(alone.said) isEqual:@"Wait 20 ms  Receive 5 ms"] && alone.intrinsicContentSize.height == 40, alone.said);
  [alone showTimings:@{@"cache": @YES,
                       @"wait": @1}];
  MVCheck(@"waterfall: one from the cache says so in its place", alone.shown && [alone.said isEqual:MVWord(@"From the cache")] && !alone.spans.count, alone.said);
  [alone showTimings:nil];
  MVCheck(@"waterfall: none measured shows nothing", !alone.shown && !alone.said.length, alone.said);
}

/// A body read into its tree: every key in its order, every value as it came, each with the path an agent takes to it.
static void checkJson(void) {
  id<MVJsonNode> root = MVJsonParse(@"{\"data\":{\"items\":[{\"price\":3},{\"price\":7.50}]}, \"a\\\"b\":\"x\\ny\",\"ok\":true}");
  id<MVJsonNode> data = root.children.firstObject, price = data.children[0].children[1].children[0], quoted = root.children[1];
  MVCheck(@"tree: a body's keys stand in the order they came, each value as it was written", [[root.children valueForKey:@"key"] isEqual:(@[@"data", @"a\"b", @"ok"])] && [price.text isEqual:@"7.50"] && [data.text isEqual:[NSString stringWithFormat:@"{ %@ }", MVFormat(@"%@ key", @[@"1"])]] && [data.children[0].text isEqual:[NSString stringWithFormat:@"[ %@ ]", MVFormat(@"%@ items", @[@"2"])]], [[root.children valueForKey:@"key"] description]);
  MVCheck(@"tree: a value copies as it was sent, a string as its own characters, and its path as an agent's path takes it", [price.path isEqual:@"data.items[1].price"] && [data.value isEqual:@"{\"items\":[{\"price\":3},{\"price\":7.50}]}"] && [quoted.value isEqual:@"x\ny"] && !quoted.path && [root.children[2].value isEqual:@"true"], [NSString stringWithFormat:@"%@ | %@ | %@", price.path, data.value, quoted.value]);
  NSMutableString *deep = [NSMutableString string];
  for (int i = 0; i < 200; i++) [deep appendString:@"["];
  [deep appendString:@"1"];
  for (int i = 0; i < 200; i++) [deep appendString:@"]"];
  BOOL none = YES;
  for (NSString *bad in @[@"{\"a\":", @"[1,2,]", @"{\"a\" 1}", @"[tru]", @"{} x", @"\"alone\"", @"[\"cut", @"", deep]) none = none && !MVJsonParse(bad);
  // what any body may hold: JSON's own marks in any order end in a tree or in none, and are never read past their end
  const char *marks = "{}[]\":,\\ 0-1.etruflsn\"";
  srand48(7);
  for (int round = 0; round < 500; round++) {
    char made[40];
    int n = 1 + (int)(drand48() * 38);
    for (int i = 0; i < n; i++) made[i] = marks[(int)(drand48() * strlen(marks))];
    MVJsonParse([[NSString alloc] initWithBytes:made length:(NSUInteger)n encoding:NSASCIIStringEncoding]);
  }
  MVCheck(@"tree: what is not one whole JSON value, or nests past a person's reading, gives no tree, and stray marks break nothing", none && MVJsonParse(@" [ ] ") && MVJsonParse(@"{\"a\":[[[[[[1]]]]]]}"), nil);
}

/// From an act to the window drawn and its layers committed.
static double timedMs(NSWindow *window, void (^act)(void)) {
  double start = MVNowMs();
  act();
  [window layoutIfNeeded];
  [window displayIfNeeded];
  [CATransaction flush];
  return MVNowMs() - start;
}

/// The field the system draws a window's title in: of the title bar, in no part of the window's own.
static NSTextField *_Nullable titleField(NSView *view, NSWindow *home) {
  if (view == home.contentView) return nil;
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:home.title]) return (NSTextField *)view;
  for (NSView *child in view.subviews) {
    NSTextField *found = titleField(child, home);
    if (found) return found;
  }
  return nil;
}

/// What of the window's title is cut, as `MVCutWords` says it: the system gives a title a quarter of the window where its
/// toolbar takes the rest, and shortens one that is longer.
static NSArray<NSString *> *titleCut(MVNetworkPane *fresh) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSView *top = MVNetworkTop(fresh), *field = titleField(top, fresh.home);
  if (field) MVCutWords(field, top, cut);
  return cut;
}

/// The window's own words cut in a pane made anew, in its window at the least size it takes, in English and in Turkish,
/// as `set` leaves it: its toolbar with it.
NSArray<NSString *> *MVNetworkCutIn(void (^set)(MVNetworkPane *fresh)) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVNetworkPane *fresh = [MVNetworkPane new];
    fresh.onSend = ^(__unused NSDictionary *message) {
    };
    [fresh openWindow:YES];
    [fresh.home setContentSize:fresh.home.contentMinSize];
    set(fresh);
    [fresh.home layoutIfNeeded];
    NSMutableArray<NSString *> *here = [NSMutableArray array];
    NSView *top = MVNetworkTop(fresh);
    MVCutWords(top, top, here);
    // a title the system shortens is no fault of the layout's while the whole of it is under the pointer: that text alone
    NSButton *shuts = [fresh valueForKey:@"_shut"];
    if (MVStands(shuts, top) && [shuts.toolTip hasSuffix:[@"\n" stringByAppendingString:fresh.home.title]]) [here removeObjectsInArray:titleCut(fresh)];
    for (NSString *one in here) [found addObject:[NSString stringWithFormat:@"%@: %@", turkish.boolValue ? @"tr" : @"en", one]];
    [fresh leaveHome];
  }
  MVTestTurkish(NO);
  return found;
}

void MVCheckNetworkHar(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[]}];
  NSMenuItem *opens = [[NSMenuItem alloc] initWithTitle:MVWord(@"Open…") action:@selector(openDocument:) keyEquivalent:@"o"];
  MVCheck(@"har: File › Open… takes a HAR file on a device with no way to capture, while the window is key", [pane validateMenuItem:opens] && [pane respondsToSelector:@selector(openDocument:)], nil);
  // a capture runs, with a rule an agent set: the file holds the list over it
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"rules": @[@{@"rule": @"\"a.test/x\" status=503",
                             @"id": @"aa1111",
                             @"hits": @0,
                             @"by": @"an agent"}],
               @"entries": @[@{@"id": @0,
                               @"method": @"GET",
                               @"url": @"https://live.test/a",
                               @"status": @200,
                               @"ms": @3}]}];
  [sent removeAllObjects];
  [pane openHar:@"/Users/someone/ci run.har"];
  NSDictionary *open = @{@"op": @"control", @"name": @"networkHar", @"file": @"/Users/someone/ci run.har"};
  MVCheck(@"har: a file picked is the parent's to read, by its path", [sent.lastObject isEqual:open], [sent.lastObject description]);
  [pane show:@{@"op": @"answer",
               @"ok": @YES,
               @"text": @"The HAR file is open"}];
  [pane show:@{@"op": @"network",
               @"har": @"ci run.har",
               @"total": @2,
               @"entries": @[@{@"id": @0,
                               @"method": @"POST",
                               @"url": @"https://api.test/login",
                               @"status": @200,
                               @"ms": @120},
                             @{@"id": @1,
                               @"method": @"GET",
                               @"url": @"https://cdn.test/dot.png",
                               @"status": @200,
                               @"ms": @9}]}];
  NSButton *go = [pane valueForKey:@"_go"], *shut = [pane valueForKey:@"_shut"];
  MVLook(window, @"har");
  NSString *named = [@"ci run.har, " stringByAppendingString:MVFormat(@"%@ requests", @[@"2"])];
  BOOL quiet = ![[pane valueForKey:@"_ruled"] isEnabled] && ![[pane valueForKey:@"_throttle"] isEnabled] && ![[pane valueForKey:@"_clear"] isEnabled] && [[pane valueForKey:@"_again"] isHidden] && !MVNetworkOffers(pane, @"networkSave");
  NSString *seen = [NSString stringWithFormat:@"%lu | %@ | %@ | %d %d | %@", (unsigned long)pane.rows.count, pane.stateSaid, shut.title, MVStands(shut, MVNetworkTop(pane)), quiet, pane.note];
  MVCheck(@"har: its requests stand in the list, it is named by the file with Close HAR, and nothing of a capture offered", pane.rows.count == 2 && [pane.stateSaid isEqual:named] && MVStands(shut, MVNetworkTop(pane)) && go.hidden && quiet && !pane.note.length, seen);
  MVCheck(@"har: what the pane knows of the capture under it stands, so that a window that closes still asks before it ends another's rule", [[pane valueForKey:@"_capturing"] isEqual:@"probe"] && [[pane valueForKey:@"_othersRules"] boolValue], nil);
  [sent removeAllObjects];
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /login");
  MVPump(0.1);
  NSDictionary *asked = @{@"op": @"control",
                          @"name": @"networkDetail",
                          @"id": @0};
  MVCheck(@"har: a request chosen asks the parent for it whole, as a capture's does", [sent.firstObject isEqual:asked], sent.description);
  [pane show:@{@"op": @"network",
               @"detail": @{@"id": @0,
                            @"lines": @[],
                            @"har": @YES,
                            @"kept": @YES,
                            @"request": @{@"method": @"POST", @"url": @"https://api.test/login", @"status": @200, @"ms": @120},
                            @"timings": @{@"dns": @5, @"connect": @40, @"tls": @30, @"wait": @60, @"receive": @15, @"cache": @NO, @"har": @YES, @"proto": @"HTTP/2"},
                            @"requestHeaders": @[@{@"name": @"Authorization", @"value": @"•••"}],
                            @"responseHeaders": @[],
                            @"responseBody": @"{\"ok\":true}",
                            @"responseBodySize": @11}}];
  [window pokeClick:@"networkResponse"];
  MVPump(0.1);
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSString *body = card.shown;
  MVNetworkChooseTab(card, @"networkTiming");
  MVWaterfall *fall = ((MVTimingPage *)MVNetworkPageOf(card, @"networkTiming")).fall;
  NSButton *actions = MVFindControl(card, @"networkActions");
  NSString *readOnly = MVWord(@"A HAR file is read-only. Repeating and pausing require an active capture.");
  MVCheck(@"har: its request's card is a capture's, its phases as the file has them, and nothing acts on it, with why", [body isEqual:@"ok: true"] && fall.spans.count == 5 && [fall.toolTip isEqual:[NSString stringWithFormat:@"HTTP/2\n%@", MVWord(@"As the HAR file has them")]] && !MVNetworkOffers(pane, @"networkRepeat") && MVNetworkOffers(pane, @"networkCurl") && [actions.toolTip isEqual:readOnly], fall.toolTip);
  // a name as long as the one Save HAR gives is the window's title, and takes no room from Close HAR: whole in a window
  // as it opens, and in one at its least size, where the system cuts it, under the pointer on Close HAR
  NSString *saved = @"appdyno network 2026-11-22-04-55-12.har";
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *wide in @[@0, @1200, @1280])
    [cut addObjectsFromArray:MVNetworkCutIn(^(MVNetworkPane *fresh) {
           if (wide.doubleValue) [fresh.home setContentSize:NSMakeSize(wide.doubleValue, 760)];
           [fresh show:@{@"op": @"network",
                         @"har": saved,
                         @"entries": @[@{@"id": @0,
                                         @"method": @"GET",
                                         @"url": @"https://a.test/x",
                                         @"status": @200,
                                         @"ms": @3}]}];
           [fresh.home layoutIfNeeded];
           NSButton *shuts = [fresh valueForKey:@"_shut"];
           BOOL told = [fresh.home.title isEqual:saved] && titleField(MVNetworkTop(fresh), fresh.home) && [fresh.stateSaid hasPrefix:saved] && [shuts.toolTip hasSuffix:saved];
           if (!told || !MVStands(shuts, MVNetworkTop(fresh))) [cut addObject:[NSString stringWithFormat:@"%@ | %@", fresh.stateSaid, shuts.toolTip]];
           if (wide.doubleValue) [cut addObjectsFromArray:titleCut(fresh)];
         })];
  MVCheck(@"har: Close HAR stands whole in the toolbar of the window at its least size, the file's name its title, whole as the window opens and under the pointer where the system cuts it, in English and Turkish", !cut.count, [cut componentsJoinedByString:@" | "]);
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (int i = 0; i < 3000; i++) [many addObject:@{@"id": @(i),
                                                   @"method": i % 4 ? @"GET" : @"POST",
                                                   @"url": [NSString stringWithFormat:@"https://host%d.test/v1/items/%d", i % 30, i],
                                                   @"status": @(i % 50 ? 200 : 500),
                                                   @"ms": @(i % 300)}];
  double listed = timedMs(window.nsWindow, ^{
    [pane show:@{@"op": @"network", @"har": @"large.har", @"entries": many}];
  });
  // its rows are made off the main thread, and come a moment after
  for (int i = 0; i < 300 && pane.rows.count < many.count; i++) MVPump(0.01);
  MVCheck(@"har: a list of thousands is made off the main thread and stands whole once made", pane.rows.count == many.count, @(pane.rows.count).stringValue);
  // a list told while the rows of one before it are made stands, and those rows, come after it, are dropped
  [pane show:@{@"op": @"network", @"har": @"large.har", @"entries": many}];
  [pane show:@{@"op": @"network", @"har": @"small.har", @"entries": [many subarrayWithRange:NSMakeRange(0, 2)]}];
  MVPump(0.5);
  NSUInteger after = pane.rows.count;
  [pane show:@{@"op": @"network", @"har": @"large.har", @"entries": many}];
  for (int i = 0; i < 300 && pane.rows.count < many.count; i++) MVPump(0.01);
  MVCheck(@"har: rows made off the main thread for a list told over do not take the place of the list told after it", after == 2, @(after).stringValue);
  double narrowed = timedMs(window.nsWindow, ^{
    pane.filter.words = @"items/29";
  });
  pane.filter.words = @"";
  // a file opened is listed as a window comes up, once; what a person types narrows it within a hitch at each key
  MVJudgeTime(@"speed: a HAR of 3,000 requests lists as a window comes up, and narrows by words within a hitch", listed < 1000 && narrowed < 100, [NSString stringWithFormat:@"listed in %.1f ms, narrowed in %.1f ms", listed, narrowed]);
  [sent removeAllObjects];
  [window pokeClick:@"networkHarClose"];
  MVPump(0.1);
  NSDictionary *close = @{@"op": @"control", @"name": @"networkHar"};
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[@{@"id": @0,
                               @"method": @"GET",
                               @"url": @"https://live.test/a",
                               @"status": @200,
                               @"ms": @3}]}];
  MVCheck(@"har: Close HAR asks the parent for the capture again, which takes the list back, nothing of the file kept", [sent.firstObject isEqual:close] && [go.title isEqual:MVWord(@"Stop")] && pane.rows.count == 1 && ![pane.detail containsString:@"api.test"], [NSString stringWithFormat:@"%@ | %@ | %lu | %@", sent.firstObject, go.title, (unsigned long)pane.rows.count, pane.detail]);
}

void MVCheckNetworkViews(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  [pane show:@{@"op": @"network", @"detail": parts}];
  MVNetworkChooseTab(card, @"networkTiming");
  MVPump(0.05);
  MVLook(window, @"request-waterfall");
  checkWaterfall(card);
  MVNetworkChooseTab(card, @"networkResponse");
  checkJson();
  MVCheckNetworkBody(window, pane, parts);
}
