// What is done to one request in the Network window, from one list: its card's Actions, a row's menu and the menu bar's
// Network menu, each sent as an agent's op takes it; a request in a window of its own; two compared in a sheet; a JSON
// body's shape; File's HAR items; and each in time with 2,000 requests listed.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "Toast.h"
#import "Window.h"
#import "Words.h"

static NSDictionary *request(NSInteger number, NSString *method, NSString *url, NSInteger status) {
  return @{@"id": @(number),
           @"method": method,
           @"url": url,
           @"status": @(status),
           @"ms": @(number)};
}

/// The parts the parent gives of one request, its answer a JSON body with its shape.
static NSDictionary *partsOf(NSDictionary *entry, NSString *body, NSString *_Nullable shape) {
  NSMutableDictionary *parts = [@{@"id": entry[@"id"],
                                  @"lines": @[],
                                  @"request": entry,
                                  @"kept": @YES,
                                  @"requestHeaders": @[],
                                  @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
                                  @"responseBody": body,
                                  @"responseBodySize": @(body.length)} mutableCopy];
  if (shape) parts[@"responseShape"] = shape;
  return parts;
}

/// A request chosen in the list, as a click on its row chooses it.
static void choose(MVNetworkPane *pane, NSString *key) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKey:key];
  list.onSelect(list.selected);
}

/// The item of that name in a menu.
static NSInteger itemNamed(NSMenu *menu, NSString *name) {
  return [menu.itemArray indexOfObjectPassingTest:^BOOL(NSMenuItem *item, __unused NSUInteger at, __unused BOOL *stop) {
    return [item.identifier isEqual:name];
  }];
}

BOOL MVNetworkOffers(MVNetworkPane *pane, NSString *name) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:name action:NULL keyEquivalent:@""];
  item.identifier = name;
  return [(id<NSMenuItemValidation>)pane validateMenuItem:item];
}

/// A menu's items as a person reads them, a line for a line between groups: each by its deed's name, words and key.
static NSArray<NSString *> *itemsOf(NSMenu *menu) {
  NSMutableArray<NSString *> *items = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray)
    if (item.isSeparatorItem) [items addObject:@"—"];
    else if (item.identifier.length) [items addObject:[NSString stringWithFormat:@"%@ %@ %@ %lu", item.identifier, item.title, item.keyEquivalent, (unsigned long)item.keyEquivalentModifierMask]];
  return items;
}

/// The same deeds in the card's Actions, a row's menu and the menu bar's Network menu, by one list; and each, chosen in
/// the card, sent as the op an agent calls takes it, as real as the window shows.
static void checkOneList(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSPopUpButton *actions = (NSPopUpButton *)MVFindControl(card, @"networkActions");
  NSMutableArray<NSString *> *pulled = [itemsOf(actions.menu) mutableCopy];
  // a pull-down's first item is its title
  if (pulled.count) [pulled removeObjectAtIndex:0];
  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, pane);
  // the Network menu's deeds, before More's and a tree's copies under them
  NSArray<NSString *> *barred = itemsOf([bar itemWithTitle:MVWord(@"Network")].submenu);
  barred = [barred subarrayWithRange:NSMakeRange(0, MIN(pulled.count, barred.count))];
  // a row's menu is made as it opens, for the row a right click came down on
  NSPoint at = [list pointOfRow:[[list.rows valueForKey:@"key"] indexOfObject:list.selected.key]];
  NSEvent *right = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:pane.home.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  [list.tableView menuForEvent:right];
  [(id<NSMenuDelegate>)pane menuNeedsUpdate:list.rowMenu];
  NSArray<NSString *> *rowed = itemsOf(list.rowMenu);
  // and closed, as a person's click elsewhere closes it: the row it was opened on is outlined no more
  [list.tableView didCloseMenu:list.rowMenu withEvent:right];
  NSString *keys = [[barred filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"NOT SELF ENDSWITH ' 0' AND SELF != '—'"]] componentsJoinedByString:@" | "];
  MVCheck(@"actions: the card's Actions, a row's menu and the menu bar's Network menu offer the same deeds, each by name and key, in one order", pulled.count == MVNetworkDeedNames().count + 3 && [pulled isEqual:barred] && [rowed isEqual:barred] && [actions.itemTitles.firstObject isEqual:MVWord(@"Actions")], [NSString stringWithFormat:@"%@ ; %@", [pulled componentsJoinedByString:@" | "], [rowed componentsJoinedByString:@" | "]]);
  MVCheck(@"actions: Open in Window, Compare, Copy as cURL and Repeat have keys", [keys containsString:@"networkRequestWindow"] && [keys containsString:@"networkCompare"] && [keys containsString:@"networkCurl"] && [keys containsString:@"networkRepeat "], keys);
  // each copy as the op makes it, real values asked for as the window shows them
  [pane choose:@"networkReal"];
  [actions.menu update];
  NSString *titled = [actions.menu itemAtIndex:itemNamed(actions.menu, @"networkFetch")].title;
  [sent removeAllObjects];
  for (NSString *name in @[@"networkFetch", @"networkUrlSession"]) [actions.menu performActionForItemAtIndex:itemNamed(actions.menu, name)];
  MVCheck(@"actions: Copy as fetch and as URLSession ask for the request chosen, real where real values show, and say so", [titled isEqual:MVWord(@"Copy as fetch with Real Values")] && [sent isEqual:(@[@{@"op": @"control",
                                                                                                                                                                                                            @"name": @"networkFetch",
                                                                                                                                                                                                            @"id": @7,
                                                                                                                                                                                                            @"real": @YES},
                                                                                                                                                                                                          @{@"op": @"control",
                                                                                                                                                                                                            @"name": @"networkUrlSession",
                                                                                                                                                                                                            @"id": @7,
                                                                                                                                                                                                            @"real": @YES}])],
          [NSString stringWithFormat:@"%@ %@", titled, sent]);
  [pane choose:@"networkReal"];
  [pane show:@{@"op": @"network", @"copy": @"await fetch(\"https://a.test/x\", {\n  \"method\": \"GET\"\n});"}];
  MVCheck(@"actions: and what the parent gives is copied", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] hasPrefix:@"await fetch("], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
}

/// A reason as long as a server may give: whole, on as many lines as it needs, and selectable.
static void checkReason(MVWindow *window, MVNetworkPane *pane) {
  NSString *lost = @"The network connection was lost while the server was still sending its answer, after 30 s of waiting for its next byte";
  NSMutableDictionary *failed = [request(9, @"GET", @"https://a.test/slow", 0) mutableCopy];
  failed[@"error"] = lost;
  [pane show:MVNetworkProbing(@[request(7, @"GET", @"https://a.test/x", 200), request(8, @"POST", @"https://b.test/pay", 500), failed])];
  choose(pane, @"9");
  MVPump(0.1);
  [pane.home layoutIfNeeded];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  MVCutWords(card, pane, cut);
  MVLook(window, @"request-long-reason");
  MVCheck(@"card: a long reason stands whole on lines of its own, with nothing cut", [card.head containsString:lost] && !cut.count, [cut componentsJoinedByString:@" | "]);
}

/// Two requests chosen are compared by the parent, as an agent's `diff=` does, and the lines stand in a sheet.
static void checkCompare(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  choose(pane, @"7");
  BOOL one = MVNetworkOffers(pane, @"networkCompare");
  [list selectKeys:@[@"8", @"7"]];
  [sent removeAllObjects];
  [pane choose:@"networkCompare"];
  MVCheck(@"compare: two chosen are compared, the earlier as what was, and one alone is not", !one && [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                  @"name": @"networkCompare",
                                                                                                                                  @"id": @8,
                                                                                                                                  @"diff": @7})],
          sent.description);
  NSArray *lines = @[@"7 → 8: 3 differ", @"address: \"GET https://a.test/x\" → \"POST https://b.test/pay\"", @"status: 200 → 500", @"response.token: \"•••\" → \"•••\""];
  [pane show:@{@"op": @"network",
               @"compare": @{@"id": @8, @"diff": @7, @"lines": lines}}];
  NSWindow *sheet = pane.home.attachedSheet;
  NSTextView *text = MVFindText(sheet.contentView, @"networkCompareLines");
  MVLook(window, @"compare");
  NSString *want = [NSString stringWithFormat:@"%@\n\n%@\n", lines[0], [[lines subarrayWithRange:NSMakeRange(1, lines.count - 1)] componentsJoinedByString:@"\n"]];
  MVCheck(@"compare: the lines stand in a sheet on the window, as the parent gave them", [sheet.identifier isEqual:@"networkCompare"] && [text.string isEqual:want], text.string);
  [window pokeClick:@"networkCompareDone"];
  MVPump(0.1);
  MVCheck(@"compare: Done closes it", !pane.home.attachedSheet, nil);
  choose(pane, @"7");
}

/// A JSON body as it was sent or as its shape, a person's choice that holds from one request to the next.
static void checkShape(MVWindow *window, MVNetworkPane *pane) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSString *shape = @"{token: string, items: [1 × {id: number}], ok: boolean}";
  choose(pane, @"7");
  [pane show:@{@"op": @"network", @"detail": partsOf(request(7, @"GET", @"https://a.test/x", 200), @"{\"token\":\"•••\",\"items\":[{\"id\":1}],\"ok\":true}", shape)}];
  [window pokeClick:@"networkResponse"];
  [window pokeClick:@"networkShape"];
  MVPump(0.1);
  MVLook(window, @"request-shape");
  NSString *shown = card.shown;
  choose(pane, @"8");
  [pane show:@{@"op": @"network", @"detail": partsOf(request(8, @"POST", @"https://b.test/pay", 500), @"{\"error\":\"down\"}", @"{error: string}")}];
  NSString *next = card.shown;
  [window pokeClick:@"networkBody"];
  MVPump(0.1);
  NSString *body = card.shown;
  [pane show:@{@"op": @"network", @"detail": partsOf(request(8, @"POST", @"https://b.test/pay", 500), @"down", nil)}];
  BOOL plain = MVFindControl(card, @"networkShape").isHiddenOrHasHiddenAncestor;
  MVCheck(@"shape: a JSON body is read as its shape where a person chose it, from one request to the next, and as it was sent again; a body with none offers none", [shown isEqual:shape] && [next isEqual:@"{error: string}"] && [body hasPrefix:@"{\n  \"error\""] && plain, [NSString stringWithFormat:@"%@ | %@ | %@", shown, next, body]);
}

/// A request in a window of its own: named by its method and path, asked for whole, told its parts, asked for again as
/// real values show, and closed as the list becomes a file's.
static void checkOwnWindow(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  choose(pane, @"8");
  [sent removeAllObjects];
  [pane choose:@"networkRequestWindow"];
  NSWindow *own = [pane.requestWindows objectForKey:@"8"];
  NSDictionary *asked = @{@"op": @"control",
                          @"name": @"networkDetail",
                          @"id": @8};
  MVCheck(@"window: a request opens in a window of its own, named by its method and path, and is asked for whole", own.isVisible && [own.title isEqual:@"POST /pay"] && [sent containsObject:asked], [NSString stringWithFormat:@"%@ %@", own.title, sent]);
  choose(pane, @"7");
  [pane show:@{@"op": @"network", @"detail": partsOf(request(8, @"POST", @"https://b.test/pay", 500), @"{\"error\":\"down\"}", @"{error: string}")}];
  MVNetworkDetailView *card = nil;
  for (NSView *view in own.contentView.subviews)
    if ([view isKindOfClass:MVNetworkDetailView.class]) card = (MVNetworkDetailView *)view;
  [own layoutIfNeeded];
  if (getenv("APPDYNO_NETPANE_LOOK")) MVWriteWindow(own, [@(getenv("APPDYNO_NETPANE_LOOK")) stringByAppendingPathComponent:@"request-window.png"]);
  MVCheck(@"window: its parts go to it by its id, while the card beside the list shows another", [card.head hasPrefix:@"500 | "] && [card.text containsString:@"down"] && [pane.detail containsString:@"https://a.test/x"] && ![pane.detail containsString:@"down"], card.text);
  [sent removeAllObjects];
  [pane choose:@"networkReal"];
  MVCheck(@"window: real values shown, it is asked for again as it was sent", [sent containsObject:@{@"op": @"control",
                                                                                                     @"name": @"networkDetail",
                                                                                                     @"id": @8,
                                                                                                     @"real": @YES}],
          sent.description);
  [pane choose:@"networkReal"];
  [pane show:@{@"op": @"network",
               @"har": @"other.har",
               @"entries": @[request(0, @"GET", @"https://h.test/", 200)]}];
  MVPump(0.05);
  MVCheck(@"window: a HAR opened over the list closes it: its requests are no request of the file", !own.isVisible && !pane.requestWindows.count, nil);
  [pane show:MVNetworkProbing(@[request(7, @"GET", @"https://a.test/x", 200), request(8, @"POST", @"https://b.test/pay", 500)])];
}

/// File's Save HAR…, under File's own Open…, which takes a HAR file in; the Network menu before Window, with More's items
/// and a JSON tree's copies after the request's; and none of it left once the window resigns.
static void checkFile(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMenu *bar = MVMainMenu(nil);
  NSArray *before = itemsOf([bar itemWithTitle:MVWord(@"File")].submenu);
  MVNetworkMenuJoin(bar, pane);
  NSMenu *file = [bar itemWithTitle:MVWord(@"File")].submenu;
  NSInteger network = [bar indexOfItemWithTitle:MVWord(@"Network")], windows = [bar indexOfItemWithTitle:MVWord(@"Window")];
  NSArray *more = [[(NSMenu *)[pane valueForKey:@"_menu"] itemArray] valueForKey:@"identifier"];
  NSArray *deeds = [[bar itemAtIndex:network].submenu.itemArray valueForKey:@"identifier"];
  BOOL twins = [deeds containsObject:@"networkClear"] && [deeds containsObject:@"networkByTime"] && [deeds containsObject:@"copyValue"] && [deeds containsObject:@"copyPath"];
  BOOL joined = [file indexOfItemWithTitle:MVWord(@"Open…")] >= 0 && [file indexOfItemWithTitle:MVWord(@"Save HAR…")] > [file indexOfItemWithTitle:MVWord(@"Open…")] && network == windows - 1 && ![more containsObject:@"networkSave"] && twins;
  MVNetworkMenuLeave(bar);
  MVCheck(@"file: Save HAR… stands in File while the window is key, out of More, the Network menu before Window with More's items and a tree's copies, and both leave with it", joined && [itemsOf([bar itemWithTitle:MVWord(@"File")].submenu) isEqual:before] && [bar indexOfItemWithTitle:MVWord(@"Network")] < 0, [file.itemArray valueForKey:@"title"]);
  [sent removeAllObjects];
  [pane saveHarTo:@"/Users/someone/run.har"];
  MVCheck(@"file: Save HAR… sends where the person chose", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkSave", @"file": @"/Users/someone/run.har"})], sent.description);
}

/// With 2,000 requests listed and two of them chosen: the list read again, Actions made ready, a request opened in a
/// window of its own and two compared, each in one pass of the main thread under 100 ms.
static void checkTimes(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < 2000; i++) [many addObject:request(3000 + i, @"GET", [NSString stringWithFormat:@"https://api.test/v1/items/%ld", (long)i], 200)];
  [pane show:MVNetworkProbing(many)];
  MVPumpUntil(5, ^BOOL {
    return list.tableView.numberOfRows >= 2000;
  });
  [list selectKeys:@[@"3100", @"4900"]];
  NSArray<MVRow *> *rows = list.rows;
  NSWindow *home = pane.home;
  double read = MVNetworkTimed(home, ^{
    list.rows = rows;
  });
  NSPopUpButton *actions = (NSPopUpButton *)MVFindControl([pane valueForKey:@"_detailView"], @"networkActions");
  double ready = MVNetworkTimed(home, ^{
    [actions.menu update];
  });
  double opened = MVNetworkTimed(home, ^{
    [pane choose:@"networkRequestWindow"];
  });
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:@"3100 → 4900: 22 differ"];
  for (NSInteger i = 0; i < 22; i++) [lines addObject:[NSString stringWithFormat:@"response.items[%ld].price: %ld → %ld", (long)i, (long)i, (long)i + 1]];
  // shown as a person gets it, its sheet sliding in: each frame of the slide a pass of the main thread, the longest held
  NSString *passes = nil;
  double compared = MVLongestHold(0.5, ^{ [pane show:@{@"op": @"network",
                                                       @"compare": @{@"id": @4900, @"diff": @3100, @"lines": lines}}]; }, &passes);
  if (home.attachedSheet) [home endSheet:home.attachedSheet];
  MVCheck(@"actions: with 2,000 requests, two chosen stay chosen as the list is read again", [list.selectedKeys isEqual:(@[@"3100", @"4900"])], [list.selectedKeys componentsJoinedByString:@","]);
  MVJudgeTime(@"speed: with 2,000 requests, the list read again, Actions, a window of its own and a comparison each hold the main thread under 100 ms", MAX(MAX(read, ready), MAX(opened, compared)) < 100, [NSString stringWithFormat:@"read again %.1f ms, Actions %.1f ms, own window %.1f ms; compared, passes: %@", read, ready, opened, passes]);
  [pane closeRequests];
  [pane show:MVNetworkProbing(@[])];
}

void MVCheckNetworkActs(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:MVNetworkProbing(@[request(7, @"GET", @"https://a.test/x", 200), request(8, @"POST", @"https://b.test/pay", 500)])];
  choose(pane, @"7");
  MVPump(0.1);
  checkOneList(pane, sent);
  checkReason(window, pane);
  checkCompare(window, pane, sent);
  checkShape(window, pane);
  checkOwnWindow(pane, sent);
  checkFile(pane, sent);
  checkTimes(pane);
  // the toast a copy left is gone, as its few seconds take it from a person's window, faded out and taken away
  MVToastView *toast = MVToastOf(pane.home);
  [toast leave];
  MVPumpUntil(1, ^BOOL {
    return !toast.superview;
  });
  [pane show:MVNetworkProbing(@[request(7, @"GET", @"https://a.test/x?token=•••", 200), request(8, @"POST", @"https://b.test/pay", 500)])];
}
