// Two requests chosen in the Network window, compared: a button where two are chosen, and in the card, under Changes, what
// each place they differ was and is, a field not there told from a null, by which one was made first and how long each
// took; the headers that always differ folded, and the same two rows still chosen after.
#import "SelfTestNetworkCompare.h"
#import "NetworkCard.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Words.h"

static NSDictionary *request(NSInteger number, NSInteger status, NSInteger ms, NSString *at) {
  return @{@"id": @(number),
           @"method": @"POST",
           @"url": @"https://api.shop.test/v1/checkout",
           @"status": @(status),
           @"ms": @(ms),
           @"at": at};
}

/// The parent's answer for a payment refused and the one after it that went through, with a null and a header hidden.
static NSDictionary *compared(void) {
  return @{@"id": @9,
           @"diff": @8,
           @"was": request(8, 500, 2367, @"2026-12-19T16:00:03.320Z"),
           @"now": request(9, 201, 96, @"2026-12-19T16:00:03.735Z"),
           @"differ": @[@{@"in": @"status", @"was": @"500", @"now": @"201"},
                        @{@"in": @"request", @"at": @"attempt", @"was": @"2", @"now": @"3"},
                        @{@"in": @"response", @"at": @"code", @"was": @"\"CARD_DECLINED_DEMO\""},
                        @{@"in": @"response", @"at": @"message", @"was": @"null"},
                        @{@"in": @"response", @"at": @"orderId", @"now": @"\"test-42\""},
                        @{@"in": @"response", @"at": @"amount", @"now": @"380"}],
           @"unlike": @[],
           @"unsure": @[@"request"],
           @"headers": @[@{@"in": @"request", @"at": @"X-Fixture", @"was": @"fx-09", @"now": @"fx-10"},
                         @{@"in": @"response",
                           @"at": @"X-Request-Id",
                           @"was": @"trace-09",
                           @"now": @"trace-10",
                           @"always": @YES}]};
}

NSDictionary *MVNetworkComparison(NSDictionary *was, NSDictionary *now, NSInteger count) {
  NSMutableArray<NSDictionary *> *differ = [NSMutableArray array];
  for (NSInteger i = 0; i < count; i++) [differ addObject:@{@"in": @"response",
                                                            @"at": [NSString stringWithFormat:@"items[%ld].price", (long)i],
                                                            @"was": @(i).stringValue,
                                                            @"now": @(i + 1).stringValue}];
  return @{@"id": now[@"id"],
           @"diff": was[@"id"],
           @"was": was,
           @"now": now,
           @"differ": differ,
           @"unlike": @[],
           @"unsure": @[],
           @"headers": @[]};
}

static NSTableView *_Nullable rowsIn(MVNetworkPane *pane) {
  NSView *rows = MVViewNamed(pane.home.contentView, @"networkChangeRows");
  return rows.isHiddenOrHasHiddenAncestor ? nil : (NSTableView *)rows;
}

NSInteger MVNetworkComparedRows(MVNetworkPane *pane) {
  return rowsIn(pane).numberOfRows;
}

static MVChangesPage *pageOf(MVNetworkPane *pane) {
  return (MVChangesPage *)MVNetworkPageOf([pane valueForKey:@"_detailView"], @"networkChanges");
}

static void showIn(MVNetworkPane *pane, NSDictionary *compare) {
  [pane show:@{@"op": @"network", @"compare": compare}];
  [pane.home layoutIfNeeded];
}

/// What the row at that place says, its word first.
static NSString *saysAt(NSTableView *rows, NSInteger row) {
  return ((id<MVShowsWords>)[rows viewAtColumn:0 row:row makeIfNecessary:YES]).shownWords ?: @"";
}

static void press(NSView *view, unichar key) {
  NSString *said = [NSString stringWithCharacters:&key length:1];
  [view keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagFunction timestamp:0 windowNumber:view.window.windowNumber context:nil characters:said charactersIgnoringModifiers:said isARepeat:NO keyCode:0]];
}

static NSString *joined(NSArray<NSString *> *lines) {
  return [lines componentsJoinedByString:@"\n"];
}

/// A page of the two in no window, in the language the window has now.
static MVChangesPage *alone(void) {
  MVChangesPage *page = [[MVChangesPage alloc] initWithFrame:NSMakeRect(0, 0, 900, 400)];
  page.changes = [MVCardChanges new];
  [page.changes show:compared()[@"now"] others:@[compared()[@"was"]] beside:nil];
  [page.changes tell:compared()];
  [page showParts:@{} of:compared()[@"now"]];
  [page layoutSubtreeIfNeeded];
  return page;
}

static void checkRows(MVNetworkPane *pane) {
  MVChangesPage *page = pageOf(pane);
  NSTableView *rows = rowsIn(pane);
  NSArray<NSString *> *want = @[@"Response Body 4", @"Response Body · code: \"CARD_DECLINED_DEMO\" → Not there", @"Response Body · message: null → Not there", @"Response Body · orderId: Not there → \"test-42\"", @"Response Body · amount: Not there → 380", @"Request Body 1", @"Request Body · attempt: 2 → 3", @"1 header differs", @"1 header that always differs"];
  NSArray<NSString *> *lines = page.lines, *places = lines.count ? [lines subarrayWithRange:NSMakeRange(1, lines.count - 1)] : @[];
  MVCheck(@"compare: each place two differ is a row under its part with what it was and is, what came back before what was sent, a field not there told from a null, and headers last, folded", [places isEqual:want], joined(lines));
  NSString *heads = lines.firstObject ?: @"", *shown = page.shown;
  NSTextField *line = (NSTextField *)MVViewNamed(page, @"networkSummary");
  BOOL said = [line.stringValue isEqual:@"#8 → #9 · 500 → 201 · −2.27 s"] && [line.accessibilityLabel isEqual:@"#8, 500. #9, 201. The later request took 2.27 s less."];
  MVCheck(@"compare: a line has the two, how each ended and by how much the later was quicker, and says it in words", said && [shown containsString:line.stringValue], [NSString stringWithFormat:@"%@ | %@", line.stringValue, line.accessibilityLabel]);
  MVCheck(@"compare: over them stand both, each with when it was made and how long it took", [heads containsString:@"Earlier Request\n"] && [heads containsString:@"03.320, 2.37 s"] && [heads containsString:@"Later Request\n"] && [heads containsString:@"03.735, 96 ms"], [heads stringByAppendingFormat:@" | %@", shown]);
  MVCheck(@"compare: a body kept only in part says so", [shown containsString:@"Only the saved part of the request body was compared"], shown);
  // what became of a place is a word, and not its colour alone
  NSArray<NSString *> *words = @[saysAt(rows, 7), saysAt(rows, 2), saysAt(rows, 4)];
  MVCheck(@"compare: a place says whether it changed, went or came", [words[0] hasPrefix:@"Changed, "] && [words[1] hasPrefix:@"Removed, "] && [words[2] hasPrefix:@"Added, "], joined(words));
  NSInteger last = rows.numberOfRows - 1;
  [rows selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)last] byExtendingSelection:NO];
  [pane.home makeFirstResponder:rows];
  press(rows, NSRightArrowFunctionKey);
  NSString *opened = page.lines.lastObject;
  press(rows, NSLeftArrowFunctionKey);
  MVCheck(@"compare: the headers that always differ open under their count, and fold again", [opened isEqual:@"Headers · X-Request-Id: trace-09 → trace-10"] && [page.lines isEqual:lines], [opened stringByAppendingFormat:@" | %@", joined(page.lines)]);
  [rows selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)last - 1] byExtendingSelection:NO];
  press(rows, NSRightArrowFunctionKey);
  NSArray<NSString *> *open = page.lines;
  press(rows, NSLeftArrowFunctionKey);
  BOOL inside = [open containsObject:@"Request Headers 1"] && [open containsObject:@"Request Headers · X-Fixture: fx-09 → fx-10"];
  MVCheck(@"compare: those that say something open under theirs, by the side they are of", inside && [page.lines isEqual:lines], joined(open));
  // a page narrowed, and back: its words are measured at the width they are given
  MVChangesPage *own = alone();
  NSTableView *its = (NSTableView *)MVViewNamed(own, @"networkChangeRows");
  double first = NSHeight([its rectOfRow:2]), brief = NSHeight([its rectOfRow:7]);
  [own setFrameSize:NSMakeSize(300, 400)];
  [own layoutSubtreeIfNeeded];
  double wrapped = NSHeight([its rectOfRow:2]), beside = NSHeight([its rectOfRow:7]);
  [own setFrameSize:NSMakeSize(900, 400)];
  [own layoutSubtreeIfNeeded];
  double again = NSHeight([its rectOfRow:2]);
  MVCheck(@"compare: a row is as tall as its words at the width its column has", wrapped > first * 1.4 && beside == brief && again == first, [NSString stringWithFormat:@"%.0f, %.0f narrow, %.0f again; a short one %.0f, %.0f", first, wrapped, again, brief, beside]);
  // a person copies the rows chosen, as everywhere rows are
  [rows selectRowIndexes:[NSIndexSet indexSetWithIndex:2] byExtendingSelection:NO];
  [pane.home makeFirstResponder:rows];
  [rows tryToPerform:@selector(copy:) with:nil];
  NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  MVCheck(@"compare: Copy takes the rows chosen", [copied isEqual:want[1]], copied);
}

/// Two that do not differ, and two whose difference is hidden, past what is shown or of type alone: each says which.
static void checkSaid(MVNetworkPane *pane) {
  NSMutableDictionary *alike = [compared() mutableCopy];
  [alike addEntriesFromDictionary:@{@"differ": @[],
                                    @"unsure": @[]}];
  alike[@"headers"] = @[compared()[@"headers"][1]];
  showIn(pane, alike);
  NSArray<NSString *> *none = pageOf(pane).lines;
  alike[@"unsure"] = @[@"response"];
  showIn(pane, alike);
  NSArray<NSString *> *unsure = pageOf(pane).lines;
  MVCheck(@"compare: two that do not differ say so, those headers that always do left aside, and no more where only a part was saved", none.count == 3 && [none[1] isEqual:@"Same as the earlier one"] && [unsure[1] isEqual:@"No difference in what was saved"], [joined(none) stringByAppendingFormat:@" | %@", joined(unsure)]);
  // how each ended stands in the line over them, and is no row
  alike[@"differ"] = @[compared()[@"differ"][0]];
  showIn(pane, alike);
  NSString *partly = pageOf(pane).lines[1];
  alike[@"unsure"] = @[];
  showIn(pane, alike);
  NSString *status = pageOf(pane).lines[1];
  // but for why one failed, which that line has no room for
  NSMutableDictionary *lost = [compared()[@"was"] mutableCopy];
  [lost addEntriesFromDictionary:@{@"status": @0,
                                   @"error": @"timed out"}];
  alike[@"was"] = lost;
  alike[@"differ"] = @[@{@"in": @"status", @"was": @"0, timed out", @"now": @"201"}];
  showIn(pane, alike);
  NSArray<NSString *> *failed = pageOf(pane).lines;
  NSString *over = ((NSTextField *)MVViewNamed(pageOf(pane), @"networkSummary")).stringValue;
  MVCheck(@"compare: of two that only ended otherwise the line says how, and the rows that nothing else differs, or why one failed", [status isEqual:@"Nothing else differs"] && [partly isEqual:@"Nothing else differs in what was saved"] && [failed containsObject:@"Status: 0, timed out → 201"] && [over hasPrefix:@"#8 → #9 · Failed → 201"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", partly, status, joined(failed), over]);
  alike[@"was"] = compared()[@"was"];
  alike[@"differ"] = @[];
  // of a capture that keeps no bodies, that nothing differs is said of the rest alone
  alike[@"unsure"] = @[];
  alike[@"bodiless"] = @YES;
  showIn(pane, alike);
  NSString *bodiless = pageOf(pane).shown;
  MVCheck(@"compare: where the capture keeps no bodies they are said not to be compared, and the two not to be the same", [pageOf(pane).lines[1] isEqual:@"No difference in what was saved"] && [bodiless containsString:@"The bodies were not compared. This capture does not keep them."], bodiless);
  // a value hidden on both sides, as a token that changed: its row says why the two read alike
  alike[@"bodiless"] = nil;
  alike[@"headers"] = @[@{@"in": @"request", @"at": @"Authorization", @"was": @"Bearer •••", @"now": @"Bearer •••"}, @{@"in": @"request", @"at": @"Cookie", @"now": @"•••"}];
  showIn(pane, alike);
  NSArray<NSString *> *heard = pageOf(pane).lines;
  alike[@"differ"] = @[@{@"in": @"response",
                         @"at": @"n",
                         @"was": @"\"2\"",
                         @"now": @"2",
                         @"types": @[@"string", @"number"]},
                       @{@"in": @"response", @"at": @"long", @"was": @"\"aaaa…", @"now": @"\"aaaa…"}];
  showIn(pane, alike);
  NSArray<NSString *> *said = pageOf(pane).lines;
  MVCheck(@"compare: two values that differ and are hidden say so, and one that is only there does not", [heard containsObject:@"Request Headers · Authorization: Bearer ••• → Bearer •••, Hidden values differ"] && [heard containsObject:@"Request Headers · Cookie: Not there → •••"], joined(heard));
  MVCheck(@"compare: headers that are all that differs stand open, and folded where more does", [heard containsObject:@"2 headers differ"] && heard.count == 5 && [said containsObject:@"2 headers differ"] && ![said containsObject:@"Request Headers 2"], joined(said));
  MVCheck(@"compare: two that read alike say how they differ, by their types or further on than is shown", [said containsObject:@"Response Body · n: \"2\" → 2, number 2, was text \"2\""] && [said containsObject:@"Response Body · long: \"aaaa… → \"aaaa…, They differ further on"], joined(said));
}

void MVCheckNetworkCompare(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSButton *button = (NSButton *)MVViewNamed(pane, @"networkCompareChosen");
  [pane show:MVNetworkProbing(@[compared()[@"was"], compared()[@"now"]])];
  [list selectKey:@"8"];
  BOOL one = button.hiddenOrHasHiddenAncestor;
  [list selectKeys:@[@"9", @"8"]];
  MVPump(0.1);
  MVCheck(@"compare: where two are chosen a button compares them, and where one is there is none", one && !button.hiddenOrHasHiddenAncestor && button.enabled, [NSString stringWithFormat:@"one %d, two %d, on %d", one, !button.hiddenOrHasHiddenAncestor, button.enabled]);
  MVLook(window, @"compare-two");
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSString *tab = card.tab;
  [sent removeAllObjects];
  [button performClick:nil];
  MVCheck(@"compare: the two chosen are compared in the card, the earlier as what was", [card.tab isEqual:@"networkChanges"] && [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                                            @"name": @"networkCompare",
                                                                                                                                                            @"id": @9,
                                                                                                                                                            @"diff": @8,
                                                                                                                                                            @"card": @YES})],
          [card.tab stringByAppendingFormat:@" %@", sent]);
  // told twice before it is laid out, as two presses tell it: the later's stands
  NSMutableDictionary *before = [compared() mutableCopy];
  before[@"differ"] = @[];
  [pane show:@{@"op": @"network", @"compare": before}];
  showIn(pane, compared());
  MVCheck(@"compare: told twice, the later stands, and no sheet comes over the window", !pane.home.sheets.count && MVNetworkComparedRows(pane) > 3, [NSString stringWithFormat:@"%lu sheets, %ld rows", (unsigned long)pane.home.sheets.count, (long)MVNetworkComparedRows(pane)]);
  MVLook(window, @"compare");
  checkRows(pane);
  NSString *words = ((NSTextField *)MVViewNamed(pageOf(pane), @"networkAgainstWords")).stringValue;
  MVCheck(@"compare: one chosen that came after a problem and worked is not said to be the last that did, and can still answer it", [words isEqual:@"Compared with"] && MVStands(MVFindControl(card, @"networkAnswerLike"), card), words);
  NSTableView *rows = rowsIn(pane);
  double ends = NSMaxX([rows rectOfColumn:0]), room = NSWidth(rows.enclosingScrollView.contentView.bounds);
  MVCheck(@"compare: the later request's values end inside the card", ends > 0 && ends <= room + 0.5, [NSString stringWithFormat:@"%.0f in %.0f", ends, room]);
  checkSaid(pane);
  MVLook(window, @"compare-hidden");
  MVNetworkChooseTab(card, tab);
  // the window made wider with another tab shown: its rows are placed as it is opened again, not on each step of a drag
  NSRect was = pane.home.frame;
  double placed = NSWidth(rows.frame);
  [pane.home setFrame:NSInsetRect(was, -120, 0) display:NO];
  [pane.home layoutIfNeeded];
  double hidden = NSWidth(rows.frame);
  MVNetworkChooseTab(card, @"networkChanges");
  [pane.home layoutIfNeeded];
  double opened = NSWidth(rows.frame), sight = NSWidth(rows.enclosingScrollView.contentView.bounds);
  MVCheck(@"compare: a tab out of sight is placed as it is opened, and then as wide as the card is", hidden == placed && opened > placed && fabs(opened - sight) < 1, [NSString stringWithFormat:@"%.0f, hidden %.0f, opened %.0f in %.0f", placed, hidden, opened, sight]);
  [pane.home setFrame:was display:NO];
  MVNetworkChooseTab(card, tab);
  MVCheck(@"compare: another tab is read on the same two rows", !rowsIn(pane) && [list.selectedKeys isEqual:(@[@"8", @"9"])], [NSString stringWithFormat:@"%@, %@", card.tab, list.selectedKeys]);
  MVTestTurkish(YES);
  NSString *turkish = alone().shown;
  MVTestTurkish(NO);
  MVCheck(@"compare: in Turkish no word of it is English", [turkish containsString:@"Yanıt Gövdesi · orderId: Yok → \"test-42\""] && [turkish containsString:@"#8 → #9 · 500 → 201 · −2,27 sn"] && [turkish containsString:@"1 başlık farklı"] && [turkish containsString:@"Her istekte farklı olan 1 başlık"] && ![turkish containsString:@"Not there"] && ![turkish containsString:@"Headers"] && ![turkish containsString:@"Earlier"] && ![turkish containsString:@"before"], turkish);
  [list selectKey:nil];
}
