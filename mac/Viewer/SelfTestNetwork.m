// The Network pane in a window kept behind: what it says where nothing is captured, what a capture's row holds, the
// list and what narrows it, what is done to the capture and to one request, and what is left when a capture ends.
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

static NSDictionary *request(NSInteger number, NSString *method, NSString *url, NSInteger status, NSInteger ms) {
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
  [shown layoutIfNeeded];
  MVPump(0.4);
  MVWriteWindow(shown, [folder stringByAppendingPathComponent:[name stringByAppendingString:@".png"]]);
}

/// A colour as its three parts, in the look it is asked in: two colours made apart are one hue where these are alike.
static NSString *hue(NSColor *color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return [NSString stringWithFormat:@"%.2f %.2f %.2f", plain.redComponent, plain.greenComponent, plain.blueComponent];
}

static NSString *titles(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"title"] componentsJoinedByString:@"|"];
}

/// Nothing captured yet: what the device lacks, or the card that starts a capture, with Start in it.
static void checkStart(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSString *needs = @"An iPhone's requests show here by a trace, for an app signed for development, or through appdyno's own proxy once iPhone over Wi-Fi below pairs it. This window changes no setting on a phone.";
  NSButton *go = [pane valueForKey:@"_go"], *bodies = [pane valueForKey:@"_bodies"];
  NSPopUpButton *way = [pane valueForKey:@"_way"];
  NSView *card = [pane valueForKey:@"_card"], *row = [pane valueForKey:@"_captureRow"];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[],
               @"needs": needs}];
  MVCheck(@"network: where nothing lists requests a card says what a person needs, and offers nothing to press", [pane.said containsString:MVWord(needs)] && MVStands(card, pane) && go.isHiddenOrHasHiddenAncestor && row.hidden, pane.said);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe", @"proxy"],
               @"proxy": @"127.0.0.1:9090"}];
  MVCheck(@"network: the ways the device has, a proxy by where it is, to choose from where it has more than one", [way.itemTitles isEqual:@[MVWord(@"In-App Capture (Restarts the App)"), [MVWord(@"Proxy") stringByAppendingString:@" 127.0.0.1:9090"]]] && MVStands(way, card), [way.itemTitles componentsJoinedByString:@"|"]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"empty: the card says what in-app capture does, that the app restarts, and holds Start", [pane.said containsString:MVWord(@"See this app's requests")] && [pane.said containsString:@"Restarts the app"] && MVStands(go, card) && [go.title isEqual:MVWord(@"Start")] && row.hidden && way.isHiddenOrHasHiddenAncestor, pane.said);
  MVLook(window, @"empty");
  MVCheck(@"empty: headers and bodies are kept unless a person says not", MVStands(bodies, card) && bodies.state == NSControlStateValueOn, nil);
  [sent removeAllObjects];
  [window pokeClick:@"networkGo"];
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  NSDictionary *start = @{@"op": @"control",
                          @"name": @"networkStart",
                          @"via": @"probe",
                          @"bodies": @YES};
  MVCheck(@"empty: Start asks for a capture by the way chosen, with bodies, once until it is answered", sent.count == 1 && [sent[0] isEqual:start], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"Open an app of yours to capture its requests"}];
  MVCheck(@"error: what the parent refused stands at the pane's foot, and stays", [pane.answer.said isEqual:MVWord(@"Open an app of yours to capture its requests")] && MVStands(pane.answer, pane) && NSMinY([pane.answer convertRect:pane.answer.bounds toView:pane]) < NSMinY([card convertRect:card.bounds toView:pane]), pane.answer.said);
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

/// A capture that runs: its row, the card while nothing has come, the sections and the speed.
static void checkCapture(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSButton *go = [pane valueForKey:@"_go"];
  NSView *card = [pane valueForKey:@"_card"], *row = [pane valueForKey:@"_captureRow"], *tortoise = [pane valueForKey:@"_tortoise"];
  NSTextField *state = [pane valueForKey:@"_state"];
  NSPopUpButton *speed = [pane valueForKey:@"_throttle"];
  [pane show:probing(@[], @{@"throttle": @"full",
                            @"rules": @[],
                            @"unseen": @{@"webview": @2, @"background": @1}})];
  MVCheck(@"listening: with no request yet the card says it listens, and what the app made that it cannot see", [pane.said containsString:MVWord(@"Listening")] && [pane.said hasSuffix:@"Not seen here: web views: 2, background sessions: 1"] && MVStands(card, pane), pane.said);
  MVLook(window, @"listening");
  MVCheck(@"capture: its row holds Stop and the time gone, and says since when and how many requests to a screen reader", MVStands(go, row) && [go.title isEqual:MVWord(@"Stop")] && ![state.stringValue containsString:@"·"] && [state.stringValue containsString:@":"] && [state.accessibilityLabel hasPrefix:@"Capturing in the app since "] && [state.accessibilityLabel hasSuffix:@", 0 requests"], [NSString stringWithFormat:@"%@ | %@", state.stringValue, state.accessibilityLabel]);
  MVCheck(@"capture: the speed stands in its row, named, with no mark while the network is as it is", MVStands(speed, row) && [speed.titleOfSelectedItem isEqual:MVWord(@"Full Speed")] && tortoise.hidden && [speed.accessibilityLabel isEqual:MVWord(@"Network speed")], speed.titleOfSelectedItem);
  [pane show:probing(@[], @{@"throttle": @"edge"})];
  MVCheck(@"capture: a speed set stands chosen, with the mark of a slowed network beside it", [speed.titleOfSelectedItem isEqual:@"EDGE"] && MVStands(tortoise, row), speed.titleOfSelectedItem);
  [pane show:probing(@[], @{@"throttle": @"delayMs=300 loss=5"})];
  MVCheck(@"capture: a speed an agent set in its own words stands as a person reads it", [speed.titleOfSelectedItem isEqual:@"300 ms, 5 % lost"] && [speed.selectedItem.toolTip isEqual:@"delayMs=300 loss=5"], speed.titleOfSelectedItem);
  [sent removeAllObjects];
  [speed selectItemAtIndex:1];
  [speed sendAction:speed.action to:speed.target];
  NSDictionary *slowed = @{@"op": @"control", @"name": @"networkThrottle", @"value": @"slow"};
  MVCheck(@"capture: a speed chosen is asked for by the op's word", [sent.lastObject isEqual:slowed], [sent.lastObject description]);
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

/// The requests: under their hosts, counted, narrowed by words in either language and by the scope of what failed.
static void checkList(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVFilterField *filter = pane.filter;
  NSView *top = MVNetworkTop(pane);
  NSButton *failed = MVFindControl(pane.filter, @"networkFailed");
  NSArray<NSDictionary *> *two = @[@{@"id": @7,
                                     @"method": @"GET",
                                     @"url": @"https://a.test/x?token=•••",
                                     @"status": @200,
                                     @"ms": @3,
                                     @"bytes": @1200,
                                     @"how": @"mocked"},
                                   request(8, @"POST", @"https://b.test/pay", 500, 9)];
  [pane show:probing(two, @{})];
  MVCheck(@"requests: each stands in the order it began, by its method and path, the card gone and the filter in the toolbar", [[list.rows valueForKey:@"title"] isEqual:(@[@"GET /x", @"POST /pay"])] && [[pane valueForKey:@"_card"] isHidden] && MVStands(list, pane) && MVStands(filter, top) && NSMaxY([filter convertRect:filter.bounds toView:top]) > NSMaxY([pane convertRect:pane.bounds toView:top]), [[list.rows valueForKey:@"title"] componentsJoinedByString:@"|"]);
  MVCheck(@"requests: one a rule answered says so, and one the server refused is marked", [pane.rows[0].detail containsString:MVWord(@"Mocked")] && pane.rows[1].tint != nil && !pane.note.length, pane.rows[0].detail);
  [pane show:probing([two arrayByAddingObject:@{@"id": @9,
                                                @"method": @"GET",
                                                @"url": @"https://a.test/feed",
                                                @"ms": @41000,
                                                @"inFlight": @YES}],
                     @{@"total": @1234})];
  MVLook(window, @"list");
  MVCheck(@"requests: one still under way stands last, as it began last, and says for how long", [titles(pane) isEqual:@"GET /x|POST /pay|GET /feed"] && [pane.rows[2].detail isEqual:MVFormat(@"In flight for %@", @[@"41.0 s"])] && pane.rows[2].spins && [pane.rows[2].symbol isEqual:@"hourglass"], [[pane.rows valueForKey:@"detail"] componentsJoinedByString:@"|"]);
  NSTextField *state = [pane valueForKey:@"_state"];
  MVCheck(@"requests: a list that is the latest of more says how many it shows of how many, and the capture's row how many there are", [pane.note isEqual:@"Showing the latest 3 of 1,235 requests"] && [state.accessibilityLabel hasSuffix:@", 1,235 requests"], [NSString stringWithFormat:@"%@ | %@", pane.note, state.stringValue]);
  MVTestTurkish(YES);
  [pane show:probing(two, @{@"total": @1234})];
  MVCheck(@"requests: and in Turkish, its thousands set apart as Turkish sets them", [pane.note isEqual:@"1.234 isteğin son 2 tanesi gösteriliyor"] && [state.accessibilityLabel hasSuffix:@", 1.234 istek"], [NSString stringWithFormat:@"%@ | %@", pane.note, state.stringValue]);
  // the op's words for how a request stands find it in either language, however they are typed
  NSString * (^found)(NSString *) = ^(NSString *typed) {
    filter.words = typed;
    return titles(pane);
  };
  NSString *turkish = [@[found(@"başarısız"), found(@"BAŞARISIZ"), found(@"basarisiz"), found(@"failed"), found(@"FAILED"), found(@"5xx")] componentsJoinedByString:@" "];
  NSString *mocked = [@[found(@"sahte"), found(@"SAHTE"), found(@"mocked"), found(@"2xx get")] componentsJoinedByString:@" "];
  MVTestTurkish(NO);
  [pane show:probing(two, @{})];
  NSString *english = [@[found(@"failed"), found(@"Failed"), found(@"başarısız"), found(@"mocked"), found(@"post 500")] componentsJoinedByString:@" "];
  MVCheck(@"requests: `failed` and `başarısız` find what failed in a Turkish window and an English one, in capitals and without the marks", [turkish isEqual:@"POST /pay POST /pay POST /pay POST /pay POST /pay POST /pay"] && [mocked isEqual:@"GET /x GET /x GET /x GET /x"] && [english isEqual:@"POST /pay POST /pay POST /pay GET /x POST /pay"], [NSString stringWithFormat:@"%@ ; %@ ; %@", turkish, mocked, english]);
  filter.words = @"nothing-has-this";
  MVCheck(@"requests: words that leave nothing say so, and the filter stays to be changed", !pane.rows.count && [pane.note isEqual:MVWord(@"No request here matches the filter.")] && MVStands(filter, top), pane.note);
  filter.words = @"";
  MVCheck(@"requests: what failed is counted beside the filter, one a rule answered not among it", MVStands(failed, top) && [failed.accessibilityLabel hasSuffix:@", 1"] && [failed.accessibilityValue isEqual:@NO], failed.accessibilityLabel);
  [window pokeClick:@"networkFailed"];
  MVPump(0.1);
  MVCheck(@"requests: its scope leaves only what failed, and says it is on", [titles(pane) isEqual:@"POST /pay"] && [failed.accessibilityValue isEqual:@YES], titles(pane));
  [window pokeClick:@"networkFailed"];
  MVPump(0.1);
  MVSegments *sections = [pane valueForKey:@"_sections"];
  NSButton *requests = MVFindControl(sections, @"networkShowRequests");
  MVCheck(@"requests: the sections stand as one choice of two, the one chosen said, with how many it holds", MVStands(sections, top) && sections.chosen == 0 && [requests.accessibilityLabel isEqual:[NSString stringWithFormat:@"%@, 2", MVWord(@"Requests")]] && [requests.accessibilityValue isEqual:@YES] && [requests.accessibilityRole isEqual:NSAccessibilityRadioButtonRole], requests.accessibilityLabel);
  [sent removeAllObjects];
}

/// A row for each way a request can stand: its mark and its figures, with nothing that is no figure; its columns, sorted
/// as a person clicks them; and what a screen reader has of it.
static void checkRows(MVWindow *window, MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSArray<NSDictionary *> *all = @[
    request(1, @"GET", @"https://api.test:8443/v1/items", 200, 23),
    request(2, @"GET", @"https://api.test:8443/assets/hero.png?w=640&size=large", 304, 37296),
    request(3, @"DELETE", @"https://api.test:8443/v1/coupons/SPRING", 404, 12),
    request(4, @"POST", @"https://pay.test/v1/pay", 500, 8),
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
  [pane show:probing(all, @{})];
  MVLook(window, @"rows");
  NSArray<MVRow *> *rows = pane.rows;
  NSString * (^line)(MVRow *) = ^(MVRow *row) {
    return [@[row.symbol ?: @"-", row.code ?: @"-", row.method ?: @"-", row.line ?: @"-", row.ends ?: @"-"] componentsJoinedByString:@" "];
  };
  NSArray<NSString *> *want = @[@"- 200 GET /v1/items 23 ms", @"arrow.turn.down.right 304 GET /assets/hero.png 37.3 s", @"exclamationmark.circle.fill 404 DELETE /v1/coupons/SPRING 12 ms", @"exclamationmark.triangle.fill 500 POST /v1/pay 8 ms", @"wifi.slash - GET /v1/health \u2014", @"arrow.triangle.turn.up.right.diamond.fill 200 GET /v1/profile 1 ms", @"xmark.diamond.fill - GET /v1/ads/banner \u2014", @"hourglass - GET /v1/feed 1.7 s"];
  NSMutableArray<NSString *> *got = [NSMutableArray array];
  for (MVRow *row in rows) [got addObject:line(row)];
  MVCheck(@"rows: each is one line of a mark, a status, a method, a path and how long it took, in seconds past a second", [got isEqual:want], [got componentsJoinedByString:@" | "]);
  MVCheck(@"rows: what went well has no mark and a quiet status; what did not has its status in the main ink", !rows[0].symbol && !rows[0].strong && !rows[0].tint && !rows[1].tint && rows[2].strong && rows[3].strong, nil);
  MVCheck(@"rows: colour sits in the mark, one hue for the app's fault, one for the server's and the way, one for a rule's doing", [hue(rows[2].tint) isEqual:hue(MVOrange())] && [hue(rows[3].tint) isEqual:hue(rows[4].tint)] && [hue(rows[5].tint) isEqual:hue(MVAgent())] && [hue(rows[6].tint) isEqual:hue(MVAgent())] && ![hue(rows[3].tint) isEqual:hue(rows[6].tint)] && ![hue(rows[2].tint) isEqual:hue(rows[3].tint)], [@[hue(rows[2].tint), hue(rows[3].tint), hue(rows[5].tint)] componentsJoinedByString:@" | "]);
  MVCheck(@"rows: one a rule failed says only that, with no status of 0, no time, no size and no cut error", [rows[6].detail isEqual:MVWord(@"Failed by a rule")] && !rows[6].bad && rows[4].bad && [rows[4].detail isEqual:@"8 ms · Failed: Could not connect to the server."], [NSString stringWithFormat:@"%@ | %@", rows[6].detail, rows[4].detail]);
  MVCheck(@"rows: a screen reader hears how each stands in words, as its mark is none", [rows[3].says isEqual:@"POST /v1/pay, failed, 500, 8 ms"] && [rows[5].says isEqual:@"GET /v1/profile, 200, 1 ms, 29 B, Mocked"] && [rows[7].says isEqual:@"GET /v1/feed, In flight for 1.7 s"], [@[rows[3].says, rows[5].says, rows[7].says] componentsJoinedByString:@" | "]);
  // what each column shows of a row, as it is drawn
  NSString * (^cells)(NSUInteger) = ^(NSUInteger at) {
    NSMutableArray<NSString *> *words = [NSMutableArray array];
    for (NSInteger c = 0; c < list.tableView.numberOfColumns; c++) [words addObject:((MVNetworkCell *)[list.tableView viewAtColumn:c row:(NSInteger)at makeIfNecessary:YES]).words];
    return [words componentsJoinedByString:@"|"];
  };
  NSArray<NSString *> *columns = [list.tableView.tableColumns valueForKey:@"title"];
  NSArray<NSString *> *named = @[MVWord(@"Path"), MVWord(@"Method"), MVWord(@"Status"), MVWord(@"Host"), MVWord(@"Type"), MVWord(@"Size"), MVWord(@"Duration"), MVWord(@"Time")];
  NSString *hero = cells(1), *mocked = cells(5);
  NSImage *mark = ((MVNetworkCell *)[list.tableView viewAtColumn:0 row:3 makeIfNecessary:YES]).mark;
  MVCheck(@"columns: a request's path to its file's name, with its mark, method, status, host with its port, type, size, duration and time each stand in a column of their own", [columns isEqual:named] && [hero hasPrefix:@"/assets/hero.png|GET|304|api.test:8443|png||37.3 s|"] && [mocked hasPrefix:@"/v1/profile|GET|200|pay.test||29 B|1 ms|"] && mark.size.width > 0, [NSString stringWithFormat:@"%@ ; %@", hero, mocked]);
  list.tableView.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:@"status" ascending:NO]];
  NSString *byStatus = titles(pane);
  [pane choose:@"networkByHost"];
  NSString *byHost = titles(pane);
  [pane choose:@"networkByTime"];
  MVCheck(@"columns: a column clicked sorts by it, and By Host and By Time in the menu sort by those", [byStatus hasPrefix:@"POST /v1/pay|DELETE /v1/coupons/SPRING|GET /assets/hero.png|"] && [byHost hasPrefix:@"GET /v1/items|GET /assets/hero.png|DELETE /v1/coupons/SPRING|POST /v1/pay"] && [titles(pane) hasPrefix:@"GET /v1/items|GET /assets/hero.png"], [NSString stringWithFormat:@"%@ ; %@", byStatus, byHost]);
  pane.filter.words = @"#4";
  MVCheck(@"rows: a request is found by the number an agent names it by", [titles(pane) isEqual:@"POST /v1/pay"], titles(pane));
  pane.filter.words = @"";
  NSArray<NSString *> *offered = [list.rowActions(rows[3]) valueForKey:@"name"];
  // all that acts on it now, as its card's Actions and its menu have them: two are compared, and one is chosen here
  NSArray<NSString *> *deeds = @[MVWord(@"Open in Window"), MVWord(@"Copy as cURL"), MVWord(@"Copy as fetch"), MVWord(@"Copy as URLSession"), MVWord(@"Copy Address"), MVWord(@"Mock This Answer"), MVWord(@"Repeat"), MVWord(@"Edit and Repeat"), MVWord(@"Pause Requests Like This"), MVWord(@"Pause Answers Like This"), MVWord(@"Show Only This Host")];
  MVCheck(@"rows: what is done to a request is offered on its row, to a screen reader as in its menu", [offered isEqual:deeds] && list.rowMenu.delegate == (id)pane, [offered componentsJoinedByString:@"|"]);
  [list.rowActions(rows[3])[4] handler]();
  MVCheck(@"rows: Copy Address copies the request's address", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"https://pay.test/v1/pay"], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
  [list.rowActions(rows[3]).lastObject handler]();
  MVCheck(@"rows: Show Only This Host narrows the list to it", [pane.filter.words isEqual:@"pay.test"] && pane.rows.count == 5, pane.filter.words);
  pane.filter.words = @"";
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
                                   request(8, @"POST", @"https://b.test/pay", 500, 9)];
  [pane show:probing(two, @{})];
  [sent removeAllObjects];
  MVPokeListRow(list, @"GET /x");
  MVPump(0.1);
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
  NSInteger typeColumn = [list.tableView columnWithIdentifier:@"type"];
  NSString *type = ((MVNetworkCell *)[list.tableView viewAtColumn:typeColumn row:list.tableView.selectedRow makeIfNecessary:YES]).words;
  MVCheck(@"request: its type in the list is what its answer said it was, once its headers come", [type isEqual:@"json"], type);
  MVTestTurkish(YES);
  [pane show:@{@"op": @"network", @"detail": parts}];
  NSString *inTurkish = pane.detail;
  NSMutableDictionary *bare = [parts mutableCopy];
  bare[@"kept"] = @NO;
  [pane show:@{@"op": @"network", @"detail": bare}];
  NSString *notKept = pane.detail;
  MVTestTurkish(NO);
  NSArray<NSString *> *wantEnglish = @[@"#7 GET https://a.test/x", @"DNS 1 ms · Connect 2 ms · Wait 5 ms · Receive 1.25 s", @"http/1.1 · New connection · 39 B on the wire", @"Request headers\n  Authorization: •••", @"Response headers\n  Content-Type: application/json", @"Response body (16 B)\n{\"error\":\"down\"}"];
  NSArray<NSString *> *wantTurkish = @[@"#7 GET https://a.test/x", @"DNS 1 ms · Bağlantı 2 ms · Bekleme 5 ms · Alma 1,25 s", @"http/1.1 · Yeni bağlantı · hatta 39 B", @"İstek başlıkları\n  Authorization: •••", @"Yanıt başlıkları\n  Content-Type: application/json", @"Yanıt gövdesi (16 B)\n{\"error\":\"down\"}", @"Sahte yanıt"];
  NSString * (^lacks)(NSString *, NSArray<NSString *> *) = ^(NSString *text, NSArray<NSString *> *all) {
    NSMutableArray<NSString *> *missing = [NSMutableArray array];
    for (NSString *one in all)
      if (![text containsString:one]) [missing addObject:one];
    return [missing componentsJoinedByString:@" | "];
  };
  MVLook(window, @"request");
  MVCheck(@"detail: a request's parts stand under names of the window's own, what was sent as it was sent", !lacks(inEnglish, wantEnglish).length, [NSString stringWithFormat:@"%@ in %@", lacks(inEnglish, wantEnglish), inEnglish]);
  MVCheck(@"detail: and in Turkish every name is Turkish, with nothing of the op's English left", !lacks(inTurkish, wantTurkish).length && ![inTurkish containsString:@"request headers"] && ![inTurkish containsString:@"connection"] && ![inTurkish containsString:@"mocked"], [NSString stringWithFormat:@"%@ in %@", lacks(inTurkish, wantTurkish), inTurkish]);
  MVCheck(@"detail: one whose headers and bodies were not kept says so and what to do, in Turkish too", [notKept hasSuffix:@"Başlıkları ve gövdeleri tutulmadı. Okumak için onları tutan bir yakalama başlatın."], notKept);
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
  MVCheck(@"request: Mock This Answer asks for a rule of the request chosen", [sent.lastObject isEqual:mock], [sent.lastObject description]);
  [pane show:@{@"op": @"network",
               @"rule": @"\"a.test/x\" status=200 body=ok",
               @"fields": @{@"host": @"a.test", @"path": @"/x", @"status": @"200", @"body": @"ok"}}];
  MVCheck(@"request: and the rule opens under the rules in its fields, to be added or changed", !pane.rules.hidden && pane.rules.editing && pane.rules.fromRequest && [pane.rules.form.line isEqual:@"\"a.test/x\" status=200 body=ok"] && [pane.rules.form.fields isEqual:(@{@"host": @"a.test", @"path": @"/x", @"status": @"200", @"body": @"ok"})], pane.rules.form.fields.description);
  [sent removeAllObjects];
  [window pokeClick:@"networkRuleSave"];
  MVPump(0.1);
  NSDictionary *made = @{@"op": @"control",
                         @"name": @"networkRuleSave",
                         @"fields": @{@"host": @"a.test", @"path": @"/x", @"status": @"200", @"body": @"ok"}};
  MVCheck(@"request: added, it is sent as a new rule, and the person is back at the request", [sent.lastObject isEqual:made] && pane.rules.hidden && [list.selected.key isEqual:@"7"] && pane.detail.length, [sent.lastObject description]);
  [pane show:@{@"op": @"network",
               @"rule": @"\"a.test/x\" status=200 body=ok",
               @"fields": @{@"host": @"a.test"}}];
  [window pokeClick:@"networkRuleCancel"];
  MVPump(0.1);
  [window pokeClick:@"networkShowRequests"];
  MVPump(0.1);
  MVCheck(@"capture: the requests stand first, and the rules in their place when asked for", pane.rules.hidden && !list.hidden, nil);
  // a probe's requests are read again every 3 s; past the most a read holds, the oldest go and every place moves
  MVPokeListRow(list, @"POST /pay");
  MVPump(0.1);
  [pane show:probing(@[request(8, @"POST", @"https://b.test/pay", 500, 9), request(9, @"GET", @"https://a.test/z", 200, 9)], @{})];
  MVCheck(@"request: the one chosen stays open as requests come and go", [pane.detail hasPrefix:@"POST https://b.test/pay"] && [list.selected.key isEqual:@"8"], pane.detail);
}

/// A capture that ended: its list and the filter stay, and what needs a capture that runs is off, with why.
static void checkStopped(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *left = @[request(7, @"GET", @"https://a.test/x", 200, 3), request(8, @"POST", @"https://b.test/pay", 500, 9)];
  NSButton *go = [pane valueForKey:@"_go"], *more = [pane valueForKey:@"_more"], *actions = MVFindControl(pane, @"networkActions");
  NSTextField *state = [pane valueForKey:@"_state"];
  [pane show:probing(left, @{})];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"ways": @[@"probe"],
               @"entries": left,
               @"total": @2}];
  MVCheck(@"stopped: the requests stay with the words that narrow them, and the row says when it stopped and offers Start", pane.rows.count == 2 && MVStands(pane.filter, MVNetworkTop(pane)) && [state.stringValue hasPrefix:MVFormat(@"Stopped at %@", @[@""])] && [state.stringValue hasSuffix:@" · 2 requests"] && [go.title isEqual:MVWord(@"Start")] && MVStands(go, [pane valueForKey:@"_captureRow"]), state.stringValue);
  pane.filter.words = @"pay";
  MVCheck(@"stopped: and those words still narrow the list", [titles(pane) isEqual:@"POST /pay"], titles(pane));
  MVPokeListRow([pane valueForKey:@"_list"], @"POST /pay");
  MVPump(0.1);
  [sent removeAllObjects];
  [pane choose:@"networkSave"];
  [pane choose:@"networkReal"];
  MVCheck(@"stopped: what reads the capture is off, asks for nothing, and the pane says why; its list is still ordered by host or time", !MVNetworkOffers(pane, @"networkCurl") && [actions.toolTip isEqual:MVWord(@"The capture ended: search still works; copy, mock and save need it running")] && more.enabled && sent.count == 0 && !pane.real && [pane.note hasPrefix:MVWord(@"The capture has ended.")] && [more.toolTip isEqual:MVWord(@"The capture ended: search still works; copy, mock and save need it running")] && [pane.detail hasPrefix:@"POST https://b.test/pay"] && [pane.detail hasSuffix:MVWord(@"The capture has ended, and the headers and bodies it kept went with it.")], [NSString stringWithFormat:@"%@ | %@", sent, pane.note]);
  MVLook(window, @"stopped");
  MVCheck(@"stopped: its note comes in the window's own size, the list and the request under it", NSHeight(pane.home.frame) < 1000 && NSHeight([[pane valueForKey:@"_split"] frame]) > 300, NSStringFromRect(pane.home.frame));
  pane.filter.words = @"";
  [pane show:probing(left, @{})];
  MVCheck(@"stopped: a capture that runs again has them back", more.enabled && !pane.note.length && MVNetworkOffers(pane, @"networkCurl") && !actions.toolTip && MVStands(actions, pane), pane.note);
  [pane show:@{@"op": @"network",
               @"capturing": @"bytes",
               @"since": @1793000000000,
               @"entries": @[@{@"direction": @"Received",
                               @"host": @"uid 10123",
                               @"bytes": @2048}]}];
  MVCheck(@"network: a count stands as a row too, with Refresh where nothing reads it by itself, and no speed or sections", [pane.rows[0].title isEqual:@"Received · uid 10123"] && MVStands([pane valueForKey:@"_again"], MVNetworkTop(pane)) && [[pane valueForKey:@"_throttle"] isHidden] && [[pane valueForKey:@"_sections"] isHidden], pane.rows[0].title);
}

void MVCheckNetwork(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkStart(window, pane, sent);
  checkCapture(window, pane, sent);
  checkList(window, pane, sent);
  checkRows(window, pane);
  MVCheckNetworkTable(window, pane);
  checkRequest(window, pane, sent);
  MVCheckNetworkActs(window, pane, sent);
  MVCheckNetworkRules(window, pane, sent);
  [window pokeClick:@"networkShowRequests"];
  MVPump(0.1);
  checkStopped(window, pane, sent);
  MVCheckNetworkFits(window, pane);
  MVCheckNetworkShared(window, pane, sent);
  MVCheckNetworkMessages(window, pane, sent);
  MVCheckNetworkHeld(window, pane, sent);
}
