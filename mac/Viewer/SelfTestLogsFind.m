// The Logs pane's search on a big log: 10,000 lines come, the most it keeps stand, a search of one letter counts and
// marks what it finds off the main thread, a spinner saying so past a tenth of a second and only the newest search
// shown, what a person read stays at the top as the search narrows the log and lets it go, and Find puts the keyboard in
// the search.
#import "Choices.h"
#import "LogText.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// The number of the line at the top of what the log shows, as its words read: -1 where none stands there.
static NSInteger lineAtTop(NSTextView *text) {
  NSRect seen = text.visibleRect;
  NSUInteger at = [text characterIndexForInsertionAtPoint:NSMakePoint(NSMinX(seen), NSMinY(seen) + 12)];
  if (at >= text.string.length) return -1;
  NSString *line = [text.string substringWithRange:[text.string lineRangeForRange:NSMakeRange(at, 0)]];
  NSRange number = [line rangeOfString:@"line "];
  return number.location == NSNotFound ? -1 : [line substringFromIndex:NSMaxRange(number)].integerValue;
}

/// How many times the lines shown hold `sought`, read by this test in any case.
static NSUInteger counted(NSArray<NSString *> *lines, NSString *sought) {
  NSUInteger count = 0;
  for (NSString *line in lines)
    for (NSRange at = [line rangeOfString:sought options:NSCaseInsensitiveSearch]; at.location != NSNotFound; at = [line rangeOfString:sought options:NSCaseInsensitiveSearch range:NSMakeRange(NSMaxRange(at), line.length - NSMaxRange(at))]) count++;
  return count;
}

/// The size of the letters of the log's last line.
static CGFloat lastSize(NSTextView *text) {
  NSTextStorage *log = text.textStorage;
  return log.length > 1 ? ((NSFont *)[log attribute:NSFontAttributeName atIndex:log.length - 2 effectiveRange:NULL]).pointSize : 0;
}

static BOOL making(MVLogPane *pane) {
  return [[pane valueForKey:@"_making"] boolValue];
}

double MVLogHeld(MVLogPane *pane, void (^act)(void)) {
  double held = MVLongestHold(0.05, act, nil);
  // each pass until the log made off the main thread shows, that one too: at the most five seconds
  for (int i = 0; i < 100 && (making(pane) || MVPassesDue()); i++) held = MAX(held, MVLongestHold(0.05, ^{}, nil));
  return held;
}

double MVLogSearch(MVLogPane *pane, NSString *words) {
  NSSearchField *field = [pane valueForKey:@"_search"];
  return MVLogHeld(pane, ^{
    field.stringValue = words;
    [NSApp sendAction:field.action to:field.target from:field];
  });
}

/// Past a tenth of a second, a search says it is under way with a spinner where its count stands, on the line of state;
/// and only the newest search shows, where one typed after another was made after it.
static void checkUnderWay(MVLogPane *pane, NSUInteger kept) {
  NSSearchField *field = [pane valueForKey:@"_search"];
  NSProgressIndicator *spinner = [pane valueForKey:@"_searching"];
  field.stringValue = @"e";
  [NSApp sendAction:field.action to:field.target from:field];
  MVPump(0.15);
  NSString *name = @"logs: a search under way past a tenth of a second says so with a spinner on the line of state, before Pause";
  NSView *pause = MVFindControl(pane, @"logPause");
  NSRect a = [pause convertRect:pause.bounds toView:nil], b = [spinner convertRect:spinner.bounds toView:nil];
  if (making(pane)) MVCheck(name, !spinner.isHiddenOrHasHiddenAncestor && NSMaxX(b) <= NSMinX(a) && NSMaxX(b) > NSMinX(a) - 12 && fabs(NSMidY(a) - NSMidY(b)) < 1, [NSString stringWithFormat:@"Pause %@, spinner %@", NSStringFromRect(a), NSStringFromRect(b)]);
  else MVSkip(name, @"this Mac made the search within a tenth of a second");
  // another search typed while the first is made: the first's log never shows
  field.stringValue = @"line 99";
  [NSApp sendAction:field.action to:field.target from:field];
  MVPumpUntil(5, ^BOOL {
    return !making(pane);
  });
  NSTextView *text = [pane valueForKey:@"_text"];
  NSArray<NSString *> *drawn = [[text.string stringByTrimmingCharactersInSet:NSCharacterSet.newlineCharacterSet] componentsSeparatedByString:@"\n"];
  BOOL newest = drawn.count == pane.shownLines.count && drawn.count < kept;
  for (NSString *line in drawn) newest = newest && [line containsString:@"line 99"];
  MVCheck(@"logs: a search typed while another is made shows the newest alone, and its spinner goes", newest && spinner.isHiddenOrHasHiddenAncestor, [NSString stringWithFormat:@"%lu lines drawn for %lu", (unsigned long)drawn.count, (unsigned long)pane.shownLines.count]);
  MVLogSearch(pane, @"");
}

NSDictionary<NSString *, NSNumber *> *MVLogTimes(MVWindow *window) {
  MVLogPane *pane = window.inspector.logs;
  [window showPane:MVPaneLogs];
  [window pokeClick:@"logShowLog"];
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App",
               @"note": @""}];
  NSTextView *text = [pane valueForKey:@"_text"];
  // 10,000 lines in five reads, as a very busy app's ten seconds: the pane keeps its newest 2,000 to 2,500
  double coming = 0, at = 1795000000000;
  for (int read = 0, n = 0; read < 5; read++) {
    NSMutableArray *lines = [NSMutableArray array];
    for (int i = 0; i < 2000; i++, n++, at += 3)
      [lines addObject:@{@"text": [NSString stringWithFormat:@"Feed: request %d done, the cell reused, line %d", n % 97, n],
                         @"level": @"info",
                         @"at": @(at)}];
    coming = MAX(coming, MVShownMs(window.nsWindow, ^{
                   [pane show:@{@"op": @"logs", @"lines": lines}];
                 }));
  }
  NSUInteger kept = pane.shownLines.count;
  double letter = MVLogSearch(pane, @"E");
  // Settings › Text's size chosen with the log searched, and back: its lines made again at each
  CGFloat was = lastSize(text);
  double large = MVLogHeld(pane, ^{
    MVSetPaneText(MVPaneTextLarge);
  });
  CGFloat grown = lastSize(text);
  double small = MVLogHeld(pane, ^{
    MVSetPaneText(MVPaneTextSmall);
  });
  return @{@"coming": @(coming),
           @"kept": @(kept),
           @"letter": @(letter),
           @"large": @(large),
           @"small": @(small),
           @"was": @(was),
           @"grown": @(grown),
           @"back": @(lastSize(text)),
           @"making": @(making(pane))};
}

/// Copy says what it would take and how much of it: of 100 lines narrowed to 3, all 3, and with one of them chosen, that
/// one alone, which is what it then copies. Clear says it is of this view.
static void checkCopy(void) {
  MVLogPane *pane = [[MVLogPane alloc] initWithFrame:NSMakeRect(0, 0, 320, 600)];
  NSButton *copy = MVFindControl(pane, @"logCopy"), *clear = MVFindControl(pane, @"logClear");
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App"}];
  BOOL held = !copy.enabled;
  NSMutableArray *lines = [NSMutableArray array];
  for (int i = 0; i < 100; i++) [lines addObject:@{@"text": i % 40 == 7 ? [NSString stringWithFormat:@"checkout %d", i] : [NSString stringWithFormat:@"plain %d", i]}];
  [pane show:@{@"op": @"logs", @"lines": lines}];
  NSString *all = copy.accessibilityLabel;
  MVLogSearch(pane, @"checkout");
  NSString *three = copy.accessibilityLabel;
  NSTextView *text = [pane valueForKey:@"_text"];
  text.selectedRange = [text.string rangeOfString:@"47"];
  NSString *one = copy.accessibilityLabel;
  [copy performClick:nil];
  NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  text.selectedRange = NSMakeRange(0, 0);
  MVCheck(@"logs: Copy says how many lines it takes, all that show or those chosen, and takes just those", held && copy.enabled && [all isEqual:MVFormat(@"Copy all %@ lines shown", @[@"100"])] && [three isEqual:MVFormat(@"Copy all %@ lines shown", @[@"3"])] && [one isEqual:MVWord(@"Copy the line chosen")] && [copied containsString:@"checkout 47"] && ![copied containsString:@"checkout 7"] && ![copied containsString:@"87"] && [copy.accessibilityLabel isEqual:three] && [copy.toolTip isEqual:three], [NSString stringWithFormat:@"%@; %@; %@; copied “%@”", all, three, one, copied]);
  MVCheck(@"logs: Clear is named for what it clears, this view", [clear.accessibilityLabel isEqual:MVWord(@"Clear View")], clear.accessibilityLabel);
}

/// A search finds a word in any case whatever the Mac's language and region: by Turkish's own rules a capital I is a
/// dotless one's, and `info` no longer found `INFO`. A list's search leaves marks aside too; a log's says where in the
/// line it stands, and so keeps to case.
static void checkAnyLocale(void) {
  NSUInteger inLog = MVFoundIn(@"INFO Info info", @"info") + MVFoundIn(@"info", @"INFO");
  BOOL inList = MVHoldsWords(@"INFO", @"info") && MVHoldsWords(@"info", @"INFO") && MVHoldsWords(@"IŞIK", @"ışık") && MVHoldsWords(@"ışık", @"IŞIK") && MVHoldsWords(@"Café", @"cafe") && !MVHoldsWords(@"INFO", @"error");
  MVCheck(@"search: a log's and a list's find a word in any case by any language's rules, a list's its marks aside", inLog == 4 && inList, [NSString stringWithFormat:@"%lu in the log, list %d", (unsigned long)inLog, inList]);
}

/// The text size chosen while another pane stands in its place: the log keeps its lines as they are, and makes them
/// again as its tab is clicked. Made unseen, they held up the pane a person was reading.
static void checkSizeKept(MVWindow *window, MVLogPane *pane) {
  NSTextView *text = [pane valueForKey:@"_text"];
  void (^rest)(void) = ^{
    MVPumpUntil(5, ^BOOL {
      return window.inspector.settled && !MVPassesDue() && !making(pane);
    });
  };
  CGFloat was = lastSize(text);
  [window showPane:MVPaneDevice];
  rest();
  MVSetPaneText(MVPaneTextLarge);
  rest();
  CGFloat unseen = lastSize(text);
  [window showPane:MVPaneLogs];
  rest();
  CGFloat seen = lastSize(text);
  MVSetPaneText(MVPaneTextSmall);
  rest();
  MVCheck(@"text size: a log no one sees keeps its lines, and makes them again once its tab is clicked", was == MVLogFontSize && unseen == was && seen == 2 * was && lastSize(text) == was, [NSString stringWithFormat:@"%.0f pt, unseen %.0f, seen %.0f, back %.0f", was, unseen, seen, lastSize(text)]);
}

void MVCheckLogFind(MVWindow *window) {
  checkAnyLocale();
  checkCopy();
  NSDictionary<NSString *, NSNumber *> *took = MVLogTimes(window);
  MVLogPane *pane = window.inspector.logs;
  NSTextView *text = [pane valueForKey:@"_text"];
  NSSearchField *field = [pane valueForKey:@"_search"];
  NSTextField *found = [pane valueForKey:@"_found"];
  NSUInteger kept = took[@"kept"].unsignedIntegerValue;
  // each line holds the letter sought: the search shows every line kept
  NSArray<NSString *> *all = pane.shownLines;
  MVCheck(@"logs: of 10,000 lines that come, the newest 2,000 to 2,500 stand", kept >= 2000 && kept <= 2500 && [all.lastObject hasSuffix:@"line 9999"], [NSString stringWithFormat:@"%lu kept", (unsigned long)kept]);
  NSUInteger want = counted(all, @"e");
  BOOL said = [found.stringValue isEqual:MVFormat(@"%@ matches", @[MVCount(want)])] && !found.isHiddenOrHasHiddenAncestor;
  MVCheck(@"logs: a search of one letter in any case counts each time it stands in the lines kept, on the line of state", said && all.count == kept, [NSString stringWithFormat:@"%@ for %lu", found.stringValue, (unsigned long)want]);
  MVJudgeTime(@"speed: a search of one letter over 2,500 lines of a 10,000-line log, and 10,000 lines coming, each holding the main thread within a hitch", took[@"letter"].doubleValue < 100 && took[@"coming"].doubleValue < 100 && !took[@"making"].boolValue, [NSString stringWithFormat:@"the search held it %.1f ms at the most, the slowest read of 2,000 %.1f ms", took[@"letter"].doubleValue, took[@"coming"].doubleValue]);
  MVCheck(@"logs: the count and the marks read alike, the text's size changed since: the last line's letters are marked where the count found them", [text.textStorage attribute:NSBackgroundColorAttributeName atIndex:[text.string rangeOfString:@"e" options:NSBackwardsSearch].location effectiveRange:NULL] != nil, nil);
  CGFloat was = took[@"was"].doubleValue, grown = took[@"grown"].doubleValue, back = took[@"back"].doubleValue;
  MVCheck(@"text size: Large reaches the open log, its lines made again twice as large, and Small takes them back", was == MVLogFontSize && grown == 2 * MVLogFontSize && back == was, [NSString stringWithFormat:@"%.1f, %.1f at Large, %.1f again", was, grown, back]);
  MVJudgeTime(@"speed: the text size changed on a log of 2,500 lines kept of 10,000, and back, each holding the main thread within a hitch", took[@"large"].doubleValue < 100 && took[@"small"].doubleValue < 100, [NSString stringWithFormat:@"Large %.1f ms, Small %.1f ms, each its longest pass", took[@"large"].doubleValue, took[@"small"].doubleValue]);
  checkSizeKept(window, pane);
  // a person scrolled up to read a line: the search narrows the log, and the line, or the first after it that holds what
  // is sought, stands at the top; the search let go, that line stands there still
  MVLogSearch(pane, @"");
  checkUnderWay(pane, kept);
  NSString *first = all.firstObject;
  NSInteger from = [first substringFromIndex:NSMaxRange([first rangeOfString:@"line "])].integerValue, read = from + 700;
  // a person's scroll to it, to the point, as a scroll wheel brings a line to the top
  NSUInteger readAt = [text.string rangeOfString:[NSString stringWithFormat:@"line %ld\n", (long)read]].location;
  MVLogShowAtTop(text, [text.string lineRangeForRange:NSMakeRange(readAt, 0)].location);
  [window.nsWindow displayIfNeeded];
  NSInteger before = lineAtTop(text);
  MVLogSearch(pane, @"line 9");
  [window.nsWindow displayIfNeeded];
  NSInteger narrowed = lineAtTop(text);
  // the first after it whose words hold "line 9", as the test reads them
  NSInteger next = before;
  while (![[NSString stringWithFormat:@"line %ld", (long)next] hasPrefix:@"line 9"]) next++;
  MVLogSearch(pane, @"");
  [window.nsWindow displayIfNeeded];
  NSInteger again = lineAtTop(text);
  MVCheck(@"logs: what a person read stays at the top as the search narrows the log, and as it lets it all show again", before == read && narrowed == next && again == next, [NSString stringWithFormat:@"line %ld read, %ld narrowed (wanted %ld), %ld again", (long)before, (long)narrowed, (long)next, (long)again]);
  // Find, from the menu or its key: the keyboard in the log's search, as a key typed anywhere else is the device's
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Logs shown, ⌘F puts the keyboard in the log's search", field.currentEditor != nil && window.nsWindow.firstResponder == field.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
  [window.nsWindow makeFirstResponder:nil];
  MVLogSearch(pane, @"");
}
