// The checks of names and what each holds on a request's card: its headers.
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Words.h"

static NSDictionary *header(NSString *name, NSString *value) {
  return @{@"name": name, @"value": value};
}

/// A key pressed on what has the keyboard, straight to it: the window is a person's no more than a test's.
static void press(NSView *view, unichar key) {
  NSString *letters = [NSString stringWithCharacters:&key length:1];
  [view keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagFunction timestamp:0 windowNumber:view.window.windowNumber context:nil characters:letters charactersIgnoringModifiers:letters isARepeat:NO keyCode:0]];
}

/// The two groups, a value that was hidden, a long one closed and opened, what is copied, and what stays as it is told
/// again.
static void checkHeaders(MVWindow *window, MVNetworkPane *pane, MVNetworkDetailView *card, NSDictionary *parts) {
  NSString *policy = @"default-src 'none'; img-src https://cdn.example.test data:; script-src 'self' https://js.example.test; connect-src https://api.example.test https://events.example.test; frame-ancestors 'none'; report-uri https://csp.example.test/report; upgrade-insecure-requests; base-uri 'none'";
  NSMutableDictionary *told = [parts mutableCopy];
  told[@"requestHeaders"] = @[header(@"Authorization", @"•••"), header(@"Accept", @"application/json")];
  told[@"responseHeaders"] = @[header(@"Content-Type", @"application/json"), header(@"Content-Security-Policy", policy), header(@"Set-Cookie", @"a=1"), header(@"Set-Cookie", @"b=•••; Path=/")];
  [pane show:@{@"op": @"network", @"detail": told}];
  [window pokeClick:@"networkHeaders"];
  [pane.home layoutIfNeeded];
  NSTableView *table = (NSTableView *)MVViewNamed(card, @"networkHeaderRows");
  NSArray<NSString *> *want = @[[MVWord(@"Response") stringByAppendingString:@" 4"], @"Content-Type: application/json", [@"Content-Security-Policy: " stringByAppendingString:policy], @"Set-Cookie: a=1", @"Set-Cookie: b=•••; Path=/", [MVWord(@"Request") stringByAppendingString:@" 2"], [@"Authorization: " stringByAppendingString:MVWord(@"Hidden")], @"Accept: application/json"];
  MVCheck(@"headers: what came back and then what was sent, each a name and its value, and a hidden one says so in words", [card.shown isEqual:[want componentsJoinedByString:@"\n"]], card.shown);
  NSScrollView *page = table.enclosingScrollView;
  CGFloat line = 16 * MVPaneTextScale(), one = NSHeight([table rectOfRow:1]), closed = NSHeight([table rectOfRow:2]);
  BOOL first = one >= 22 && NSWidth(table.frame) == NSWidth(page.contentView.bounds);
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:2] byExtendingSelection:NO];
  press(table, NSRightArrowFunctionKey);
  [pane.home layoutIfNeeded];
  CGFloat open = NSHeight([table rectOfRow:2]);
  MVCheck(@"headers: a row stands from 22 points, a long value in three lines, and whole as it is opened", first && fabs(closed - 3 * line - 6 * MVPaneTextScale()) < 1 && open >= closed + line, [NSString stringWithFormat:@"%.0f, %.0f, %.0f in %@", one, closed, open, NSStringFromRect(table.frame)]);
  // told again with one more, as a request read again every few seconds is
  [page.contentView scrollToPoint:NSMakePoint(0, 20)];
  NSMutableDictionary *more = [told mutableCopy];
  more[@"responseHeaders"] = [@[header(@"Date", @"Thu, 24 Dec 2026 09:41:03 GMT")] arrayByAddingObjectsFromArray:told[@"responseHeaders"]];
  [pane show:@{@"op": @"network", @"detail": more}];
  [pane.home layoutIfNeeded];
  BOOL stays = table.selectedRow == 3 && fabs(NSHeight([table rectOfRow:3]) - open) < 1 && NSMinY(page.contentView.bounds) == 20;
  MVCheck(@"headers: told again, the one opened and chosen stays so, where it stood in sight", stays, [NSString stringWithFormat:@"row %ld, %.0f high, at %.0f", (long)table.selectedRow, NSHeight([table rectOfRow:3]), NSMinY(page.contentView.bounds)]);
  press(table, NSLeftArrowFunctionKey);
  NSPasteboard *board = MVPlaceBoard();
  [table selectRowIndexes:[NSIndexSet indexSetWithIndexesInRange:NSMakeRange(4, 2)] byExtendingSelection:NO];
  [NSApp sendAction:@selector(copy:) to:table from:nil];
  MVCheck(@"headers: ⌘C copies those chosen as a request writes them, and a long one closes again", [[board stringForType:NSPasteboardTypeString] isEqual:@"Set-Cookie: a=1\nSet-Cookie: b=•••; Path=/"] && fabs(NSHeight([table rectOfRow:3]) - closed) < 1, [board stringForType:NSPasteboardTypeString]);
  MVLook(window, @"request-headers");
}

/// The find over them: a place in a long value closed opens it.
static void checkHeadersFind(MVWindow *window, MVNetworkPane *pane, MVNetworkDetailView *card) {
  NSTableView *table = (NSTableView *)MVViewNamed(card, @"networkHeaderRows");
  MVHeadersPage *page = (MVHeadersPage *)table.enclosingScrollView.superview;
  BOOL offered = [card finds:NSTextFinderActionShowFindInterface] && ![card finds:NSTextFinderActionNextMatch];
  [card find:NSTextFinderActionShowFindInterface];
  NSSearchField *field = (NSSearchField *)MVViewNamed(page, @"networkHeadersFind");
  id editor = pane.home.firstResponder;
  BOOL typing = [editor isKindOfClass:NSTextView.class] && [editor isDescendantOf:field];
  field.stringValue = @"base-uri";
  [(id<NSControlTextEditingDelegate>)field.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:field]];
  [pane.home layoutIfNeeded];
  BOOL opened = table.selectedRow == 3 && NSHeight([table rectOfRow:3]) > 4 * 16 * MVPaneTextScale() && [page.count isEqual:MVFormat(@"%@ of %@", @[@"1", @"1"])];
  field.stringValue = @"json";
  [(id<NSControlTextEditingDelegate>)field.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:field]];
  NSString *first = page.count;
  [card find:NSTextFinderActionNextMatch];
  MVCheck(@"headers: ⇧⌘F looks in them, a place in what a long value does not show opens it, and ⌘G goes to the next", offered && typing && opened && [first isEqual:MVFormat(@"%@ of %@", @[@"1", @"2"])] && [page.count isEqual:MVFormat(@"%@ of %@", @[@"2", @"2"])] && table.selectedRow == 8, [NSString stringWithFormat:@"%d %d %d %@ %@ row %ld", offered, typing, opened, first, page.count, (long)table.selectedRow]);
  field.stringValue = @"";
  [(id<NSControlTextEditingDelegate>)field.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:field]];
  [pane.home makeFirstResponder:nil];
}

void MVCheckNetworkFields(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  checkHeaders(window, pane, card, parts);
  checkHeadersFind(window, pane, card);
  [pane show:@{@"op": @"network", @"detail": parts}];
}
