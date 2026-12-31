// The Network pane in a window kept behind: what it says where nothing is captured, what a capture's row holds, the
// list and what narrows it, what is done to the capture and to one request, and what is left when a capture ends.
#import "NetworkKept.h"
#import "NetworkScope.h"
#import "NetworkWidths.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkRules.h"
#import "WindowParts.h"
#import "Words.h"

NSDictionary *MVNetworkRequest(NSInteger number, NSString *method, NSString *url, NSInteger status, NSInteger ms) {
  return @{@"id": @(number),
           @"method": method,
           @"url": url,
           @"status": @(status),
           @"ms": @(ms)};
}

/// What the parent says of a capture by the probe that keeps bodies, with those requests and what else it says.
static NSDictionary *probing(NSArray<NSDictionary *> *entries, NSDictionary *more) {
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": @"probe",
                              @"since": @1793000000000,
                              @"bodies": @YES,
                              @"entries": entries} mutableCopy];
  [m addEntriesFromDictionary:more];
  return m;
}

/// A picture of the window as it stands, into the folder APPDYNO_NETPANE_LOOK names: a state to be judged by eye, which
/// no check here can do. With no folder named it does nothing.
void MVLook(MVWindow *window, NSString *name) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_NETPANE_LOOK"];
  if (!folder.length) return;
  // the Network window where it shows, which the pane stands in
  NSWindow *shown = window.inspector.networkWindow.isVisible ? window.inspector.networkWindow : window.nsWindow;
  // a sheet over it is what is looked at, as the window's own picture has none of it
  shown = shown.attachedSheet ?: shown;
  [shown layoutIfNeeded];
  MVPump(0.4);
  MVWriteWindow(shown, [folder stringByAppendingPathComponent:[name stringByAppendingString:@".png"]]);
}

NSString *MVNetworkTitles(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"title"] componentsJoinedByString:@"|"];
}

/// Nothing captured yet: what the device lacks, or the card that starts a capture, with Start in it.
static void checkStart(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSString *needs = @"An iPhone's requests show here by a trace, for an app signed for development, or through appdyno's own proxy once iPhone over Wi-Fi below pairs it. This window changes no setting on a phone.";
  NSButton *go = [pane valueForKey:@"_go"], *begin = [pane valueForKey:@"_begin"], *bodies = [pane valueForKey:@"_bodies"];
  NSPopUpButton *way = [pane valueForKey:@"_way"];
  NSView *card = [pane valueForKey:@"_card"];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[],
               @"needs": needs}];
  MVCheck(@"network: where nothing lists requests a card says what a person needs, and offers nothing to press", [pane.said containsString:MVWord(needs)] && MVStands(card, pane) && begin.isHiddenOrHasHiddenAncestor && !go.enabled, pane.said);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe", @"proxy"],
               @"proxy": @"127.0.0.1:9090"}];
  MVCheck(@"network: the ways the device has, a proxy by where it is, to choose from where it has more than one", [way.itemTitles isEqual:@[MVWord(@"In-App Capture"), [MVWord(@"Proxy") stringByAppendingString:@" 127.0.0.1:9090"]]] && MVStands(way, card), [way.itemTitles componentsJoinedByString:@"|"]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"empty: the card says what in-app capture does, that the app restarts, and holds Start", [pane.said containsString:MVWord(@"See this app's requests")] && [pane.said containsString:@"restarts the app"] && MVStands(begin, card) && [begin.title isEqual:MVWord(@"Start")] && [go.title isEqual:begin.title] && go.enabled && way.isHiddenOrHasHiddenAncestor, pane.said);
  MVLook(window, @"empty");
  MVCheck(@"empty: headers and bodies are kept unless a person says not", MVStands(bodies, card) && bodies.state == NSControlStateValueOn, nil);
  [sent removeAllObjects];
  [window pokeClick:@"networkBegin"];
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  NSDictionary *start = @{@"op": @"control",
                          @"name": @"networkStart",
                          @"via": @"probe",
                          @"bodies": @YES};
  MVCheck(@"empty: Start asks for a capture by the way chosen, with bodies, once until it is answered, in the card or in the toolbar", sent.count == 1 && [sent[0] isEqual:start], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"Open an app of yours to capture its requests"}];
  MVCheck(@"error: why the capture did not start stands over its button, and stays", [pane.cardWords isEqual:MVWord(@"Open an app of yours to capture its requests")] && MVStands(card, pane) && !pane.answer.said.length, pane.said);
  bodies.state = NSControlStateValueOff;
  [sent removeAllObjects];
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  MVCheck(@"empty: with bodies off it asks for none", [sent.firstObject isEqual:@{@"op": @"control", @"name": @"networkStart", @"via": @"probe"}], sent.description);
  bodies.state = NSControlStateValueOn;
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Capture started"}];
  // a Flutter app's Dart VM keeps bodies as the probe does, where a person keeps them
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"dart"]}];
  [sent removeAllObjects];
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  MVCheck(@"empty: by the Dart VM, headers and bodies are kept as by the probe, and asked for", MVStands(bodies, card) && [sent.firstObject isEqual:@{@"op": @"control",
                                                                                                                                                      @"name": @"networkStart",
                                                                                                                                                      @"via": @"dart",
                                                                                                                                                      @"bodies": @YES}],
          sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Capture started"}];
}

/// A capture that runs: its button, the card while nothing has come, and the speed.
static void checkCapture(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVBarAct *go = [pane valueForKey:@"_go"];
  NSView *card = [pane valueForKey:@"_card"], *top = MVNetworkTop(pane);
  MVBarPopUp *speed = [pane valueForKey:@"_throttle"];
  [pane show:probing(@[], @{@"throttle": @"full",
                            @"rules": @[],
                            @"unseen": @{@"webview": @2, @"background": @1}})];
  MVCheck(@"listening: with no request yet the card says it listens, and what the app made that it cannot see", [pane.said containsString:MVWord(@"Waiting for the first request")] && [pane.said hasSuffix:@"Not seen here: web views: 2, background sessions: 1"] && MVStands(card, pane), pane.said);
  MVLook(window, @"listening");
  MVCheck(@"capture: the toolbar holds Stop and the time gone, and says since when and how many requests to a screen reader", MVStands(go, top) && [go.title isEqual:MVWord(@"Stop")] && [go.count containsString:@":"] && [go.accessibilityLabel hasPrefix:@"Stop, Capturing in the app since "] && [go.accessibilityLabel hasSuffix:@", 0 requests"] && [go.accessibilityLabel hasSuffix:pane.stateSaid], [NSString stringWithFormat:@"%@ | %@ | %@", go.count, go.accessibilityLabel, pane.stateSaid]);
  // its time gone ticks only where a person sees it: its window ordered out stops it saying nothing, and ordered in again
  // it is said at once, at the clock's second as the test reads it
  NSTimer *ticking = [pane valueForKey:@"_tick"];
  [pane.home orderOut:nil];
  MVPumpUntil(2, ^BOOL {
    return !ticking.isValid;
  });
  BOOL stopped = ticking && !ticking.isValid && ![pane valueForKey:@"_tick"];
  MVHoldStill(YES);
  long gone = (long)[MVNow() timeIntervalSinceDate:[NSDate dateWithTimeIntervalSince1970:1793000000]];
  NSString *now = gone < 3600 ? [NSString stringWithFormat:@"%02ld:%02ld", gone / 60, gone % 60] : [NSString stringWithFormat:@"%ld:%02ld:%02ld", gone / 3600, gone / 60 % 60, gone % 60];
  [pane openWindow:YES];
  MVCheck(@"capture: its time gone ticks only while its window is seen, and reads right at once as it is shown again", stopped && [pane valueForKey:@"_tick"] && [go.count isEqual:now], [NSString stringWithFormat:@"%@; %@ for %@", stopped ? @"stopped ordered out" : @"ticked ordered out", go.count, now]);
  MVHoldStill(NO);
  MVCheck(@"capture: the speed stands in the toolbar, named, quiet while the network is as it is", MVStands(speed, top) && speed.enabled && [speed.titleOfSelectedItem isEqual:MVWord(@"Full Speed")] && !speed.hue && [speed.symbol isEqual:@"gauge.high"] && [speed.accessibilityLabel isEqual:MVWord(@"Network speed")], speed.titleOfSelectedItem);
  [pane show:probing(@[], @{@"throttle": @"edge"})];
  MVCheck(@"capture: a speed set stands chosen, its mark another and in amber while the network is slowed", [speed.titleOfSelectedItem isEqual:@"EDGE"] && speed.hue && [speed.symbol isEqual:@"gauge.low"], speed.titleOfSelectedItem);
  [pane show:probing(@[], @{@"throttle": @"delayMs=300 loss=5"})];
  MVCheck(@"capture: a speed an agent set in its own words stands as a person reads it", [speed.titleOfSelectedItem isEqual:@"300 ms, 5% lost"] && [speed.selectedItem.toolTip isEqual:@"delayMs=300 loss=5"], speed.titleOfSelectedItem);
  [sent removeAllObjects];
  [speed selectItemAtIndex:1];
  [speed sendAction:speed.action to:speed.target];
  NSDictionary *slowed = @{@"op": @"control", @"name": @"networkThrottle", @"value": @"slow"};
  MVCheck(@"capture: a speed chosen is asked for by the op's word", [sent.lastObject isEqual:slowed], [sent.lastObject description]);
  // the speeds that lose requests, as an agent names them, each saying what it does under the pointer
  [pane show:probing(@[], @{@"throttle": @"lossy"})];
  NSMenuItem *flaky = [speed itemWithTitle:MVWord(@"Flaky")];
  MVCheck(@"capture: Lossy and Flaky are speeds, one set by an agent chosen with the mark of a slowed network, each with what it loses", [speed.titleOfSelectedItem isEqual:MVWord(@"Lossy")] && speed.hue && [speed.selectedItem.toolTip isEqual:MVWord(@"A wait of 50 to 500 ms before each request, and one in ten lost")] && [flaky.toolTip isEqual:MVWord(@"Full speed, and one request in five lost")], speed.titleOfSelectedItem);
  [speed selectItem:flaky];
  [speed sendAction:speed.action to:speed.target];
  MVCheck(@"capture: Flaky is asked for by the op's word", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkThrottle", @"value": @"flaky"})], [sent.lastObject description]);
  // what the op refuses is said as it said it, and the speed stands as the capture holds it
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"Start an in-app capture first"}];
  [pane show:probing(@[], @{@"throttle": @"lossy"})];
  MVCheck(@"capture: a speed refused is said at the pane's foot, and the one the capture holds stays chosen", [pane.answer.said isEqual:MVWord(@"Start an in-app capture first")] && [speed.titleOfSelectedItem isEqual:MVWord(@"Lossy")], pane.answer.said);
  [pane show:probing(@[], @{@"throttle": @"full",
                            @"elsewhere": @YES})];
  MVCheck(@"capture: what an agent changed is said once at the pane's foot", [pane.answer.said isEqual:MVWord(@"The rules or the speed were changed elsewhere")], pane.answer.said);
  [sent removeAllObjects];
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  MVCheck(@"capture: Stop asks to end it", [sent.firstObject isEqual:@{@"op": @"control", @"name": @"networkStop"}], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"Not stopped"}];
}

/// The requests: under their hosts, counted, narrowed by words in either language and by the scope bar's Failed.
static void checkList(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVFilterField *filter = pane.filter;
  NSView *top = MVNetworkTop(pane);
  NSArray<NSDictionary *> *two = @[@{@"id": @7,
                                     @"method": @"GET",
                                     @"url": @"https://a.test/x?token=•••",
                                     @"status": @200,
                                     @"ms": @3,
                                     @"bytes": @1200,
                                     @"how": @"mocked"},
                                   MVNetworkRequest(8, @"POST", @"https://b.test/pay", 500, 9)];
  [pane show:probing(two, @{})];
  MVScopeChip *failed = (MVScopeChip *)MVFindControl(pane, @"networkFailed");
  MVCheck(@"requests: each stands in the order it began, by its method and path, the card gone and the filter in the toolbar", [[list.rows valueForKey:@"title"] isEqual:(@[@"GET /x", @"POST /pay"])] && [[pane valueForKey:@"_card"] isHidden] && MVStands(list, pane) && MVStands(filter, top) && NSMaxY([filter convertRect:filter.bounds toView:top]) > NSMaxY([pane convertRect:pane.bounds toView:top]), [[list.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  MVCheck(@"requests: one a rule answered says so, and one the server refused is marked", [pane.rows[0].detail containsString:MVWord(@"Answered by a rule")] && pane.rows[1].tint != nil && !pane.note.length, pane.rows[0].detail);
  [pane show:probing([two arrayByAddingObject:@{@"id": @9,
                                                @"method": @"GET",
                                                @"url": @"https://a.test/feed",
                                                @"ms": @41000,
                                                @"inFlight": @YES}],
                     @{@"total": @1234})];
  MVLook(window, @"list");
  MVCheck(@"requests: one still under way stands last, as it began last, and says for how long", [MVNetworkTitles(pane) isEqual:@"GET /x|POST /pay|GET /feed"] && [pane.rows[2].detail isEqual:MVFormat(@"In flight for %@", @[@"41.0 s"])] && pane.rows[2].spins && [pane.rows[2].symbol isEqual:@"hourglass"], [[pane.rows valueForKey:@"detail"] componentsJoinedByString:@"|"]);
  MVCheck(@"requests: a list that is the latest of more says how many it shows of how many, and Stop how many there are", [pane.note isEqual:@"Showing the latest 3 of 1,235 requests"] && [pane.stateSaid hasSuffix:@", 1,235 requests"], [NSString stringWithFormat:@"%@ | %@", pane.note, pane.stateSaid]);
  MVTestTurkish(YES);
  [pane show:probing(two, @{@"total": @1234})];
  MVCheck(@"requests: and in Turkish, its thousands set apart as Turkish sets them", [pane.note isEqual:@"1.234 isteğin son 2 tanesi gösteriliyor"] && [pane.stateSaid hasSuffix:@", 1.234 istek"], [NSString stringWithFormat:@"%@ | %@", pane.note, pane.stateSaid]);
  // the op's words for how a request stands find it in either language, however they are typed
  NSString * (^found)(NSString *) = ^(NSString *typed) {
    filter.words = typed;
    return MVNetworkTitles(pane);
  };
  NSString *turkish = [@[found(@"başarısız"), found(@"BAŞARISIZ"), found(@"basarisiz"), found(@"failed"), found(@"FAILED"), found(@"5xx")] componentsJoinedByString:@" "];
  NSString *mocked = [@[found(@"yanıt kuralı"), found(@"YANIT KURALI"), found(@"kural yanıtladı"), found(@"mocked"), found(@"2xx get")] componentsJoinedByString:@" "];
  MVTestTurkish(NO);
  [pane show:probing(two, @{})];
  NSString *english = [@[found(@"failed"), found(@"Failed"), found(@"başarısız"), found(@"mocked"), found(@"post 500")] componentsJoinedByString:@" "];
  MVCheck(@"requests: `failed` and `başarısız` find what failed in a Turkish window and an English one, in capitals and without the marks", [turkish isEqual:@"POST /pay POST /pay POST /pay POST /pay POST /pay POST /pay"] && [mocked isEqual:@"GET /x GET /x GET /x GET /x GET /x"] && [english isEqual:@"POST /pay POST /pay POST /pay GET /x POST /pay"], [NSString stringWithFormat:@"%@ ; %@ ; %@", turkish, mocked, english]);
  filter.words = @"nothing-has-this";
  MVCheck(@"requests: words that leave nothing are said to be looked for, and the filter stays to be changed", !pane.rows.count && [pane.note isEqual:MVWord(@"Searching headers and bodies")] && MVStands(filter, top), pane.note);
  // searched for in the whole capture with the window behind, as a person gone to another window leaves it: macOS draws
  // its toolbar's fields and buttons dimmed there, and the sweep's contrast only says so; what is the app's stays its own
  filter.searching = YES;
  MVPump(0.1);
  NSSearchField *words = [filter valueForKey:@"_field"];
  BOOL ink = !words.textColor || [@[NSColor.labelColor, NSColor.controlTextColor, NSColor.textColor] containsObject:words.textColor];
  MVCheck(@"requests: words that match nothing, searched for with the window behind, stand enabled in the system's ink, and Failed's mark its own red", words.enabled && failed.enabled && ink && failed.symbol.length && failed.hue && !pane.home.isKeyWindow, [NSString stringWithFormat:@"words %d in %@, Failed %d, its mark %@, key %d", words.enabled, words.textColor, failed.enabled, failed.symbol, pane.home.isKeyWindow]);
  filter.searching = NO;
  filter.words = @"";
  // the chip, in a window with no room for the sidebar, which has a row in its place
  NSSize was = pane.home.contentView.frame.size;
  [pane.home setContentSize:NSMakeSize(1040, was.height)];
  MVCheck(@"requests: what failed is counted over the list, one a rule answered not among it", MVStands(failed, pane) && [failed.accessibilityLabel hasSuffix:@", 1"] && failed.state == NSControlStateValueOff, failed.accessibilityLabel);
  [window pokeClick:@"networkFailed"];
  MVPump(0.1);
  MVCheck(@"requests: its scope leaves only what failed, and says it is on", [MVNetworkTitles(pane) isEqual:@"POST /pay"] && failed.state == NSControlStateValueOn, MVNetworkTitles(pane));
  [window pokeClick:@"networkFailed"];
  [pane.home setContentSize:was];
  MVPump(0.1);
  NSButton *ruled = MVFindControl(top, @"networkShowRules");
  MVCheck(@"requests: the rules are a switch in the toolbar, off while the requests show", MVStands(ruled, top) && ruled.enabled && ruled.state == NSControlStateValueOff && [ruled.accessibilityValue isEqual:@NO] && [ruled.accessibilityLabel hasPrefix:MVWord(@"Rules")], ruled.accessibilityLabel);
  [sent removeAllObjects];
}

/// One request chosen, and what is done to it and to the capture.
static void checkRequest(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSArray<NSDictionary *> *two = @[@{@"id": @7,
                                     @"method": @"GET",
                                     @"url": @"https://a.test/x?token=•••",
                                     @"status": @200,
                                     @"ms": @3,
                                     @"how": @"mocked"},
                                   MVNetworkRequest(8, @"POST", @"https://b.test/pay", 500, 9)];
  [pane show:probing(two, @{})];
  [sent removeAllObjects];
  // the one real click the Network window's table takes here; where macOS posts none, the row is chosen for what follows
  if (!MVPokeListRow(list, @"GET /x")) MVChooseRowForSetUp(list, @"GET /x");
  MVPump(0.1);
  MVCheckRowClick(@"request: a real click on its row in the Network window chooses it", [list.selected.key isEqual:@"7"], list.selected.key);
  NSDictionary *asked = @{@"op": @"control",
                          @"name": @"networkDetail",
                          @"id": @7};
  [pane show:probing(two, @{})];
  MVCheck(@"request: one chosen asks for its headers and bodies, once however often the list is read again", sent.count == 1 && [sent[0] isEqual:asked], sent.description);
  MVCheck(@"request: and shows whole meanwhile, its address as the op gave it", [pane.detail containsString:@"https://a.test/x?token=•••"], pane.detail);
  NSDictionary *parts = @{@"id": @7,
                          @"lines": @[@"7 GET https://a.test/x 200", @"request headers:"],
                          @"request": @{@"method": @"GET", @"url": @"https://a.test/x", @"status": @200, @"ms": @3, @"how": @"mocked"},
                          @"timings": @{@"dns": @1, @"connect": @2, @"tls": @-1, @"wait": @5, @"receive": @1250, @"reused": @NO, @"proto": @"http/1.1", @"wire": @39},
                          @"kept": @YES,
                          @"requestHeaders": @[@{@"name": @"Authorization", @"value": @"•••"}],
                          @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
                          @"responseBody": @"{\"error\":\"down\"}",
                          @"responseBodySize": @16};
  [pane show:@{@"op": @"network", @"detail": parts}];
  NSString *inEnglish = pane.detail;
  NSWindow *home = pane.window;
  NSRect stood = home.frame;
  // a person asks for the Type column, which a list has not at first
  MVNetworkWidths *widths = [list valueForKey:@"_widths"];
  [widths turn:@"type"];
  [home setContentSize:NSMakeSize(1600, 800)];
  [home layoutIfNeeded];
  NSInteger typeColumn = [list.tableView columnWithIdentifier:@"type"];
  NSString *type = ((MVNetworkCell *)[list.tableView viewAtColumn:typeColumn row:list.tableView.selectedRow makeIfNecessary:YES]).words;
  MVCheck(@"request: its type in the list is what its answer said it was, once its headers come", [type isEqual:@"json"], type);
  [widths turn:@"type"];
  [home setFrame:stood display:NO];
  MVTestTurkish(YES);
  [pane show:@{@"op": @"network", @"detail": parts}];
  NSString *inTurkish = pane.detail;
  NSMutableDictionary *bare = [parts mutableCopy];
  bare[@"kept"] = @NO;
  [pane show:@{@"op": @"network", @"detail": bare}];
  NSString *notKept = pane.detail;
  MVTestTurkish(NO);
  NSArray<NSString *> *wantEnglish = @[@"#7 GET https://a.test/x", @"DNS 1 ms · Connect 2 ms · Wait 5 ms · Receive 1.25 s", @"http/1.1 · New connection · 39 B on the wire", @"Request headers\n  Authorization: •••", @"Response headers\n  Content-Type: application/json", @"Response body (16 B)\n{\"error\":\"down\"}"];
  NSArray<NSString *> *wantTurkish = @[@"#7 GET https://a.test/x", @"DNS 1 ms · Bağlantı 2 ms · Bekleme 5 ms · Alma 1,25 sn", @"http/1.1 · Yeni bağlantı · hatta 39 B", @"İstek başlıkları\n  Authorization: •••", @"Yanıt başlıkları\n  Content-Type: application/json", @"Yanıt gövdesi (16 B)\n{\"error\":\"down\"}", @"Kural yanıtladı"];
  NSString * (^lacks)(NSString *, NSArray<NSString *> *) = ^(NSString *text, NSArray<NSString *> *all) {
    NSMutableArray<NSString *> *missing = [NSMutableArray array];
    for (NSString *one in all)
      if (![text containsString:one]) [missing addObject:one];
    return [missing componentsJoinedByString:@" | "];
  };
  MVLook(window, @"request");
  MVCheck(@"detail: a request's parts stand under names of the window's own, what was sent as it was sent", !lacks(inEnglish, wantEnglish).length, [NSString stringWithFormat:@"%@ in %@", lacks(inEnglish, wantEnglish), inEnglish]);
  MVCheck(@"detail: and in Turkish every name is Turkish, with nothing of the op's English left", !lacks(inTurkish, wantTurkish).length && ![inTurkish containsString:@"request headers"] && ![inTurkish containsString:@"connection"] && ![inTurkish containsString:@"mocked"], [NSString stringWithFormat:@"%@ in %@", lacks(inTurkish, wantTurkish), inTurkish]);
  MVCheck(@"detail: one whose headers and bodies were not kept says so and what to do, in Turkish too", [notKept hasSuffix:@"Başlıklar ve gövdeler kaydedilmedi. Okumak için onları tutan bir yakalama başlatın."], notKept);
  MVCheckNetworkCard(window, pane, parts);
  [sent removeAllObjects];
  [pane choose:@"networkCurl"];
  MVPump(0.1);
  NSDictionary *curl = @{@"op": @"control",
                         @"name": @"networkCurl",
                         @"id": @7};
  MVCheck(@"request: Copy as cURL asks for the request chosen, hidden as an answer is", [sent.lastObject isEqual:curl], [sent.lastObject description]);
  [pane show:@{@"op": @"network", @"copy": @"curl -X GET 'https://a.test/x'"}];
  MVCheck(@"request: and copies what the parent gives", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"curl -X GET 'https://a.test/x'"], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
  MVCheck(@"capture: real values are not shown until a person asks", !pane.real, nil);
  [sent removeAllObjects];
  [pane choose:@"networkReal"];
  NSDictionary *whole = @{@"op": @"control",
                          @"name": @"networkDetail",
                          @"id": @7,
                          @"real": @YES};
  NSButton *more = [pane valueForKey:@"_more"];
  MVCheck(@"capture: asked for, the request chosen is asked for again as it was sent, and the pane's button says they show", pane.real && [sent.lastObject isEqual:whole] && [more.toolTip isEqual:MVWord(@"More. Real values show in this window.")], [sent.lastObject description]);
  [pane choose:@"networkCurl"];
  MVPump(0.1);
  MVCheck(@"request: and so is its command", [sent.lastObject[@"real"] isEqual:@YES] && [sent.lastObject[@"name"] isEqual:@"networkCurl"], [sent.lastObject description]);
  [pane choose:@"networkReal"];
  [pane choose:@"networkSave"];
  NSDictionary *save = @{@"op": @"control", @"name": @"networkSave"};
  MVCheck(@"capture: Save HAR and Clear List are the parent's to do, each by its name", [sent.lastObject isEqual:save] && !pane.real, [sent.lastObject description]);
  [pane choose:@"networkMockFrom"];
  MVPump(0.1);
  NSDictionary *mock = @{@"op": @"control",
                         @"name": @"networkMockFrom",
                         @"id": @7};
  MVCheck(@"request: Answer It Yourself asks for a rule of the request chosen", [sent.lastObject isEqual:mock], [sent.lastObject description]);
  [pane show:@{@"op": @"network",
               @"rule": @"\"a.test/x\" status=200 body=ok",
               @"form": @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"200", @"body": @"ok"}}];
  MVCheck(@"request: and the rule opens beside the list in its fields, to be saved or changed", !pane.rules.hidden && pane.rules.editing && pane.rules.fromRequest && MVStands(list, pane) && [pane.rules.form isEqual:(@{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"200", @"body": @"ok"})], pane.rules.form.description);
  [sent removeAllObjects];
  [window pokeClick:@"networkRuleSave"];
  MVPump(0.1);
  NSDictionary *made = @{@"op": @"control",
                         @"name": @"networkRuleSave",
                         @"form": @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"200", @"body": @"ok"}};
  BOOL waits = pane.rules.editing;
  MVRuleAnswered(pane, sent, YES);
  MVCheck(@"request: saved, it is sent as a new rule, and once it is set the person is back at the request", [MVRuleSent(sent, @"networkRuleSave") isEqual:made] && waits && pane.rules.hidden && [list.selected.key isEqual:@"7"] && pane.detail.length, [sent.lastObject description]);
  [pane show:@{@"op": @"network",
               @"rule": @"\"a.test/x\" status=200",
               @"form": @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"200"}}];
  [window pokeClick:@"networkRuleCancel"];
  MVPump(0.1);
  BOOL away = pane.rules.hidden && !list.hidden;
  [window pokeClick:@"networkShowRules"];
  MVPump(0.1);
  BOOL beside = MVStands(pane.rules, pane) && MVStands(list, pane);
  [window pokeClick:@"networkShowRules"];
  MVPump(0.1);
  MVCheck(@"capture: the requests stand first, and the rules beside them when asked for", away && beside && pane.rules.hidden && !list.hidden, nil);
  // a probe's requests are read again every 3 s; past the most a read holds, the oldest go and every place moves
  MVChooseRowForSetUp(list, @"POST /pay");
  MVPump(0.1);
  [pane show:probing(@[MVNetworkRequest(8, @"POST", @"https://b.test/pay", 500, 9), MVNetworkRequest(9, @"GET", @"https://a.test/z", 200, 9)], @{})];
  MVCheck(@"request: the one chosen stays open as requests come and go", [pane.detail hasPrefix:@"POST https://b.test/pay"] && [list.selected.key isEqual:@"8"], pane.detail);
}

/// A capture that ended: its list and the filter stay, and what needs a capture that runs is off, with why.
static void checkStopped(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *left = @[MVNetworkRequest(7, @"GET", @"https://a.test/x", 200, 3), MVNetworkRequest(8, @"POST", @"https://b.test/pay", 500, 9)];
  NSButton *go = [pane valueForKey:@"_go"], *more = [pane valueForKey:@"_more"], *actions = MVFindControl(pane, @"networkActions");
  [pane show:probing(left, @{})];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"ways": @[@"probe"],
               @"entries": left,
               @"total": @2}];
  MVCheck(@"stopped: the requests stay with the words that narrow them, and the window says when it stopped and offers Start", pane.rows.count == 2 && MVStands(pane.filter, MVNetworkTop(pane)) && [pane.home.subtitle containsString:MVFormat(@"Stopped at %@", @[@""])] && [pane.stateSaid hasSuffix:@", 2 requests"] && [go.title isEqual:MVWord(@"Start")] && go.enabled && MVStands(go, MVNetworkTop(pane)), [NSString stringWithFormat:@"%@ | %@", pane.home.subtitle, pane.stateSaid]);
  pane.filter.words = @"pay";
  MVCheck(@"stopped: and those words still narrow the list", [MVNetworkTitles(pane) isEqual:@"POST /pay"], MVNetworkTitles(pane));
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /pay");
  MVPump(0.1);
  [sent removeAllObjects];
  [pane choose:@"networkSave"];
  [pane choose:@"networkReal"];
  MVCheck(@"stopped: what reads the capture is off, asks for nothing, and the pane says why; its list is still ordered by host or time", !MVNetworkOffers(pane, @"networkCurl") && [actions.toolTip isEqual:MVWord(@"You can still search. Copying, answering and saving need an active capture.")] && more.enabled && sent.count == 0 && !pane.real && [((MVNetworkKept *)MVViewNamed(pane, @"networkStopped")).said containsString:MVWord(@"You can still search its requests.")] && [more.toolTip isEqual:MVWord(@"You can still search. Copying, answering and saving need an active capture.")] && [pane.detail hasPrefix:@"POST https://b.test/pay"] && [pane.detail hasSuffix:MVWord(@"The capture has ended, and the headers and bodies it kept went with it.")], [NSString stringWithFormat:@"%@ | %@", sent, pane.note]);
  MVLook(window, @"stopped");
  MVCheck(@"stopped: its note comes in the window's own size, the list and the request under it", NSHeight(pane.home.frame) < 1000 && NSHeight([[pane valueForKey:@"_split"] frame]) > 300, NSStringFromRect(pane.home.frame));
  pane.filter.words = @"";
  [pane show:probing(left, @{})];
  // a new capture numbers its requests anew, so none of it is chosen until a person chooses one
  MVCheck(@"stopped: a capture that begins after it has no request chosen", !MVNetworkOffers(pane, @"networkCurl"), nil);
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"POST /pay");
  MVPump(0.1);
  MVCheck(@"stopped: a capture that runs again has them back", more.enabled && !pane.note.length && MVNetworkOffers(pane, @"networkCurl") && [actions.toolTip isEqual:MVWord(@"More")] && MVStands(actions, pane), pane.note);
  [pane show:@{@"op": @"network",
               @"capturing": @"bytes",
               @"since": @1793000000000,
               @"entries": @[@{@"direction": @"Received",
                               @"host": @"uid 10123",
                               @"bytes": @2048}]}];
  MVCheck(@"network: a count stands as a row too, with Refresh where nothing reads it by itself, the speed and the rules off with why", [pane.rows[0].title isEqual:@"Received · uid 10123"] && MVStands([pane valueForKey:@"_again"], MVNetworkTop(pane)) && ![[pane valueForKey:@"_throttle"] isEnabled] && ![[pane valueForKey:@"_ruled"] isEnabled] && [[[pane valueForKey:@"_ruled"] toolTip] isEqual:MVWord(@"Rules and network speed work with in-app capture and appdyno's own proxy")], pane.rows[0].title);
}

void MVCheckNetwork(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkStart(window, pane, sent);
  checkCapture(window, pane, sent);
  checkList(window, pane, sent);
  MVCheckNetworkRows(window, pane);
  MVCheckNetworkTable(window, pane);
  MVCheckNetworkGroup(window, pane);
  checkRequest(window, pane, sent);
  MVCheckNetworkActs(window, pane, sent);
  MVCheckNetworkRules(window, pane, sent);
  [window pokeClick:@"networkShowRules"];
  MVPump(0.1);
  checkStopped(window, pane, sent);
  MVCheckNetworkFits(window, pane);
  MVCheckNetworkShared(window, pane, sent);
  MVCheckNetworkMessages(window, pane, sent);
  MVCheckNetworkHeld(window, pane, sent);
}
