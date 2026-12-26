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
  pane.onSend = send;
}
