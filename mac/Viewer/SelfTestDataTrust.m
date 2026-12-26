// What the Data pane says and writes is what was asked: a value hidden is not written as its dots, none stands once the
// pane hid, an answer that comes late is not another row's, and a question's yes is for what the question named.
#import "DataPane.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// The preferences of one app as the parent tells them: one value whole, one hidden and one cut.
static NSDictionary *prefsOf(NSString *greeting) {
  return @{@"op": @"answer",
           @"name": @"data",
           @"part": @"prefs",
           @"app": @"dev.app",
           @"files": @[@{@"name": @"dev.app",
                         @"prefs": @[@{@"key": @"greeting", @"type": @"string", @"value": greeting},
                                     @{@"key": @"auth_token",
                                       @"type": @"string",
                                       @"value": @"•••",
                                       @"partial": @YES}]}]};
}

static NSDictionary *filesOf(NSString *app, BOOL cut) {
  return @{@"op": @"answer",
           @"name": @"data",
           @"part": @"files",
           @"app": app,
           @"more": cut ? @40 : @0,
           @"entries": @[@{@"path": @"Documents",
                           @"folder": @YES,
                           @"files": @2},
                         @{@"path": @"Documents/a.txt"}, @{@"path": @"Documents/b.txt"}]};
}

/// Set writes what a person sees and typed: never the dots of a value hidden, nor the start of one cut.
static void checkMasked(MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane choosePart:MVDataPrefs];
  [pane show:prefsOf(@"hello")];
  NSTextField *value = [pane valueForKey:@"_value"];
  [pane choose:@"p:dev.app\ngreeting"];
  NSString *whole = [value.stringValue copy];
  [pane choose:@"p:dev.app\nauth_token"];
  NSString *hidden = [value.stringValue copy];
  [sent removeAllObjects];
  [NSApp sendAction:NSSelectorFromString(@"save") to:pane from:nil];
  NSUInteger unasked = sent.count;
  value.stringValue = @"new";
  [NSApp sendAction:NSSelectorFromString(@"save") to:pane from:nil];
  MVCheck(@"data: a value hidden is no value to set: its field starts empty, and Set sends only what is typed in it", [whole isEqual:@"hello"] && !hidden.length && !unasked && [sent.lastObject[@"value"] isEqual:@"new"], [NSString stringWithFormat:@"%@ | %@ | %lu %@", whole, hidden, unasked, sent]);
}

/// The pane hidden with real values shown, and shown again: none of them stands, and the part shown is read again.
static void checkForgets(MVWindow *window, MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane choosePart:MVDataPrefs];
  [pane show:prefsOf(@"fixture-not-a-secret")];
  [pane choose:@"p:dev.app\ngreeting"];
  [window showPane:MVPaneLogs];
  [sent removeAllObjects];
  [window showPane:MVPaneData];
  [pane show:filesOf(@"dev.app", NO)];
  NSString *typed = ((NSTextField *)[pane valueForKey:@"_value"]).stringValue;
  BOOL reads = [[sent valueForKey:@"part"] containsObject:@"prefs"];
  MVCheck(@"data: shown again, no value it showed before stands in its list, its card or its field, and the part shown is read again", !pane.rows.count && ![pane.preview containsString:@"fixture"] && !typed.length && reads, [NSString stringWithFormat:@"%lu rows | %@ | %@ | %@", pane.rows.count, pane.preview, typed, sent]);
}

/// An answer that comes late, once another row was chosen, is not shown as that row's.
static void checkLate(MVDataPane *pane) {
  [pane show:filesOf(@"dev.app", NO)];
  [pane choosePart:MVDataFiles];
  [pane choose:@"f:Documents/a.txt"];
  [pane choose:@"f:Documents/b.txt"];
  [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"Documents/b.txt", @"text": @"second"}];
  [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"Documents/a.txt", @"text": @"first"}];
  NSString *file = [pane.preview copy];
  [pane show:prefsOf(@"hello")];
  [pane choosePart:MVDataPrefs];
  [pane choose:@"p:dev.app\ngreeting"];
  [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"Documents/b.txt", @"text": @"second"}];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"a.db", @"name": @"t"},
               @"columns": @[@"late"],
               @"rows": @[]}];
  MVCheck(@"data: a file or a table that comes once another row is chosen is not shown as that row's", [file containsString:@"second"] && [pane.preview hasSuffix:@"hello"], [NSString stringWithFormat:@"%@ | %@", file, pane.preview]);
}

/// The answer to a question is for what it asked of, though the parts were read again while it stood.
static void checkAsked(MVWindow *window, MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:prefsOf(@"hello")];
  [pane choosePart:MVDataPrefs];
  [pane choose:@"p:dev.app\ngreeting"];
  [sent removeAllObjects];
  [pane remove:pane];
  MVPump(0.2);
  [pane show:prefsOf(@"changed")];
  MVSheetSays(window, NSAlertFirstButtonReturn, nil);
  MVCheck(@"data: Remove removes the key it asked of, the preferences read again meanwhile", [sent.lastObject[@"name"] isEqual:@"dataSet"] && [sent.lastObject[@"key"] isEqual:@"greeting"], sent.description);
  [pane show:filesOf(@"dev.app", NO)];
  [pane choosePart:MVDataFiles];
  [pane choose:@"f:Documents/a.txt"];
  [sent removeAllObjects];
  [pane pushPicked:@"/tmp/appdyno-elsewhere/b.txt"];
  MVPump(0.2);
  [pane show:filesOf(@"dev.other", NO)];
  MVSheetSays(window, NSAlertFirstButtonReturn, nil);
  MVCheck(@"data: Replace puts the file in the folder and the app it asked of, another app's files read meanwhile", [sent.lastObject[@"folder"] isEqual:@"Documents"] && [sent.lastObject[@"app"] isEqual:@"dev.app"], sent.description);
  [pane show:filesOf(@"dev.app", YES)];
  [sent removeAllObjects];
  [pane pushPicked:@"/tmp/appdyno-elsewhere/c.txt"];
  MVPump(0.2);
  NSArray<NSString *> *says = MVSheetSays(window, NSAlertSecondButtonReturn, nil);
  MVCheck(@"data: with files it does not list, one pushed asks before it takes the place of one of its name", [says containsObject:MVFormat(@"Replace %@?", @[@"c.txt"])] && !sent.count, [NSString stringWithFormat:@"%@ | %@", says, sent]);
}

/// The preferences told again as the pane reads them by itself: `prefs` with more after them, or in place of them.
static NSDictionary *prefsAs(NSArray<NSDictionary *> *prefs) {
  NSMutableDictionary *told = [prefsOf(@"") mutableCopy];
  told[@"files"] = @[@{@"name": @"dev.app", @"prefs": prefs}];
  return told;
}

static NSDictionary *pref(NSString *key, NSString *value, BOOL hidden) {
  return hidden ? @{@"key": key,
                    @"type": @"string",
                    @"value": @"•••",
                    @"partial": @YES}
                : @{@"key": key, @"type": @"string", @"value": value};
}

/// Whether a preview shows that at its end, or nothing at all for "".
static BOOL endsIn(NSString *preview, NSString *words) {
  return words.length ? [preview hasSuffix:words] : !preview.length;
}

/// A key chosen and a value being typed, as the screen's change reads the preferences again: what was sought, chosen and
/// typed stands. A field nobody typed in follows the app's value, and a value hidden again leaves nothing of itself.
static void checkKeyKept(MVDataPane *pane) {
  NSTextField *value = [pane valueForKey:@"_value"];
  NSSearchField *search = [pane valueForKey:@"_search"];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^want)(NSString *, NSString *, BOOL, NSString *) = ^(NSString *what, NSString *field, BOOL chosen, NSString *card) {
    BOOL shows = !value.isHiddenOrHasHiddenAncestor;
    if (![value.stringValue isEqual:field] || shows != chosen || (tree.selected != nil) != chosen || !endsIn(pane.preview, card)) [wrong addObject:[NSString stringWithFormat:@"%@: field “%@”, shown %d, chosen %@, card “%@”", what, value.stringValue, shows, tree.selected.key, pane.preview]];
  };
  [pane show:filesOf(@"dev.kept", NO)];
  [pane choosePart:MVDataPrefs];
  NSDictionary *hello = pref(@"greeting", @"hello", NO), *other = pref(@"launches", @"1", NO);
  [pane show:prefsOf(@"hello")];
  search.stringValue = @"greet";
  [NSApp sendAction:search.action to:search.target from:search];
  [pane choose:@"p:dev.app\ngreeting"];
  value.stringValue = @"draft";
  [pane show:prefsAs(@[hello, other])];
  want(@"typed", @"draft", YES, @"hello");
  NSArray *lines = [pane.rows valueForKey:@"key"];
  if (![search.stringValue isEqual:@"greet"] || ![lines isEqual:(@[@"pf:dev.app", @"p:dev.app\ngreeting"])]) [wrong addObject:[NSString stringWithFormat:@"sought “%@”, lists %@", search.stringValue, lines]];
  [pane show:prefsAs(@[pref(@"greeting", @"bonjour", NO), other])];
  want(@"typed, the app's changed", @"draft", YES, @"bonjour");
  value.stringValue = @"bonjour";
  [pane show:prefsAs(@[hello, other])];
  want(@"not typed in", @"hello", YES, @"hello");
  value.stringValue = @"hello, and more";
  [pane show:prefsAs(@[pref(@"greeting", @"", YES), other])];
  want(@"hidden again", @"", YES, @"•••");
  [pane show:prefsAs(@[other])];
  want(@"gone", @"", NO, @"");
  MVCheck(@"data: read again by itself, the pane keeps what a person sought, chose and is typing, and follows the app's own value", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  search.stringValue = @"";
  [NSApp sendAction:search.action to:search.target from:search];
}

/// A file or a query's rows shown, as their part is read again: they stand, asked for again only where the file's line
/// says something new, and go with the file, or at once as real values are turned off.
static void checkShownKept(MVDataPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^want)(NSString *, NSString *, NSArray *) = ^(NSString *what, NSString *shows, NSArray *asks) {
    NSArray *asked = [sent valueForKey:@"name"];
    if (!endsIn(pane.preview, shows) || ![asked isEqual:asks]) [wrong addObject:[NSString stringWithFormat:@"%@: shows “%@”, asked %@", what, pane.preview, asked]];
    [sent removeAllObjects];
  };
  NSDictionary * (^files)(NSArray *) = ^(NSArray *entries) {
    NSMutableDictionary *told = [filesOf(@"dev.kept", NO) mutableCopy];
    told[@"entries"] = entries;
    return told;
  };
  NSDictionary *a = @{@"path": @"a.txt", @"size": @"5 B"}, *b = @{@"path": @"b.txt", @"size": @"1 B"};
  [pane choosePart:MVDataFiles];
  [pane show:files(@[a])];
  [pane choose:@"f:a.txt"];
  [pane show:@{@"op": @"answer", @"name": @"data", @"opened": @"a.txt", @"text": @"first"}];
  [sent removeAllObjects];
  [pane show:files(@[a, b])];
  want(@"another file written", @"first", @[]);
  [pane show:files(@[@{@"path": @"a.txt", @"size": @"9 B"}, b])];
  want(@"the file written", @"first", @[@"dataOpen"]);
  [pane show:files(@[b])];
  want(@"the file gone", @"", @[]);
  NSDictionary * (^tables)(NSNumber *) = ^(NSNumber *rows) {
    return @{@"op": @"answer",
             @"name": @"data",
             @"part": @"sql",
             @"app": @"dev.kept",
             @"databases": @[@{@"path": @"a.db",
                               @"tables": @[@{@"name": @"t", @"rows": rows}]}]};
  };
  [pane choosePart:MVDataSql];
  [pane show:tables(@1)];
  [pane choose:@"t:a.db\nt"];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"a.db"},
               @"columns": @[@"n"],
               @"rows": @[@[@"asked"]]}];
  [sent removeAllObjects];
  [pane show:tables(@2)];
  want(@"a row written, a query's rows shown", @"asked", @[]);
  [pane showReal:YES];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"a.db"},
               @"columns": @[@"n"],
               @"rows": @[@[@"fixture-real"]]}];
  [sent removeAllObjects];
  [pane showReal:NO];
  want(@"real values off", @"", @[@"dataReal", @"dataRead", @"dataTable"]);
  MVCheck(@"data: a file or a query's rows shown stand as their part is read again, and go with the file, or as real values go", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// Real values turned off, and the read that would hide them refused, as with the phone unplugged: none is left standing
/// in the list, the card or the field, and why nothing was read stands in their place.
static void checkOffRefused(MVDataPane *pane) {
  NSTextField *value = [pane valueForKey:@"_value"];
  [pane choosePart:MVDataPrefs];
  [pane showReal:YES];
  [pane show:prefsOf(@"fixture-real")];
  [pane choose:@"p:dev.app\ngreeting"];
  NSString * (^all)(void) = ^{
    return [NSString stringWithFormat:@"list %@, card “%@”, field “%@”", [[pane.rows valueForKey:@"detail"] componentsJoinedByString:@" "], pane.preview, value.stringValue];
  };
  NSString *on = all();
  [pane showReal:NO];
  // the file chosen would not open: no word on the read under way
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"ok": @NO,
               @"text": @"the file is gone"}];
  NSUInteger still = pane.rows.count;
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"ok": @NO,
               @"unread": @YES,
               @"text": @"the device is gone"}];
  NSString *off = all();
  MVCheck(@"data: a file refused as real values go off is not taken for the part's own read", still > 0 && !pane.rows.count, [NSString stringWithFormat:@"%lu rows, then %lu", still, pane.rows.count]);
  MVCheck(@"data: real values turned off go though the read that hides them is refused", [on componentsSeparatedByString:@"fixture-real"].count == 4 && ![off containsString:@"fixture-real"], [NSString stringWithFormat:@"on: %@; off: %@", on, off]);
}

void MVCheckDataTrust(MVWindow *window, MVDataPane *pane) {
  void (^send)(NSDictionary *) = pane.onSend;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  checkMasked(pane, sent);
  checkForgets(window, pane, sent);
  checkLate(pane);
  checkAsked(window, pane, sent);
  checkKeyKept(pane);
  checkShownKept(pane, sent);
  checkOffRefused(pane);
  pane.onSend = send;
}
