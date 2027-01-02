// The Flow pane's Export menu: there once a flow is saved and not while one records; its YAML asked for in a save panel
// and written by the agent's own export, and the line that runs it in CI asked of the parent, in Turkish as in English.
// And the walk that finds a pane's words cut, which the Flow and Data checks share, and what is under the pointer.
#import "FlowPane.h"
#import "Open.h"
#import "PaneFrame.h"
#import "Passes.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SelfTestFlow.h"
#import "WindowParts.h"
#import "Words.h"

/// A saved flow, or one recording, as the parent says it.
static NSDictionary *flowSaid(BOOL on) {
  return on ? @{@"on": @YES,
                @"starting": @NO,
                @"lines": @[],
                @"look": @[]}
            : @{@"on": @NO,
                @"starting": @NO,
                @"file": @"/x/a b.flow",
                @"lines": @[],
                @"look": @[]};
}

static void checkExport(MVWindow *window) {
  MVFlowPane *pane = window.inspector.flow;
  NSButton *menu = MVFindControl(pane, @"flowExport");
  [window showFlow:flowSaid(YES)];
  BOOL recording = menu.hidden;
  [window showFlow:flowSaid(NO)];
  [window.nsWindow layoutIfNeeded];
  NSView *reveal = MVFindControl(pane, @"flowReveal");
  MVCheck(@"flow: Export stands beside Show in Finder once a flow is saved, and not while one records", recording && !menu.hidden && NSMaxX(menu.frame) <= NSMinX(reveal.frame) && [menu.accessibilityLabel isEqual:MVWord(@"Export")] && NSWidth(menu.frame) >= 20 && NSHeight(menu.frame) >= 20, [NSString stringWithFormat:@"%d %@ %@", recording, NSStringFromRect(menu.frame), NSStringFromRect(reveal.frame)]);
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  MVClickControl(window.nsWindow, menu, @"flowExport");
  MVPumpUntil(1, ^BOOL {
    return [MVLastOpened() isEqual:@"export menu"];
  });
  MVCheck(@"flow: a real click on Export opens its menu, which a window kept behind opens not", [MVLastOpened() isEqual:@"export menu"], MVLastOpened());
  // an item chosen as a click on it chooses it: a posted click would open the menu on the screen
  NSInteger yaml = [menu.menu indexOfItemWithRepresentedObject:@"flowExportYaml"], ci = [menu.menu indexOfItemWithRepresentedObject:@"flowCopyCI"];
  [menu.menu performActionForItemAtIndex:yaml];
  MVCheck(@"flow: Export as Maestro YAML… asks for a file in a save panel, which a window kept behind opens not", [MVLastOpened() isEqual:@"save panel"] && !sent.count && [[menu.menu itemAtIndex:yaml].title isEqual:MVWord(@"Export as Maestro YAML…")], sent.description);
  [pane exportTo:@"/y/a b.yaml"];
  MVCheck(@"flow: the file chosen is written by the agent's own export, the parent's", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"exportFlow", @"file": @"/x/a b.flow", @"to": @"/y/a b.yaml"}], [sent.lastObject description]);
  [menu.menu performActionForItemAtIndex:ci];
  MVCheck(@"flow: Copy CI Command asks the parent for the line that runs the flow in CI", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"copyFlowCI", @"file": @"/x/a b.flow"}] && [[menu.menu itemAtIndex:ci].title isEqual:MVWord(@"Copy CI Command")], [sent.lastObject description]);
  [window openFile:@"/x/login.yaml"];
  MVCheck(@"flow: a Maestro test opened by File › Open… is the parent's to read as a flow", [MVOpenKinds(YES) containsObject:@"yaml"] && ![MVOpenKinds(NO) containsObject:@"yaml"] && [sent.lastObject isEqual:@{@"op": @"control", @"name": @"openFlow", @"file": @"/x/login.yaml"}], [sent.lastObject description]);
  MVTapEmits(nil);
}

/// A replay of three steps that failed at the third, which the run can go on from or not; then one that went on from it.
static void checkGoOn(MVWindow *window) {
  MVFlowPane *pane = window.inspector.flow;
  NSDictionary *open = @{@"says": @[@"Open the app"]}, *tap = @{@"says": @[@"Tap “%@”", @"Send"]};
  void (^show)(NSString *, NSString *, NSDictionary *) = ^(NSString *before, NSString *last, NSDictionary *run) {
    NSMutableDictionary *said = [flowSaid(NO) mutableCopy];
    NSMutableArray *steps = [NSMutableArray array];
    [@[open, tap, tap] enumerateObjectsUsingBlock:^(NSDictionary *step, NSUInteger i, __unused BOOL *stop) {
      NSMutableDictionary *ran = [step mutableCopy];
      ran[@"ran"] = i == 2 ? last : before;
      [steps addObject:ran];
    }];
    said[@"steps"] = steps;
    said[@"run"] = run;
    [window showFlow:said];
    [window.nsWindow layoutIfNeeded];
  };
  NSButton *from = MVFindControl(pane, @"replayFrom"), *fold = MVFindControl(pane, @"replayDetails");
  show(@"passed", @"failed", @{@"state": @"failed",
                               @"why": @[@"Not on the screen"],
                               @"detail": @"a teardown's own"});
  BOOL none = from.isHiddenOrHasHiddenAncestor && !fold.isHiddenOrHasHiddenAncestor;
  show(@"passed", @"failed", @{@"state": @"failed",
                               @"why": @[@"Not on the screen"],
                               @"detail": @"step 3 failed",
                               @"at": @3});
  NSButton *opens = MVFindControl(pane, @"flowOpen");
  MVOpenOutside(@"");
  MVClickControl(window.nsWindow, opens, @"flowOpen");
  MVPumpUntil(1, ^BOOL {
    return MVLastOpened().length > 0;
  });
  NSString *plain = opens.toolTip;
  show(@"passed", @"failed", @{@"state": @"failed",
                               @"why": @[@"Not on the screen"],
                               @"detail": @"/x/a b.flow:12: step 3 failed: tap text=\"Send\"",
                               @"at": @3});
  MVCheck(@"flow: under a failed step Show in File opens the flow's file, and says the line of the step where the run did", [MVLastOpened() isEqual:@"/x/a b.flow"] && [plain isEqual:MVWord(@"Opens the flow's file")] && [opens.toolTip isEqual:MVFormat(@"Opens the flow's file. The step is on line %@.", @[@"12"])], [NSString stringWithFormat:@"%@ | %@ | %@", MVLastOpened(), plain, opens.toolTip]);
  double ends = NSMaxX([opens convertRect:opens.bounds toView:pane]), column = NSMaxX([from convertRect:from.bounds toView:pane]);
  MVCheck(@"flow: Show in File ends its line at the edge the button under it ends at", fabs(ends - column) < 1, [NSString stringWithFormat:@"%.1f, %.1f", ends, column]);
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  MVClickControl(window.nsWindow, from, @"replayFrom");
  MVPumpUntil(1, ^BOOL {
    return sent.count > 0;
  });
  MVTapEmits(nil);
  MVCheck(@"flow: a failed replay goes on from the step it failed at by a button, where a command could only be read", none && [from.title isEqual:MVFormat(@"Replay From Step %@", @[@"3"])] && [sent.lastObject isEqual:@{@"op": @"control",
                                                                                                                                                                                                                            @"name": @"replayFlow",
                                                                                                                                                                                                                            @"file": @"/x/a b.flow",
                                                                                                                                                                                                                            @"from": @3}],
          [NSString stringWithFormat:@"%d %@ %@", none, from.title, sent.lastObject]);
  show(nil, @"passed", @{@"state": @"passed",
                         @"ms": @1500});
  MVCheck(@"flow: a replay that went on from a step counts the steps it ran, and offers no more to go on from", [pane.stateShown isEqual:MVFormat(@"Replay passed: one step in %@ s", @[MVFlowSeconds(@1500)])] && fold.isHiddenOrHasHiddenAncestor && from.isHiddenOrHasHiddenAncestor, pane.stateShown);
}

void MVCheckFlowExport(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"export",
                        @"look": @{@"controls": @[@"home"]}}];
    [window showPane:MVPaneFlow];
    checkExport(window);
    checkGoOn(window);
    [window showFlow:@{@"on": @NO,
                       @"starting": @NO,
                       @"lines": @[]}];
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheckSelect();
}

void MVWordsCut(NSView *view, NSView *pane, NSMutableArray<NSString *> *found) {
  if (view.isHiddenOrHasHiddenAncestor || [view isKindOfClass:NSTableView.class]) return;
  // where it stands by its own measure: a label's frame reaches a little past its words on each side
  NSRect at = view.superview ? [view.superview convertRect:[view alignmentRectForFrame:view.frame] toView:pane] : view.bounds;
  NSString *words = nil;
  CGFloat needs = 0;
  if ([view isKindOfClass:NSButton.class]) {
    words = ((NSButton *)view).title;
    needs = view.intrinsicContentSize.width;
  } else if ([view isKindOfClass:NSTextField.class] && !((NSTextField *)view).editable) {
    NSTextField *field = (NSTextField *)view;
    words = field.stringValue;
    BOOL oneLine = field.maximumNumberOfLines == 1 || !field.cell.wraps;
    // what its cell needs is a frame, which reaches past the words on each side as far as the frame does: by its own
    // measure, as `at` is, or a label at just its width read as cut by those sides
    needs = oneLine ? NSWidth([view alignmentRectForFrame:NSMakeRect(0, 0, [field.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width, 100)]) : 0;
    // wrapped as the cell lays it out, in its whole frame
    if (!oneLine && [field.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(view.frame), 10000)].height > NSHeight(view.frame) + 1) needs = 10000;
  }
  if (words.length && (needs > NSWidth(at) + 1 || NSMinX(at) < -0.5 || NSMaxX(at) > NSWidth(pane.bounds) + 0.5)) [found addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f at %.0f)", words, NSWidth(at), needs, NSMinX(at)]];
  for (NSView *child in view.subviews) MVWordsCut(child, pane, found);
}

/// A window kept behind that holds the pane alone, at the pane's size.
static NSWindow *paneBehind(MVFlowPane *pane) {
  NSWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:pane.bounds styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  [window.contentView addSubview:pane];
  return window;
}

/// The pane `wide` points wide in each of its states: what is cut in each goes in `found`.
static void fitsAt(double wide, NSMutableArray<NSString *> *found) {
  MVFlowPane *pane = [[MVFlowPane alloc] initWithFrame:NSMakeRect(0, 0, wide, 900) target:NSNull.null];
  NSWindow *window = paneBehind(pane);
  MVPumpUntil(2, ^BOOL { return !MVPassesDue(); });
  void (^state)(NSString *, NSDictionary *) = ^(NSString *name, NSDictionary *m) {
    if (m) [pane show:m];
    // a button that comes beside a line narrows it, and the line wraps in the same turn's second layout
    MVPump(0.03);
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
  NSView *card = [[pane valueForKeyPath:@"_pointer._what"] superview].superview;
  NSView *clicks = [pane valueForKeyPath:@"_pointer.clicks"];
  NSView *heading = [[pane valueForKeyPath:@"_pointer.arrangedSubviews"] firstObject];
  NSRect r = [record convertRect:record.bounds toView:pane], c = [card convertRect:card.bounds toView:pane], k = [clicks convertRect:clicks.bounds toView:pane];
  MVCheck(@"flow: Record stands at the end of the pane's foot, and its card and choices span the pane, the heading over the card at its left", NSMinX([heading alignmentRectForFrame:heading.frame]) < 0.5 && NSWidth(heading.frame) > wide - 0.5 && [record isDescendantOf:pane.column.foot] && fabs(NSMaxX(r) - wide) < 0.5 && NSMinX(c) < 0.5 && fabs(NSWidth(c) - wide) < 0.5 && fabs(NSWidth(k) - wide) < 0.5, [NSString stringWithFormat:@"record %@, card %@, choices %@", NSStringFromRect(r), NSStringFromRect(c), NSStringFromRect(k)]);
  state(@"recording", MVFlowRecording(YES));
  NSMutableDictionary *saved = [MVFlowRecording(NO) mutableCopy];
  saved[@"file"] = @"/Users/someone/Desktop/appdyno-ux-dev 2026-12-04 21.59.00.flow";
  saved[@"end"] = @"It ended on another screen than it began on: an app that reopens its last screen starts a replay there";
  state(@"saved", saved);
  state(@"replaying", MVFlowReplayed(@[@"passed", @"running"], @{@"state": @"running"}));
  state(@"failed", MVFlowReplayed(@[@"passed", @"passed", @"failed"], @{@"state": @"failed",
                                                                        @"ms": @9000,
                                                                        @"why": @[@"The device did not answer in time"]}));
  [[pane valueForKey:@"_steps"] selectKey:@"2"];
  state(@"naming", nil);
  [window close];
}

/// What chooses a click comes a pass after the pane, and its room is kept: AppKit lays a pop-up out for as long as all of
/// the pane's words, and a recording's pane comes with its steps.
static void checkChoiceLater(void) {
  MVFlowPane *pane = [[MVFlowPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 600) target:NSNull.null];
  NSWindow *window = paneBehind(pane);
  [pane layoutSubtreeIfNeeded];
  NSView *clicks = [pane valueForKeyPath:@"_pointer.clicks"];
  BOOL before = MVFindControl(pane, @"clickDoes") != nil;
  NSRect kept = clicks.frame;
  MVPumpUntil(2, ^BOOL { return !MVPassesDue(); });
  [pane layoutSubtreeIfNeeded];
  NSView *choice = MVFindControl(pane, @"clickDoes");
  MVCheck(@"flow: what a click does is chosen in a row that comes a pass after the pane, its room kept", !before && choice && [choice isDescendantOf:clicks] && NSHeight(kept) > 15 && NSMinY(kept) == NSMinY(clicks.frame) && NSHeight(kept) == NSHeight(clicks.frame), [NSString stringWithFormat:@"there before %d, after %d; %@, then %@", before, choice != nil, NSStringFromRect(kept), NSStringFromRect(clicks.frame)]);
  [window close];
}

/// At the Inspector's width, and at what it leaves beside scroll bars that always show, in both of the window's
/// languages: its column fills the pane from its top, and no word of its own is cut in any state. The column once stood
/// in the middle of the pane, its card at the right.
void MVCheckFlowFits(void) {
  checkChoiceLater();
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    for (NSNumber *width in @[@288, @272]) fitsAt(width.doubleValue, found);
    MVCheck(turkish.boolValue ? @"flow: no word of its own is cut in Turkish" : @"flow: no word of its own is cut", !found.count, [found componentsJoinedByString:@"; "]);
  }
  MVTestTurkish(NO);
}

void MVCheckDetailsRead(NSString *surface) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_SWEEP_LOOK"];
  if (!folder.length) return;
  // the picture's words, by the name the sweep gives the surface's files: the one written last is this variant's
  NSString *name = [[surface stringByReplacingOccurrencesOfString:@" " withString:@"-"] stringByReplacingOccurrencesOfString:@":" withString:@""].lowercaseString;
  NSURL *last = nil;
  NSDate *when = NSDate.distantPast;
  for (NSURL *file in [NSFileManager.defaultManager contentsOfDirectoryAtURL:[NSURL fileURLWithPath:folder] includingPropertiesForKeys:@[NSURLContentModificationDateKey] options:0 error:nil]) {
    NSDate *at = nil;
    [file getResourceValue:&at forKey:NSURLContentModificationDateKey error:nil];
    if (![file.lastPathComponent hasPrefix:name] || ![file.pathExtension isEqual:@"json"] || [at compare:when] != NSOrderedDescending) continue;
    last = file;
    when = at;
  }
  NSDictionary *said = last ? [NSJSONSerialization JSONObjectWithData:[NSData dataWithContentsOfURL:last] options:0 error:nil] : nil;
  NSArray<NSString *> *read = [said[@"labels"] valueForKey:@"text"];
  // its first line, where it wraps at the pane's width
  BOOL met = [read filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF BEGINSWITH %@", @"/x/long.flow:9: step 5 failed"]].count > 0;
  MVCheck([@"sweep: the Flow pane's details, a replay failed, are read as labels in its picture " stringByAppendingString:said[@"variant"] ?: @"(none written)"], met, [read componentsJoinedByString:@" | "]);
}

void MVCheckFlowElement(MVFlowPane *pane) {
  [pane showElement:@{@"role": @"button",
                      @"label": @"Send",
                      @"ref": @"@k3f9",
                      @"id": @"submit",
                      @"tap": @"tap id=submit",
                      @"contrast": @[@"text contrast 2.1:1"]}];
  NSString *shown = pane.elementShown;
  MVCheck(@"flow: an element says its words, what it is and what a click does to it", [shown hasPrefix:@"Send | Button · submit | A click taps “Send” | "] && [shown containsString:@"2.1:1"], shown);
  MVCheck(@"flow: and no ref or line a tool writes", ![shown containsString:@"@k3f9"] && ![shown containsString:@"tap id="], shown);
  [pane chooseClick:@"copy"];
  MVCheck(@"flow: a click to copy says what it copies", [pane.elementShown containsString:@"A click copies how to find “Send”"], pane.elementShown);
  [pane chooseClick:@"touch"];
  [pane showElement:@{@"role": @"image",
                      @"label": @"",
                      @"id": @"logo",
                      @"tap": @"tap id=logo",
                      @"contrast": @[],
                      @"contrastNote": @"the target app is not in front"}];
  MVCheck(@"flow: an element with no words is named by its id, and a note is said as a sentence", [pane.elementShown isEqual:@"logo | Image | A click taps “logo” | The target app is not in front"], pane.elementShown);
  [pane showElement:@{@"role": @"text",
                      @"label": @"Total",
                      @"tap": @"tap text=Total",
                      @"contrast": @[],
                      @"contrastNote": @"Reading contrast"}];
  MVCheck(@"flow: contrast not yet read says so, and is no pass", [pane.elementShown hasSuffix:@"Reading contrast"], pane.elementShown);
  [pane showElement:@{@"tap": @"tap x=1 y=2 !coordinates"}];
  MVCheck(@"flow: a place nothing names says what a click there does", [pane.elementShown isEqual:@"Nothing named here |  | A click taps this point of the screen | "], pane.elementShown);
}
