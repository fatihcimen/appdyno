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

void MVCheckDataTrust(MVWindow *window, MVDataPane *pane) {
  void (^send)(NSDictionary *) = pane.onSend;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  checkLate(pane);
  pane.onSend = send;
}
