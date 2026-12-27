// The Network pane on a capture an agent shares: who made each rule, the speed and the capture; what failed and what a
// person looks for, past the latest requests the list holds, by the op; the question a stop asks before it ends what
// another set; and the list by time.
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

/// Stop asks first where it ends rules, a speed or another's capture; and as a window closes on what it did not make.
static void checkStop(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *rules = @[@{@"rule": @"\"a.test/pay\" status=503",
                                       @"id": @"aa1111",
                                       @"hits": @0,
                                       @"by": @"Acme Agent"},
                                     @{@"rule": @"\"a.test/me\" status=401",
                                       @"id": @"cc3333",
                                       @"hits": @0,
                                       @"by": @"Acme Agent"}];
  NSDictionary *held = capture(@[request(1, @"a.test", 200)], @{@"rules": rules, @"throttle": @"3g", @"throttleBy": @"Acme Agent"});
  NSDictionary *stop = @{@"op": @"control", @"name": @"networkStop"};
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [pane show:held];
    [sent removeAllObjects];
    [window pokeClick:@"networkGo"];
    MVPump(0.2);
    looks(window, turkish.boolValue ? @"stop-tr" : @"stop");
    NSString *cut = nil;
    // read before Cancel ends the sheet, from the window it was asked in
    NSWindow *on = window.nsWindow.attachedSheet ? window.nsWindow : window.inspector.networkWindow;
    NSButton *now = MVFindControl(on.attachedSheet.contentView, @"networkStopNow");
    NSArray<NSString *> *says = MVSheetSays(window, NSAlertThirdButtonReturn, &cut);
    NSString *question = turkish.boolValue ? @"Yakalama durdurulsun mu?" : @"Stop the capture?";
    NSString *ends = turkish.boolValue ? @"Durdurmak bunları da bitirir: 2 kural ve 3G. İsteklerini saklamak için bir HAR dosyası olarak kaydedin." : @"Stopping also ends 2 rules and 3G. Save its requests as a HAR file to keep them.";
    NSArray<NSString *> *buttons = @[[@"button: " stringByAppendingString:MVWord(@"Save…")], [@"button: " stringByAppendingString:MVWord(@"Stop Without Saving")], [@"button: " stringByAppendingString:MVWord(@"Cancel")]];
    MVCheck([NSString stringWithFormat:@"stop: with an agent's two rules and 3G on, Stop asks \"Stop the capture?\", says what ends with it, with Save…, Stop Without Saving, which warns, and Cancel, whole, in %@", turkish.boolValue ? @"Turkish" : @"English"], [says containsObject:question] && [says containsObject:ends] && [[NSSet setWithArray:buttons] isSubsetOfSet:[NSSet setWithArray:says]] && now.hasDestructiveAction && !cut.length, [NSString stringWithFormat:@"%@ | %@", [says componentsJoinedByString:@" | "], cut]);
    MVCheck([NSString stringWithFormat:@"stop: Cancel leaves it running, and the button to press again, in %@", turkish.boolValue ? @"Turkish" : @"English"], !sent.count && ((NSButton *)[pane valueForKey:@"_go"]).enabled, sent.description);
  }
  MVTestTurkish(NO);
  [window pokeClick:@"networkGo"];
  MVPump(0.2);
  MVSheetSays(window, NSAlertFirstButtonReturn, nil);
  MVCheck(@"stop: Save…, in a window kept behind that opens no panel, asks for one stop that saves first, to the Desktop", [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                                       @"name": @"networkStop",
                                                                                                                                                       @"save": @YES})],
          sent.description);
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
               @"text": @"Capture stopped. Saved to the Desktop",
               @"file": @"/p/Desktop/appdyno network 12.00.har"}];
  // the HAR it saved is said under the toolbar of the window Stop was pressed in, the file a click away
  NSWindow *asked = window.inspector.networkWindow.isVisible ? window.inspector.networkWindow : window.nsWindow;
  MVToastView *saved = MVToastOf(asked);
  MVCheck(@"stop: Save… says the HAR it saved in a toast with Show in Finder, and the foot waits no more", [saved.words isEqual:MVWord(@"Capture stopped. Saved to the Desktop")] && [saved.action.toolTip hasSuffix:@"\n/p/Desktop/appdyno network 12.00.har"] && ![[pane valueForKey:@"_answer"] waiting] && [[pane valueForKey:@"_go"] isEnabled], saved.words);
  [saved.action performClick:nil];
  MVCheck(@"stop: its Show in Finder shows the HAR it saved", [MVLastOpened() isEqual:@"/p/Desktop/appdyno network 12.00.har"], MVLastOpened());
  [pane show:capture(@[], @{@"by": @"Acme Agent"})];
  [sent removeAllObjects];
  [window pokeClick:@"networkGo"];
  MVPump(0.2);
  NSArray<NSString *> *another = MVSheetSays(window, NSAlertSecondButtonReturn, nil);
  MVCheck(@"stop: a capture another started asks too, by its name, and Stop Without Saving stops it", [another containsObject:@"Stop the capture?"] && [another containsObject:@"Acme Agent started this capture. Save its requests as a HAR file to keep them."] && [sent.lastObject isEqual:stop], [another componentsJoinedByString:@" | "]);
  // and Save… where a panel opens: the file a person named in it
  [sent removeAllObjects];
  [pane stop:YES file:@"/Users/someone/run.har" closing:NO];
  MVCheck(@"stop: a file named in Save…'s panel is the one the stop saves to", [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                           @"name": @"networkStop",
                                                                                                           @"save": @YES,
                                                                                                           @"file": @"/Users/someone/run.har"})],
          sent.description);
  [pane show:@{@"op": @"answer",
               @"ok": @YES,
               @"text": @"Capture stopped"}];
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
  // closing: a capture this window started asks only where it holds what another set
  [pane show:capture(@[], @{@"rules": @[rules[0]]})];
  [sent removeAllObjects];
  BOOL closes = [pane closes];
  NSArray<NSString *> *closing = MVSheetSays(window, NSAlertThirdButtonReturn, nil);
  [pane show:capture(@[], @{@"rules": @[@{@"rule": @"\"a.test/me\" status=401",
                                          @"id": @"cc3333",
                                          @"hits": @0}],
                            @"throttle": @"edge"})];
  BOOL own = [pane closes];
  [pane show:capture(@[], @{@"by": @"Acme Agent", @"rules": rules})];
  BOOL theirs = [pane closes];
  MVCheck(@"close: a window that started a capture holding an agent's rule asks before it closes, and Cancel keeps it open; its own rules and another's capture close at once", !closes && [closing containsObject:@"Stop the capture?"] && [closing containsObject:@"Stopping also ends 1 rule. Save its requests as a HAR file to keep them."] && own && theirs && !sent.count && !window.nsWindow.attachedSheet, [NSString stringWithFormat:@"%d %d %d %@", closes, own, theirs, [closing componentsJoinedByString:@" | "]]);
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

/// What a person looks for is asked anew of a capture that begins; and a window with none running closes at once.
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
  // the window's close asks only of a rule or a speed another set: the stop's message names no rule, which once read as one
  BOOL closes = [pane closes];
  BOOL closeAsked = window.nsWindow.attachedSheet != nil;
  if (closeAsked) MVSheetSays(window, NSAlertThirdButtonReturn, nil);
  MVCheck(@"stop: a window whose own capture began after one stopped, no rule named by either, closes at once with no question", closes && !closeAsked && !sent.count, sent.description);
  [window pokeClick:@"networkGo"];
  MVPump(0.2);
  BOOL asked = window.nsWindow.attachedSheet != nil;
  if (asked) MVSheetSays(window, NSAlertThirdButtonReturn, nil);
  MVCheck(@"stop: a person's capture begun after one stopped, no rule named by either, stops at once with no question", !asked && [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkStop"})], sent.description);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"close: a window with no capture closes at once, as its own delegate is asked", [(id<NSWindowDelegate>)window.nsWindow.delegate windowShouldClose:window.nsWindow] && !window.nsWindow.attachedSheet, nil);
}

/// The hub closed, or the app quit, while the device in it holds a capture its window started with an agent's rule on it:
/// asked first, as a window of its own is, with a place standing in the device's stead too.
static void checkHubCloses(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[@{@"id": @"s", @"serial": @"s", @"kind": @"simulator", @"state": @"running", @"name": @"S"}]}];
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"s",
                    @"look": @{@"controls": @[@"home"]}}];
  [room useToolbar];
  [room showPane:MVPaneNetwork];
  MVNetworkPane *pane = room.inspector.network;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane show:capture(@[], @{@"rules": @[@{@"rule": @"\"a.test/pay\" status=503",
                                          @"id": @"aa1111",
                                          @"hits": @0,
                                          @"by": @"Acme Agent"}]})];
  NSWindow *window = hub.room.window;
  BOOL closes = [(id<NSWindowDelegate>)hub windowShouldClose:window];
  NSArray<NSString *> *asked = MVSheetSays(room, NSAlertThirdButtonReturn, nil);
  [hub goTo:@"Tools"];
  BOOL quits = MVCapturesClose(window);
  NSArray<NSString *> *quitting = MVSheetSays(room, NSAlertThirdButtonReturn, nil);
  MVCheck(@"close: the hub closed, or the app quit, asks before it ends an agent's rule on the window's capture, Tools standing or not, and Cancel keeps all", !closes && !quits && [asked containsObject:@"Stopping also ends 1 rule. Save its requests as a HAR file to keep them."] && [quitting isEqual:asked] && ![[sent valueForKey:@"name"] containsObject:@"networkStop"], [NSString stringWithFormat:@"%d %d %@ / %@", closes, quits, [asked componentsJoinedByString:@" | "], [quitting componentsJoinedByString:@" | "]]);
  [pane show:capture(@[], @{})];
  MVCheck(@"close: and with nothing another made on it, the hub closes at once", [(id<NSWindowDelegate>)hub windowShouldClose:window] && MVCapturesClose(window), nil);
  [room leave];
  [window orderOut:nil];
}

void MVCheckNetworkShared(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkHubCloses();
  checkMakers(window, pane);
  checkWhole(window, pane, sent);
  checkByTime(window, pane);
  checkStop(window, pane, sent);
  checkUnread(pane);
  checkAnew(window, pane, sent);
}
