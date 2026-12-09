// The card of the request chosen in the Network pane, in a window kept behind.
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// The card of the request chosen: its head, how its time was spent, one section at a time, and the whole pane when asked.
/// The text view of that name under a view.
static NSTextView *_Nullable MVFindText(NSView *view, NSString *name) {
  if ([view isKindOfClass:NSTextView.class] && [view.identifier isEqual:name]) return (NSTextView *)view;
  for (NSView *child in view.subviews) {
    NSTextView *found = MVFindText(child, name);
    if (found) return found;
  }
  return nil;
}

void MVCheckNetworkCard(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSView *row = [pane valueForKey:@"_captureRow"], *listCard = [pane valueForKey:@"_listCard"];
  [pane show:@{@"op": @"network", @"detail": parts}];
  // a figure and its unit stay on one line, by a space that does not break
  NSString *plain = [card.head stringByReplacingOccurrencesOfString:@"\u00A0" withString:@" "];
  MVCheck(@"card: its head says how the request ended, what was done to it, its address and how its time was spent", [plain hasPrefix:@"200 | Mocked · 3 ms | GET  https://a.test/x | DNS 1 ms"] && [plain containsString:@"Connect 2 ms"] && [plain containsString:@"Wait 5 ms"] && [plain containsString:@"Receive 1.25 s"], card.head);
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
  [pane show:@{@"op": @"network", @"detail": parts}];
  MVCheck(@"card: what a rule answered opens on what came back, set out to be read", card.section == 2 && [card.shown isEqual:@"{\n  \"error\": \"down\"\n}"], card.shown);
  [window pokeClick:@"networkHeaders"];
  MVPump(0.1);
  NSString *headers = [NSString stringWithFormat:@"%@\nAuthorization\t•••\n\n%@\nContent-Type\tapplication/json\n", MVWord(@"Request"), MVWord(@"Response")];
  MVCheck(@"card: its headers stand each under whose they are, a name and its value, a hidden one hidden", card.section == 0 && [card.shown isEqual:headers], card.shown);
  // the list is read again every few seconds: the section a person chose, and what they selected in it, stay
  NSTextView *well = MVFindText(card, @"networkDetail");
  well.selectedRange = NSMakeRange(8, 13);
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
  MVCheck(@"card: read again, and the list narrowed and widened, it keeps its section, its words and what was selected in them", card.section == 0 && [card.shown isEqual:headers] && NSEqualRanges(well.selectedRange, NSMakeRange(8, 13)), [NSString stringWithFormat:@"%ld %@", (long)card.section, NSStringFromRange(well.selectedRange)]);
  [window pokeClick:@"networkRequest"];
  MVPump(0.1);
  MVCheck(@"card: a section with nothing in it says why", [card.shown isEqual:MVWord(@"It sent no body.")], card.shown);
  NSMutableDictionary *bare = [parts mutableCopy];
  bare[@"kept"] = @NO;
  [pane show:@{@"op": @"network", @"detail": bare}];
  MVCheck(@"card: one whose headers and bodies were not kept says so in their place, and what to do", [card.shown isEqual:MVWord(@"Its headers and bodies were not kept. Start a capture with them kept to read them.")], card.shown);
  [pane show:@{@"op": @"network", @"detail": parts}];
  [window pokeClick:@"networkResponse"];
  MVPump(0.1);
  MVLook(window, @"request");
  MVCheck(@"card: it stands beside the list at a width to read in, the row it belongs to in sight beside it", MVStands(card, pane) && MVStands(listCard, pane) && NSMinX([card convertRect:card.bounds toView:pane]) >= NSMaxX([listCard convertRect:listCard.bounds toView:pane]) && NSWidth(card.frame) >= 400 && NSHeight(card.frame) >= 400 && list.selected, NSStringFromRect(card.frame));
  [window pokeClick:@"networkFull"];
  MVPump(0.1);
  MVLook(window, @"request-full");
  MVCheck(@"card: opened full it has the pane, the list out of its way", card.full && MVStands(card, pane) && listCard.isHiddenOrHasHiddenAncestor && NSWidth(card.frame) > NSWidth(pane.frame) - 20 && NSHeight(card.frame) > 400, NSStringFromRect(card.frame));
  list.onKey(@"escape");
  MVCheck(@"card: Esc brings the list back, the request still chosen", !card.full && MVStands(row, MVNetworkTop(pane)) && MVStands(listCard, pane) && [list.selected.key isEqual:@"7"] && pane.detail.length, nil);
  list.onKey(@"open");
  BOOL opened = card.full;
  [window pokeClick:@"networkFull"];
  MVPump(0.1);
  MVCheck(@"card: Return in the list opens it full, and its own button brings the list back", opened && !card.full && MVStands(listCard, pane), nil);
  MVCheckNetworkViews(window, pane, parts);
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
  MVPokeListRow([pane valueForKey:@"_list"], @"GET /kept");
  MVPump(0.1);
  NSArray<NSMenuItem *> *items = ((NSMenu *)[pane valueForKey:@"_menu"]).itemArray;
  NSMenuItem *save = items[[items indexOfObjectPassingTest:^BOOL(NSMenuItem *one, __unused NSUInteger at, __unused BOOL *stop) {
    return [one.identifier isEqual:@"networkSave"];
  }]];
  [pane choose:@"networkSave"];
  [pane choose:@"networkReal"];
  [pane choose:@"networkClear"];
  NSArray *names = [sent valueForKey:@"name"];
  MVCheck(@"kept: a stopped capture's request is asked for whole, and Save HAR and Clear List act on it, not Show Real Values", [names isEqual:(@[@"networkDetail", @"networkSave", @"networkClear"])] && [(id<NSMenuItemValidation>)pane validateMenuItem:save] && ![pane.detail hasSuffix:MVWord(@"The capture has ended, and the headers and bodies it kept went with it.")], [NSString stringWithFormat:@"%@ | %@", names, pane.detail]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  [pane choose:@"networkSave"];
  MVCheck(@"kept: cleared, nothing is left to save", sent.count == 3 && ![(id<NSMenuItemValidation>)pane validateMenuItem:save] && pane.rows.count == 0, sent.description);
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
  NSAttributedString *headers = MVNetworkHeadersText(@[@[@"Response", @[@{@"name": @"Vary", @"value": @"Accept-Encoding, X-Forwarded-Proto"}]]]);
  NSParagraphStyle *set = [headers attribute:NSParagraphStyleAttributeName atIndex:headers.length - 2 effectiveRange:NULL];
  MVCheck(@"network: the capture's line in the Inspector wraps whole, and a header's value wraps at its words, not inside one", whole > one * 1.5 && state.preferredMaxLayoutWidth <= MVInspectorWidth && set.lineBreakMode == NSLineBreakByWordWrapping, [NSString stringWithFormat:@"%.0f of %.0f; %ld", whole, one, (long)set.lineBreakMode]);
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
