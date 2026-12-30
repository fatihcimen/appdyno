// The Network window at the least size it takes, in both of the window's languages: no word of the window's own is cut,
// in its toolbar or under it, and nothing stands past its edge. What an app or a server sent, such as a path, is theirs
// and may be cut.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkRules.h"
#import "WindowParts.h"
#import "Words.h"

/// Whether a part of the pane shows, whole, inside it.
BOOL MVStands(NSView *part, NSView *pane) {
  [pane.window layoutIfNeeded];
  NSRect at = [part convertRect:part.bounds toView:pane];
  return !part.isHiddenOrHasHiddenAncestor && at.size.width > 0 && NSContainsRect(NSInsetRect(pane.bounds, -0.5, -0.5), at);
}

/// The whole of the pane's window, its toolbar with it: where the capture's row, the sections and the filter stand.
NSView *MVNetworkTop(MVNetworkPane *pane) {
  return pane.home.contentView.superview;
}

/// Every label, button and view that draws its own words under a view, that shows and has not the room for its words,
/// as `words (has of needs)`.
static void cut(NSView *view, NSView *pane, NSMutableArray<NSString *> *found) {
  if (view.isHiddenOrHasHiddenAncestor || [view isKindOfClass:NSTextView.class]) return;
  // where it stands by its own measure: a label's frame reaches a little past its words on each side
  NSRect at = view.superview ? [view.superview convertRect:[view alignmentRectForFrame:view.frame] toView:pane] : view.bounds;
  NSString *words = nil;
  CGFloat needs = 0;
  if ([view conformsToProtocol:@protocol(MVFitsWords)]) {
    // words a view draws itself, which says whether they fit as a field's cell does
    id<MVFitsWords> drawn = (id<MVFitsWords>)view;
    words = drawn.cut ? drawn.shownWords : nil;
    needs = drawn.cut ? MAX(drawn.needs, NSWidth(view.frame) + 2) : 0;
  } else if ([view isKindOfClass:NSButton.class]) {
    words = ((NSButton *)view).title;
    needs = words.length ? view.intrinsicContentSize.width : 0;
  } else if ([view isKindOfClass:NSTextField.class] && !((NSTextField *)view).editable) {
    NSTextField *field = (NSTextField *)view;
    // words of the window's own: a row's words, an address and a figure are what was sent, and are marked as that
    BOOL own = ![field respondsToSelector:NSSelectorFromString(@"content")] || ![[field valueForKey:@"content"] boolValue];
    words = own ? field.stringValue : nil;
    BOOL oneLine = field.maximumNumberOfLines == 1 || field.cell.usesSingleLineMode || !field.cell.wraps;
    needs = oneLine ? [field.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width : 0;
    // words that wrap are cut where they need more lines than they have, measured with no cap on its lines: a cell asked
    // under a cap may say only what the cap holds
    NSInteger cap = field.maximumNumberOfLines;
    if (!oneLine && cap > 0) field.maximumNumberOfLines = 0;
    if (!oneLine && words.length && [field.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(view.frame), 10000)].height > NSHeight(view.frame) + 1) needs = 10000;
    if (!oneLine && cap > 0) field.maximumNumberOfLines = cap;
  }
  if (words.length && (needs > NSWidth(view.frame) + 1 || NSMinX(at) < -0.5 || NSMaxX(at) > NSWidth(pane.bounds) + 0.5)) [found addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f at %.0f)", words, NSWidth(at), needs, NSMinX(at)]];
  for (NSView *child in view.subviews) cut(child, pane, found);
}

void MVCheckNetworkFits(MVWindow *window, MVNetworkPane *pane) {
  NSArray<NSDictionary *> *requests = @[@{@"id": @1,
                                          @"method": @"DELETE",
                                          @"url": @"https://api.example.test:8443/v1/coupons/SPRING-2026/redeem",
                                          @"status": @404,
                                          @"ms": @12,
                                          @"bytes": @420},
                                        @{@"id": @2,
                                          @"method": @"POST",
                                          @"url": @"https://pay.example.test/v1/pay",
                                          @"status": @500,
                                          @"ms": @37296}];
  NSArray<NSDictionary *> *rules = @[@{@"rule": @"\"pay.example.test/v1/pay\" method=POST status=503",
                                       @"id": @"aa1111",
                                       @"hits": @12,
                                       @"form": @{@"method": @"POST", @"host": @"pay.example.test", @"path": @"/v1/pay", @"does": @"answer", @"status": @"503"}}];
  NSDictionary *probing = @{@"op": @"network",
                            @"capturing": @"probe",
                            @"since": @(NSDate.date.timeIntervalSince1970 * 1000 - 4000000),
                            @"bodies": @YES,
                            @"throttle": @"3g",
                            @"total": @12345,
                            @"rules": rules,
                            // and a status of each kind it shows besides a code: under way, failed, failed by a rule
                            @"entries": [requests arrayByAddingObjectsFromArray:@[@{@"id": @3,
                                                                                    @"method": @"GET",
                                                                                    @"url": @"https://cdn.example.test/a.png",
                                                                                    @"ms": @1743,
                                                                                    @"inFlight": @YES},
                                                                                  @{@"id": @4,
                                                                                    @"method": @"GET",
                                                                                    @"url": @"https://cdn.example.test/b.png",
                                                                                    @"status": @0,
                                                                                    @"ms": @2,
                                                                                    @"error": @"The Internet connection appears to be offline.",
                                                                                    @"code": @-1009},
                                                                                  @{@"id": @5,
                                                                                    @"method": @"GET",
                                                                                    @"url": @"https://cdn.example.test/c.png",
                                                                                    @"status": @0,
                                                                                    @"ms": @0,
                                                                                    @"error": @"closed with no answer, as with no network",
                                                                                    @"how": @"failed"}]]};
  NSDictionary *parts = @{@"id": @2,
                          @"lines": @[],
                          @"request": requests[1],
                          @"kept": @YES,
                          @"timings": @{@"dns": @11, @"connect": @120, @"tls": @240, @"wait": @36000, @"receive": @925},
                          @"requestHeaders": @[],
                          @"responseHeaders": @[],
                          @"responseBody": @"{\"error\":\"card_declined\"}"};
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    // the words of a pane are set as it is made: one of its own, in its window at its least size, for each language
    MVNetworkPane *fresh = [MVNetworkPane new];
    fresh.onSend = ^(__unused NSDictionary *message) {
    };
    [fresh openWindow:YES];
    [fresh.home setContentSize:fresh.home.contentMinSize];
    NSView *top = fresh.home.contentView.superview;
    NSMutableArray<NSString *> *found = [NSMutableArray array], *statuses = [NSMutableArray array];
    NSTableView *table = ((MVNetworkTable *)[fresh valueForKey:@"_list"]).tableView;
    void (^state)(NSString *) = ^(NSString *name) {
      [fresh.home layoutIfNeeded];
      NSMutableArray<NSString *> *here = [NSMutableArray array];
      cut(top, top, here);
      // a status is the window's own word, drawn by the list itself: cut, "Başarısız" read "Başarı…", its opposite
      [fresh.home displayIfNeeded];
      NSInteger column = [table columnWithIdentifier:@"status"];
      NSRange seen = table.isHiddenOrHasHiddenAncestor ? NSMakeRange(0, 0) : [table rowsInRect:table.visibleRect];
      for (NSUInteger at = seen.location; at < NSMaxRange(seen); at++) {
        MVNetworkCell *cell = [table viewAtColumn:column row:(NSInteger)at makeIfNecessary:YES];
        if (cell.words.length) [statuses addObject:[NSString stringWithFormat:@"%@%@ %.0f of %.0f", cell.cut ? @"CUT " : @"", cell.words, NSWidth(cell.bounds), cell.needs]];
      }
      if (here.count) [found addObject:[NSString stringWithFormat:@"%@: %@", name, [here componentsJoinedByString:@", "]]];
    };
    [fresh show:@{@"op": @"network",
                  @"capturing": @NO,
                  @"ways": @[],
                  @"needs": @"An iPhone's requests show here by a trace, for an app signed for development, or through appdyno's own proxy once iPhone over Wi-Fi below pairs it. This window changes no setting on a phone."}];
    state(@"needs");
    [fresh show:@{@"op": @"network",
                  @"capturing": @NO,
                  @"ways": @[@"probe", @"proxy"],
                  @"proxy": @"127.0.0.1:9090"}];
    state(@"empty");
    [fresh show:@{@"op": @"network",
                  @"capturing": @"probe",
                  @"since": probing[@"since"],
                  @"throttle": @"full",
                  @"rules": @[],
                  @"entries": @[],
                  @"unseen": @{@"webview": @2, @"background": @1}}];
    state(@"listening");
    [fresh show:probing];
    fresh.filter.failedOnly = YES;
    state(@"list");
    fresh.filter.failedOnly = NO;
    // the toolbar's items whole, none in its overflow
    NSMutableArray<NSString *> *away = [NSMutableArray array];
    for (NSString *name in @[@"_captureRow", @"_clear", @"_filter", @"_throttle", @"_ruled", @"_placed", @"_more", @"_scope"])
      if (!MVStands([fresh valueForKey:name], top)) [away addObject:name];
    MVCheck([NSString stringWithFormat:@"fits: at the window's least size each item of its toolbar stands whole, none in its overflow, and the scope bar over the list, in %@", turkish.boolValue ? @"Turkish" : @"English"], !away.count, [away componentsJoinedByString:@", "]);
    [[fresh valueForKey:@"_list"] selectKey:@"2"];
    [fresh show:@{@"op": @"network", @"detail": parts}];
    state(@"request");
    // every column of the list in sight beside it, where it opened at the window's least size and where it opened in a
    // wider window then made its least: none is scrolled to sideways
    NSString * (^sideways)(void) = ^NSString * {
      [fresh.home layoutIfNeeded];
      return NSWidth(table.frame) > NSWidth(table.visibleRect) + 1 ? [NSString stringWithFormat:@"%.0f in %.0f", NSWidth(table.frame), NSWidth(table.visibleRect)] : @"";
    };
    NSString *openedLeast = sideways();
    NSSize least = fresh.home.contentMinSize;
    MVNetworkTable *list = [fresh valueForKey:@"_list"];
    list.onKey(@"escape");
    [fresh.home setContentSize:NSMakeSize(least.width + 500, least.height)];
    [list selectKey:@"2"];
    [fresh show:@{@"op": @"network", @"detail": parts}];
    [fresh.home layoutIfNeeded];
    [fresh.home setContentSize:least];
    NSString *madeLeast = sideways();
    MVCheck([NSString stringWithFormat:@"fits: every column of the list stands in sight beside a request open at the window's least size, whether it opened there or in a wider window, in %@", turkish.boolValue ? @"Turkish" : @"English"], !openedLeast.length && !madeLeast.length && fresh.detail.length > 0, [NSString stringWithFormat:@"window at its least %.0f wide, the list's columns at their least %.0f, the list %.0f; opened there: %@; opened wider: %@", least.width, fresh.listLeast, NSWidth(table.visibleRect), openedLeast.length ? openedLeast : @"whole", madeLeast.length ? madeLeast : @"whole"]);
    [fresh show:@{@"op": @"answer",
                  @"ok": @NO,
                  @"text": @"In-app capture restarts the app: stop the recording first, or wait for the measure to end",
                  @"hint": @"allow it by --allow-urls with pay.example.test in it"}];
    state(@"refused");
    [fresh openRules];
    state(@"rules");
    MVRuleOpen(fresh, 0);
    state(@"rule open");
    [fresh show:@{@"op": @"network",
                  @"capturing": @"probe",
                  @"since": probing[@"since"],
                  @"elsewhere": @YES,
                  @"rules": @[],
                  @"entries": requests}];
    state(@"rule changed elsewhere");
    [fresh.rules leave:^{}];
    [fresh closeRules];
    [fresh show:@{@"op": @"network",
                  @"capturing": @NO,
                  @"was": @"probe",
                  @"ways": @[@"probe"],
                  @"entries": requests,
                  @"total": @2}];
    state(@"stopped");
    MVCheck([NSString stringWithFormat:@"fits: in its window at its least size no word of the pane is cut and nothing stands past its edge, in %@", turkish.boolValue ? @"Turkish" : @"English"], found.count == 0, [found componentsJoinedByString:@" | "]);
    NSString *failed = MVWord(@"Failed");
    BOOL each = [statuses indexOfObjectPassingTest:^BOOL(NSString *one, __unused NSUInteger at, __unused BOOL *stop) {
                  return [one hasPrefix:[failed stringByAppendingString:@" "]];
                }] != NSNotFound;
    MVCheck([NSString stringWithFormat:@"fits: no request's status is cut in the list at the window's least size, a request open beside it, in %@", turkish.boolValue ? @"Turkish" : @"English"], each && ![[statuses componentsJoinedByString:@"|"] containsString:@"CUT "], [[NSOrderedSet orderedSetWithArray:statuses].array componentsJoinedByString:@" | "]);
    [fresh leaveHome];
  }
  MVTestTurkish(NO);
  // Find, from the menu or its key, puts the keyboard in the search of the pane shown, Network's its filter: a key typed
  // anywhere else is the device's
  [pane show:probing];
  NSMenu *edit = MVControlMenu(@"Edit", nil);
  NSInteger find = [edit indexOfItemWithRepresentedObject:@"find"];
  [window showPane:MVPaneNetwork];
  BOOL may = [(id<NSUserInterfaceValidations>)window validateUserInterfaceItem:[edit itemAtIndex:find]];
  [window perform:@"find"];
  MVPump(0.1);
  NSTextField *filter = [pane.filter valueForKey:@"_field"];
  MVCheck(@"find: the menu has it under \u2318F, and with Network shown it opens the Network window with the keyboard in its filter", may && find >= 0 && [[edit itemAtIndex:find].keyEquivalent isEqual:@"f"] && [edit itemAtIndex:find].keyEquivalentModifierMask == NSEventModifierFlagCommand && pane.home.isVisible && filter.currentEditor != nil && pane.home.firstResponder == filter.currentEditor, NSStringFromClass([pane.home.firstResponder class]));
  // the same with the Network window itself in front, where the device's window is not in the way of its keys
  NSMenuItem *finds = [edit itemAtIndex:find];
  [pane.home makeFirstResponder:[(MVNetworkTable *)[pane valueForKey:@"_list"] tableView]];
  BOOL taken = [pane.home.firstResponder tryToPerform:finds.action with:finds];
  MVPump(0.1);
  MVCheck(@"find: in the Network window \u2318F goes from its list to the same filter, and what is the device's own stays dimmed there", taken && filter.currentEditor && pane.home.firstResponder == filter.currentEditor && [pane validateMenuItem:finds] && ![pane validateMenuItem:MVControlItem(@"screenshot")], [NSString stringWithFormat:@"taken %d, %@", taken, NSStringFromClass([pane.home.firstResponder class])]);
  [pane.home makeFirstResponder:nil];
  [pane show:@{@"op": @"answer",
               @"ok": @NO,
               @"text": @"a rule sends requests only to this Mac or its own network, and example.org is neither",
               @"hint": @"allow it by --allow-urls with example.org in it"}];
  MVCheck(@"refused: what a person's settings do not allow stays at the pane's foot with what would allow it", [pane.answer.said hasPrefix:@"a rule sends requests only to this Mac"] && [pane.answer.hint containsString:@"--allow-urls"] && MVStands(pane.answer, pane), pane.answer.hint);
}

void MVCutWords(NSView *view, NSView *pane, NSMutableArray<NSString *> *found) {
  cut(view, pane, found);
}
