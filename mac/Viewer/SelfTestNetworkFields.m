// The checks of names and what each holds on a request's card: its headers, its cookies and what its token says.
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

/// The cookies of a request by their names, a hidden value by its word and what its server said of it in sight; and the
/// parts of a token where its value shows, each time in words.
static void checkCookies(MVNetworkPane *pane, MVNetworkDetailView *card, NSDictionary *parts) {
  NSMutableDictionary *told = [parts mutableCopy];
  told[@"requestHeaders"] = @[header(@"Authorization", @"•••"), header(@"Cookie", @"•••")];
  told[@"responseHeaders"] = @[header(@"Set-Cookie", @"•••")];
  told[@"requestCookies"] = @[header(@"sid", @"•••"), header(@"", @"•••")];
  told[@"responseCookies"] = @[@{@"name": @"sid",
                                 @"value": @"•••",
                                 @"about": @"Path=/; HttpOnly"}];
  [pane show:@{@"op": @"network", @"detail": told}];
  [pane.home layoutIfNeeded];
  NSString *hidden = MVWord(@"Hidden");
  NSString *want = [@[[MVWord(@"Cookies Set") stringByAppendingString:@" 1"], [NSString stringWithFormat:@"sid: %@ · Path=/; HttpOnly", hidden], [MVWord(@"Cookies Sent") stringByAppendingString:@" 2"], [@"sid: " stringByAppendingString:hidden], [@"—: " stringByAppendingString:hidden]] componentsJoinedByString:@"\n"];
  MVCheck(@"cookies: each by its name, a hidden value by its word with what was said of the cookie, and no token's part", [card.shown hasSuffix:want], card.shown);
  NSTableView *table = (NSTableView *)MVViewNamed(card, @"networkHeaderRows");
  MVCheck(@"cookies: what was said of one stands in a line under its value", NSHeight([table rectOfRow:6]) > NSHeight([table rectOfRow:8]) + 10, NSStringFromRect([table rectOfRow:6]));
  // {"alg":"HS256"} . {"sub":"grace","exp":1000000000,"roles":["a"]}
  NSString *token = @"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJncmFjZSIsImV4cCI6MTAwMDAwMDAwMCwicm9sZXMiOlsiYSJdfQ.c2ln";
  told[@"requestHeaders"] = @[header(@"Authorization", [@"Bearer " stringByAppendingString:token])];
  told[@"requestCookies"] = @[header(@"jwt", token)];
  [pane show:@{@"op": @"network", @"detail": told}];
  NSArray<NSString *> *lines = [card.shown componentsSeparatedByString:@"\n"];
  NSUInteger at = [lines indexOfObject:MVFormat(@"Token in %@", @[@"Authorization"])];
  NSArray<NSString *> *said = at == NSNotFound ? @[] : [lines subarrayWithRange:NSMakeRange(at + 1, lines.count - at - 1)];
  MVCheck(@"token: where its value shows each of its parts is read, one time, and that it has expired is said", said.count == 4 && [said[0] isEqual:@"alg: HS256"] && [said[1] isEqual:@"sub: grace"] && [said[2] hasPrefix:@"exp: 1000000000 · "] && [said[2] containsString:@"2001"] && [said[2] hasSuffix:[MVFormat(@"%@, expired", @[@""]) substringFromIndex:2]] && [said[3] isEqual:@"roles: [\"a\"]"], [said componentsJoinedByString:@" | "]);
  [pane show:@{@"op": @"network", @"detail": parts}];
}

/// The find over them: a place in a long value closed opens it.
static void checkHeadersFind(MVNetworkPane *pane, MVNetworkDetailView *card) {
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
  checkHeadersFind(pane, card);
  checkCookies(pane, card, parts);
  [pane show:@{@"op": @"network", @"detail": parts}];
}
