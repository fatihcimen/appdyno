// The Accessibility pane's words at the Inspector's width, in both of the window's languages, none cut; 300 findings
// shown within a frame's budget; and a contrast said in a person's figures.
#import "Activity.h"
#import "AuditPane.h"
#import "EmptyState.h"
#import "PaneHead.h"
#import "SelfTestAudit.h"
#import "SelfTestTime.h"
#import "Words.h"

/// A finding as the parent sends it, of an element named `label`.
static NSDictionary *findingOn(NSString *label, NSUInteger n) {
  return @{@"id": [NSString stringWithFormat:@"f%lu", (unsigned long)n],
           @"type": @"contrast",
           @"rule": @"text-contrast",
           @"message": @"2.0052:1 #A0B5F9 on #FFFFFF, beside its main ink at 20.999:1 #000000, a second colour beside the text: a link, an icon or a caret?",
           @"label": label,
           @"rect": @{@"x": @0.1, @"y": @0.2, @"w": @0.8, @"h": @0.04},
           @"outcome": @"cantTell",
           @"confidence": @"needs-human",
           @"class": @"wcag",
           @"criteria": @[@"1.4.3", @"4.1.2"],
           @"advisory": @[@"1.4.6"],
           @"key": @"#gsm_caret_input",
           @"fix": @"SwiftUI .foregroundStyle(_:), or a colour asset with a High Contrast appearance",
           @"variant": @"text 2.0"};
}

/// The pane `wide` points wide with a finding chosen: what is cut of its own words goes in `found`. Its list's rows are
/// its table's, whose cells a pane outside a window lays out at no width of its own: a row says whole by wrapping.
static void auditFitsAt(double wide, NSDictionary *names, NSMutableArray<NSString *> *found) {
  MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, wide, 900)];
  [pane show:MVAuditCounted(@{@"op": @"audit",
                              @"state": @"done",
                              @"standard": @"wcag22-aa",
                              @"baselineFile": @"/Users/someone/Projects/shop/.appdyno/a11y-baseline.json",
                              @"baselineNote": @"waivers run out: text-contrast #promo_* (2027-03-31)",
                              @"issues": @[findingOn(@"Mobile phone, caret kept", 1)],
                              @"names": names},
                            2, 10, 6, 2)];
  [pane choose:@"f1 text 2.0"];
  [pane layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *here = [NSMutableArray array];
  MVWordsCut(pane, pane, here);
  if (here.count) [found addObject:[NSString stringWithFormat:@"%.0f: %@", wide, [here componentsJoinedByString:@", "]]];
}

NSDictionary *MVAuditCounted(NSDictionary *audit, NSUInteger failed, NSUInteger person, NSUInteger tested, NSInteger fresh) {
  NSMutableDictionary *counted = [audit mutableCopy], *counts = [@{@"failed": @(failed),
                                                                   @"person": @(person),
                                                                   @"tested": @(tested),
                                                                   @"criteria": @55} mutableCopy];
  if (fresh >= 0) counts[@"fresh"] = @(fresh);
  counted[@"counts"] = counts;
  counted[@"summary"] = [NSString stringWithFormat:@"WCAG 2.2 AA, this screen: %lu failed, %lu for a person; %lu of 55 criteria tested, %lu not. Not a conformance result.", (unsigned long)failed, (unsigned long)person, (unsigned long)tested, (unsigned long)(55 - tested)];
  return counted;
}

NSDictionary *MVAuditOf(NSUInteger count) {
  NSMutableArray *many = [NSMutableArray array];
  NSUInteger person = 0;
  for (NSUInteger i = 0; i < count; i++) {
    NSMutableDictionary *f = [findingOn([NSString stringWithFormat:@"Row %lu", (unsigned long)i], i) mutableCopy];
    // each a line beneath of its own, as many at one place say: no row's height is another's, kept from before
    f[@"count"] = @(i + 2);
    person += i + 2;
    [many addObject:f];
  }
  NSDictionary *audit = @{@"op": @"audit",
                          @"state": @"done",
                          @"standard": @"wcag22-aa",
                          @"issues": many,
                          @"names": @{@"1.4.3": @"Contrast (Minimum)", @"1.4.6": @"Contrast (Enhanced)", @"4.1.2": @"Name, Role, Value"}};
  return MVAuditCounted(audit, 0, person, 8, -1);
}

/// How much of the line under a row's words is ink: its words', and no more. A ground filled in the ink its words are drawn
/// in is a black block, as the plates its parts once stood on were.
static double inkOf(NSView *row) {
  NSRect under = [[row valueForKey:@"beneathRect"] rectValue];
  NSBitmapImageRep *picture = [row bitmapImageRepForCachingDisplayInRect:row.bounds];
  [row cacheDisplayInRect:row.bounds toBitmapImageRep:picture];
  double scale = picture.pixelsWide / NSWidth(row.bounds);
  NSInteger ink = 0, all = 0;
  for (NSInteger y = (NSInteger)(NSMinY(under) * scale); y < (NSInteger)(NSMaxY(under) * scale); y++)
    for (NSInteger x = (NSInteger)(NSMinX(under) * scale); x < (NSInteger)(NSMaxX(under) * scale); x++, all++)
      if ([picture colorAtX:x y:y].alphaComponent > 0.5) ink++;
  return all ? (double)ink / all : 1;
}

/// At the Inspector's width, and at what it leaves beside scroll bars that always show, in both of the window's
/// languages: no word of its own is cut, its head and the finding chosen said whole; and a long list of findings, 300,
/// is shown in less than a frame's budget of the main thread, and drawn within a hitch. The head once stood beside its
/// reload, cut after its second line, a row of two criteria was cut in the middle of its line under, and its card's
/// title at its end.
static void checkAuditFits(void) {
  NSDictionary *names = MVAuditOf(0)[@"names"];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    for (NSNumber *wide in @[@288, @272]) auditFitsAt(wide.doubleValue, names, found);
    MVCheck(turkish.boolValue ? @"audit: no word of its own is cut in Turkish" : @"audit: no word of its own is cut", !found.count, [found componentsJoinedByString:@"; "]);
  }
  MVTestTurkish(NO);
  MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 900)];
  NSDictionary *many = MVAuditOf(300);
  __block double listed = 0;
  double ms = MVLeastMs(100, ^{
    [pane show:MVAuditOf(0)];
    [pane layoutSubtreeIfNeeded];
    CFTimeInterval began = CACurrentMediaTime();
    [pane show:many];
    listed = (CACurrentMediaTime() - began) * 1000;
    [pane layoutSubtreeIfNeeded];
    return (CACurrentMediaTime() - began) * 1000;
  });
  // where a slow show's time went: its rows made and given to the list, and then the pane laid out
  MVCheck(@"audit: 300 findings are shown in under 100 ms", ms < 100 && pane.rows.count == 301, [NSString stringWithFormat:@"%.0f ms (%.0f to list, %.0f to lay out), %lu rows", ms, listed, ms - listed, (unsigned long)pane.rows.count]);
  // and drawn, each row's line under among it, in a window behind as the Inspector's, then shown again as Refresh shows them
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:pane.frame styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  window.contentView = [[MVAuditPane alloc] initWithFrame:pane.frame];
  MVPresent(window, MVShowBehind);
  MVAuditPane *shown = (MVAuditPane *)window.contentView;
  double first = MVShownMs(window, ^{
    [shown show:many];
  });
  double again = MVShownMs(window, ^{
    [shown show:many];
  });
  NSTableView *table = [[shown valueForKey:@"_list"] valueForKey:@"_table"];
  double ink = inkOf([table viewAtColumn:0 row:1 makeIfNecessary:YES]);
  MVCheck(@"audit: the line under a finding is its words alone, never a block of their ink", ink > 0.02 && ink < 0.3, [NSString stringWithFormat:@"%.2f of them is ink", ink]);
  MVJudgeTime(@"speed: 300 findings, each with its line under, drawn in the Accessibility pane and drawn again, each within a hitch", first < 100 && again < 100, [NSString stringWithFormat:@"%.0f ms, again %.0f ms", first, again]);
  [window close];
}

/// A contrast read "6.3988:1 #54595D on #F3F3F2, 2.563 to 6.4457:1 over its background": four places, and a range with
/// no word of what it needs.
static void checkContrastFigures(void) {
  NSMutableDictionary *f = [findingOn(@"", 1) mutableCopy];
  [f removeObjectForKey:@"label"];
  f[@"message"] = @"6.3988:1 #54595D on #F3F3F2, 2.563 to 6.4457:1 over its background";
  f[@"shown"] = @"6.3:1 #54595D on #F3F3F2, needs 4.5:1; 2.5:1 to 6.4:1 over what is behind it";
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 900)];
    [pane show:MVAuditCounted(@{@"op": @"audit",
                                @"state": @"done",
                                @"standard": @"wcag22-aa",
                                @"issues": @[f]},
                              0, 1, 8, -1)];
    [said addObject:pane.rows.lastObject.title ?: @""];
  }
  MVTestTurkish(NO);
  MVCheck(@"audit: a contrast is said in a person's figures, what it needs and its range in words, in either language", [said isEqual:(@[@"6.3:1 #54595D on #F3F3F2, needs 4.5:1; 2.5:1 to 6.4:1 over what is behind it", @"6.3:1, #F3F3F2 üzerinde #54595D, 4.5:1 gerekir; arkasındakine göre 2.5:1 ile 6.4:1 arası"])], [said componentsJoinedByString:@" | "]);
}

static NSButton *buttonIn(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name] && [view isKindOfClass:NSButton.class]) return (NSButton *)view;
  for (NSView *under in view.subviews) {
    NSButton *found = buttonIn(under, name);
    if (found) return found;
  }
  return nil;
}

/// A screen that never stays the same, as with a clock on it: the pane says so, where it once waited for good without a
/// word of why, with Check Now in sight; and over a check made before, when that was, with its findings kept and saved.
static void checkRestless(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array], *cut = [NSMutableArray array];
  NSDictionary *moving = @{@"op": @"audit",
                           @"state": @"moving",
                           @"standard": @"wcag22-aa",
                           @"issues": @[]};
  // each part that fails by its language and name: two languages of four or five parts each read as one false
  NSMutableArray<NSString *> *unpressed = [NSMutableArray array], *unkept = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSString *in = turkish.boolValue ? @"Turkish" : @"English";
    MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, 272, 900)];
    NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
    pane.onSend = ^(NSDictionary *m) {
      [sent addObject:m];
    };
    NSButton *now = buttonIn(pane, @"auditNow");
    BOOL hidden = now.isHiddenOrHasHiddenAncestor;
    [pane show:moving];
    [pane layoutSubtreeIfNeeded];
    MVWordsCut(pane, pane, cut);
    MVEmptyState *unchecked = [pane valueForKey:@"_unchecked"];
    [said addObject:[@[unchecked.title.stringValue, unchecked.words.stringValue] componentsJoinedByString:@". "]];
    if (unchecked.isHiddenOrHasHiddenAncestor) [unpressed addObject:[in stringByAppendingString:@": nothing says why none stands"]];
    if (!now) [unpressed addObject:[in stringByAppendingString:@": no Check Now"]];
    if (!hidden) [unpressed addObject:[in stringByAppendingString:@": Check Now stood before it changed"]];
    if (now.isHiddenOrHasHiddenAncestor) [unpressed addObject:[in stringByAppendingString:@": Check Now hidden while it changes"]];
    [now performClick:nil];
    if (![sent.lastObject[@"name"] isEqual:@"auditAgain"]) [unpressed addObject:[in stringByAppendingString:@": its click asked no check"]];
    // with a baseline, what was tested takes a line more, and the time over the screen that changed is its last
    NSMutableDictionary *ended = [MVAuditCounted(MVAuditOf(2), 0, 5, 8, 4) mutableCopy];
    ended[@"at"] = @1790000000000;
    [pane show:ended];
    if (!now.isHiddenOrHasHiddenAncestor) [unpressed addObject:[in stringByAppendingString:@": Check Now stood once checked"]];
    if (!unchecked.isHiddenOrHasHiddenAncestor) [unkept addObject:[in stringByAppendingString:@": the empty state over what was found"]];
    [pane show:moving];
    [pane layoutSubtreeIfNeeded];
    MVWordsCut(pane, pane, cut);
    // measured by its words: the note holds what the file says too, which no check of the window's own words reads
    NSTextField *tested = [pane valueForKey:@"_tested"];
    NSRect needed = [tested.attributedStringValue boundingRectWithSize:NSMakeSize(NSWidth(tested.frame) - 4, CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin];
    if (NSHeight(needed) > NSHeight(tested.frame) + 1) [cut addObject:[NSString stringWithFormat:@"%@: what was tested, %.0f of %.0f high", in, NSHeight(tested.frame), NSHeight(needed)]];
    NSArray<NSString *> *lines = [pane.said componentsSeparatedByString:@"\n"];
    [said addObject:lines.lastObject];
    NSButton *export = buttonIn(pane, @"auditExport");
    if (pane.rows.count != 3) [unkept addObject:[NSString stringWithFormat:@"%@: %lu findings", in, (unsigned long)pane.rows.count]];
    if (!export.enabled) [unkept addObject:[in stringByAppendingString:@": no Export to click"]];
    if (![lines.firstObject isEqual:MVFormat(@"%@ failed, %@ to check by hand", @[@"0", @"5"])]) [unkept addObject:[NSString stringWithFormat:@"%@: headed %@", in, lines.firstObject]];
    if (now.isHiddenOrHasHiddenAncestor) [unkept addObject:[in stringByAppendingString:@": Check Now hidden over them"]];
  }
  MVTestTurkish(NO);
  // the time of the check as this Mac says it: a twelve-hour clock puts a narrow space before PM, which a pattern missed
  NSString *at = MVClockOf(1790000000000);
  NSString *all = [said componentsJoinedByString:@" | "];
  NSString *plain = [all stringByReplacingOccurrencesOfString:at withString:@"T"];
  MVCheck(@"audit: a screen that keeps changing is said as one, and so is when the findings shown were read", [plain isEqual:@"The screen keeps changing. It is checked by itself once it stands still. | Checked at T. The screen has kept changing since | Ekran sürekli değişiyor. Durduğunda kendiliğinden denetlenir. | T saatinde denetlendi. Ekran o zamandan beri değişiyor"], all);
  MVCheck(@"audit: Check Now stands while the screen keeps changing, and only then", !unpressed.count, [unpressed componentsJoinedByString:@"; "]);
  MVCheck(@"audit: the findings of the last check stay, and can be exported, while the screen keeps changing", !unkept.count, [unkept componentsJoinedByString:@"; "]);
  MVCheck(@"audit: nothing is cut where the screen keeps changing", !cut.count, [cut componentsJoinedByString:@", "]);
}

/// The head says what was found in a person's words, first and strong, then how much was tested and that it is no
/// conformance result, and with a baseline file how many are new since it: it opened with the tool's own line, the
/// standard its menu says again under it, and the file's whole path, which stands under the pointer.
static void checkHead(void) {
  NSString *file = @"/Users/me/Projects/Shop/.appdyno/a11y-baseline.json";
  NSMutableDictionary *audit = [MVAuditCounted(MVAuditOf(1), 2, 2, 8, 4) mutableCopy];
  audit[@"baselineFile"] = file;
  NSMutableDictionary *noted = [audit mutableCopy], *plain = [MVAuditCounted(MVAuditOf(1), 0, 2, 8, -1) mutableCopy];
  noted[@"baselineNote"] = @"waivers run out: name (2027-03-31)";
  NSMutableArray<NSString *> *said = [NSMutableArray array], *uneven = [NSMutableArray array];
  BOOL first = YES, whole = YES;
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 900)];
    for (NSDictionary *m in @[audit, noted, plain]) {
      [pane show:m];
      [said addObject:pane.said];
      NSTextField *counted = pane.head.line, *tested = [pane valueForKey:@"_tested"];
      [pane layoutSubtreeIfNeeded];
      NSRect at = [counted convertRect:[counted alignmentRectForFrame:counted.bounds] toView:pane], by = [pane.head.refresh convertRect:pane.head.refresh.bounds toView:pane], under = [tested convertRect:[tested alignmentRectForFrame:tested.bounds] toView:pane];
      if (fabs(NSMinX(at)) > 0.5 || NSMaxX(at) > NSMinX(by) || fabs(NSMinX(under)) > 0.5 || NSMaxY(under) > NSMinY(at)) [uneven addObject:[@[NSStringFromRect(at), NSStringFromRect(under)] componentsJoinedByString:@" over "]];
      NSUInteger failed = [counted.stringValue rangeOfString:@","].location;
      NSAttributedString *line = counted.attributedStringValue;
      NSFont *strong = [line attribute:NSFontAttributeName atIndex:0 effectiveRange:NULL], *quiet = [line attribute:NSFontAttributeName atIndex:failed effectiveRange:NULL];
      first = first && [pane.said hasPrefix:[counted.stringValue stringByAppendingString:@"\n"]] && strong.pointSize == quiet.pointSize && ![strong isEqual:quiet];
      whole = whole && (m == plain ? !tested.toolTip : [tested.toolTip isEqual:file]);
    }
    // another check under way says so alone, what the last one tested staying over its findings
    [pane show:@{@"op": @"audit",
                 @"state": @"reading",
                 @"standard": @"wcag22-aa",
                 @"issues": @[]}];
    [said addObject:pane.said];
    whole = whole && [[[pane valueForKey:@"_tested"] stringValue] length];
  }
  MVTestTurkish(NO);
  NSArray *want = @[@"2 failed, 2 to check by hand\n8 of 55 criteria tested. Not a conformance result.\n4 new since the baseline",
                    @"2 failed, 2 to check by hand\n8 of 55 criteria tested. Not a conformance result.\n4 new since the baseline\nWaivers run out: name (2027-03-31)",
                    @"0 failed, 2 to check by hand\n8 of 55 criteria tested. Not a conformance result.",
                    @"Auditing the screen shown",
                    @"2 başarısız, 2 elle denetlenecek\n8/55 ölçüt sınandı. Bir uygunluk sonucu değildir.\nBaseline'dan sonra 4 yeni",
                    @"2 başarısız, 2 elle denetlenecek\n8/55 ölçüt sınandı. Bir uygunluk sonucu değildir.\nBaseline'dan sonra 4 yeni\nSüresi dolan muafiyetler: name (2027-03-31)",
                    @"0 başarısız, 2 elle denetlenecek\n8/55 ölçüt sınandı. Bir uygunluk sonucu değildir.",
                    @"Gösterilen ekran denetleniyor"];
  MVCheck(@"audit: its head says what failed and what is to check by hand, then what was tested and that it is no conformance result, and what is new since the baseline, with no path", [said isEqual:want], [said componentsJoinedByString:@" | "]);
  MVCheck(@"audit: what failed stands first and strong, over the rest", first, nil);
  MVCheck(@"audit: its line of state and what was tested, under it, begin where the pane does, the first ending short of its Refresh", !uneven.count, [uneven componentsJoinedByString:@" "]);
  MVCheck(@"audit: the baseline file's path stands under the pointer, and nothing does with none", whole, nil);
}

/// The head's ⋯ is the mark alone, as a toolbar's is: a pull-down's own arrow stood beside it.
static void checkMoreIsMark(void) {
  NSPopUpButton *more = [[[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 600)] valueForKey:@"_more"];
  MVCheck(@"audit: its ⋯ has no arrow beside it, as a toolbar's has none", ((NSPopUpButtonCell *)more.cell).arrowPosition == NSPopUpNoArrow && more.intrinsicContentSize.width < 48, @(more.intrinsicContentSize.width).stringValue);
}

void MVCheckAuditFits(void) {
  checkMoreIsMark();
  checkHead();
  checkAuditFits();
  checkRestless();
  checkContrastFigures();
}
