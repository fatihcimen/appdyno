// The Logs pane's search on a big log: 10,000 lines come, the most it keeps stand, a search of one letter counts and
// marks what it finds in a pass, what a person read stays at the top as the search narrows the log and lets it go, and
// Find puts the keyboard in the search.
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

static double timedMs(NSWindow *window, void (^step)(void)) {
  return MVShownMs(window, step);
}

static void search(NSSearchField *field, NSString *words) {
  field.stringValue = words;
  [NSApp sendAction:field.action to:field.target from:field];
}

void MVCheckLogFind(MVWindow *window) {
  MVLogPane *pane = window.inspector.logs;
  [window showPane:MVPaneLogs];
  [window pokeClick:@"logShowLog"];
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App",
               @"note": @""}];
  NSTextView *text = [pane valueForKey:@"_text"];
  NSSearchField *field = [pane valueForKey:@"_search"];
  NSTextField *found = [pane valueForKey:@"_found"];
  // 10,000 lines in five reads, as a very busy app's ten seconds: the pane keeps its newest 2,000 to 2,500
  double slowest = 0, at = 1795000000000;
  for (int read = 0, n = 0; read < 5; read++) {
    NSMutableArray *lines = [NSMutableArray array];
    for (int i = 0; i < 2000; i++, n++, at += 3)
      [lines addObject:@{@"text": [NSString stringWithFormat:@"Feed: request %d done, the cell reused, line %d", n % 97, n],
                         @"level": @"info",
                         @"at": @(at)}];
    slowest = MAX(slowest, timedMs(window.nsWindow, ^{
                    [pane show:@{@"op": @"logs", @"lines": lines}];
                  }));
  }
  NSUInteger kept = pane.shownLines.count;
  MVCheck(@"logs: of 10,000 lines that come, the newest 2,000 to 2,500 stand", kept >= 2000 && kept <= 2500 && [pane.shownLines.lastObject hasSuffix:@"line 9999"], [NSString stringWithFormat:@"%lu kept", (unsigned long)kept]);
  NSArray<NSString *> *all = pane.shownLines;
  double letter = timedMs(window.nsWindow, ^{
    search(field, @"E");
  });
  NSUInteger want = counted(all, @"e");
  BOOL said = [found.stringValue isEqual:MVFormat(@"%@ matches", @[MVCount(want)])] && !found.isHiddenOrHasHiddenAncestor;
  MVCheck(@"logs: a search of one letter in any case counts each time it stands in the lines kept, beside the search", said && pane.shownLines.count == kept, [NSString stringWithFormat:@"%@ for %lu", found.stringValue, (unsigned long)want]);
  MVJudgeTime(@"speed: a search of one letter over 2,500 lines of a 10,000-line log, and 10,000 lines coming, each within a hitch", letter < 100 && slowest < 100, [NSString stringWithFormat:@"the search %.1f ms, the slowest read of 2,000 %.1f ms", letter, slowest]);
  MVCheck(@"logs: the count and the marks read alike: the last line's letters are marked where the count found them", [text.textStorage attribute:NSBackgroundColorAttributeName atIndex:[text.string rangeOfString:@"e" options:NSBackwardsSearch].location effectiveRange:NULL] != nil, nil);
  // a person scrolled up to read a line: the search narrows the log, and the line, or the first after it that holds what
  // is sought, stands at the top; the search let go, that line stands there still
  search(field, @"");
  NSString *first = all.firstObject;
  NSInteger from = [first substringFromIndex:NSMaxRange([first rangeOfString:@"line "])].integerValue, read = from + 700;
  [text scrollToEndOfDocument:nil];
  [text scrollRangeToVisible:NSMakeRange([text.string rangeOfString:[NSString stringWithFormat:@"line %ld\n", (long)read]].location, 0)];
  [window.nsWindow displayIfNeeded];
  NSInteger before = lineAtTop(text);
  search(field, @"line 9");
  [window.nsWindow displayIfNeeded];
  NSInteger narrowed = lineAtTop(text);
  // the first after it whose words hold "line 9", as the test reads them
  NSInteger next = before;
  while (![[NSString stringWithFormat:@"line %ld", (long)next] hasPrefix:@"line 9"]) next++;
  search(field, @"");
  [window.nsWindow displayIfNeeded];
  NSInteger again = lineAtTop(text);
  MVCheck(@"logs: what a person read stays at the top as the search narrows the log, and as it lets it all show again", before == read && narrowed == next && again == next, [NSString stringWithFormat:@"line %ld read, %ld narrowed (wanted %ld), %ld again", (long)before, (long)narrowed, (long)next, (long)again]);
  // Find, from the menu or its key: the keyboard in the log's search, as a key typed anywhere else is the device's
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Logs shown, ⌘F puts the keyboard in the log's search", field.currentEditor != nil && window.nsWindow.firstResponder == field.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
  [window.nsWindow makeFirstResponder:nil];
  search(field, @"");
}
