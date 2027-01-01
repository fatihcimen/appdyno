// The Logs pane as a person works it, and as a busy app fills it: lines that come by the hundred, each with its time and
// level, read as a person reads them and kept up with in a pass of the main thread each, at the most the pane keeps.
#import "EmptyState.h"
#import "PaneFrame.h"
#import "PaneHead.h"
#import "Place.h"
#import "SelfTest.h"
#import "Wait.h"
#import "WindowParts.h"
#import "Words.h"

/// Whether a view stands whole inside another, as a person sees it: nothing cut at an edge.
static BOOL within(NSView *part, NSView *pane) {
  NSRect at = [part convertRect:part.bounds toView:pane];
  return !part.isHiddenOrHasHiddenAncestor && NSContainsRect(NSInsetRect(pane.bounds, -0.5, -0.5), at) && at.size.width > 0;
}

/// The log told, searched, paused, copied and cleared, one the device gives none of, and its crash reports.
static void checkLogs(MVWindow *window) {
  MVLogPane *pane = window.inspector.logs;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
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
  NSTextField *about = pane.head.line;
  MVCheck(@"logs: its head names the app it follows", [about.stringValue isEqual:MVFormat(@"%@ · live", @[@"Dev App"])] && about.superview == pane.head, about.stringValue);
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
  NSArray *levels = @[@"Everything", @"Debug and above", @"Info and above", @"Warnings and errors", @"Errors only"];
  MVCheck(@"logs: each level of its menu says what it shows, not the name of a letter", [level.itemTitles isEqual:levels] && [level.toolTip isEqual:MVWord(@"Lowest level shown")], [level.itemTitles componentsJoinedByString:@"|"]);
  [level selectItemAtIndex:4];
  [NSApp sendAction:level.action to:level.target from:level];
  MVCheck(@"logs: another level is asked of the parent", [sent.lastObject[@"level"] isEqual:@"error"], sent.description);
  NSTextView *text = [pane valueForKey:@"_text"];
  NSRange broke = [text.string rangeOfString:@"broke"];
  text.selectedRange = NSMakeRange(broke.location, 2);
  [window pokeClick:@"logCopy"];
  MVPump(0.1);
  MVCheck(@"logs: Copy takes the whole lines a selection touches, with the letter of their level", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"E  E Dev: it broke\n"], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
  [sent removeAllObjects];
  [window pokeClick:@"logClear"];
  MVPump(0.1);
  MVCheck(@"logs: Clear empties the view and asks nothing of the device", pane.shownLines.count == 0 && sent.count == 0, sent.description);
  [window.nsWindow layoutIfNeeded];
  MVCheck(@"logs: its controls stand whole in the Inspector", within(level, pane) && within([pane valueForKey:@"_copy"], pane) && within(search, pane), nil);
  NSView *pause = MVFindControl(pane, @"logPause"), *clear = MVFindControl(pane, @"logClear");
  NSView *logCard = [pane valueForKey:@"_logCard"];
  NSRect to = [pause convertRect:pause.bounds toView:pane], card = [logCard convertRect:logCard.bounds toView:pane];
  NSString *stands = [NSString stringWithFormat:@"%@, card %@ of %@", NSStringFromRect(to), NSStringFromRect(card), NSStringFromRect(pane.bounds)];
  // three symbols at the search's end left it a third of the row, and none of them said which it was
  MVCheck(@"logs: Pause stands at the end of the line that says the log is live, Clear and Copy All by their names at the foot, and the log takes the room", [pause isDescendantOf:pane.head] && NSMaxX(to) > NSWidth(pane.bounds) - 1 && [pause.accessibilityLabel isEqual:MVWord(@"Pause")] && [clear isDescendantOf:pane.column.foot] && [[pane valueForKey:@"_copy"] isDescendantOf:pane.column.foot] && NSHeight(card) > NSHeight(pane.bounds) * 0.6, stands);
  // an iPhone gives no log: a level, a search, Pause, Copy, Clear and a big empty box stood over a note that said so
  NSString *noLog = @"An iPhone gives this Mac no log of an app while it runs. Its crash reports are under Crashes, and Console on this Mac shows the phone's own log.";
  [pane show:@{@"op": @"logs",
               @"lines": @[],
               @"note": noLog,
               @"none": @YES}];
  [window.nsWindow layoutIfNeeded];
  MVEmptyState *away = [pane valueForKey:@"_away"];
  MVCheck(@"logs: where no log comes, only its note stands, whole in the pane's middle, and Crashes", level.isHiddenOrHasHiddenAncestor && pause.isHiddenOrHasHiddenAncestor && logCard.isHiddenOrHasHiddenAncestor && !away.isHiddenOrHasHiddenAncestor && [away.words.stringValue isEqual:MVWord(noLog)] && !pane.head.band.said.length && !about.stringValue.length && !pane.column.hasFoot && !MVFindControl(pane, @"logShowCrashes").isHiddenOrHasHiddenAncestor, away.words.stringValue);
  [pane show:@{@"op": @"logs",
               @"lines": @[],
               @"note": @""}];
  MVCheck(@"logs: and they come back with a log to read, the band saying no more", !level.isHiddenOrHasHiddenAncestor && !logCard.isHiddenOrHasHiddenAncestor && pane.head.band.hidden, nil);
  [pane showCrashes:@{@"op": @"crashes",
                      @"reports": @[@{@"at": @"2026-11-09 12:00", @"reason": @"SIGABRT", @"detail": @"0 libsystem abort\n1 Dev main", @"file": @"/tmp/dev.ips"}]}];
  NSButton *crashes = MVFindControl(pane, @"logShowCrashes");
  [window pokeClick:@"logShowCrashes"];
  MVPump(0.1);
  NSTextView *report = [pane valueForKey:@"_report"];
  MVCheck(@"logs: a crash report opens to its text and where the whole of it is", pane.crashRows.count == 1 && [report.string containsString:@"1 Dev main"] && [report.string containsString:@"/tmp/dev.ips"], report.string);
  MVCheck(@"logs: its section counts the reports, and says it is the one chosen", [crashes.accessibilityLabel isEqual:[MVWord(@"Crashes") stringByAppendingString:@", 1"]] && [crashes.accessibilityValue isEqual:@YES], crashes.accessibilityLabel);
  [sent removeAllObjects];
  [window pokeClick:@"tabNetwork"];
  MVPump(0.1);
  MVCheck(@"logs: hidden, it stops the reads", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                          @"pane": @"logs",
                                                                          @"on": @NO,
                                                                          @"level": @"error"}],
          sent.description);
}

/// What a step holds the main thread for, drawn.
static double timed(NSWindow *window, void (^step)(void)) {
  CFTimeInterval began = CACurrentMediaTime();
  step();
  [window displayIfNeeded];
  return (CACurrentMediaTime() - began) * 1000;
}

/// Two reads of a very busy app held by a pause are more than the pane keeps, and a resume shows them at once: the oldest of
/// them went by the room of lines not yet in the text, and the window stopped.
static void checkHeldPastKept(MVWindow *window, MVLogPane *pane) {
  NSArray * (^lines)(int, int) = ^(int from, int count) {
    NSMutableArray *made = [NSMutableArray array];
    for (int i = from; i < from + count; i++) [made addObject:@{@"text": [NSString stringWithFormat:@"line %d", i], @"level": @"info"}];
    return made;
  };
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App"}];
  [pane show:@{@"op": @"logs", @"lines": lines(0, 600)}];
  [window pokeClick:@"logPause"];
  for (int from = 600; from < 3800; from += 1600) [pane show:@{@"op": @"logs", @"lines": lines(from, 1600)}];
  [window pokeClick:@"logPause"];
  NSString *drawn = ((NSTextView *)[pane valueForKey:@"_text"]).string;
  NSArray<NSString *> *kept = pane.shownLines;
  NSArray<NSString *> *stand = [drawn componentsSeparatedByString:@"\n"];
  MVCheck(@"logs: a resume with more lines held than the pane keeps shows the newest of them, each kept line once", kept.count >= 2000 && kept.count <= 2500 && [kept.lastObject isEqual:@"line 3799"] && stand.count == kept.count + 1 && [stand.firstObject hasSuffix:kept.firstObject], [NSString stringWithFormat:@"%lu kept, %@ to %@; %lu drawn, the first %@", (unsigned long)kept.count, kept.firstObject, kept.lastObject, (unsigned long)stand.count - 1, stand.firstObject]);
}

/// What is so of a log with nothing wrong is no alarm: the line that says it is followed stands, with a quiet band under
/// it, until something is wrong with the log, and again after it.
static void checkAside(MVLogPane *pane) {
  NSString *slow = @"Info and debug lines slow this app down, until 2 minutes after you choose another level or leave this pane.";
  NSString *kept = @"The log is kept from 10:42:06: earlier lines were not seen";
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App",
               @"note": @"",
               @"aside": slow}];
  MVAnswerView *band = pane.head.band;
  BOOL quiet = !band.hidden && band.tone == MVAnswerNote && [band.said isEqual:MVSentence(slow)] && [pane.head.said isEqual:MVFormat(@"%@ · live", @[@"Dev App"])];
  [pane show:@{@"op": @"logs", @"note": kept}];
  BOOL wrong = band.tone == MVAnswerCaution && [band.said isEqual:MVSentence(kept)];
  [pane show:@{@"op": @"logs", @"note": @""}];
  BOOL again = band.tone == MVAnswerNote && [band.said isEqual:MVSentence(slow)];
  [pane show:@{@"op": @"logs", @"aside": @""}];
  MVCheck(@"logs: that an app's lines slow it stands beside its log as no alarm, under what is wrong with it", quiet && wrong && again && band.hidden, [NSString stringWithFormat:@"%d %d %d %d: %@", quiet, wrong, again, band.hidden, band.said]);
}

/// The reports are read anew each time the pane comes back: the one that was open stands open, as its row is chosen yet.
static void checkCrashesAgain(MVWindow *window, MVLogPane *pane) {
  NSDictionary *told = @{@"op": @"crashes",
                         @"reports": @[@{@"at": @"2026-11-09 12:00", @"reason": @"SIGABRT", @"detail": @"1 Dev main"}, @{@"at": @"2026-11-08 12:00", @"reason": @"SIGSEGV", @"detail": @"1 Dev older"}]};
  [pane showCrashes:told];
  [window pokeClick:@"logShowCrashes"];
  MVPump(0.1);
  NSTextView *report = [pane valueForKey:@"_report"];
  NSString *open = [report.string copy];
  [pane showCrashes:told];
  MVCheck(@"logs: a crash report stays open as the reports are read again", [open containsString:@"1 Dev main"] && [report.string isEqual:open], [NSString stringWithFormat:@"%@ | %@", open, report.string]);
  MVTestTurkish(YES);
  NSMutableDictionary *noted = [told mutableCopy];
  noted[@"note"] = @"left out 2 of another simulator\n1 with no report file: macOS keeps about 25 a day of one crash. Why each ended is from this Mac's log";
  [pane showCrashes:noted];
  NSString *said = [[pane valueForKey:@"_crashNote"] stringValue];
  MVTestTurkish(NO);
  MVCheck(@"logs: each line of what is not among the crash reports is in the window's language", [said containsString:@"2 raporu dışarıda bırakıldı\n1 crash'in rapor dosyası yok"], said);
  [window pokeClick:@"logShowLog"];
  MVPump(0.1);
}

void MVCheckBusyLog(MVWindow *window) {
  checkLogs(window);
  // on the emulator, under load, the card stood blank for the 16 s its first answer took
  MVEmptyState *waits = [[MVLogPane new] valueForKey:@"_none"];
  MVCheck(@"logs: before its first answer, the card says the app's first line is awaited, with a spinner", !waits.isHiddenOrHasHiddenAncestor && waits.waits && [waits.title.stringValue isEqual:MVWord(@"Waiting for the app's first line")], waits.title.stringValue);
  MVLogPane *pane = window.inspector.logs;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [window pokeClick:@"tabLogs"];
  MVPump(0.2);
  [window pokeClick:@"logShowLog"];
  MVPump(0.2);
  // an app in front after none was: its search and the line under it came back short, at the pane's trailing edge
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"note": @"Open an app of yours to read its log",
               @"none": @YES}];
  [window.nsWindow layoutIfNeeded];
  MVEmptyState *away = [pane valueForKey:@"_away"];
  MVCheck(@"logs: with no app in front its middle says what to open, once, with no search or card", !away.isHiddenOrHasHiddenAncestor && [away.words.stringValue isEqual:MVWord(@"Open an app of yours to read its log")] && !pane.head.band.said.length && !pane.column.hasNarrows && pane.column.narrows.hidden && [[pane valueForKey:@"_logCard"] isHidden], away.words.stringValue);
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App",
               @"note": @""}];
  [window.nsWindow layoutIfNeeded];
  NSView *field = [pane valueForKey:@"_search"], *level = [pane valueForKey:@"_level"], *card = [pane valueForKey:@"_logCard"];
  NSRect a = [field convertRect:field.bounds toView:nil], b = [level convertRect:level.bounds toView:nil], c = [card convertRect:card.bounds toView:nil];
  // where its place is ambiguous, a view keeps the frame it had last: here, at times, its least width
  NSView *line = pane.column.narrows;
  MVCheck(@"logs: a log after none, its search and its level across the card's width again in one row, their places fixed", !line.hasAmbiguousLayout && !field.hasAmbiguousLayout && fabs(NSMinX(a) - NSMinX(c)) < 1 && fabs(NSMaxX(b) - NSMaxX(c)) < 1 && fabs(NSMinX(b) - NSMaxX(a) - 8) < 1 && fabs(NSMidY(a) - NSMidY(b)) < 1, [NSString stringWithFormat:@"search %@, level %@, card %@; ambiguous %d %d", NSStringFromRect(a), NSStringFromRect(b), NSStringFromRect(c), line.hasAmbiguousLayout, field.hasAmbiguousLayout]);
  MVEmptyState *empty = [pane valueForKey:@"_none"];
  MVCheck(@"logs: an empty log's card says the app's first line is awaited, with a spinner that runs", !empty.isHiddenOrHasHiddenAncestor && empty.waits && [empty.title.stringValue isEqual:MVWord(@"Waiting for the app's first line")], empty.title.stringValue);
  // 3,000 lines in reads of 200, as a busy app's two seconds each, the last ones past what the pane keeps
  double at = 1795000000000, slowest = 0, all = 0;
  NSArray *levels = @[@"info", @"debug", @"warn", @"error"];
  for (int read = 0; read < 15; read++) {
    NSMutableArray *lines = [NSMutableArray array];
    for (int i = 0; i < 200; i++, at += 7)
      [lines addObject:@{@"text": [NSString stringWithFormat:@"Choreographer: line %d of a busy app, long enough to wrap at the Inspector's width once or twice", read * 200 + i],
                         @"level": levels[i % 4],
                         @"at": @(at)}];
    double took = timed(window.nsWindow, ^{
      [pane show:@{@"op": @"logs", @"lines": lines}];
    });
    slowest = MAX(slowest, took);
    all += took;
  }
  NSTextView *text = [pane valueForKey:@"_text"];
  NSArray<NSString *> *shown = pane.shownLines;
  MVCheck(@"logs: a busy app's 3,000 lines come in reads of 200, each shown in one pass under 100 ms, the newest 2,000 to 2,500 kept", slowest < 100 && shown.count >= 2000 && shown.count <= 2500 && [shown.lastObject hasPrefix:@"Choreographer: line 2999 "], [NSString stringWithFormat:@"slowest %.0f ms, %.0f ms a read; %lu kept, the last %@", slowest, all / 15, (unsigned long)shown.count, shown.lastObject]);
  NSArray<NSString *> *drawn = [text.string componentsSeparatedByString:@"\n"];
  MVCheck(@"logs: the oldest lines go from the text's start, and it holds each kept line once, the first kept first", drawn.count == shown.count + 1 && [drawn.firstObject containsString:@"Choreographer: line 600 "], [NSString stringWithFormat:@"%lu drawn for %lu kept; %@", (unsigned long)drawn.count - 1, (unsigned long)shown.count, drawn.firstObject]);
  BOOL follows = NSMaxY(text.visibleRect) >= NSMaxY(text.bounds) - 20;
  MVCheck(@"logs: the newest line is in sight, as a log followed", follows, NSStringFromRect(text.visibleRect));
  // its time on this Mac's clock and its level's letter, before the words
  NSDateFormatter *clock = [NSDateFormatter new];
  clock.dateFormat = @"HH:mm:ss.SSS";
  NSString *last = [text.string componentsSeparatedByString:@"\n"][[text.string componentsSeparatedByString:@"\n"].count - 2];
  NSString *want = [NSString stringWithFormat:@"%@ E  Choreographer: line 2999 ", [clock stringFromDate:[NSDate dateWithTimeIntervalSince1970:(at - 7) / 1000]]];
  MVCheck(@"logs: a line reads its time and the letter of its level, then the app's words", [last hasPrefix:want], last);
  NSUInteger letter = [text.string rangeOfString:want options:NSBackwardsSearch].location + 13;
  NSColor *ink = [text.textStorage attribute:NSForegroundColorAttributeName atIndex:letter effectiveRange:NULL];
  NSFont *font = [text.textStorage attribute:NSFontAttributeName atIndex:letter effectiveRange:NULL];
  NSParagraphStyle *hang = [text.textStorage attribute:NSParagraphStyleAttributeName atIndex:letter effectiveRange:NULL];
  // a colour of the palette is made anew for each look: it is compared as the card draws it
  __block BOOL red = NO;
  [text.effectiveAppearance performAsCurrentDrawingAppearance:^{
    NSColor *a = [ink colorUsingColorSpace:NSColorSpace.sRGBColorSpace], *b = [MVRed() colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    red = fabs(a.redComponent - b.redComponent) < 0.01 && fabs(a.greenComponent - b.greenComponent) < 0.01 && fabs(a.blueComponent - b.blueComponent) < 0.01;
  }];
  MVCheck(@"logs: an error's letter is in red and bold, and a line that wraps goes on a little in, the pane's width under its time", red && (font.fontDescriptor.symbolicTraits & NSFontDescriptorTraitBold) && hang.headIndent > 5 && hang.headIndent < 30, [NSString stringWithFormat:@"%@ %@ %.0f", ink, font, hang.headIndent]);
  NSString *unsought = [text.string copy];
  // made off the main thread, as 2,000 lines are: the longest it held the main thread until the log showed it
  double found = MVLogSearch(pane, @"line 2998 ");
  MVCheck(@"logs: a search of 2,000 lines shows the one that holds it, holding the main thread under 100 ms", found < 100 && pane.shownLines.count == 1, [NSString stringWithFormat:@"%.0f ms, %lu lines", found, (unsigned long)pane.shownLines.count]);
  NSTextView *found2998 = [pane valueForKey:@"_text"];
  NSUInteger hit = [found2998.string rangeOfString:@"line 2998 "].location;
  MVCheck(@"logs: what a search finds is marked in its line", hit != NSNotFound && [found2998.textStorage attribute:NSBackgroundColorAttributeName atIndex:hit effectiveRange:NULL] != nil, found2998.string);
  MVLogSearch(pane, @"nothing like this");
  MVCheck(@"logs: a search that holds no line says so in the card, with no spinner, and counts no match", !empty.isHiddenOrHasHiddenAncestor && !empty.waits && [empty.title.stringValue isEqual:MVFormat(@"No line holds “%@”", @[@"nothing like this"])] && [[[pane valueForKey:@"_found"] stringValue] isEqual:MVWord(@"No matches")], empty.title.stringValue);
  double whole = MVLogSearch(pane, @"");
  NSUInteger sought = [text.string rangeOfString:@"line 2998 "].location;
  MVCheck(@"logs: the whole log again after a search reads as it did before it, no mark of the search left", [text.string isEqual:unsought] && sought != NSNotFound && ![text.textStorage attribute:NSBackgroundColorAttributeName atIndex:sought effectiveRange:NULL], [NSString stringWithFormat:@"%lu characters for %lu before", (unsigned long)text.string.length, (unsigned long)unsought.length]);
  // a read after two seconds of a very busy app brings all the hub keeps in one message
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App"}];
  NSMutableArray *burst = [NSMutableArray array];
  for (int i = 0; i < 2000; i++, at += 1)
    [burst addObject:@{@"text": [NSString stringWithFormat:@"Choreographer: burst line %d, long enough to wrap at the Inspector's width once or twice", i],
                       @"level": levels[i % 4],
                       @"at": @(at)}];
  double one = timed(window.nsWindow, ^{
    [pane show:@{@"op": @"logs", @"lines": burst}];
  });
  MVCheck(@"logs: the whole log again after a search, and 2,000 lines in one message, each shown in a pass under 100 ms", whole < 100 && one < 100 && pane.shownLines.count == 2000, [NSString stringWithFormat:@"whole log %.0f ms, 2,000 at once %.0f ms, %lu shown", whole, one, (unsigned long)pane.shownLines.count]);
  // logcat's lines of one time and tag, as the driver joins them: on a release build's busy app they stood at the card's edge
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"Fixture: first part\nsecond part",
                             @"level": @"info",
                             @"at": @(at)}]}];
  NSUInteger second = [text.string rangeOfString:@"second part" options:NSBackwardsSearch].location;
  NSParagraphStyle *under = second == NSNotFound ? nil : [text.textStorage attribute:NSParagraphStyleAttributeName atIndex:second effectiveRange:NULL];
  MVCheck(@"logs: a message of several lines has those after its first in, under its words, and copies with its lines", under.firstLineHeadIndent > 5 && [text.string containsString:@"first part\nsecond part\n"], [NSString stringWithFormat:@"%.0f", under.firstLineHeadIndent]);
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App"}];
  // a pause says so over the log, and a resume shows what came while it held
  NSTextField *about = pane.head.line;
  [window pokeClick:@"logPause"];
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"held", @"level": @"info"}, @{@"text": @"held too", @"level": @"info"}]}];
  NSString *paused = about.stringValue;
  NSUInteger before = pane.shownLines.count;
  [window pokeClick:@"logPause"];
  MVCheck(@"logs: paused, the head's line says so, and a resume shows what came", about.superview == pane.head && [paused isEqual:MVFormat(@"%@ · paused", @[@"Dev App"])] && before == 0 && pane.shownLines.count == 2 && [about.stringValue isEqual:MVFormat(@"%@ · live", @[@"Dev App"])], [NSString stringWithFormat:@"%@ | %lu | %@", paused, (unsigned long)before, about.stringValue]);
  checkAside(pane);
  checkHeldPastKept(window, pane);
  checkCrashesAgain(window, pane);
}
