// The card of the request chosen in the Network pane, in a window kept behind.
#import "SelfTestNetworkCard.h"
#import "NetworkCard.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

NSTextView *_Nullable MVFindText(NSView *view, NSString *name) {
  if ([view isKindOfClass:NSTextView.class] && [view.identifier isEqual:name]) return (NSTextView *)view;
  for (NSView *child in view.subviews) {
    NSTextView *found = MVFindText(child, name);
    if (found) return found;
  }
  return nil;
}

NSView<MVCardPage> *MVNetworkPageOf(MVNetworkDetailView *card, NSString *tab) {
  return [card valueForKey:@"_pages"][tab];
}

void MVNetworkChooseTab(MVNetworkDetailView *card, NSString *tab) {
  [MVFindControl(card, tab) performClick:nil];
}

/// The card of the request chosen: its head, how its time was spent, one section at a time, and a window of its own.
/// A request that failed says in Response what came back, by the facts its head says how it ended by: an answer cut off
/// shows what arrived and says it was cut off; with nothing back, or no server reached, it says that in its place.
static void checkEnds(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSString * (^ended)(NSDictionary *, NSString *) = ^(NSDictionary *request, NSString *body) {
    NSMutableDictionary *failed = [parts mutableCopy];
    failed[@"request"] = request;
    failed[@"responseBody"] = body;
    failed[@"responseBodySize"] = body ? @6144 : nil;
    [pane show:@{@"op": @"network", @"detail": failed}];
    [window pokeClick:@"networkResponse"];
    MVPump(0.05);
    return card.shown;
  };
  NSString *arrived = @"{\"items\": [{\"id\": 1, \"name\": \"Ada\"}, {\"id\": 2, \"na";
  NSString *cut = ended(@{@"id": @7,
                          @"method": @"GET",
                          @"url": @"https://a.test/x",
                          @"status": @200,
                          @"ms": @30012,
                          @"bytes": @6144,
                          @"error": @"The network connection was lost.",
                          @"code": @-1005},
                        arrived);
  NSString *cutKind = ((MVBodyView *)MVNetworkPageOf(card, @"networkResponse")).kind, *cutHead = card.head;
  MVLook(window, @"request-cut-off");
  MVCheck(@"card: an answer cut off shows in Response what arrived and says it was cut off, its head the status that came, that it was cut off and why", [cut isEqual:arrived] && [cutKind hasPrefix:[MVWord(@"Cut off") stringByAppendingString:@" · "]] && [cutHead hasPrefix:[@"200 OK · Cut off | Connection lost · " stringByAppendingString:MVNetworkTook(30012)]] && [cutHead hasSuffix:@" | The network connection was lost."], [NSString stringWithFormat:@"%@ | %@ | %@", cut, cutKind, cutHead]);
  NSString *headers = ended(@{@"id": @7,
                              @"method": @"GET",
                              @"url": @"https://a.test/x",
                              @"status": @200,
                              @"ms": @30012,
                              @"bytes": @0,
                              @"error": @"The request timed out.",
                              @"code": @-1001},
                            nil);
  NSString *nothing = ended(@{@"id": @7,
                              @"method": @"GET",
                              @"url": @"https://a.test/x",
                              @"status": @0,
                              @"ms": @60000,
                              @"error": @"The request timed out.",
                              @"code": @-1001},
                            nil);
  NSString *unreached = ended(@{@"id": @7,
                                @"method": @"GET",
                                @"url": @"https://a.test/x",
                                @"status": @0,
                                @"ms": @2,
                                @"error": @"The Internet connection appears to be offline.",
                                @"code": @-1009},
                              nil);
  NSString *unknown = ended(@{@"id": @7,
                              @"method": @"GET",
                              @"url": @"https://a.test/x",
                              @"status": @0,
                              @"ms": @2,
                              @"error": @"socket hang up"},
                            nil);
  MVCheck(@"card: one cut off after its headers, one with nothing back and one that reached no server each say so in Response, by the transport's number and never by its words", [headers isEqual:MVWord(@"Its answer began and was cut off, and none of its body came.")] && [nothing isEqual:MVWord(@"Nothing came back before it ended.")] && [unreached isEqual:MVWord(@"It never reached a server.")] && [unknown isEqual:nothing], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", headers, nothing, unreached, unknown]);
  [pane show:@{@"op": @"network", @"detail": parts}];
}

void MVCheckNetworkCard(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSView *row = [pane valueForKey:@"_scope"], *listCard = [pane valueForKey:@"_list"];
  [pane show:@{@"op": @"network", @"detail": parts}];
  // a figure and its unit stay on one line, by a space that does not break
  NSString *plain = [card.head stringByReplacingOccurrencesOfString:@"\u00A0" withString:@" "];
  [window pokeClick:@"networkTiming"];
  MVPump(0.05);
  NSString *spent = [card.shown stringByReplacingOccurrencesOfString:@"\u00A0" withString:@" "];
  MVCheck(@"card: its head says how the request ended, what was done to it, its method and path and its host, and Timing how its time was spent", [plain isEqual:@"200 OK | Answered by a rule · 3 ms | GET /x | a.test"] && [spent hasPrefix:@"DNS 1 ms"] && [spent containsString:@"Connect 2 ms"] && [spent containsString:@"Wait 5 ms"] && [spent containsString:@"Receive 1.25 s"], [NSString stringWithFormat:@"%@ / %@", plain, spent]);
  [window pokeClick:@"networkResponse"];
  // one a rule's set= changed, with what of the rule it could not set, in the row and in the card's head
  NSDictionary *changed = @{@"id": @9,
                            @"method": @"GET",
                            @"url": @"https://a.test/y",
                            @"status": @200,
                            @"ms": @4,
                            @"how": @"changed",
                            @"unset": @"its body has no data.title"};
  NSString *english = MVNetworkRow(changed, 0).detail;
  MVTestTurkish(YES);
  NSString *turkish = MVNetworkRow(changed, 0).detail;
  MVTestTurkish(NO);
  MVCheck(@"rows: a request a rule changed says so, and what of the rule it could not set and why, in Turkish too", [english hasSuffix:[NSString stringWithFormat:@"%@ · %@", MVWord(@"Changed by a rule"), MVFormat(@"Not set: %@", @[MVSentence(@"its body has no data.title")])]] && [turkish hasSuffix:@"Bir kural değiştirdi · Yazılmadı: gövdesinde data.title yok"], [NSString stringWithFormat:@"%@ | %@", english, turkish]);
  NSMutableDictionary *notSet = [parts mutableCopy];
  notSet[@"request"] = changed;
  [pane show:@{@"op": @"network", @"detail": notSet}];
  MVCheck(@"card: its head says what of the rule it could not set", [card.head containsString:MVFormat(@"Not set: %@", @[MVSentence(@"its body has no data.title")])], card.head);
  // a rule passed over, as it asks what a body holds that could not be read
  NSString *passed = MVWord(@"A rule could not look in its body: over 4 MB, or sent in a way that cannot be read whole");
  NSDictionary *unasked = @{@"id": @9,
                            @"method": @"POST",
                            @"url": @"https://a.test/y",
                            @"status": @200,
                            @"ms": @4,
                            @"unasked": @"r1"};
  notSet[@"request"] = unasked;
  [pane show:@{@"op": @"network", @"detail": notSet}];
  MVCheck(@"card: a rule that could not look in the body is said in the row and in the card's head, after how it ended", [MVNetworkRow(unasked, 0).detail hasSuffix:passed] && [card.head hasPrefix:[@"200 OK | " stringByAppendingString:MVNetworkTook(4)]] && [card.head containsString:passed], card.head);
  [pane show:@{@"op": @"network", @"detail": parts}];
  MVCheck(@"card: what a rule answered opens on what came back, set out to be read", [card.tab isEqual:@"networkResponse"] && [card.shown isEqual:@"error: \"down\""], card.shown);
  [window pokeClick:@"networkHeaders"];
  MVPump(0.1);
  NSString *headers = [NSString stringWithFormat:@"%@ 1\nContent-Type: application/json\n%@ 1\nAuthorization: %@", MVWord(@"Response"), MVWord(@"Request"), MVWord(@"Hidden")];
  MVCheck(@"card: its headers stand each under whose they are, a name and its value, a hidden one hidden", [card.tab isEqual:@"networkHeaders"] && [card.shown isEqual:headers], card.shown);
  // the list is read again every few seconds: the tab a person chose, and what they selected in it, stay
  NSTableView *well = (NSTableView *)MVViewNamed(card, @"networkHeaderRows");
  [well selectRowIndexes:[NSIndexSet indexSetWithIndex:3] byExtendingSelection:NO];
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[@{@"id": @7,
                               @"method": @"GET",
                               @"url": @"https://a.test/x",
                               @"status": @200,
                               @"ms": @3,
                               @"how": @"mocked"},
                             @{@"id": @8,
                               @"method": @"POST",
                               @"url": @"https://b.test/pay",
                               @"status": @500,
                               @"ms": @9}]}];
  pane.filter.words = @"x";
  pane.filter.words = @"";
  MVCheck(@"card: read again, and the list narrowed and widened, it keeps its tab, its words and what was selected in them", [card.tab isEqual:@"networkHeaders"] && [card.shown isEqual:headers] && well.selectedRow == 3, [NSString stringWithFormat:@"%@ %ld", card.tab, (long)well.selectedRow]);
  [window pokeClick:@"networkRequest"];
  MVPump(0.1);
  MVCheck(@"card: a tab with nothing in it says why", [card.shown isEqual:MVWord(@"It sent no body.")], card.shown);
  NSMutableDictionary *bare = [parts mutableCopy];
  bare[@"kept"] = @NO;
  [pane show:@{@"op": @"network", @"detail": bare}];
  MVCheck(@"card: one whose headers and bodies were not kept says so in their place, and what to do", [card.shown isEqual:MVWord(@"Its headers and bodies were not kept. Start a capture with them kept to read them.")], card.shown);
  [pane show:@{@"op": @"network", @"detail": parts}];
  [window pokeClick:@"networkResponse"];
  MVPump(0.1);
  MVLook(window, @"request");
  MVCheck(@"card: it stands beside the list at a width to read in, the row it belongs to in sight beside it", MVStands(card, pane) && MVStands(listCard, pane) && NSMinX([card convertRect:card.bounds toView:pane]) >= NSMaxX([listCard convertRect:listCard.bounds toView:pane]) && NSWidth(card.frame) >= 400 && NSHeight(card.frame) >= 400 && list.selected, NSStringFromRect(card.frame));
  list.onKey(@"open");
  MVPump(0.1);
  NSWindow *own = [[pane valueForKey:@"requestWindows"] objectForKey:@"7"];
  MVCheck(@"card: Return in the list opens the request in a window of its own, named by its method and path, the card beside the list staying", own.isVisible && [own.title isEqual:@"GET /x"] && [own.subtitle isEqual:@"a.test"] && MVStands(card, pane) && MVStands(listCard, pane) && MVStands(row, MVNetworkTop(pane)) && [list.selected.key isEqual:@"7"], own.title);
  [own close];
  MVPump(0.05);
  checkEnds(window, pane, parts);
  MVCheckNetworkFields(window, pane, parts);
  MVCheckNetworkHead();
  MVCheckNetworkTabs();
  MVCheckNetworkOpens();
  MVCheckNetworkChanges();
  MVCheckNetworkViews(window, pane, parts);
}

/// A request's card in the window of its own.
static MVNetworkDetailView *_Nullable ownCard(MVNetworkPane *pane, NSString *key) {
  for (NSView *view in pane.requestWindows[key].contentView.subviews)
    if ([view isKindOfClass:MVNetworkDetailView.class]) return (MVNetworkDetailView *)view;
  return nil;
}

/// All a card shows and copies: its head, the address under the pointer there, its words and the page drawn in it.
static NSString *allOf(MVNetworkDetailView *_Nullable card) {
  if (!card) return @"";
  return [@[card.head ?: @"", MVViewNamed(card, @"networkTitle").toolTip ?: @"", card.text ?: @"", card.shown ?: @""] componentsJoinedByString:@" "];
}

/// Real values go from every card as the capture they showed in ends: the pane's own button no longer says they show, and
/// a request in a window of its own went on showing them. Asked for again, hidden, where the capture was kept; its address,
/// and why it failed, as the list had them, where it was not.
static void checkRealEnds(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSDictionary *of = @{@"id": @41,
                       @"method": @"GET",
                       @"url": @"https://a.test/kept/•••",
                       @"error": @"no answer from •••",
                       @"ms": @3};
  NSDictionary *sentAs = @{@"id": @41,
                           @"method": @"GET",
                           @"url": @"https://a.test/kept/s3cret-path",
                           @"error": @"no answer from s3cret-host",
                           @"ms": @3};
  NSDictionary *real = @{@"id": @41,
                         @"kept": @YES,
                         @"request": sentAs,
                         @"requestHeaders": @[],
                         @"responseHeaders": @[@{@"name": @"X-Session", @"value": @"s3cret-of-41"}],
                         @"responseBody": @"{\"session\":\"s3cret-of-41\"}"};
  // kept past its end, and not; and not, with the request out of the list by then, as an older one's window is
  NSArray<NSString *> *ends = @[@"kept", @"not kept", @"not kept, nor listed"];
  for (NSString *end in ends) {
    NSNumber *kept = @([end isEqual:@"kept"]);
    [pane show:@{@"op": @"network",
                 @"capturing": @"probe",
                 @"since": @1793000000000,
                 @"bodies": @YES,
                 @"entries": @[of]}];
    MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /kept/•••");
    MVPump(0.1);
    [pane choose:@"networkRequestWindow"];
    [pane choose:@"networkReal"];
    [pane show:@{@"op": @"network", @"detail": real}];
    MVNetworkDetailView *beside = [pane valueForKey:@"_detailView"], *own = ownCard(pane, @"41");
    for (MVNetworkDetailView *card in own ? @[beside, own] : @[]) MVNetworkChooseTab(card, @"networkResponse");
    NSWindow *window = pane.requestWindows[@"41"];
    BOOL shown = [own.shown containsString:@"s3cret"] && [beside.shown containsString:@"s3cret"] && [window.title containsString:@"s3cret"];
    [sent removeAllObjects];
    [pane show:@{@"op": @"network",
                 @"capturing": @NO,
                 @"was": @"probe",
                 @"kept": kept,
                 @"bodies": kept,
                 @"ways": @[@"probe"],
                 @"entries": [end isEqual:ends.lastObject] ? @[] : @[of],
                 @"total": @1}];
    MVPump(0.05);
    NSString *left = [NSString stringWithFormat:@"%@ | %@ | %@", window.title, allOf(own), beside.hidden ? @"closed" : allOf(beside)];
    BOOL asked = [sent containsObject:@{@"op": @"control",
                                        @"name": @"networkDetail",
                                        @"id": @41}];
    MVCheck([NSString stringWithFormat:@"%@: real values go from each card as the capture ends, and what was kept is asked for again, hidden", end], shown && !pane.real && ![left containsString:@"s3cret"] && asked == kept.boolValue, [NSString stringWithFormat:@"shown %d, %@, sent %@", shown, left, sent]);
    [pane.requestWindows[@"41"] close];
    MVPump(0.05);
  }
  // turned off while the capture runs, whose list has let the request go: it may have no answer
  NSMutableDictionary *runs = [@{@"op": @"network",
                                 @"capturing": @"probe",
                                 @"since": @1793000000000,
                                 @"bodies": @YES,
                                 @"entries": @[of]} mutableCopy];
  [pane show:runs];
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /kept/•••");
  MVPump(0.1);
  [pane choose:@"networkRequestWindow"];
  [pane choose:@"networkReal"];
  [pane show:@{@"op": @"network", @"detail": real}];
  MVNetworkDetailView *own = ownCard(pane, @"41");
  MVNetworkChooseTab(own, @"networkResponse");
  runs[@"entries"] = @[];
  [pane show:runs];
  MVPump(0.05);
  NSWindow *window = pane.requestWindows[@"41"];
  NSString *on = [NSString stringWithFormat:@"%@ | %@", window.title, allOf(own)];
  [pane choose:@"networkReal"];
  NSString *off = [NSString stringWithFormat:@"%@ | %@", window.title, allOf(own)];
  MVCheck(@"card: real values turned off, a request the list has let go shows none in the window of its own, answered or not", [on containsString:@"s3cret-path"] && [on containsString:@"s3cret-of-41"] && !pane.real && ![off containsString:@"s3cret"], [NSString stringWithFormat:@"on: %@; off: %@", on, off]);
  [window close];
  MVPump(0.05);
}

void MVCheckNetworkKept(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *left = @[@{@"id": @41,
                                      @"method": @"GET",
                                      @"url": @"https://a.test/kept",
                                      @"status": @200,
                                      @"ms": @3}];
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": left}];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"kept": @YES,
               @"bodies": @YES,
               @"ways": @[@"probe"],
               @"entries": left,
               @"total": @1}];
  [sent removeAllObjects];
  MVChooseRowForSetUp([pane valueForKey:@"_list"], @"GET /kept");
  MVPump(0.1);
  [pane choose:@"networkSave"];
  [pane choose:@"networkReal"];
  [pane choose:@"networkClear"];
  NSArray *names = [sent valueForKey:@"name"];
  MVCheck(@"kept: a stopped capture's request is asked for whole, and Save HAR and Clear List act on it, not Show Real Values", [names isEqual:(@[@"networkDetail", @"networkSave", @"networkClear"])] && MVNetworkOffers(pane, @"networkSave") && ![pane.detail hasSuffix:MVWord(@"The capture has ended, and the headers and bodies it kept went with it.")], [NSString stringWithFormat:@"%@ | %@", names, pane.detail]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  [pane choose:@"networkSave"];
  MVCheck(@"kept: cleared, nothing is left to save", sent.count == 3 && !MVNetworkOffers(pane, @"networkSave") && pane.rows.count == 0, sent.description);
  checkRealEnds(pane, sent);
}

/// The words that show under a view.
static void shownWords(NSView *view, NSMutableArray<NSString *> *words) {
  if ([view isKindOfClass:NSTextField.class] && !view.isHiddenOrHasHiddenAncestor) [words addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) shownWords(sub, words);
}

void MVCheckNetworkSaid(MVNetworkPane *pane) {
  // the capture's line in the Inspector, with its count, wraps at the Inspector's width: it stood cut there
  NSTextField *state = [pane.side valueForKey:@"_state"];
  NSString *was = state.stringValue;
  state.stringValue = @"02:18";
  CGFloat one = state.intrinsicContentSize.height;
  state.stringValue = @"Capturing from the Dart VM service since 10:19, 12,345 requests";
  CGFloat whole = state.intrinsicContentSize.height;
  state.stringValue = was;
  MVCheck(@"network: the capture's line in the Inspector wraps whole", whole > one * 1.5 && state.preferredMaxLayoutWidth <= MVInspectorWidth, [NSString stringWithFormat:@"%.0f of %.0f", whole, one]);
  // as a release build's app answered Start, pressed in the Inspector with the window shut: nothing there changed
  NSString *why = @"The app is not a debuggable build: the probe goes into one alone";
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": why}];
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  shownWords(pane.side, shown);
  MVCheck(@"network: a capture that could not start says why in its summary in the Inspector too", [shown containsObject:why], [shown componentsJoinedByString:@" | "]);
  // gone again, from the window's foot and the summary's column, for the checks after
  pane.answer.hidden = YES;
  for (NSView *said in pane.side.subviews.firstObject.subviews)
    if ([said isKindOfClass:MVAnswerView.class]) said.hidden = YES;
}
