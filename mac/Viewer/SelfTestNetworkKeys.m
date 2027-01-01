// The Network window by the keyboard and by a right click: each key pressed as the app takes it, the window's views
// first and then the menu bar, and what it sent; ⌘C where the list and where a body's text has the keyboard; a draft's
// own ⌘Return; the find in a body; and a row's menu in groups, with a symbol at the head of each.
#import "NetworkCard.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "Window.h"
#import "Words.h"

enum { kCmd = NSEventModifierFlagCommand,
       kShift = NSEventModifierFlagShift,
       kOpt = NSEventModifierFlagOption,
       kCtl = NSEventModifierFlagControl };

static NSDictionary *request(NSInteger number, NSString *method, NSString *url, NSInteger status) {
  return @{@"id": @(number),
           @"method": method,
           @"url": url,
           @"status": @(status),
           @"ms": @(number)};
}

/// A key pressed with others held, as the keyboard makes it and wherever this Mac's layout has it: one made of its
/// letter alone is matched by a menu more loosely, ⌘K by the item of ⇧⌘K before it. It is made, and posted nowhere.
static NSEvent *_Nullable keyDown(unichar character, NSEventModifierFlags held) {
  NSString *letter = [NSString stringWithCharacters:&character length:1];
  for (CGKeyCode place = 0; place < 64; place++) {
    CGEventRef made = CGEventCreateKeyboardEvent(NULL, place, true);
    CGEventSetFlags(made, 0);
    BOOL found = [[NSEvent eventWithCGEvent:made].characters isEqual:letter];
    CGEventSetFlags(made, (CGEventFlags)held);
    NSEvent *event = found ? [NSEvent eventWithCGEvent:made] : nil;
    CFRelease(made);
    if (event) return event;
  }
  return nil;
}

/// A key with Command, as the app takes one: by the window's own views, then by the menu bar. NO where neither has it.
static BOOL press(NSWindow *window, NSMenu *bar, unichar character, NSEventModifierFlags held) {
  NSEvent *event = keyDown(character, held);
  return event && ([window performKeyEquivalent:event] || [bar performKeyEquivalent:event]);
}

/// The names of what was sent, with the request each is of.
static NSString *namesOf(NSArray<NSDictionary *> *sent) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSDictionary *m in sent) [names addObject:m[@"id"] ? [NSString stringWithFormat:@"%@ %@", m[@"name"], m[@"id"]] : [m[@"name"] description]];
  return [names componentsJoinedByString:@", "];
}

static void choose(MVNetworkPane *pane, NSArray<NSString *> *keys) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKeys:keys];
  list.onSelect(list.selected);
}

/// The keys of what is done to the request chosen, and to the capture; ⌃⌘R, Repeat's before 1.6.2, still taken.
static void checkDeeds(MVNetworkPane *pane, NSMenu *bar, NSMutableArray<NSDictionary *> *sent) {
  NSArray *presses = @[@[@'\r', @(kCmd), @"networkRepeat 7"], @[@'r', @(kCmd | kCtl), @"networkRepeat 7"], @[@'\r', @(kCmd | kOpt), @"networkRepeatForm 7"], @[@'m', @(kCmd | kShift), @"networkMockFrom 7"], @[@'c', @(kCmd | kOpt | kShift), @"networkCurl 7"], @[@'k', @(kCmd), @"networkClear"]];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in presses) {
    [sent removeAllObjects];
    BOOL taken = press(pane.home, bar, [one[0] unsignedShortValue], [one[1] unsignedIntegerValue]);
    if (!taken || ![namesOf(sent) isEqual:one[2]]) [wrong addObject:[NSString stringWithFormat:@"%@: %@", one[2], taken ? namesOf(sent) : @"not taken"]];
  }
  MVCheck(@"keys: ⌘Return repeats, ⌥⌘Return edits first, ⇧⌘M mocks, ⌥⇧⌘C copies as cURL and ⌘K clears the list, and ⌃⌘R still repeats", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  NSMenuItem *old = nil;
  for (NSMenuItem *item in [bar itemWithTitle:MVWord(@"Network")].submenu.itemArray)
    if ([item.keyEquivalent isEqual:@"r"]) old = item;
  MVCheck(@"keys: the key Repeat had before is in no person's sight", old.hidden, nil);
}

/// ⌥⌘L between the requests and the rules, by an item that says which it goes to.
static void checkRules(MVNetworkPane *pane, NSMenu *bar) {
  NSButton *ruled = [pane valueForKey:@"_ruled"];
  NSMenu *network = [bar itemWithTitle:MVWord(@"Network")].submenu;
  NSMenuItem *item = nil;
  for (NSMenuItem *one in network.itemArray)
    if ([one.identifier isEqual:@"networkRules"]) item = one;
  [network update];
  NSString *before = item.title;
  press(pane.home, bar, 'l', kCmd | kOpt);
  NSInteger there = ruled.state;
  BOOL beside = MVStands(pane.rules, pane) && MVStands([pane valueForKey:@"_list"], pane);
  [network update];
  NSString *after = item.title;
  press(pane.home, bar, 'l', kCmd | kOpt);
  MVCheck(@"keys: ⌥⌘L shows the rules beside the requests and hides them again, and its item says which is next", there == NSControlStateValueOn && beside && ruled.state == NSControlStateValueOff && [before isEqual:MVWord(@"Show Rules")] && [after isEqual:MVWord(@"Hide Rules")], [NSString stringWithFormat:@"%ld %ld %@ %@", (long)there, (long)ruled.state, before, after]);
}

/// ⌘C is Edit › Copy, for what has the keyboard: a list's requests by their addresses, a body's text by what is
/// selected in it, which nothing over it takes the key from.
static void checkCopy(MVNetworkPane *pane, NSMenu *bar) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSWindow *home = pane.home;
  NSMenuItem *copy = nil;
  for (NSMenuItem *item in [bar itemWithTitle:MVWord(@"Edit")].submenu.itemArray)
    if (item.action == @selector(copy:)) copy = item;
  if (!copy) return MVCheck(@"keys: the Edit menu has a Copy", NO, nil);
  NSPasteboard *board = MVPlaceBoard();
  [board clearContents];
  choose(pane, @[@"7", @"8"]);
  [home makeFirstResponder:list.tableView];
  [home.firstResponder tryToPerform:copy.action with:copy];
  NSString *rows = [board stringForType:NSPasteboardTypeString];
  BOOL offered = [list.tableView validateUserInterfaceItem:copy];
  choose(pane, @[]);
  BOOL none = ![list.tableView validateUserInterfaceItem:copy];
  MVCheck(@"keys: ⌘C in the list copies the address of each request chosen, a line each, and is dim where none is", [rows isEqual:@"https://a.test/x\nhttps://b.test/pay"] && offered && none, rows);
  choose(pane, @[@"7"]);
  [board clearContents];
  // the window's views are asked for a key before the menu bar is, the card's Actions among them
  BOOL taken = [home.contentView performKeyEquivalent:keyDown('c', kCmd)];
  MVCheck(@"keys: and nothing in the window takes ⌘C from the text that has the keyboard", !taken && ![board stringForType:NSPasteboardTypeString].length, [board stringForType:NSPasteboardTypeString]);
}

/// In a draft, or a request a rule holds, ⌘Return sends what a person wrote; the request in the list is not sent as it
/// was, not even while the draft cannot go.
static void checkDraft(MVNetworkPane *pane, NSMenu *bar, NSMutableArray<NSDictionary *> *sent) {
  choose(pane, @[@"7"]);
  [pane show:@{@"op": @"network",
               @"repeat": @{@"id": @7,
                            @"at": @"request",
                            @"method": @"GET",
                            @"url": @"https://a.test/x",
                            @"headers": @[],
                            @"body": @"",
                            @"size": @0,
                            @"until": @0}}];
  NSTextField *url = (NSTextField *)MVFindNamed([[pane valueForKey:@"_detailView"] valueForKey:@"_held"], @"networkHeldUrl");
  url.stringValue = @"https://a.test/other";
  [sent removeAllObjects];
  press(pane.home, bar, '\r', kCmd);
  NSString *drafted = [sent.firstObject[@"url"] description];
  NSUInteger once = sent.count;
  // it waits for its answer: the key sends nothing more, neither the draft again nor the request as it was
  press(pane.home, bar, '\r', kCmd);
  MVCheck(@"keys: in a draft ⌘Return sends the draft, once, and never the request as it was", once == 1 && sent.count == 1 && [drafted isEqual:@"https://a.test/other"], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Sent again from this Mac",
               @"id": @7}];
}

/// The find in the body shown, a text's as a JSON tree's, reached by the keys a Mac has for it.
static void checkFind(MVNetworkPane *pane, NSMenu *bar) {
  choose(pane, @[@"7"]);
  NSDictionary *parts = @{@"id": @7,
                          @"lines": @[],
                          @"request": request(7, @"GET", @"https://a.test/x", 200),
                          @"kept": @YES,
                          @"requestHeaders": @[],
                          @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"text/plain"}],
                          @"responseBody": @"one two one",
                          @"responseBodySize": @11};
  [pane show:@{@"op": @"network", @"detail": parts}];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkChooseTab(card, @"networkResponse");
  MVBodyView *body = (MVBodyView *)MVNetworkPageOf(card, @"networkResponse");
  NSSearchField *field = (NSSearchField *)MVViewNamed(body, @"networkBodyFind");
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  // a text, then a JSON body's tree: the same keys do the same in both
  for (NSString *text in @[@"one two one", @"{\"one\":1,\"two\":\"one\"}"]) {
    NSMutableDictionary *told = [parts mutableCopy];
    told[@"responseBody"] = text;
    [pane show:@{@"op": @"network", @"detail": told}];
    BOOL none = !press(pane.home, bar, 'g', kCmd);
    BOOL taken = press(pane.home, bar, 'f', kCmd | kShift);
    NSResponder *has = pane.home.firstResponder;
    BOOL typing = [has isKindOfClass:NSView.class] && [(NSView *)has isDescendantOf:field];
    body.words = @"one";
    NSString *first = body.count;
    BOOL next = press(pane.home, bar, 'g', kCmd);
    NSString *second = body.count;
    BOOL back = press(pane.home, bar, 'g', kCmd | kShift);
    NSArray *want = @[MVFormat(@"%@ of %@", @[@"1", @"2"]), MVFormat(@"%@ of %@", @[@"2", @"2"])];
    if (!none || !taken || !typing || !next || !back || ![@[first, second] isEqual:want] || ![body.count isEqual:first]) [wrong addObject:[NSString stringWithFormat:@"%@: none %d, field %d %d, %@ %d, %@ %d, %@", text, none, taken, typing, first, next, second, back, body.count]];
    body.words = @"";
    [pane.home makeFirstResponder:nil];
  }
  MVCheck(@"keys: ⇧⌘F puts the keyboard in the find of the body shown, a text's as a tree's, and ⌘G and ⇧⌘G go to the next and the one before, where there is one", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  // the list is told again about once a second while requests come
  body.listWords = @"one";
  [body showParts:parts of:parts[@"request"]];
  NSString *begun = body.words;
  field.stringValue = @"";
  [(id<NSControlTextEditingDelegate>)field.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:field]];
  [body showParts:parts of:parts[@"request"]];
  NSString *cleared = body.words;
  body.listWords = @"two";
  [body showParts:parts of:parts[@"request"]];
  MVCheck(@"keys: a body's find begins with the list's words, stays empty once a person cleared it, and takes the list's next ones", [begun isEqual:@"one"] && !cleared.length && [body.words isEqual:@"two"], [@[begun, cleared, body.words] componentsJoinedByString:@" | "]);
  body.listWords = @"";
  [body showParts:parts of:parts[@"request"]];
}

/// The tabs of the card by the menu bar, under the keys a Mac has for them, and only where a card shows some.
static void checkTabs(MVNetworkPane *pane, NSMenu *bar) {
  NSMutableArray<NSMenuItem *> *steps = [NSMutableArray array];
  for (NSMenu *menu in [bar.itemArray valueForKey:@"submenu"])
    if ([menu isKindOfClass:NSMenu.class])
      for (NSMenuItem *item in menu.itemArray)
        if ([item.identifier isEqual:@"networkTab"]) [steps addObject:item];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  choose(pane, @[]);
  BOOL none = steps.count == 2 && ![pane validateMenuItem:steps[0]];
  choose(pane, @[@"7"]);
  MVNetworkChooseTab(card, @"networkResponse");
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  for (NSMenuItem *item in steps) {
    [NSApp sendAction:item.action to:item.target from:item];
    [went addObject:[NSString stringWithFormat:@"%@%lu %@ %d", item.keyEquivalent, item.keyEquivalentModifierMask >> 17, card.tab, [pane validateMenuItem:item]]];
  }
  MVCheck(@"keys: ⇧⌘] and ⇧⌘[ show the card's next tab and the one before, and are grey with no request chosen", none && [went isEqual:@[@"]9 networkHeaders 1", @"[9 networkResponse 1"]], [went componentsJoinedByString:@" | "]);
}

/// A row's menu: what a person does most first, in groups, a symbol at the head of each and at no other.
static void checkMenu(MVNetworkPane *pane) {
  NSMutableArray<NSString *> *groups = [NSMutableArray arrayWithObject:@""], *odd = [NSMutableArray array];
  NSMenu *menu = MVNetworkDeedsMenu(@"", pane, @selector(deedChosen:));
  BOOL heads = YES;
  for (NSMenuItem *item in menu.itemArray) {
    if (item.isSeparatorItem) {
      [groups addObject:@""];
      heads = YES;
      continue;
    }
    NSString *so = groups.lastObject;
    groups[groups.count - 1] = so.length ? [NSString stringWithFormat:@"%@ %@", so, item.identifier] : item.identifier;
    if (heads != (item.image != nil)) [odd addObject:item.identifier];
    heads = NO;
  }
  NSArray *stands = @[@"networkCopyUrl networkCurl networkFetch networkUrlSession networkKotlin networkPython", @"networkOnlyHost networkHideHost", @"networkRepeat networkEditRepeat networkRepeatSome", @"networkMockFrom networkHoldFrom networkHoldAnswers", @"networkCompare", @"networkPin networkColor networkNote networkSaveSome networkApi", @"networkRequestWindow"];
  MVCheck(@"menu: a request's deeds stand in groups, its copies first, each group headed by a symbol", [groups isEqual:stands] && !odd.count, [NSString stringWithFormat:@"%@; symbols off: %@", [groups componentsJoinedByString:@" | "], [odd componentsJoinedByString:@" "]]);
}

void MVCheckNetworkKeys(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:MVNetworkProbing(@[request(7, @"GET", @"https://a.test/x", 200), request(8, @"POST", @"https://b.test/pay", 500)])];
  choose(pane, @[@"7"]);
  MVPump(0.05);
  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, pane);
  checkMenu(pane);
  checkDeeds(pane, bar, sent);
  checkRules(pane, bar);
  checkCopy(pane, bar);
  checkDraft(pane, bar, sent);
  checkFind(pane, bar);
  checkTabs(pane, bar);
  MVNetworkMenuLeave(bar);
  choose(pane, @[]);
}
