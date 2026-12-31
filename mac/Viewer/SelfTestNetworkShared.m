// The Network pane on a capture an agent shares: who made each rule, the speed and the capture; what failed and what a
// person looks for, past the latest requests the list holds, by the op; what a stop ends beside it, said with a way to
// start it so again; and the list by time.
#import "Inspector.h"
#import "NetworkPane.h"
#import "NetworkScope.h"
#import "Place.h"
#import "SelfTest.h"
#import "Toast.h"
#import "Wait.h"
#import "WindowParts.h"
#import "Words.h"

static NSDictionary *request(NSInteger number, NSString *host, NSInteger status) {
  return @{@"id": @(number),
           @"method": @"GET",
           @"url": [NSString stringWithFormat:@"https://%@/item/%ld", host, (long)number],
           @"status": @(status),
           @"ms": @(number)};
}

/// A probe's capture, as the parent tells it, with what else it says.
static NSDictionary *capture(NSArray<NSDictionary *> *entries, NSDictionary *more) {
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": @"probe",
                              @"since": @1793000000000,
                              @"bodies": @YES,
                              @"throttle": @"full",
                              @"rules": @[],
                              @"entries": entries} mutableCopy];
  [m addEntriesFromDictionary:more];
  return m;
}

/// The feet a stop waits in: under the pane, and under Start in the Inspector where it has one.
static NSArray<MVAnswerView *> *feetOf(MVNetworkPane *pane) {
  MVNetworkSide *side = pane.side;
  return side ? @[[pane valueForKey:@"_answer"], side.answer] : @[[pane valueForKey:@"_answer"]];
}

/// Pictures of the window, and of a sheet on it, in light and in dark, into the folder APPDYNO_NETPANE_LOOK names: a state
/// to be judged by eye. With no folder named it does nothing.
static void looks(MVWindow *window, NSString *name) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_NETPANE_LOOK"];
  if (!folder.length) return;
  NSAppearance *was = window.nsWindow.appearance;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    // the Network window's too, which is the one pictured where it shows
    window.nsWindow.appearance = window.inspector.networkWindow.appearance = [NSAppearance appearanceNamed:look];
    NSString *named = [NSString stringWithFormat:@"%@-%@", name, [look isEqual:NSAppearanceNameAqua] ? @"light" : @"dark"];
    MVLook(window, named);
    NSWindow *sheet = window.nsWindow.attachedSheet;
    if (sheet) MVWriteWindow(sheet, [folder stringByAppendingPathComponent:[named stringByAppendingString:@"-sheet.png"]]);
  }
  window.nsWindow.appearance = window.inspector.networkWindow.appearance = was;
}

static NSString *keys(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
}

/// Waits for the pane's ask of the op, which a timer sends once typing stops, and a little past it, so that a second shows.
static void sentOne(NSMutableArray<NSDictionary *> *sent) {
  MVPumpUntil(3, ^{
    return (BOOL)(sent.count > 0);
  });
  MVPump(0.15);
}

/// The words of a sheet's buttons that have not the room for them, as `words (has of needs)`.
static NSString *cutButtons(NSWindow *sheet) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSMutableArray<NSView *> *views = [NSMutableArray arrayWithObject:sheet.contentView];
  while (views.count) {
    NSView *view = views.lastObject;
    [views removeLastObject];
    [views addObjectsFromArray:view.subviews];
    if ([view isKindOfClass:NSButton.class] && ((NSButton *)view).title.length && view.intrinsicContentSize.width > NSWidth(view.frame) + 1) [cut addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f)", ((NSButton *)view).title, NSWidth(view.frame), view.intrinsicContentSize.width]];
  }
  return [cut componentsJoinedByString:@", "];
}

/// The sheet Stop opened, its words and its buttons; ended with the button at `answer`, or left where none.
NSArray<NSString *> *MVSheetSays(MVWindow *window, NSModalResponse answer, NSString *_Nullable *_Nullable cut) {
  // the device's window, or the Network window where a question was asked in it
  NSWindow *on = window.nsWindow.attachedSheet ? window.nsWindow : window.inspector.networkWindow;
  NSWindow *sheet = on.attachedSheet;
  if (!sheet) return @[];
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  NSMutableArray<NSView *> *views = [NSMutableArray arrayWithObject:sheet.contentView];
  while (views.count) {
    NSView *view = views.firstObject;
    [views removeObjectAtIndex:0];
    [views addObjectsFromArray:view.subviews];
    if (view.isHiddenOrHasHiddenAncestor) continue;
    if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length) [says addObject:((NSTextField *)view).stringValue];
    if ([view isKindOfClass:NSButton.class] && ((NSButton *)view).title.length) [says addObject:[@"button: " stringByAppendingString:((NSButton *)view).title]];
  }
  if (cut) *cut = cutButtons(sheet);
  if (answer) [on endSheet:sheet returnCode:answer];
  MVPump(0.1);
  return says;
}

/// Who made each rule, set the speed and started the capture, said where it was not this window.
static void checkMakers(MVWindow *window, MVNetworkPane *pane) {
  NSArray<NSDictionary *> *rules = @[@{@"rule": @"\"a.test/pay\" status=503",
                                       @"id": @"aa1111",
                                       @"hits": @2,
                                       @"by": @"Acme Agent",
                                       @"form": @{@"host": @"a.test", @"path": @"/pay", @"does": @"answer", @"status": @"503"}},
                                     @{@"rule": @"\"a.test/feed\" fail=offline",
                                       @"id": @"bb2222",
                                       @"hits": @0,
                                       @"form": @{@"host": @"a.test", @"path": @"/feed", @"does": @"fail", @"fail": @"offline"}},
                                     @{@"rule": @"\"a.test/me\" status=401",
                                       @"id": @"cc3333",
                                       @"hits": @1,
                                       @"by": @"cli",
                                       @"off": @YES,
                                       @"form": @{@"host": @"a.test", @"path": @"/me", @"does": @"answer", @"status": @"401"}}];
  NSDictionary *told = capture(@[], @{@"by": @"Acme Agent", @"throttle": @"3g", @"throttleBy": @"Acme Agent", @"rules": rules});
  [pane show:told];
  NSArray<NSString *> *says = pane.rules.says;
  NSView *go = [pane valueForKey:@"_go"], *speed = [pane valueForKey:@"_throttle"];
  MVCheck(@"makers: a rule says who made it under its sentence, a client's and a command line's, and nothing for the window's own", says.count == 3 && [says[0] hasSuffix:@"took 2 requests · by Acme Agent"] && [says[1] hasSuffix:@"took 0 requests"] && [says[2] hasSuffix:@"Off · a.test · took 1 request · by cli"], [says componentsJoinedByString:@" | "]);
  MVCheck(@"makers: Stop and the speed of a slowed network say who started it and who slowed it", [go.toolTip hasSuffix:@"\nStarted by Acme Agent"] && [speed.toolTip isEqual:@"Slowed by Acme Agent"], [NSString stringWithFormat:@"%@ | %@", go.toolTip, speed.toolTip]);
  [pane openRules];
  looks(window, @"makers");
  MVTestTurkish(YES);
  [pane show:told];
  NSArray<NSString *> *turkish = pane.rules.says;
  // the line under each rule's sentence has the room for its words, in the pane's window
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  [pane.window layoutIfNeeded];
  looks(window, @"makers-tr");
  NSTableView *table = [pane.rules valueForKey:@"_table"];
  for (NSInteger at = 0; at < table.numberOfRows; at++)
    for (NSView *part in [table viewAtColumn:0 row:at makeIfNecessary:YES].subviews)
      if ([part isKindOfClass:NSStackView.class])
        for (NSTextField *line in ((NSStackView *)part).arrangedSubviews)
          if ([line.stringValue containsString:@"·"] && [line.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width > NSWidth(line.frame) + 1) [cut addObject:line.stringValue];
  [pane closeRules];
  MVCheck(@"makers: and in Turkish, whole", [turkish[0] hasSuffix:@"2 istek aldı · Acme Agent tarafından"] && [turkish[2] hasSuffix:@"Kapalı · a.test · 1 istek aldı · cli tarafından"] && [go.toolTip hasSuffix:@"\nAcme Agent başlattı"] && !cut.count, [[turkish arrayByAddingObjectsFromArray:cut] componentsJoinedByString:@" | "]);
  MVTestTurkish(NO);
  [pane show:capture(@[], @{})];
  MVCheck(@"makers: a capture this window started and slowed says nothing of it", ![go.toolTip containsString:@"Started by"] && [speed.toolTip isEqual:MVWord(@"Network speed")], [NSString stringWithFormat:@"%@ | %@", go.toolTip, speed.toolTip]);
}

/// What failed and what a person looks for: counted over the whole capture, and asked of the op past the latest.
static void checkWhole(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMutableArray<NSDictionary *> *latest = [NSMutableArray array];
  for (NSInteger i = 2800; i < 3000; i++) [latest addObject:request(i, i % 2 ? @"a.test" : @"b.test", i == 2990 ? 500 : 200)];
  NSDictionary *counts = @{@"total": @3000,
                           @"failed": @14,
                           @"hosts": @{@"a.test": @[@1500, @9], @"b.test": @[@1500, @5]}};
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts})];
  NSButton *failed = MVFindControl(pane, @"networkFailed");
  MVCheck(@"whole: what failed is counted over the whole capture, and the note says the list is the latest of it", [failed.accessibilityLabel hasSuffix:@", 14"] && [pane.note isEqual:@"Showing the latest 200 of 3,000 requests"], [NSString stringWithFormat:@"%@ | %@", failed.accessibilityLabel, pane.note]);
  [sent removeAllObjects];
  pane.filter.words = @"item/12";
  MVCheck(@"whole: words are not asked of the op while a person types", !sent.count, sent.description);
  sentOne(sent);
  NSDictionary *asked = @{@"op": @"control", @"name": @"networkFind", @"words": @"item/12"};
  MVCheck(@"whole: once typing stops, the op is asked for them past the latest", sent.count == 1 && [sent[0] isEqual:asked], sent.description);
  // a spinner in the field's mark's place till the parent tells a list read for these words, and not one read before
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts})];
  NSView *spinner = [pane.filter valueForKey:@"_spinner"];
  BOOL spins = pane.filter.searching && MVStands(spinner, MVNetworkTop(pane));
  looks(window, @"searching");
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts,
                               @"found": @[request(12, @"a.test", 500)],
                               @"matched": @14,
                               @"sought": @{@"words": @"item/12"}})];
  MVCheck(@"whole: a search over the whole capture spins in the field till the list read for its words comes", spins && !pane.filter.searching, nil);
  MVCheck(@"whole: request 12 of the start of the run stands in the list, and the note says how many of the whole match", [keys(pane) isEqual:@"12"] && [pane.note isEqual:@"14 of 3,000 match"], [NSString stringWithFormat:@"%@ | %@", keys(pane), pane.note]);
  MVTestTurkish(YES);
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts,
                               @"found": @[request(12, @"a.test", 500)],
                               @"matched": @14})];
  MVCheck(@"whole: and in Turkish", [pane.note isEqual:@"3.000 istekten 14 tanesi eşleşiyor"], pane.note);
  MVTestTurkish(NO);
  pane.filter.words = @"";
  MVPump(0.45);
  [sent removeAllObjects];
  // by its row in the sidebar, whose counts are the whole capture's as well
  [pane.home setContentSize:NSMakeSize(1280, 760)];
  [window pokeClick:@"networkSource.networkFailed"];
  sentOne(sent);
  MVCheck(@"whole: the scope of what failed is asked of the op alone", sent.count == 1 && [sent[0] isEqual:(@{@"op": @"control",
                                                                                                              @"name": @"networkFind",
                                                                                                              @"failed": @YES})],
          sent.description);
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts,
                               @"found": @[request(12, @"a.test", 500), request(402, @"b.test", 503)],
                               @"matched": @14})];
  MVCheck(@"whole: what failed stands flat by when it began, the oldest first", [keys(pane) isEqual:@"12 402 2990"] && [pane.note isEqual:@"14 of 3,000 match"], keys(pane));
  [sent removeAllObjects];
  [window pokeClick:@"networkSource.networkAll"];
  sentOne(sent);
  MVCheck(@"whole: and the op is told when nothing is looked for", sent.count == 1 && [sent[0] isEqual:(@{@"op": @"control", @"name": @"networkFind"})], sent.description);
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts})];
  looks(window, @"whole");
  // a window as tall as a screen gives its room to the list
  NSWindow *home = window.inspector.networkWindow;
  NSRect was = home.frame;
  [home setFrame:NSMakeRect(NSMinX(was), NSMinY(was), NSWidth(was), 1400) display:NO];
  // the count come while the window is tall, as a capture grows past its latest
  [pane show:capture(latest, @{})];
  [home layoutIfNeeded];
  [pane show:capture(latest, @{@"total": @3000,
                               @"counts": counts})];
  [home layoutIfNeeded];
  NSView *note = [pane valueForKey:@"_note"], *split = [pane valueForKey:@"_split"];
  MVCheck(@"whole: in a window as tall as a screen the list takes the room, how many it shows said in the scope bar and no note under it", note.isHiddenOrHasHiddenAncestor && [pane.note isEqual:@"Showing the latest 200 of 3,000 requests"] && NSHeight(split.frame) > 1100, [NSString stringWithFormat:@"%@, list %.0f", pane.note, NSHeight(split.frame)]);
  [home setFrame:was display:NO];
}

/// The list by when each request began, with no groups, unless a person groups it, by the menu over it or the menu bar's
/// Network menu; and back.
static void checkByTime(MVWindow *window, MVNetworkPane *pane) {
  [pane show:capture(@[request(1, @"a.test", 200), request(2, @"b.test", 200), request(3, @"a.test", 200)], @{})];
  MVScopeMenu *group = (MVScopeMenu *)MVFindControl(pane, @"networkGroupOf");
  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, pane);
  NSMenu *network = [bar itemWithTitle:MVWord(@"Network")].submenu;
  NSMenu *groups = [network itemWithTitle:MVWord(@"Group By")].submenu;
  NSMenuItem *none = [groups itemWithTitle:MVWord(@"None")], *byHost = [groups itemWithTitle:MVWord(@"Host")], *over = [group.list itemWithTitle:MVWord(@"Host")];
  BOOL offered = [(id<NSMenuItemValidation>)pane validateMenuItem:none], inMore = [[[(NSMenu *)[pane valueForKey:@"_menu"] itemArray] valueForKey:@"identifier"] containsObject:@"networkByNone"];
  MVCheck(@"time: the list stands by when each began, the oldest first and the newest last, in no groups, as the menu over it and the menu bar say, and More has it no more", [keys(pane) isEqual:@"1 2 3"] && group.state == NSControlStateValueOff && [group.title isEqual:MVWord(@"Group")] && MVStands(group, pane) && none.state == NSControlStateValueOn && offered && !inMore, keys(pane));
  [NSApp sendAction:over.action to:over.target from:over];
  MVPump(0.05);
  [(id<NSMenuItemValidation>)pane validateMenuItem:byHost];
  MVCheck(@"time: Host in the menu over the list lists each host's under its row, each host's as they began, and the menu says so", [keys(pane) isEqual:@"1 3 2"] && group.state == NSControlStateValueOn && [group.title hasSuffix:MVWord(@"Host")] && byHost.state == NSControlStateValueOn, keys(pane));
  [pane show:capture(@[request(1, @"a.test", 200), request(2, @"b.test", 200), request(3, @"a.test", 200), request(4, @"b.test", 200)], @{})];
  MVCheck(@"time: what comes after takes its place under its host", [keys(pane) isEqual:@"1 3 2 4"], keys(pane));
  [NSApp sendAction:none.action to:none.target from:none];
  looks(window, @"by-time");
  MVCheck(@"time: None in the menu bar puts them back as they began, what came after last, and the menu over the list with them", [keys(pane) isEqual:@"1 2 3 4"] && group.state == NSControlStateValueOff, keys(pane));
  MVNetworkMenuLeave(bar);
}

/// Stop stops at once, whatever the capture holds and whoever started it; what ended with it is said, with Start Again.
static void checkStop(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *rules = @[@{@"rule": @"\"a.test/pay\" status=503",
                                       @"id": @"aa1111",
                                       @"hits": @0,
                                       @"by": @"Acme Agent"},
                                     @{@"rule": @"\"a.test/me\" status=401",
                                       @"id": @"cc3333",
                                       @"hits": @0,
                                       @"by": @"Acme Agent"}];
  NSDictionary *held = capture(@[request(1, @"a.test", 200)], @{@"rules": rules, @"throttle": @"3g", @"throttleBy": @"Acme Agent", @"by": @"Acme Agent"});
  NSDictionary *stop = @{@"op": @"control", @"name": @"networkStop"};
  NSWindow *on = window.inspector.networkWindow.isVisible ? window.inspector.networkWindow : window.nsWindow;
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [pane show:held];
    [sent removeAllObjects];
    [window pokeClick:@"networkGo"];
    MVPump(0.2);
    BOOL atOnce = [sent.lastObject isEqual:stop] && !window.nsWindow.attachedSheet && !on.attachedSheet;
    [pane show:@{@"op": @"network",
                 @"capturing": @NO,
                 @"was": @"probe",
                 @"kept": @YES,
                 @"ways": @[@"probe"],
                 @"rules": @[]}];
    [pane show:@{@"op": @"answer",
                 @"ok": @YES,
                 @"text": @"Capture stopped",
                 @"undo": @3,
                 @"undoes": @"networkStop"}];
    looks(window, turkish.boolValue ? @"stop-tr" : @"stop");
    MVToastView *toast = MVToastOf(on);
    NSString *said = toast.words, *title = toast.action.title, *foot = [[pane valueForKey:@"_answer"] said];
    NSString *ends = turkish.boolValue ? @"Yakalama durdu. Onunla biten: 2 kural ve 3G." : @"Capture stopped. 2 rules and 3G ended with it.";
    [toast.action performClick:nil];
    MVCheck([NSString stringWithFormat:@"stop: an agent's capture with its two rules and 3G on stops at once, and what ended with it is said with a way to start it so again, in %@", turkish.boolValue ? @"Turkish" : @"English"], atOnce && [said isEqual:ends] && [title isEqual:MVWord(@"Start Again")] && !foot.length && [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                                                                                                                                                                                                                                           @"name": @"undo",
                                                                                                                                                                                                                                                                                                                                                           @"id": @3})],
            [NSString stringWithFormat:@"%d “%@” [%@] foot “%@” %@", atOnce, said, title, foot, sent.lastObject]);
  }
  MVTestTurkish(NO);
  [pane show:held];
  [window pokeClick:@"networkGo"];
  MVPump(0.2);
  // a stop is answered once the capture is read: until then each foot spins, and says how long once past 3 s
  BOOL waits = ![[pane valueForKey:@"_go"] isEnabled];
  for (MVAnswerView *foot in feetOf(pane)) {
    MVWaitView *wait = [foot valueForKey:@"_wait"];
    wait.since = [NSDate dateWithTimeIntervalSinceNow:-12];
    waits = waits && foot.waiting && [foot.said isEqual:MVWord(@"Stopping the capture")] && [wait.words isEqual:foot.said] && wait.indicator.style == NSProgressIndicatorStyleSpinning && !wait.hidden && [wait.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])];
  }
  MVCheck(@"stop: it waits with a spinner by its words and how long it has taken, under the pane and under Start in the Inspector", waits && feetOf(pane).count == 2, nil);
  [pane show:@{@"op": @"answer",
               @"ok": @YES,
               @"text": @"Capture stopped"}];
  MVCheck(@"stop: one that ended nothing else says so at the foot, which waits no more", ![[pane valueForKey:@"_answer"] waiting] && [[[pane valueForKey:@"_answer"] said] isEqual:MVWord(@"Capture stopped")] && !MVToastOf(on) && [[pane valueForKey:@"_go"] isEnabled], [[pane valueForKey:@"_answer"] said]);
  // a trace is read as it stops, which takes about a minute: said so, with its time
  [pane show:capture(@[], @{@"capturing": @"trace"})];
  [window pokeClick:@"networkGo"];
  MVPump(0.1);
  MVAnswerView *foot = [pane valueForKey:@"_answer"];
  MVWaitView *reading = [foot valueForKey:@"_wait"];
  BOOL spins = foot.waiting && !reading.hidden && reading.indicator.style == NSProgressIndicatorStyleSpinning && [reading.words isEqual:MVWord(@"Stopping the capture: reading the trace takes about a minute")];
  [pane show:@{@"op": @"answer",
               @"ok": @YES,
               @"text": @"Capture stopped"}];
  MVCheck(@"stop: a trace says it is read as it stops, in about a minute, and its wait gives way to what the stop came to", spins && reading.hidden && !foot.waiting && [foot.said isEqual:MVWord(@"Capture stopped")], foot.said);
  [pane show:capture(@[], @{})];
}

/// A stop that could not read the capture's log: the refusal stands at the foot, and the list read before stays.
static void checkUnread(MVNetworkPane *pane) {
  [pane show:capture(@[request(1, @"a.test", 200), request(2, @"a.test", 500)], @{})];
  [pane show:@{@"op": @"answer",
               @"ok": @NO,
               @"text": @"the capture could not be read: EISDIR"}];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"ways": @[@"probe"]}];
  MVCheck(@"unread: a stop that could not read the log leaves the list read before, and says why at the foot, never a list of none", [keys(pane) isEqual:@"1 2"] && [pane.answer.said isEqual:@"the capture could not be read: EISDIR"] && !pane.answer.hidden, [NSString stringWithFormat:@"%@ | %@", keys(pane), pane.answer.said]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"unread: a pane told of no capture, with no stop, holds nothing", !pane.rows.count, keys(pane));
}

/// What a person looks for is asked anew of a capture that begins.
static void checkAnew(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [sent removeAllObjects];
  pane.filter.words = @"feed";
  MVPump(0.45);
  BOOL quiet = !sent.count;
  [pane show:capture(@[], @{})];
  sentOne(sent);
  MVCheck(@"anew: words typed while nothing captures are asked of the capture that begins, and of none before", quiet && sent.count == 1 && [sent[0] isEqual:(@{@"op": @"control", @"name": @"networkFind", @"words": @"feed"})], sent.description);
  pane.filter.words = @"";
  MVPump(0.45);
  // as the hub says them: a capture's own stop and start name no rules, which come from the rules' own messages
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"entries": @[]}];
  [sent removeAllObjects];
  [window pokeClick:@"networkGo"];
  MVPump(0.2);
  MVCheck(@"stop: a person's capture begun after one stopped, no rule named by either, stops at once", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkStop"})], sent.description);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
}

void MVCheckNetworkShared(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkMakers(window, pane);
  checkWhole(window, pane, sent);
  checkByTime(window, pane);
  checkStop(window, pane, sent);
  checkUnread(pane);
  checkAnew(window, pane, sent);
}
