// The Flow pane and what a click does there: what a window draws of a recording, a replay and an element, with no device.
// Its steps were once the file's own lines, `tap id=submit`, ticked alike whatever a replay did: each check here reads
// what a person reads.
#import "FlowPane.h"
#import "List.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SelfTestTime.h"
#import "WindowParts.h"
#import "Words.h"

/// A recording of three steps, the last to look at, as the parent sends it.
static NSDictionary *recording(BOOL on) {
  return @{@"on": @(on),
           @"starting": @NO,
           @"saves": @"to the Desktop",
           @"lines": @[@"launch", @"tap id=submit", @"tap x=1 y=2 !coordinates"],
           @"look": @[@"step 3: coordinates"],
           @"steps": @[@{@"says": @[@"Open the app"],
                         @"at": @1},
                       @{@"says": @[@"Tap “%@”", @"Send"],
                         @"by": @[@"by its id %@", @"submit"],
                         @"at": @65400},
                       @{@"says": @[@"Tap a point of the screen"],
                         @"at": @70000,
                         @"note": @"Nothing named this spot: a replay touches the same point of the screen"}]};
}

/// The same flow saved, replayed: `ran` for each step, and how the run stands.
static NSDictionary *replayed(NSArray *ran, NSDictionary *run) {
  NSMutableArray *steps = [NSMutableArray array];
  NSArray *says = @[@[@"Open the app"], @[@"Tap “%@”", @"Send"], @[@"Wait for “%@”", @"Thanks"]];
  [says enumerateObjectsUsingBlock:^(NSArray *said, NSUInteger i, __unused BOOL *stop) {
    NSMutableDictionary *step = [@{@"says": said} mutableCopy];
    if (i < ran.count && ![ran[i] isEqual:NSNull.null]) [step addEntriesFromDictionary:@{@"ran": ran[i],
                                                                                         @"ms": @(1234 * (i + 1))}];
    [steps addObject:step];
  }];
  return @{@"on": @NO,
           @"starting": @NO,
           @"file": @"/x/a b.flow",
           @"lines": @[],
           @"look": @[],
           @"steps": steps,
           @"run": run};
}

/// A step chosen in the list is named in a field under it: what the pane asks, with the file it shows where it shows one.
static void checkNaming(MVFlowPane *pane) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  MVList *steps = [pane valueForKey:@"_steps"];
  NSTextField *field = [pane valueForKey:@"_name"];
  MVCheck(@"flow: with no step chosen there is no name to write", field.superview.hidden, nil);
  [steps selectKey:@"2"];
  MVCheck(@"flow: a step chosen has a field for its name", !field.superview.hidden && [field.stringValue isEqual:@""], field.stringValue);
  field.stringValue = @"checkout.submit";
  [(NSButton *)MVFindControl(pane, @"nameStep") performClick:nil];
  NSDictionary *asked = sent.lastObject;
  MVCheck(@"flow: Name Step asks for that step by its number, in the recording", [asked[@"name"] isEqual:@"nameStep"] && [asked[@"step"] isEqual:@2] && [asked[@"as"] isEqual:@"checkout.submit"] && !asked[@"file"], asked.description);
  NSMutableDictionary *named = [recording(YES) mutableCopy];
  named[@"steps"] = @[@{@"says": @[@"Open the app"]}, @{@"says": @[@"Tap “%@”", @"Send"],
                                                        @"as": @"checkout.submit"},
                      @{@"says": @[@"Type “%@”", @"Ada"]}];
  [pane show:named];
  MVCheck(@"flow: the step named stays chosen as the next lines come", [steps.selected.key isEqual:@"2"] && [field.stringValue isEqual:@"checkout.submit"], field.stringValue);
  named[@"on"] = @NO;
  named[@"file"] = @"/x/a b.flow";
  named[@"steps"] = @[@{@"says": @[@"Open the app"]}, @{@"says": @[@"Tap “%@”", @"Send"],
                                                        @"as": @"checkout.submit"},
                      @{@"says": @[@"Tap “%@”", @"Pay"],
                        @"as": @"checkout.send"}];
  [pane show:named];
  [steps selectKey:@"3"];
  MVCheck(@"flow: a named step's field holds its name", [field.stringValue isEqual:@"checkout.send"], field.stringValue);
  [field sendAction:field.action to:field.target];
  asked = sent.lastObject;
  MVCheck(@"flow: once saved, a name goes to the file the pane shows", [asked[@"step"] isEqual:@3] && [asked[@"file"] isEqual:@"/x/a b.flow"] && [asked[@"as"] isEqual:@"checkout.send"], asked.description);
  [steps selectKey:nil];
  MVTapEmits(nil);
}

/// A replay as it goes, passes and fails: each step's outcome and time in words, and the button that stops it.
/// A failed replay's line has its step's red cross beside its first line, in the pane, and VoiceOver hears only its words;
/// a replay that passed has none.
static void checkFailedMark(MVFlowPane *pane) {
  [pane layoutSubtreeIfNeeded];
  NSImageView *cross = [pane valueForKey:@"_failed"];
  NSTextField *field = [pane valueForKey:@"_state"];
  // the words where they stand by their own measure: a label's frame reaches a little past them on each side
  NSRect at = [cross convertRect:cross.bounds toView:pane], words = [field.superview convertRect:[field alignmentRectForFrame:field.frame] toView:pane];
  CGFloat line = ceil(field.font.ascender - field.font.descender + field.font.leading);
  CGFloat first = pane.isFlipped ? NSMinY(words) + line / 2 : NSMaxY(words) - line / 2;
  BOOL beside = !cross.hidden && NSWidth(at) > 4 && NSMinX(at) >= 0 && NSMaxX(at) <= NSMinX(words) && NSMaxX(words) <= NSWidth(pane.bounds) + 0.5 && fabs(NSMidY(at) - first) <= line / 2;
  BOOL red = [MVColorParts(cross.contentTintColor) isEqual:MVColorParts(MVRed())];
  [pane show:replayed(@[@"passed", @"passed", @"passed"], @{@"state": @"passed",
                                                            @"ms": @4012})];
  BOOL gone = cross.hidden;
  MVCheck(@"flow: a failed replay's line has its step's red cross beside its first line, in the pane, kept from VoiceOver, which hears its words; a passed one has none", beside && red && !cross.isAccessibilityElement && gone, [NSString stringWithFormat:@"cross %@, words %@, beside %d red %d spoken %d gone %d", NSStringFromRect(at), NSStringFromRect(words), beside, red, cross.isAccessibilityElement, gone]);
}

static void checkReplay(MVFlowPane *pane) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  [pane show:recording(NO)];
  [pane show:@{@"on": @NO,
               @"starting": @NO,
               @"file": @"/x/a b.flow",
               @"lines": @[],
               @"look": @[],
               @"steps": recording(NO)[@"steps"]}];
  MVCheck(@"flow: a flow saved can be replayed", pane.replayEnabled && [pane.replayTitle isEqual:@"Replay"] && [pane.stateShown isEqual:@"Saved as a b.flow in /x"], pane.stateShown);
  [(NSButton *)MVFindControl(pane, @"replayFlow") performClick:nil];
  MVCheck(@"flow: Replay asks for the file the pane shows", [sent.lastObject[@"name"] isEqual:@"replayFlow"] && [sent.lastObject[@"file"] isEqual:@"/x/a b.flow"], [sent.lastObject description]);
  MVList *steps = [pane valueForKey:@"_steps"];
  [pane show:replayed(@[@"passed", @"running"], @{@"state": @"running"})];
  MVCheck(@"flow: a replay under way says where it is, its step chosen, the rest not run", [pane.stateShown isEqual:@"Replaying step 2 of 3"] && [steps.selected.key isEqual:@"2"] && [pane.rows[0].detail isEqual:@"Passed in 1.2 s"] && [pane.rows[1].detail isEqual:@"Running"] && [pane.rows[2].detail isEqual:@"Not run"], [NSString stringWithFormat:@"%@ / %@", pane.stateShown, [[pane.rows valueForKey:@"detail"] componentsJoinedByString:@"|"]]);
  MVCheck(@"flow: and its button stops it, as no recording starts meanwhile", [pane.replayTitle isEqual:@"Stop"] && ![(NSButton *)MVFindControl(pane, @"recordFlow") isEnabled], pane.replayTitle);
  [(NSButton *)MVFindControl(pane, @"replayFlow") performClick:nil];
  MVCheck(@"flow: Stop asks the replay to stop", [sent.lastObject[@"name"] isEqual:@"replayStop"], [sent.lastObject description]);
  [pane show:replayed(@[@"passed", @"passed", @"passed"], @{@"state": @"passed",
                                                            @"ms": @4012})];
  MVCheck(@"flow: a replay that passed says so with its time, each step's time, and leaves no step chosen", [pane.stateShown isEqual:@"Replay passed: 3 steps in 4.0 s"] && [pane.rows[2].detail isEqual:@"Passed in 3.7 s"] && [pane.rows[2].symbol isEqual:@"checkmark.circle.fill"] && !steps.selected, pane.stateShown);
  [pane show:replayed(@[@"passed", @"passed", @"failed"], @{@"state": @"failed",
                                                            @"ms": @9000,
                                                            @"why": @[@"Did not show in %@ s", @"2"]})];
  MVCheck(@"flow: a replay that failed says at which step and why, in words", [pane.stateShown isEqual:@"Replay failed at step 3\nDid not show in 2 s"] && [pane.rows[2].detail isEqual:@"Failed after 3.7 s"] && [pane.rows[2].symbol isEqual:@"xmark.circle.fill"], pane.stateShown);
  checkFailedMark(pane);
  MVTapEmits(nil);
}

/// A flow of 60 steps, saved, and its replay: ran as far as `failed`, where it failed, when given.
static NSDictionary *longReplay(NSInteger failed) {
  NSMutableArray *steps = [NSMutableArray array];
  for (NSInteger i = 0; i < 60; i++) {
    NSMutableDictionary *step = [@{@"says": @[@"Tap “%@”", [NSString stringWithFormat:@"Row %ld", (long)i]],
                                   @"by": @[@"by its words"]} mutableCopy];
    if (failed >= 0 && i <= failed) [step addEntriesFromDictionary:@{@"ran": i < failed ? @"passed" : @"failed",
                                                                     @"ms": @300}];
    [steps addObject:step];
  }
  NSMutableDictionary *flow = [@{@"on": @NO,
                                 @"starting": @NO,
                                 @"file": @"/x/long.flow",
                                 @"lines": @[],
                                 @"look": @[],
                                 @"steps": steps} mutableCopy];
  if (failed >= 0) flow[@"run"] = @{@"state": @"failed",
                                    @"ms": @1500,
                                    @"why": @[@"Not on the screen"],
                                    @"detail": @"/x/long.flow:9: step 5 failed: tap text=\"Row 4\": not on the screen\non the screen: Row 0, Row 1, Row 2",
                                    @"at": @5};
  return flow;
}

static MVWindow *flowWindow(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"replay",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 700)];
  [window showPane:MVPaneFlow];
  return window;
}

/// A replay that failed near the top of a long flow left its list where it stood, at the end, and all the run said of
/// the failure was lost but for one line: the step stands in sight, and the rest is a real click away.
static void checkFailedInSight(void) {
  MVWindow *window = flowWindow();
  MVFlowPane *pane = window.inspector.flow;
  NSTableView *table = ((MVList *)[pane valueForKey:@"_steps"]).documentView;
  // saved, its list stands at its end, far past the step that will fail
  [window showFlow:longReplay(-1)];
  [window.nsWindow layoutIfNeeded];
  BOOL away = !NSIntersectsRect(table.visibleRect, [table rectOfRow:4]);
  [window showFlow:longReplay(4)];
  [window.nsWindow layoutIfNeeded];
  BOOL seen = away && NSIntersectsRect(table.visibleRect, [table rectOfRow:4]);
  MVFlowDetail *detail = [pane valueForKeyPath:@"_failure.detail"];
  BOOL folded = detail.isHiddenOrHasHiddenAncestor;
  MVClickControl(window.nsWindow, MVFindControl(pane, @"replayDetails"), @"replayDetails");
  MVPumpUntil(1, ^BOOL {
    return !detail.isHiddenOrHasHiddenAncestor;
  });
  NSButton *details = (NSButton *)MVFindControl(pane, @"replayDetails");
  MVCheck(@"flow: a replay failed near the top of a long flow has its step in sight, and all the run said of it a real click away", seen && folded && !detail.isHiddenOrHasHiddenAncestor && [detail.said hasSuffix:@"Row 2"] && details.accessibilityExpanded, [NSString stringWithFormat:@"row %@ in %@, folded %d, %@", NSStringFromRect([table rectOfRow:4]), NSStringFromRect(table.visibleRect), folded, details.title]);
  // a step chosen is named once the details are folded again: open, they take its room
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:4] byExtendingSelection:NO];
  NSView *naming = MVFindControl(pane, @"nameStep");
  BOOL gives = naming.isHiddenOrHasHiddenAncestor;
  [details performClick:nil];
  MVCheck(@"flow: a step chosen is named once a failure's details are folded, which take its room while open", gives && !naming.isHiddenOrHasHiddenAncestor, [NSString stringWithFormat:@"its name field %@, hidden while open %d, shown once folded %d", naming ? @"there" : @"gone", gives, !naming.isHiddenOrHasHiddenAncestor]);
  [window.nsWindow orderOut:nil];
}

/// A replay failed with its details open, in the window as short as it goes, in `turkish` or English: the details took
/// their whole height, and a window 520 points tall squeezed the steps to less than a row, which no scroll brought
/// clear. The window stands at most 520 points tall, the steps keep a whole row and scroll to their last, and
/// the details keep two lines and scroll to theirs. While it records, the hint on naming a step gives way, and is back
/// once it stops: with it, a recording grew the sweep's window, 452 points tall, by 10 in Turkish.
static void checkShortWindow(BOOL turkish) {
  MVTestTurkish(turkish);
  MVWindow *window = flowWindow();
  MVFlowPane *pane = window.inspector.flow;
  [window showFlow:longReplay(4)];
  [(NSButton *)MVFindControl(pane, @"replayDetails") performClick:nil];
  NSWindow *ns = window.nsWindow;
  NSTableView *table = ((MVList *)[pane valueForKey:@"_steps"]).documentView;
  MVFlowDetail *room = [pane valueForKeyPath:@"_failure.detail"];
  NSTextView *detail = room.documentView;
  // and with a step chosen, the row that names it in the place of the hint
  for (NSNumber *chosen in @[@NO, @YES]) {
    if (chosen.boolValue) [table selectRowIndexes:[NSIndexSet indexSetWithIndex:4] byExtendingSelection:NO];
    [ns setContentSize:NSMakeSize(NSWidth(ns.contentView.frame), 200)];
    MVPump(0.05);
    [ns layoutIfNeeded];
    CGFloat high = NSHeight(ns.contentView.frame);
    NSRect seen = table.visibleRect;
    NSRange shown = [table rowsInRect:seen];
    NSInteger whole = 0;
    for (NSUInteger row = shown.location; row < NSMaxRange(shown); row++) whole += NSContainsRect(seen, [table rectOfRow:(NSInteger)row]);
    CGFloat lines = NSHeight(room.contentView.bounds) / MVLineHeight(detail.font);
    NSInteger last = table.numberOfRows - 1;
    [table scrollRowToVisible:last];
    [detail scrollRangeToVisible:NSMakeRange(detail.string.length, 0)];
    [ns layoutIfNeeded];
    BOOL ends = NSContainsRect(table.visibleRect, [table rectOfRow:last]) && NSMaxY(detail.visibleRect) >= NSHeight(detail.frame) - 0.5;
    NSString *name = [NSString stringWithFormat:@"flow: a replay failed, its details open, in %@, %@, in a window as short as it goes: the window is at most 520 points tall, the steps keep a whole row and scroll to their last, the details two lines and scroll to theirs", turkish ? @"Turkish" : @"English", chosen.boolValue ? @"a step chosen" : @"none chosen"];
    MVCheck(name, high <= 520 && whole >= 1 && lines >= 1.95 && ends, [NSString stringWithFormat:@"window %.0f tall, %ld whole rows of steps, details %.1f lines, both ends reached %d", high, (long)whole, lines, ends]);
  }
  [table deselectAll:nil];
  [window showFlow:recording(YES)];
  NSView *naming = [pane valueForKey:@"_naming"];
  BOOL hidden = naming.isHiddenOrHasHiddenAncestor;
  [ns setContentSize:NSMakeSize(NSWidth(ns.contentView.frame), 200)];
  MVPump(0.05);
  [ns layoutIfNeeded];
  CGFloat high = NSHeight(ns.contentView.frame);
  // stopped, as Stop leaves it: saved, its line one, and the hint back
  NSMutableDictionary *saved = [recording(NO) mutableCopy];
  saved[@"file"] = @"/x/a b.flow";
  [window showFlow:saved];
  [ns setContentSize:NSMakeSize(NSWidth(ns.contentView.frame), 200)];
  MVPump(0.05);
  [ns layoutIfNeeded];
  CGFloat stopped = NSHeight(ns.contentView.frame);
  NSString *name = [NSString stringWithFormat:@"flow: while it records, in %@, the hint on naming a step gives way to its line and is back once it stops, and the window as short as it goes is at most 520 points tall in each", turkish ? @"Turkish" : @"English"];
  MVCheck(name, hidden && !naming.isHiddenOrHasHiddenAncestor && high <= 520 && stopped <= 520, [NSString stringWithFormat:@"hidden %d, back %d, window %.0f tall recording, %.0f stopped", hidden, !naming.isHiddenOrHasHiddenAncestor, high, stopped]);
  [ns orderOut:nil];
  MVTestTurkish(NO);
}

void MVCheckFlowSpeed(void) {
  // the slowest of three runs at -O2 on this Mac and a fifth, rounded up (39.3, 28.2, 4.0, 1.7 ms). Details is 3.6
  // to 4.2 ms in 18 of 21 runs over four commits and 5.0 to 5.3 in three, a tail three runs had not held: its slowest and
  // a fifth
  const double recordedMs = 48, failedMs = 34, detailsMs = 6.4, exportMs = 3;
  MVWindow *window = flowWindow();
  MVFlowPane *pane = window.inspector.flow;
  NSMutableArray *many = [NSMutableArray array];
  for (int i = 0; i < 500; i++) [many addObject:@{@"says": @[@"Tap “%@”", [NSString stringWithFormat:@"Row %d", i]],
                                                  @"by": @[@"by its words"],
                                                  @"at": @(i * 900)}];
  NSMutableDictionary *on = [recording(YES) mutableCopy];
  on[@"steps"] = many;
  double recorded = MVShownMs(window.nsWindow, ^{
    [window showFlow:on];
  });
  [window showFlow:longReplay(-1)];
  double failed = MVShownMs(window.nsWindow, ^{
    [window showFlow:longReplay(4)];
  });
  NSButton *details = (NSButton *)MVFindControl(pane, @"replayDetails");
  double opened = MVShownMs(window.nsWindow, ^{
    [details performClick:nil];
  });
  NSButton *export = MVFindControl(pane, @"flowExport");
  MVTapEmits(^(__unused NSDictionary *message){});
  double asked = MVShownMs(window.nsWindow, ^{
    [export.menu performActionForItemAtIndex:[export.menu indexOfItemWithRepresentedObject:@"flowCopyCI"]];
  });
  MVTapEmits(nil);
  MVJudgeTime(@"speed: the Export menu's Copy CI Command asks for the line", asked < exportMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", asked, exportMs]);
  MVJudgeTime(@"speed: the Flow Recording pane shows a recording of 500 steps, each saying how it is found", recorded < recordedMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", recorded, recordedMs]);
  MVJudgeTime(@"speed: a replay failed, its step brought into sight", failed < failedMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", failed, failedMs]);
  MVJudgeTime(@"speed: Details opens all a failed replay said", opened < detailsMs, [NSString stringWithFormat:@"%.1f ms (budget %.1f ms)", opened, detailsMs]);
  [window showFlow:@{@"on": @NO,
                     @"starting": @NO,
                     @"lines": @[]}];
  [window.nsWindow orderOut:nil];
}

void MVSweepFlow(MVWindow *window) {
  NSMutableDictionary *on = [recording(YES) mutableCopy];
  // from a whole second of the held clock: 65 s taken off a moment that has a fraction, through milliseconds, read
  // a hair under 65 one run in four, and its line 1:04
  on[@"since"] = @(floor(MVNow().timeIntervalSince1970) * 1000 - 65000);
  [window showPane:MVPaneFlow];
  [window showFlow:on];
  MVSweepLook(window.nsWindow, @"window: flow, recording, where Stop saves it");
  // stopped: where it saved, and the hint on naming a step, which gives way while it records
  NSMutableDictionary *saved = [on mutableCopy];
  saved[@"on"] = @NO;
  saved[@"file"] = @"/x/a b.flow";
  [window showFlow:saved];
  MVSweepLook(window.nsWindow, @"window: flow, saved, the hint on naming a step");
  [window showFlow:longReplay(4)];
  [(NSButton *)MVFindControl(window.inspector.flow, @"replayDetails") performClick:nil];
  MVSweepLook(window.nsWindow, @"window: flow, a replay failed, its details open");
  MVCheckDetailsRead(@"window: flow, a replay failed, its details open");
  [window showFlow:@{@"on": @NO,
                     @"starting": @NO,
                     @"lines": @[]}];
}

/// The pane `wide` points wide in each of its states: what is cut in each goes in `found`.
static void fitsAt(double wide, NSMutableArray<NSString *> *found) {
  MVFlowPane *pane = [[MVFlowPane alloc] initWithFrame:NSMakeRect(0, 0, wide, 900) target:NSNull.null];
  void (^state)(NSString *, NSDictionary *) = ^(NSString *name, NSDictionary *m) {
    if (m) [pane show:m];
    [pane layoutSubtreeIfNeeded];
    NSMutableArray<NSString *> *here = [NSMutableArray array];
    MVWordsCut(pane, pane, here);
    if (here.count) [found addObject:[NSString stringWithFormat:@"%.0f %@: %@", wide, name, [here componentsJoinedByString:@", "]]];
  };
  [pane showElement:@{@"role": @"textField",
                      @"label": @"Mobile phone, caret kept",
                      @"id": @"mobile_caret_input",
                      @"tap": @"tap id=x",
                      @"contrast": @[],
                      @"contrastNote": @"Not read while recording"}];
  state(@"empty", nil);
  NSView *record = MVFindControl(pane, @"recordFlow");
  NSView *card = [[pane valueForKey:@"_what"] superview].superview;
  NSView *clicks = [pane valueForKey:@"_clicks"];
  NSRect r = [record convertRect:record.bounds toView:pane], c = [card convertRect:card.bounds toView:pane], k = [clicks convertRect:clicks.bounds toView:pane];
  double top = pane.isFlipped ? NSMinY(r) : NSHeight(pane.bounds) - NSMaxY(r);
  MVCheck(@"flow: its column starts at the pane's top left, and its card and choices span it", NSMinX(r) < 0.5 && top < 0.5 && NSMinX(c) < 0.5 && fabs(NSWidth(c) - wide) < 0.5 && fabs(NSWidth(k) - wide) < 0.5, [NSString stringWithFormat:@"record %@, card %@, choices %@", NSStringFromRect(r), NSStringFromRect(c), NSStringFromRect(k)]);
  state(@"recording", recording(YES));
  NSMutableDictionary *saved = [recording(NO) mutableCopy];
  saved[@"file"] = @"/Users/someone/Desktop/appdyno-ux-dev 2026-12-04 21.59.00.flow";
  saved[@"end"] = @"It ended on another screen than it began on: an app that reopens its last screen starts a replay there";
  state(@"saved", saved);
  state(@"replaying", replayed(@[@"passed", @"running"], @{@"state": @"running"}));
  state(@"failed", replayed(@[@"passed", @"passed", @"failed"], @{@"state": @"failed",
                                                                  @"ms": @9000,
                                                                  @"why": @[@"The device did not answer in time"]}));
  [[pane valueForKey:@"_steps"] selectKey:@"2"];
  state(@"naming", nil);
}

/// At the Inspector's width, and at what it leaves beside scroll bars that always show, in both of the window's
/// languages: its column fills the pane from its top, and no word of its own is cut in any state. The column once stood
/// in the middle of the pane, its card at the right.
static void checkFits(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    for (NSNumber *width in @[@288, @272]) fitsAt(width.doubleValue, found);
    MVCheck(turkish.boolValue ? @"flow: no word of its own is cut in Turkish" : @"flow: no word of its own is cut", !found.count, [found componentsJoinedByString:@"; "]);
  }
  MVTestTurkish(NO);
}

void MVCheckFlow(void) {
  id target = NSNull.null;
  MVFlowPane *pane = [[MVFlowPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 600) target:target];
  MVCheck(@"flow: its record button is the table's", MVFindControl(pane, @"recordFlow") != nil, nil);
  MVCheck(@"flow: a click touches the device until a person says otherwise", pane.clickDoes == nil, nil);
  [pane layoutSubtreeIfNeeded];
  NSTextField *naming = [pane valueForKey:@"_naming"];
  NSView *steps = [pane valueForKey:@"_steps"];
  MVCheck(@"flow: no steps yet says how to make them", !naming.hidden && steps.hidden && [naming.stringValue isEqual:MVWord(@"No steps yet. Press Record, then click the device: each click is a step here.")], naming.stringValue);
  [pane chooseClick:@"copy"];
  MVCheck(@"flow: a click can copy", [pane.clickDoes isEqual:@"copy"], nil);
  [pane chooseClick:@"assert"];
  MVCheck(@"flow: a click can assert", [pane.clickDoes isEqual:@"assert"], nil);
  [pane chooseClick:@"touch"];

  // begun 65 s before now, as the parent says it
  NSMutableDictionary *begun = [recording(YES) mutableCopy];
  begun[@"since"] = @((MVNow().timeIntervalSince1970 - 65) * 1000);
  [pane show:begun];
  MVCheck(@"flow: the button stops what is recording, and the line under it says what it records, its steps and its time", [pane.recordTitle isEqual:@"Stop"] && [pane.stateShown isEqual:@"Recording this device: 3 steps, 1 to look at · 1:05\nStop saves it to the Desktop as a flow file"], pane.stateShown);
  [pane show:recording(YES)];
  NSArray *titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"flow: each step is said in words, by what it touched", [titles isEqual:@[@"Open the app", @"Tap “Send”", @"Tap a point of the screen"]], [titles componentsJoinedByString:@"|"]);
  MVTestTurkish(YES);
  [pane show:recording(YES)];
  NSArray *turkish = [pane.rows valueForKey:@"title"];
  NSString *byId = pane.rows[1].detail;
  NSArray *formatted = @[MVFormat(@"Restore All", @[]), MVFormat(@"Not said by %@ anywhere", @[@"x"])];
  MVTestTurkish(NO);
  [pane show:recording(YES)];
  MVCheck(@"flow: in a Turkish window each step is said in Turkish, one with no name in it as well", [turkish isEqual:@[@"Uygulamayı aç", @"“Send” öğesine dokun", @"Ekranda bir noktaya dokun"]], [turkish componentsJoinedByString:@"|"]);
  MVCheck(@"flow: in a Turkish window how a replay finds a step by its id is said in Turkish", [byId hasSuffix:@" · submit kimliğiyle"], byId);
  MVCheck(@"words: a row with no place for a value, given to MVFormat, is said in Turkish as MVWord says it, and a pattern the table lacks as it came", [formatted isEqual:@[@"Tümünü Geri Yükle", @"Not said by x anywhere"]], [formatted componentsJoinedByString:@"|"]);
  MVCheck(@"flow: with its number, when it was recorded and how a replay finds what it touched", [pane.rows[1].detail isEqual:@"Step 2 · 1:05 · by its id submit"], pane.rows[1].detail);
  NSString *all = [[[pane.rows valueForKey:@"title"] arrayByAddingObjectsFromArray:[pane.rows valueForKey:@"detail"]] componentsJoinedByString:@"|"];
  MVCheck(@"flow: and no line of the file", [all rangeOfString:@"(\\b(tap|id|text|role)=|!coordinates|\\blaunch\\b)" options:NSRegularExpressionSearch].location == NSNotFound, all);
  MVCheck(@"flow: a step to look at says why, in words as well as a colour", [pane.rows[2].detail hasPrefix:@"Nothing named this spot"] && [pane.rows[2].symbol isEqual:@"exclamationmark.triangle.fill"], pane.rows[2].detail);
  MVCheck(@"flow: and says it whole, on as many lines as it takes: its middle, which says why, was cut", pane.rows[2].wraps && !pane.rows[1].wraps, nil);
  NSMutableDictionary *checked = [recording(YES) mutableCopy];
  checked[@"steps"] = @[@{@"says": @[@"Tap “%@”", @"Send"]}, @{@"says": @[@"Check that “%@” shows", @"Paid"],
                                                               @"by": @[@"by its words"]}];
  [pane show:checked];
  MVCheck(@"flow: a check added stands apart from the touches around it, in the accent's colour, and says how it is found", [pane.rows[1].symbol isEqual:@"checkmark.seal"] && [MVColorParts(pane.rows[1].tint) isEqual:MVColorParts(MVAccent())] && [MVColorParts(pane.rows[0].tint) isEqual:MVColorParts(MVQuietColor())] && [pane.rows[1].detail isEqual:@"Step 2 · by its words"], pane.rows[1].detail);
  checkNaming(pane);
  checkReplay(pane);
  checkFailedInSight();
  checkShortWindow(NO);
  checkShortWindow(YES);
  [pane show:@{@"on": @NO,
               @"starting": @YES,
               @"lines": @[]}];
  MVCheck(@"flow: a start can't be pressed twice", ![pane.recordTitle isEqual:@"Record"], pane.recordTitle);
  MVCheckFlowElement(pane);
  checkFits();

  // a long recording is set and laid out in less than a frame's budget of the main thread
  NSMutableArray *many = [NSMutableArray array];
  for (int i = 0; i < 300; i++) [many addObject:@{@"says": @[@"Tap “%@”", [NSString stringWithFormat:@"Row %d", i]],
                                                  @"at": @(i * 900)}];
  NSMutableDictionary *longOne = [recording(YES) mutableCopy];
  longOne[@"steps"] = many;
  double ms = MVLeastMs(100, ^{
    [pane show:recording(YES)];
    [pane layoutSubtreeIfNeeded];
    CFTimeInterval began = CACurrentMediaTime();
    [pane show:longOne];
    [pane layoutSubtreeIfNeeded];
    return (CACurrentMediaTime() - began) * 1000;
  });
  MVCheck(@"flow: 300 steps are shown in under 100 ms", ms < 100 && pane.rows.count == 300, [NSString stringWithFormat:@"%.0f ms", ms]);
  NSRect mark = MVMarkFrame(@{@"x": @0.1,
                              @"y": @0.2,
                              @"w": @0.5,
                              @"h": @0.25},
                            CGSizeMake(200, 400));
  MVCheck(@"flow: a mark stands from the picture's top", fabs(mark.origin.x - 20) < 0.01 && fabs(mark.origin.y - 220) < 0.01 && fabs(mark.size.height - 100) < 0.01, NSStringFromRect(mark));

  NSPasteboard *board = [NSPasteboard pasteboardWithUniqueName];
  MVCopyText(@"id=submit", board);
  MVCheck(@"flow: what is copied is on the pasteboard", [[board stringForType:NSPasteboardTypeString] isEqual:@"id=submit"], nil);
  [board releaseGlobally];
}
