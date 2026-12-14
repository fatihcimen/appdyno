// The Accessibility pane's words at the Inspector's width, in both of the window's languages, none cut; 300 findings
// shown within a frame's budget; and a contrast said in a person's figures.
#import "AuditPane.h"
#import "SelfTest.h"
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
  [pane show:@{@"op": @"audit",
               @"state": @"done",
               @"standard": @"wcag22-aa",
               @"summary": @"WCAG 2.2 AA, this screen: 0 failed, 10 for a person; 6 of 55 criteria tested, 49 not. Not a conformance result.",
               @"baselineFile": @"/Users/someone/Projects/shop/.appdyno/a11y-baseline.json",
               @"baseline": @"against /Users/someone/Projects/shop/.appdyno/a11y-baseline.json: new 2; known 1; waived 0",
               @"issues": @[findingOn(@"Mobile phone, caret kept", 1)],
               @"names": names}];
  [pane choose:@"f1 text 2.0"];
  [pane layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *here = [NSMutableArray array];
  MVWordsCut(pane, pane, here);
  if (here.count) [found addObject:[NSString stringWithFormat:@"%.0f: %@", wide, [here componentsJoinedByString:@", "]]];
}

NSDictionary *MVAuditOf(NSUInteger count) {
  NSMutableArray *many = [NSMutableArray array];
  for (NSUInteger i = 0; i < count; i++) {
    NSMutableDictionary *f = [findingOn([NSString stringWithFormat:@"Row %lu", (unsigned long)i], i) mutableCopy];
    // each a line beneath of its own, as many at one place say: no row's height is another's, kept from before
    f[@"count"] = @(i + 2);
    [many addObject:f];
  }
  return @{@"op": @"audit",
           @"state": @"done",
           @"standard": @"wcag22-aa",
           @"summary": @"WCAG 2.2 AA",
           @"issues": many,
           @"names": @{@"1.4.3": @"Contrast (Minimum)", @"1.4.6": @"Contrast (Enhanced)", @"4.1.2": @"Name, Role, Value"}};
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
  CFTimeInterval began = CACurrentMediaTime();
  [pane show:many];
  double listed = (CACurrentMediaTime() - began) * 1000;
  [pane layoutSubtreeIfNeeded];
  double ms = (CACurrentMediaTime() - began) * 1000;
  // where a slow show's time went: its rows made and given to the list, and then the pane laid out
  MVCheck(@"audit: 300 findings are shown in under 100 ms", ms < 100 && pane.rows.count == 301, [NSString stringWithFormat:@"%.0f ms (%.0f to list, %.0f to lay out), %lu rows", ms, listed, ms - listed, (unsigned long)pane.rows.count]);
  // and drawn, each row's chips among it, in a window behind as the Inspector's, then shown again as Refresh shows them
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
  MVJudgeTime(@"speed: 300 findings, each with its chips, drawn in the Accessibility pane and drawn again, each within a hitch", first < 100 && again < 100, [NSString stringWithFormat:@"%.0f ms, again %.0f ms", first, again]);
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
    [pane show:@{@"op": @"audit",
                 @"state": @"done",
                 @"standard": @"wcag22-aa",
                 @"summary": @"WCAG 2.2 AA",
                 @"issues": @[f]}];
    [said addObject:pane.rows.lastObject.title ?: @""];
  }
  MVTestTurkish(NO);
  MVCheck(@"audit: a contrast is said in a person's figures, what it needs and its range in words, in either language", [said isEqual:(@[@"6.3:1 #54595D on #F3F3F2, needs 4.5:1; 2.5:1 to 6.4:1 over what is behind it", @"6.3:1, #F3F3F2 üzerinde #54595D, 4.5:1 gerekir; arkasındakine göre 2.5:1 ile 6.4:1 arası"])], [said componentsJoinedByString:@" | "]);
}

void MVCheckAuditFits(void) {
  checkAuditFits();
  checkContrastFigures();
}
