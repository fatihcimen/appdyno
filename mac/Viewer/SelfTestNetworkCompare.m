// Two requests chosen in the Network window, compared: a button where two are chosen, which was first and how each ended,
// the places they differ with what each was beside it, a field not there told from a null, their headers counted apart,
// and Esc back to the same two rows.
#import "SelfTestNetworkCompare.h"
#import "NetworkCompare.h"
#import "Passes.h"
#import "Place.h"
#import "SelfTest.h"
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
                         @{@"in": @"response", @"at": @"X-Request-Id", @"was": @"trace-09", @"now": @"trace-10"}]};
}

static MVCompareTable *_Nullable tableIn(NSView *view) {
  if ([view isKindOfClass:MVCompareTable.class]) return (MVCompareTable *)view;
  for (NSView *child in view.subviews) {
    MVCompareTable *found = tableIn(child);
    if (found) return found;
  }
  return nil;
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

NSInteger MVNetworkComparedRows(MVNetworkPane *pane) {
  return tableIn(pane.home.attachedSheet.contentView).outline.numberOfRows;
}

static NSString *wordsIn(NSView *view) {
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  if ([view isKindOfClass:NSTextField.class] && !view.hiddenOrHasHiddenAncestor) [words addObject:((NSTextField *)view).stringValue];
  for (NSView *child in view.subviews) [words addObject:wordsIn(child)];
  return [[words filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"length > 0"]] componentsJoinedByString:@" | "];
}

static void showIn(MVNetworkPane *pane, NSDictionary *compare) {
  [pane show:@{@"op": @"network", @"compare": compare}];
  MVPumpUntil(2, ^BOOL {
    return !MVPassesDue();
  });
}

static void checkRows(MVNetworkPane *pane) {
  NSWindow *sheet = pane.home.attachedSheet;
  MVCompareTable *table = tableIn(sheet.contentView);
  NSArray<NSString *> *want = @[@"Status and bodies  6 differences", @"Status: 500 → 201", @"Request · attempt: 2 → 3", @"Response · code: \"CARD_DECLINED_DEMO\" → Not there", @"Response · message: null → Not there", @"Response · orderId: Not there → \"test-42\"", @"Response · amount: Not there → 380", @"Headers  2 differences"];
  MVCheck(@"compare: each place two differ is a row with what it was and is, a field not there told from a null, and the headers counted apart", [table.lines isEqual:want], [table.lines componentsJoinedByString:@"\n"]);
  NSString *words = wordsIn(sheet.contentView);
  NSString *told = [NSString stringWithFormat:@"%@ took less", words];
  MVCheck(@"compare: both stand over them, each with when and how it ended, and by how much the later was quicker", [words containsString:@"/v1/checkout"] && [words containsString:@"500"] && [words containsString:@"201"] && [words containsString:@"03.320"] && [words containsString:@"2271 ms"], told);
  MVCheck(@"compare: a body kept only in part says so", [words containsString:@"Only the saved part of the request body was compared"], words);
  NSOutlineView *outline = table.outline;
  id headers = [outline itemAtRow:outline.numberOfRows - 1];
  [outline expandItem:headers];
  MVCheck(@"compare: the headers open under their count", [[table.lines subarrayWithRange:NSMakeRange(7, table.lines.count - 7)] isEqual:(@[@"Headers  2 differences", @"Request · X-Fixture: fx-09 → fx-10", @"Response · X-Request-Id: trace-09 → trace-10"])], [table.lines componentsJoinedByString:@"\n"]);
  // a column dragged narrower, and back: its words are measured once, and wrap at the width they are given
  NSTableColumn *was = [outline tableColumnWithIdentifier:@"was"];
  double wide = was.width, first = NSHeight([outline rectOfRow:3]), brief = NSHeight([outline rectOfRow:2]);
  was.width = was.minWidth;
  double wrapped = NSHeight([outline rectOfRow:3]), beside = NSHeight([outline rectOfRow:2]);
  was.width = wide;
  double again = NSHeight([outline rectOfRow:3]);
  MVCheck(@"compare: a row is as tall as its words at the width its column has", wrapped > first * 1.4 && beside == brief && again == first, [NSString stringWithFormat:@"%.0f, %.0f narrow, %.0f again; a short one %.0f, %.0f", first, wrapped, again, brief, beside]);
  // a person copies the rows chosen, as everywhere rows are
  [outline selectRowIndexes:[NSIndexSet indexSetWithIndex:3] byExtendingSelection:NO];
  [sheet makeFirstResponder:outline];
  [outline tryToPerform:@selector(copy:) with:nil];
  NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  MVCheck(@"compare: Copy takes the rows chosen", [copied isEqual:want[3]], copied);
}

/// Esc, as the keyboard sends it to the sheet.
static void pressEscape(NSWindow *window) {
  NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil characters:@"\x1b" charactersIgnoringModifiers:@"\x1b" isARepeat:NO keyCode:53];
  [window sendEvent:event];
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
  [sent removeAllObjects];
  [button performClick:nil];
  MVCheck(@"compare: the two chosen are compared, the earlier as what was", [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                        @"name": @"networkCompare",
                                                                                                        @"id": @9,
                                                                                                        @"diff": @8})],
          sent.description);
  // told twice before it comes down, as two presses tell it: one sheet, the later's
  NSMutableDictionary *before = [compared() mutableCopy];
  before[@"differ"] = @[];
  [pane show:@{@"op": @"network",
               @"compare": before}];
  showIn(pane, compared());
  MVCheck(@"compare: told twice, one sheet comes, the later's", pane.home.sheets.count == 1 && MVNetworkComparedRows(pane) > 3, [NSString stringWithFormat:@"%lu sheets, %ld rows", (unsigned long)pane.home.sheets.count, (long)MVNetworkComparedRows(pane)]);
  MVLook(window, @"compare");
  checkRows(pane);
  NSOutlineView *outline = tableIn(pane.home.attachedSheet.contentView).outline;
  double ends = NSMaxX([outline rectOfColumn:outline.numberOfColumns - 1]), room = NSWidth(outline.enclosingScrollView.contentView.bounds);
  MVCheck(@"compare: the later request's values end inside the list", ends > 0 && ends <= room + 0.5, [NSString stringWithFormat:@"%.0f in %.0f", ends, room]);
  NSWindow *sheet = pane.home.attachedSheet;
  pressEscape(sheet);
  MVPump(0.1);
  MVCheck(@"compare: Esc closes it on the same two rows", !pane.home.attachedSheet && [list.selectedKeys isEqual:(@[@"8", @"9"])], [NSString stringWithFormat:@"%@, %@", pane.home.attachedSheet, list.selectedKeys]);
  NSMutableDictionary *alike = [compared() mutableCopy];
  [alike addEntriesFromDictionary:@{@"differ": @[],
                                    @"unsure": @[],
                                    @"headers": @[]}];
  showIn(pane, alike);
  NSArray<NSString *> *none = tableIn(pane.home.attachedSheet.contentView).lines;
  MVCheck(@"compare: two that do not differ say so", [none isEqual:(@[@"Status and bodies  No difference", @"Headers  No difference"])], [none componentsJoinedByString:@"\n"]);
  // a value hidden on both sides, as a token that changed: its row says why the two read alike
  alike[@"headers"] = @[@{@"in": @"request", @"at": @"Authorization", @"was": @"Bearer •••", @"now": @"Bearer •••"}, @{@"in": @"request", @"at": @"Cookie", @"now": @"•••"}];
  showIn(pane, alike);
  NSOutlineView *hiding = tableIn(pane.home.attachedSheet.contentView).outline;
  [hiding expandItem:[hiding itemAtRow:hiding.numberOfRows - 1]];
  MVLook(window, @"compare-hidden");
  NSArray<NSString *> *hidden = tableIn(pane.home.attachedSheet.contentView).lines;
  NSString *cell = ((NSTableCellView *)[hiding viewAtColumn:2 row:2 makeIfNecessary:YES]).textField.stringValue;
  MVCheck(@"compare: two values that differ and are hidden say so, and one that is only there does not", [cell isEqual:[@"Bearer •••\n" stringByAppendingString:MVWord(@"Different, but hidden")]] && [hidden containsObject:@"Request · Authorization: Bearer ••• → Bearer •••, Different, but hidden"] && [hidden containsObject:@"Request · Cookie: Not there → •••"], [NSString stringWithFormat:@"%@ | %@", cell, [hidden componentsJoinedByString:@" | "]]);
  [window pokeClick:@"networkCompareDone"];
  MVPump(0.1);
  MVCheck(@"compare: Done closes it", !pane.home.attachedSheet, nil);
  MVTestTurkish(YES);
  showIn(pane, compared());
  MVPump(0.1);
  MVLook(window, @"compare-tr");
  NSString *turkish = [wordsIn(pane.home.attachedSheet.contentView) stringByAppendingString:[tableIn(pane.home.attachedSheet.contentView).lines componentsJoinedByString:@" | "]];
  MVTestTurkish(NO);
  MVCheck(@"compare: in Turkish no word of it is English", [turkish containsString:@"Yanıt · orderId: Yok → \"test-42\""] && [turkish containsString:@"2271 ms daha kısa sürdü"] && ![turkish containsString:@"Not there"] && ![turkish containsString:@"Headers"] && ![turkish containsString:@"Earlier"], turkish);
  [pane.home endSheet:pane.home.attachedSheet];
  MVPump(0.1);
  [list selectKey:nil];
}
