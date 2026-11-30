// The Logs, Network and Accessibility panes in a window kept behind: each asks the parent to read only while it shows,
// says what it is told, and does nothing to the device a person did not ask for.
#import "AppsPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

static MVWindow *paneWindow(NSString *title) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": title,
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  return window;
}

/// What a pane asked of the parent, kept for a check.
static NSMutableArray<NSDictionary *> *heard(NSView<MVAsks> *pane) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  return sent;
}

/// Whether a view stands whole inside another, as a person sees it: nothing cut at an edge.
static BOOL within(NSView *part, NSView *pane) {
  NSRect at = [part convertRect:part.bounds toView:pane];
  return !part.isHiddenOrHasHiddenAncestor && NSContainsRect(NSInsetRect(pane.bounds, -0.5, -0.5), at) && at.size.width > 0;
}

static void checkLogs(MVWindow *window) {
  MVLogPane *pane = window.inspector.logs;
  NSMutableArray<NSDictionary *> *sent = heard(pane);
  [window pokeClick:@"tabLogs"];
  MVPump(0.2);
  MVCheck(@"logs: shown, it asks for the log of the app in front, at Info", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                                       @"pane": @"logs",
                                                                                                       @"on": @YES,
                                                                                                       @"level": @"info"}],
          sent.description);
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App"}];
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Dev: first"}, @{@"text": @"E Dev: it broke", @"level": @"error"}]}];
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Dev: third"}]}];
  MVCheck(@"logs: lines come in as they are told, each once", [pane.shownLines isEqual:@[@"I Dev: first", @"E Dev: it broke", @"I Dev: third"]], [pane.shownLines componentsJoinedByString:@"|"]);
  NSTextField *about = [pane valueForKey:@"_about"];
  MVCheck(@"logs: it names the app it follows", [about.stringValue isEqual:MVWord(@"The log of Dev App, as it comes")], about.stringValue);
  NSSearchField *search = [pane valueForKey:@"_search"];
  search.stringValue = @"broke";
  [NSApp sendAction:search.action to:search.target from:search];
  MVCheck(@"logs: a search shows only the lines that hold it", [pane.shownLines isEqual:@[@"E Dev: it broke"]], [pane.shownLines componentsJoinedByString:@"|"]);
  search.stringValue = @"";
  [NSApp sendAction:search.action to:search.target from:search];
  [sent removeAllObjects];
  [window pokeClick:@"logPause"];
  MVPump(0.1);
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Dev: while paused"}]}];
  MVCheck(@"logs: a pause stops the reads and holds what was on its way", [sent.lastObject[@"on"] isEqual:@NO] && pane.shownLines.count == 3, sent.description);
  [window pokeClick:@"logPause"];
  MVPump(0.1);
  MVCheck(@"logs: and Resume shows it, and reads on", [sent.lastObject[@"on"] isEqual:@YES] && [pane.shownLines.lastObject isEqual:@"I Dev: while paused"], sent.description);
  NSPopUpButton *level = [pane valueForKey:@"_level"];
  [level selectItemAtIndex:4];
  [NSApp sendAction:level.action to:level.target from:level];
  MVCheck(@"logs: another level is asked of the parent", [sent.lastObject[@"level"] isEqual:@"error"], sent.description);
  NSTextView *text = [pane valueForKey:@"_text"];
  NSRange broke = [text.string rangeOfString:@"broke"];
  text.selectedRange = NSMakeRange(broke.location, 2);
  [window pokeClick:@"logCopy"];
  MVPump(0.1);
  MVCheck(@"logs: Copy takes the whole lines a selection touches", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"E Dev: it broke\n"], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
  [sent removeAllObjects];
  [window pokeClick:@"logClear"];
  MVPump(0.1);
  MVCheck(@"logs: Clear empties the view and asks nothing of the device", pane.shownLines.count == 0 && sent.count == 0, sent.description);
  [window.nsWindow layoutIfNeeded];
  MVCheck(@"logs: its controls stand whole in the Inspector", within(level, pane) && within([pane valueForKey:@"_copy"], pane) && within(search, pane), nil);
  NSView *pause = MVFindControl(pane, @"logPause"), *clear = MVFindControl(pane, @"logClear");
  NSRect from = [pause convertRect:pause.bounds toView:pane], to = [clear convertRect:clear.bounds toView:pane];
  MVCheck(@"logs: its buttons take the pane's width, edge to edge", NSMinX(from) < 1 && NSMaxX(to) > NSWidth(pane.bounds) - 1, [NSString stringWithFormat:@"%@ to %@ of %.0f", NSStringFromRect(from), NSStringFromRect(to), NSWidth(pane.bounds)]);
  // an iPhone gives no log: a level, a search, Pause, Copy, Clear and a big empty box stood over a note that said so
  NSString *noLog = @"An iPhone gives this Mac no log of an app while it runs. Its crash reports are under Crashes, and Console on this Mac shows the phone's own log.";
  [pane show:@{@"op": @"logs",
               @"lines": @[],
               @"note": noLog,
               @"none": @YES}];
  [window.nsWindow layoutIfNeeded];
  NSView *logCard = [pane valueForKey:@"_logCard"];
  MVCheck(@"logs: where no log comes, only its note stands, and Crashes", level.isHiddenOrHasHiddenAncestor && pause.isHiddenOrHasHiddenAncestor && logCard.isHiddenOrHasHiddenAncestor && !about.hidden && [about.stringValue isEqual:MVWord(noLog)] && !MVFindControl(pane, @"logShowCrashes").isHiddenOrHasHiddenAncestor, about.stringValue);
  [pane show:@{@"op": @"logs",
               @"lines": @[],
               @"note": @""}];
  MVCheck(@"logs: and they come back with a log to read", !level.isHiddenOrHasHiddenAncestor && !logCard.isHiddenOrHasHiddenAncestor, nil);
  [pane showCrashes:@{@"op": @"crashes",
                      @"reports": @[@{@"at": @"2026-11-09 12:00", @"reason": @"SIGABRT", @"detail": @"0 libsystem abort\n1 Dev main", @"file": @"/tmp/dev.ips"}]}];
  NSButton *crashes = [pane valueForKey:@"_sections"][1];
  [window pokeClick:@"logShowCrashes"];
  MVPump(0.1);
  NSTextView *report = [pane valueForKey:@"_report"];
  MVCheck(@"logs: a crash report opens to its text and where the whole of it is", pane.crashRows.count == 1 && [report.string containsString:@"1 Dev main"] && [report.string containsString:@"/tmp/dev.ips"], report.string);
  MVCheck(@"logs: its section counts the reports, and says it is the one chosen", [crashes.title isEqual:MVWord(@"Crashes: 1")] && [crashes.accessibilityValue isEqual:MVWord(@"selected")], crashes.title);
  [sent removeAllObjects];
  [window pokeClick:@"tabNetwork"];
  MVPump(0.1);
  MVCheck(@"logs: hidden, it stops the reads", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                          @"pane": @"logs",
                                                                          @"on": @NO,
                                                                          @"level": @"error"}],
          sent.description);
}

static void checkNetwork(MVWindow *window) {
  MVNetworkPane *pane = window.inspector.network;
  NSMutableArray<NSDictionary *> *sent = heard(pane);
  [window showPane:MVPaneLogs];
  [window pokeClick:@"tabNetwork"];
  MVPump(0.2);
  MVCheck(@"network: shown, it asks what the device can capture", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                             @"pane": @"network",
                                                                                             @"on": @YES}],
          sent.description);
  MVCheckNetwork(window, pane, sent);
  MVCheckNetworkPhone(window, pane, sent);
}

/// What a check of the pane must never say of an app, in either language: only "Not a conformance result" names it.
static BOOL claims(NSString *words) {
  NSString *pattern = @"complian|conformant|\\bconforms?\\b|passes (WCAG|EN|508)|fully accessible|accessible app|certif|uyumlu|uygundur|erişilebilirdir";
  return [words rangeOfString:pattern options:NSRegularExpressionSearch | NSCaseInsensitiveSearch].location != NSNotFound;
}

/// What a pane's rows and its head say, all of it, the words under the pointer too.
static NSString *paneWords(MVAuditPane *pane) {
  NSMutableArray<NSString *> *all = [NSMutableArray arrayWithObject:pane.said];
  for (MVRow *row in pane.rows) [all addObjectsFromArray:@[row.title ?: @"", row.detail ?: @"", row.help ?: @""]];
  return [all componentsJoinedByString:@"\n"];
}

static void checkAudit(MVWindow *window) {
  MVAuditPane *pane = window.inspector.audit;
  NSMutableArray<NSDictionary *> *sent = heard(pane);
  void (^marks)(NSDictionary *) = pane.onMark;
  NSMutableArray *marked = [NSMutableArray array];
  pane.onMark = ^(NSDictionary *rect) {
    [marked addObject:rect ?: NSNull.null];
    marks(rect);
  };
  [window pokeClick:@"tabAccessibility"];
  MVPump(0.2);
  MVCheck(@"audit: shown, it asks for the screen shown to be audited", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                                  @"pane": @"accessibility",
                                                                                                  @"on": @YES}],
          sent.description);
  [pane show:@{@"op": @"audit",
               @"state": @"reading",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  NSButton *export = [pane valueForKey:@"_export"];
  MVCheck(@"audit: it says it is reading, and holds Check Again and Export", [pane.said isEqual:MVWord(@"Auditing the screen shown")] && ![[pane valueForKey:@"_again"] isEnabled] && !export.enabled, pane.said);
  NSDictionary *rect = @{@"x": @0,
                         @"y": @0.1,
                         @"w": @1,
                         @"h": @0.05};
  NSString *head = @"WCAG 2.2 AA, this screen: 2 failed, 1 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.";
  NSDictionary *faintText = @{@"id": @"7kq2",
                              @"type": @"contrast",
                              @"rule": @"text-contrast",
                              @"message": @"1.6671:1 #C8C8C8 on #FFFFFF",
                              @"label": @"Faint text",
                              @"rect": rect,
                              @"outcome": @"failed",
                              @"confidence": @"likely",
                              @"class": @"wcag",
                              @"criteria": @[@"1.4.3"],
                              @"advisory": @[@"1.4.6"],
                              @"key": @"id/a11y_faint"};
  // as the parent sends them: WCAG's failed, certain before likely, then for a person, then the platform's
  [pane show:@{@"op": @"audit",
               @"state": @"done",
               @"standard": @"wcag22-aa",
               @"summary": head,
               @"issues": @[
                 @{@"id": @"m3wd",
                   @"type": @"sufficientElementDescription",
                   @"rule": @"name",
                   @"message": @"image control, no name",
                   @"outcome": @"failed",
                   @"confidence": @"certain",
                   @"class": @"wcag",
                   @"criteria": @[@"1.1.1", @"4.1.2"],
                   @"key": @"id/a11y_icon",
                   @"verdict": @"new"},
                 faintText,
                 @{@"id": @"c2ve",
                   @"type": @"duplicateLabel",
                   @"rule": @"duplicate-name",
                   @"message": @"2 controls are read as \"Add\"",
                   @"outcome": @"cantTell",
                   @"confidence": @"needs-human",
                   @"class": @"wcag",
                   @"criteria": @[@"2.4.6"]},
                 @{@"id": @"p4xs",
                   @"type": @"hitRegion",
                   @"rule": @"target-size",
                   @"message": @"30×30 dp",
                   @"outcome": @"failed",
                   @"confidence": @"likely",
                   @"class": @"platform",
                   @"criteria": @[],
                   @"guidance": @"under 48 dp"},
               ],
               @"untested": @[@"1.2.1", @"2.4.2"],
               @"names": @{@"1.1.1": @"Non-text Content", @"4.1.2": @"Name, Role, Value", @"1.4.3": @"Contrast (Minimum)", @"1.4.6": @"Contrast (Enhanced)", @"1.4.11": @"Non-text Contrast", @"2.4.6": @"Headings and Labels", @"1.2.1": @"Audio-only and Video-only (Prerecorded)", @"2.4.2": @"Page Titled"},
               @"was": @[@{@"id": @"x9pa",
                           @"verdict": @"fixed",
                           @"message": @"icon 1.2961:1 #E2E2E2 on #FFFFFF",
                           @"class": @"wcag",
                           @"criteria": @[@"1.4.11"]}]}];
  NSArray<NSString *> *titles = [pane.rows valueForKey:@"title"];
  NSString * (^group)(NSString *, NSUInteger) = ^(NSString *name, NSUInteger count) {
    return [NSString stringWithFormat:@"%@ · %@", MVWord(name), MVCount(count)];
  };
  NSArray<NSString *> *want = @[group(@"Failed", 2), @"1.1.1 Non-text Content · 4.1.2 Name, Role, Value", @"1.4.3 Contrast (Minimum)", group(@"For a person to check", 1), @"2.4.6 Headings and Labels", group(@"Platform guidance", 1), group(@"Since the last check", 1), @"1.4.11 Non-text Contrast", group(@"Not tested here", 2)];
  MVCheck(@"audit: WCAG's failures first, certain before likely, then what is a person's, the platform's apart and closed, what the last check found and what was not tested", [titles isEqual:want] && [pane.said isEqual:MVSentence(head)] && export.enabled, [titles componentsJoinedByString:@"|"]);
  MVRow *faint = pane.rows[2], *icon = pane.rows[1], *fixed = pane.rows[7];
  MVCheck(@"audit: a finding says how sure it is in a word with a symbol of its own, what changed since the last check, its measure and the element's words", [icon.detail isEqual:[@[MVWord(@"Certain"), MVWord(@"New"), MVFindingWords(@"image control, no name")] componentsJoinedByString:@" · "]] && [faint.detail isEqual:[@[MVWord(@"Likely"), MVFindingWords(@"1.6671:1 #C8C8C8 on #FFFFFF"), @"\"Faint text\""] componentsJoinedByString:@" · "]] && ![faint.symbol isEqual:icon.symbol] && [pane.rows[4].detail hasPrefix:MVWord(@"Needs a person")] && [fixed.detail hasPrefix:MVWord(@"Fixed")], [@[icon.detail, faint.detail, fixed.detail] componentsJoinedByString:@"|"]);
  MVCheck(@"audit: under the pointer, its id, what to search the source for and the AAA criterion it also misses", [faint.help containsString:MVFormat(@"Finding %@", @[@"7kq2"])] && [faint.help containsString:MVFormat(@"Search the source for %@", @[@"id/a11y_faint"])] && [faint.help containsString:@"1.4.6 Contrast (Enhanced)"], faint.help);
  MVCheck(@"audit: no word of it says the app passes", !claims(paneWords(pane)), paneWords(pane));
  [pane choose:@"group:Platform guidance"];
  MVPump(0.1);
  [pane choose:@"group:Not tested here"];
  MVPump(0.1);
  titles = [pane.rows valueForKey:@"title"];
  MVCheck(@"audit: the platform's guidance and what was not tested open as they are chosen, each criterion by its name", [titles containsObject:MVSentence(@"under 48 dp")] && [titles containsObject:@"1.2.1 Audio-only and Video-only (Prerecorded)"] && [titles containsObject:@"2.4.2 Page Titled"], [titles componentsJoinedByString:@"|"]);
  MVPokeListRow([pane valueForKey:@"_list"], @"1.4.3 Contrast (Minimum)");
  MVPump(0.1);
  MVCheck(@"audit: one chosen is marked where it stands on the picture", [marked.lastObject isEqual:rect], [marked description]);
  [sent removeAllObjects];
  NSPopUpButton *standard = [pane valueForKey:@"_standard"];
  [standard selectItemAtIndex:1];
  [NSApp sendAction:standard.action to:standard.target from:standard];
  MVCheck(@"audit: another standard is asked of the parent", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditStandard", @"standard": @"wcag21-aa"}], sent.description);
  [pane show:@{@"op": @"audit",
               @"state": @"waiting",
               @"standard": @"wcag22-aaa",
               @"issues": @[]}];
  MVCheck(@"audit: the menu stands at the standard the parent judged by", standard.indexOfSelectedItem == 3 && [standard.titleOfSelectedItem isEqual:@"WCAG 2.2 AAA"], standard.titleOfSelectedItem);
  [window pokeClick:@"auditExport"];
  MVPump(0.1);
  MVCheck(@"audit: Export asks for the check shown", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditExport"}], sent.description);
  [window pokeClick:@"auditAgain"];
  MVPump(0.1);
  MVCheck(@"audit: Check Again asks for it", [sent.lastObject isEqual:@{@"op": @"control", @"name": @"auditAgain"}], sent.description);
  // the group opened above closes as it opened
  [pane choose:@"group:Not tested here"];
  MVPump(0.1);
  NSMutableArray<NSString *> *untested = [NSMutableArray array];
  for (int i = 0; i < 47; i++) [untested addObject:[NSString stringWithFormat:@"9.%d", i]];
  [pane show:@{@"op": @"audit",
               @"state": @"done",
               @"standard": @"wcag22-aa",
               @"summary": @"WCAG 2.2 AA, this screen: 0 failed, 0 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.",
               @"issues": @[],
               @"untested": untested}];
  NSView *none = [pane valueForKey:@"_none"];
  NSTextField *card = [pane valueForKey:@"_noneWords"];
  MVCheck(@"audit: nothing found says no failure was found by these checks and what was not tested, never that it passes", !none.hidden && [card.stringValue isEqual:MVFormat(@"No failure found by these checks. %@ criteria were not tested here.", @[MVCount(47)])] && [[pane.rows valueForKey:@"title"] isEqual:@[group(@"Not tested here", 47)]] && !claims(card.stringValue), card.stringValue);
  // shortcut: lane C's sweep has no op yet: its rows are checked by setting them as its op would
  pane.sweep = @[@{@"setting": @"text", @"value": @"accessibility-extra-large", @"outcome": @"checked"}, @{@"setting": @"bold", @"value": @"on", @"outcome": @"not-set", @"why": @"bold not set: no switch on this device"}];
  NSArray<MVRow *> *swept = pane.rows;
  MVCheck(@"audit: a sweep's settings stand in a group of their own, each with what it came to", swept.count == 4 && [swept[0].title isEqual:group(@"Settings checked", 2)] && [swept[1].title isEqual:@"text accessibility-extra-large"] && [swept[2].detail isEqual:[NSString stringWithFormat:@"%@ · %@", MVWord(@"Not set"), MVSentence(@"bold not set: no switch on this device")]], [[swept valueForKey:@"title"] componentsJoinedByString:@"|"]);
  pane.sweep = nil;
  [pane show:@{@"op": @"audit",
               @"state": @"recording",
               @"standard": @"wcag22-aa",
               @"issues": @[]}];
  MVCheck(@"audit: it says it reads nothing during a recording", [pane.said isEqual:MVWord(@"Not read while recording")], pane.said);
  [pane show:@{@"op": @"audit",
               @"state": @"failed",
               @"standard": @"wcag22-aa",
               @"why": @"the target app is not in front",
               @"issues": @[]}];
  MVCheck(@"audit: why it failed begins as a sentence does", [pane.said isEqual:MVCapitalized(MVSentence(@"the target app is not in front"))] && none.hidden, pane.said);
  [pane show:@{@"op": @"audit",
               @"state": @"done",
               @"standard": @"wcag22-aa",
               @"summary": head,
               @"issues": @[faintText]}];
  [pane choose:@"7kq2"];
  MVPump(0.1);
  BOOL shown = [marked.lastObject isEqual:rect];
  [window pokeClick:@"tabPerformance"];
  MVPump(0.1);
  MVCheck(@"audit: hidden, it stops and takes its mark away", shown && [sent.lastObject[@"on"] isEqual:@NO] && marked.lastObject == NSNull.null, [marked description]);
}

/// Every label's words under a view.
static void wordsIn(NSView *view, NSMutableArray<NSString *> *words) {
  if ([view isKindOfClass:NSTextField.class]) [words addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) wordsIn(sub, words);
}

/// On a Turkish Mac the iPhone's Watch app was asked to be removed as `Dikkat kaldırılsın mı?`: Watch is a word of the table.
static void checkRemoveSheet(MVWindow *window) {
  MVTestTurkish(YES);
  [window.inspector showApps:@{@"apps": @[@{@"id": @"com.apple.NanoWatch", @"name": @"Watch"}]}];
  [window.inspector pokeApp:@"com.apple.NanoWatch"];
  MVPump(0.2);
  [window pokeClick:@"appRemove"];
  MVPump(0.3);
  NSWindow *sheet = window.nsWindow.attachedSheet;
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  wordsIn(sheet.contentView, words);
  if (sheet) [window.nsWindow endSheet:sheet returnCode:NSAlertSecondButtonReturn];
  MVTestTurkish(NO);
  ((NSSearchField *)[window.inspector.apps valueForKey:@"_filter"]).stringValue = @"";
  MVCheck(@"apps: Remove names the app as it is, in a question in Turkish", [words containsObject:@"Watch kaldırılsın mı?"], [words componentsJoinedByString:@"|"]);
}

/// w-iphone: Launch listed the apps again, and the app just launched was no longer chosen, so Quit took a second click on it.
static void checkApps(MVWindow *window) {
  [window showPane:MVPaneApps];
  NSArray *apps = @[@{@"id": @"dev.appdyno.fixture", @"name": @"appdyno fixture"}, @{@"id": @"com.apple.Preferences", @"name": @"Settings"}];
  [window.inspector showApps:@{@"apps": apps}];
  [window.inspector pokeApp:@"dev.appdyno.fixture"];
  MVPump(0.2);
  NSButton *quit = MVFindControl(window.nsWindow.contentView, @"appQuit");
  MVCheckRowClick(@"apps: an app chosen by a real click can be quit", quit.enabled, nil);
  [window.inspector showApps:@{@"apps": apps, @"note": @"Launched appdyno fixture"}];
  MVCheck(@"apps: and stays chosen as the list comes again after a launch", quit.enabled, nil);
  // the list was asked for once and never again: an app installed since never showed, nor went once removed
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"app"] && [message[@"action"] isEqual:@"list"]) [asked addObject:message];
  });
  [window showPane:MVPaneLogs];
  [window showPane:MVPaneApps];
  [window openInspector:NO];
  MVPump(0.3);
  [window openInspector:YES];
  MVPump(0.3);
  MVTapEmits(nil);
  MVCheck(@"apps: the list is asked for each time it comes into sight, by its tab or with the Inspector", asked.count == 2, asked.description);
  // a Samsung's hub opened on Device first: the room under the list went to the space below, and its rows stood unseen
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  MVWindow *other = [[MVWindow alloc] initInRoom:hub.room];
  [other configure:@{@"title": @"apps after device",
                     @"stage": @"EXAMPLE0SERIAL",
                     @"look": @{@"controls": @[@"home"]}}];
  [other showPane:MVPaneDevice];
  MVPump(0.3);
  [other showPane:MVPaneApps];
  [other.inspector showApps:@{@"apps": apps}];
  [other.inspector.window layoutIfNeeded];
  NSView *list = [other.inspector.apps valueForKey:@"_apps"];
  MVCheck(@"apps: its rows stand in sight whichever pane came first", NSHeight(list.frame) > 40 && !list.hasAmbiguousLayout, [NSString stringWithFormat:@"%@ ambiguous %d", NSStringFromRect(list.frame), list.hasAmbiguousLayout]);
  [other leave];
}

/// The words a list draws in its rows, as a person reads them.
static NSArray<NSString *> *drawn(MVList *list) {
  NSTableView *table = list.documentView;
  [table reloadData];
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    NSMutableArray<NSView *> *views = [NSMutableArray arrayWithObject:[table viewAtColumn:0 row:at makeIfNecessary:YES]];
    while (views.count) {
      NSView *view = views.lastObject;
      [views removeLastObject];
      if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length) [words addObject:((NSTextField *)view).stringValue];
      [views addObjectsFromArray:view.subviews];
    }
  }
  return words;
}

/// What an app or a device names stands as it came in Turkish too, where the window's own words around it are said.
static void checkContent(MVWindow *window) {
  MVTestTurkish(YES);
  NSArray<NSString *> *names = @[@"Small", @"Settings", @"Continue"];
  NSTextField *field = MVContentText(@"", MVStyleBody);
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  for (NSString *name in names) {
    field.stringValue = name;
    [shown addObject:field.stringValue];
  }
  BOOL ours = [MVWord(@"Small") isEqual:@"Küçük"] && [MVText(@"Search", MVStyleBody).stringValue isEqual:@"Ara"];
  MVCheck(@"content: a field of the app's shows Small, Settings and Continue as they are in Turkish, where the window's own words are said", [shown isEqual:names] && ours, [shown componentsJoinedByString:@"|"]);
  [window.inspector.audit show:@{@"op": @"audit",
                                 @"state": @"done",
                                 @"standard": @"wcag22-aa",
                                 @"summary": @"WCAG 2.2 AA, this screen: 0 failed, 2 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.",
                                 @"issues": @[
                                   @{@"id": @"k2mr",
                                     @"type": @"hitRegion",
                                     @"rule": @"apple:hitRegion",
                                     @"message": @"Hit area is too small",
                                     @"label": @"Small",
                                     @"outcome": @"cantTell",
                                     @"confidence": @"needs-human",
                                     @"class": @"wcag",
                                     @"criteria": @[@"2.5.8"]},
                                   @{@"id": @"7kq2",
                                     @"type": @"contrast",
                                     @"rule": @"text-contrast",
                                     @"message": @"4.4999:1 #6D6D6D on #EFEFEF, 4.2 to 5.1:1 over its background, a second colour beside the text: a link, an icon or a caret?, text size not known",
                                     @"outcome": @"cantTell",
                                     @"confidence": @"needs-human",
                                     @"class": @"wcag",
                                     @"criteria": @[@"1.4.3"]},
                                 ],
                                 @"untested": @[],
                                 @"names": @{@"2.5.8": @"Target Size (Minimum)", @"1.4.3": @"Contrast (Minimum)"}}];
  NSString *issue = [drawn([window.inspector.audit valueForKey:@"_list"]) componentsJoinedByString:@"|"];
  NSString *head = window.inspector.audit.said;
  MVCheck(@"content: a finding is said in Turkish, a measure's tail too, and the element it names stands as the app names it", [issue containsString:@"Bir kişi gerekir · Dokunma alanı çok küçük · \"Small\""] && ![issue containsString:@"Küçük"] && [issue containsString:@"4.4999:1, #EFEFEF üzerinde #6D6D6D, arka planına göre 4.2 ile 5.1:1 arası, yazının yanında ikinci bir renk: bir bağlantı, bir simge ya da bir imleç mi?, yazı boyutu bilinmiyor"] && [head isEqual:@"WCAG 2.2 AA, bu ekran: 0 hata, kişinin bakacağı 2 bulgu; 55 ölçütten 8 tanesi sınandı, 47 tanesi sınanmadı. Bir uygunluk sonucu değildir."] && !claims(issue) && !claims(head), [NSString stringWithFormat:@"%@ / %@", head, issue]);
  // the apps' check before chose one by typing its id in the filter
  ((NSSearchField *)[window.inspector.apps valueForKey:@"_filter"]).stringValue = @"";
  [window.inspector showApps:@{@"op": @"apps",
                               @"apps": @[@{@"id": @"com.example.small", @"name": @"Small"}],
                               @"note": @"Launched Small"}];
  NSArray<NSString *> *apps = drawn([window.inspector.apps valueForKey:@"_apps"]);
  NSTextField *note = [window.inspector.apps valueForKey:@"_appsNote"];
  MVCheck(@"content: an app's name stands as it is in the list and in what was done to it", [apps containsObject:@"Small"] && [note.stringValue isEqual:@"Small başlatıldı"], [NSString stringWithFormat:@"%@ / %@", [apps componentsJoinedByString:@"|"], note.stringValue]);
  [window.inspector.flow showElement:@{@"role": @"button", @"label": @"Continue", @"ref": @"@e3", @"tap": @"tap text=\"Settings\""}];
  MVCheck(@"content: the element under the pointer stands as the app names it", [window.inspector.flow.elementShown hasPrefix:@"button Continue | @e3 | tap text=\"Settings\""], window.inspector.flow.elementShown);
  [window addActivity:@{@"at": @0,
                        @"tool": @"tap",
                        @"ok": @YES,
                        @"ms": @3,
                        @"time": @"12:00",
                        @"done": @"Tapped Settings"}];
  NSArray<NSString *> *calls = drawn([window.inspector.activity valueForKey:@"_list"]);
  MVCheck(@"content: what an agent did is said, and what it touched kept", [calls containsObject:@"Settings öğesine dokunuldu"], [calls componentsJoinedByString:@"|"]);
  // iOS names a Settings cell and its value with a comma between: `Bluetooth, On` read `Bluetooth öğesine dokunuldu, Açık`
  [window addActivity:@{@"at": @1,
                        @"tool": @"tap",
                        @"ok": @YES,
                        @"ms": @3,
                        @"time": @"12:00",
                        @"done": @"Tapped Bluetooth, On"}];
  [window addActivity:@{@"at": @2,
                        @"tool": @"tap",
                        @"ok": @YES,
                        @"ms": @3,
                        @"time": @"12:00",
                        @"done": @"Tapped Wi-Fi, Off"}];
  calls = drawn([window.inspector.activity valueForKey:@"_list"]);
  MVCheck(@"content: a label's words after its comma stay as the app has them", [calls containsObject:@"Bluetooth öğesine dokunuldu, On"] && [calls containsObject:@"Wi-Fi öğesine dokunuldu, Off"], [calls componentsJoinedByString:@"|"]);
  MVTestTurkish(NO);
}

/// A file a drop holds, on a board of its own: a test never touches the Mac's own pasteboard.
@interface MVTestDrop : NSObject
@property(nonatomic) NSPasteboard *draggingPasteboard;
@end
@implementation MVTestDrop
@end

static MVTestDrop *dropOf(NSString *path, NSMutableArray<NSPasteboard *> *boards) {
  MVTestDrop *drop = [MVTestDrop new];
  drop.draggingPasteboard = [NSPasteboard pasteboardWithUniqueName];
  [drop.draggingPasteboard writeObjects:@[[NSURL fileURLWithPath:path]]];
  [boards addObject:drop.draggingPasteboard];
  return drop;
}

/// A package dropped on the device, or on the Apps pane, goes to `manage_app install` by the pane, which opens and says how
/// it goes; one at a time, kept or fresh, and the builds found on this Mac in a menu, in a person's words.
static void checkInstall(MVWindow *window) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  NSMutableArray<NSPasteboard *> *boards = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"control"] || [message[@"op"] isEqual:@"app"]) [sent addObject:message];
  });
  [window showPane:MVPanePerf];
  id<NSDraggingDestination> root = [window valueForKey:@"_root"];
  MVTestDrop *apk = dropOf(@"/tmp/builds/Shop.apk", boards);
  NSDragOperation text = [root draggingEntered:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/notes.txt", boards)];
  NSDragOperation taken = [root draggingEntered:(id<NSDraggingInfo>)apk];
  BOOL dropped = [root performDragOperation:(id<NSDraggingInfo>)apk];
  MVAppsPane *apps = window.inspector.apps;
  NSDictionary *install = sent.lastObject;
  MVCheck(@"install: a package dropped on the device goes to the op by the Apps pane, which opens, and a text file is no drop", text == NSDragOperationNone && taken == NSDragOperationCopy && dropped && window.inspector.chosen == MVPaneApps && [install[@"name"] isEqual:@"appInstall"] && [install[@"path"] isEqual:@"/tmp/builds/Shop.apk"] && ![install[@"fresh"] boolValue], sent.description);
  BOOL again = [(id<NSDraggingDestination>)apps performDragOperation:(id<NSDraggingInfo>)apk];
  NSString *first = apps.answer.said;
  [apps show:@{@"op": @"answer", @"name": @"apps", @"line": @"Reading which APKs this device takes"}];
  NSString *going = apps.answer.said;
  [apps show:@{@"op": @"answer",
               @"name": @"apps",
               @"ok": @YES,
               @"text": @"Installed Shop"}];
  MVCheck(@"install: one at a time, its progress, then what came of it, and the apps listed again", !again && [first isEqual:@"Installing Shop.apk"] && [going isEqual:@"Reading which APKs this device takes"] && [apps.answer.said isEqual:@"Installed Shop"] && [sent.lastObject[@"action"] isEqual:@"list"], [NSString stringWithFormat:@"%@ / %@ / %@", first, going, apps.answer.said]);
  ((NSButton *)[apps valueForKey:@"_fresh"]).state = NSControlStateValueOn;
  BOOL onPane = [(id<NSDraggingDestination>)apps performDragOperation:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/Shop.ipa", boards)];
  install = sent.lastObject;
  MVTestTurkish(YES);
  [apps show:@{@"op": @"answer",
               @"name": @"apps",
               @"ok": @NO,
               @"text": @"This is a build for an iPhone, and this is a simulator.",
               @"hint": @"Build it for a simulator: in Xcode, choose a simulator as the destination. An .ipa is always for an iPhone."}];
  NSString *why = apps.answer.said;
  MVCheck(@"install: dropped on the pane, fresh as its box says, and a refusal said in Turkish with what to build", onPane && [install[@"path"] isEqual:@"/tmp/builds/Shop.ipa"] && [install[@"fresh"] boolValue] && [why isEqual:@"Bu bir iPhone derlemesi, bu cihaz ise bir simulator."] && [apps.answer.hint hasPrefix:@"Onu bir simulator için derleyin"], [NSString stringWithFormat:@"%@ | %@", why, apps.answer.hint]);
  [apps show:@{@"op": @"apps",
               @"builds": @[@{@"path": @"/d/Shop.app",
                              @"name": @"Shop.app",
                              @"kind": @"iOS simulator build",
                              @"age": @"3 minutes ago",
                              @"fits": @YES},
                            @{@"path": @"/g/app-debug.apk",
                              @"name": @"app-debug.apk",
                              @"kind": @"Android APK",
                              @"age": @"2 days ago",
                              @"fits": @NO}]}];
  NSArray<NSString *> *shown = apps.buildsShown;
  MVTestTurkish(NO);
  ((NSButton *)[apps valueForKey:@"_fresh"]).state = NSControlStateValueOff;
  NSPopUpButton *menu = [apps valueForKey:@"_builds"];
  [menu.menu.delegate menuNeedsUpdate:menu.menu];
  NSArray *want = @[@"Shop.app  ·  iOS simulator derlemesi  ·  3 dakika önce", @"Bu cihaz için değil", @"app-debug.apk  ·  Android APK'sı  ·  2 gün önce"];
  MVCheck(@"install: the builds found, those for this device first, by name, kind and age in Turkish, asked again as the menu opens", [[shown subarrayWithRange:NSMakeRange(1, shown.count - 1)] isEqual:want] && [sent.lastObject[@"name"] isEqual:@"appBuilds"], [shown componentsJoinedByString:@"|"]);
  // a window of its own, at the size it opens with: the drop opens its Inspector on the Apps pane, in sight
  MVWindow *own = [MVWindow new];
  own.behind = YES;
  [own configure:@{@"title": @"drop",
                   @"look": @{@"controls": @[@"home"]}}];
  [own setPicture:CGSizeMake(1206, 2622)];
  BOOL ownDropped = [(id<NSDraggingDestination>)[own valueForKey:@"_root"] performDragOperation:(id<NSDraggingInfo>)apk];
  [own.nsWindow layoutIfNeeded];
  MVAppsPane *seen = own.inspector.apps;
  NSRect inSight = [seen convertRect:seen.visibleRect toView:nil];
  MVCheck(@"install: a drop on a window of its own opens its Inspector on the Apps pane, in sight", ownDropped && own.inspecting && own.inspector.chosen == MVPaneApps && !seen.hiddenOrHasHiddenAncestor && NSWidth(inSight) > 200 && NSHeight(inSight) > 200, NSStringFromRect(inSight));
  [own.nsWindow orderOut:nil];
  MVTapEmits(nil);
  for (NSPasteboard *board in boards) [board releaseGlobally];
}

void MVCheckPanes(void) {
  MVWindow *window = paneWindow(@"panes");
  [window showPane:MVPanePerf];
  MVPump(0.3);
  checkApps(window);
  checkRemoveSheet(window);
  checkInstall(window);
  checkLogs(window);
  checkNetwork(window);
  checkAudit(window);
  checkContent(window);
  [window openInspector:NO];
  MVPump(0.3);
  MVCheck(@"panes: a closed Inspector reads nothing", !window.inspector.logs.watching && !window.inspector.network.watching && !window.inspector.audit.watching, nil);
}
