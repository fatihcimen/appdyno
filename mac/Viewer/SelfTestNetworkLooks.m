// What is done to a request in the Network window, as the sweep looks at it: a long reason on the card, its Actions
// open, a request in a window of its own, two compared, and a JSON body's shape; the list by host and a search of the
// whole capture under way; a request paused, in its editor; a rule that pauses, beside the project's scenarios; and the
// iPhone over Wi-Fi card once paired, and over a capture's list. A menu kept off every screen opens on
// none, so Actions open is drawn from the menu's own items where it opens: each by its words and its key, greyed where
// it does not act now, as the menu draws them.
#import "NetworkCard.h"
#import "Passes.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "Toast.h"
#import "Window.h"
#import "Words.h"

static const double kMenuWide = 290, kItemHigh = 22;

/// A key as a menu shows it beside its item: ⌃⌥⇧⌘ and the key.
static NSString *keyShown(NSMenuItem *item) {
  if (!item.keyEquivalent.length) return @"";
  NSEventModifierFlags mods = item.keyEquivalentModifierMask;
  return [NSString stringWithFormat:@"%@%@%@%@%@", mods & NSEventModifierFlagControl ? @"⌃" : @"", mods & NSEventModifierFlagOption ? @"⌥" : @"", mods & NSEventModifierFlagShift ? @"⇧" : @"", mods & NSEventModifierFlagCommand ? @"⌘" : @"", [item.keyEquivalent isEqual:@"\r"] ? @"↩" : item.keyEquivalent.uppercaseString];
}

/// The Actions menu drawn as it opens under its button, from its items as validated now.
static NSView *openedMenu(NSPopUpButton *actions) {
  [actions.menu update];
  NSStackView *rows = [NSStackView new];
  rows.orientation = NSUserInterfaceLayoutOrientationVertical;
  rows.alignment = NSLayoutAttributeWidth;
  rows.spacing = 0;
  rows.edgeInsets = NSEdgeInsetsMake(5, 0, 5, 0);
  for (NSMenuItem *item in [actions.menu.itemArray subarrayWithRange:NSMakeRange(1, actions.menu.numberOfItems - 1)]) {
    if (item.isSeparatorItem) {
      NSBox *line = [NSBox new];
      line.boxType = NSBoxSeparator;
      NSStackView *band = [NSStackView stackViewWithViews:@[line]];
      band.edgeInsets = NSEdgeInsetsMake(5, 10, 5, 10);
      [rows addArrangedSubview:band];
      continue;
    }
    NSTextField *title = MVContentText(item.title, MVStyleBody), *key = MVContentText(keyShown(item), MVStyleBody);
    title.textColor = key.textColor = item.enabled ? NSColor.labelColor : NSColor.tertiaryLabelColor;
    // the item they draw, whose state the sweep's labels read
    title.cell.representedObject = key.cell.representedObject = item;
    [title setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *row = [NSStackView stackViewWithViews:@[title, key]];
    row.edgeInsets = NSEdgeInsetsMake(0, 20, 0, 14);
    [row.heightAnchor constraintEqualToConstant:kItemHigh].active = YES;
    [rows addArrangedSubview:row];
  }
  NSVisualEffectView *menu = [NSVisualEffectView new];
  menu.material = NSVisualEffectMaterialMenu;
  menu.state = NSVisualEffectStateActive;
  menu.wantsLayer = YES;
  menu.layer.cornerRadius = 6;
  menu.layer.borderWidth = 0.5;
  // a layer's colour is fixed as it is given: given in the picture's own look, the window's, not in the Mac's
  [actions.effectiveAppearance performAsCurrentDrawingAppearance:^{
    menu.layer.borderColor = NSColor.separatorColor.CGColor;
  }];
  MVPinEdges(rows, menu);
  [menu.widthAnchor constraintEqualToConstant:kMenuWide].active = YES;
  return menu;
}

static NSString *const kLost = @"The network connection was lost while the server was still sending its answer, after 30 s of waiting for its next byte";

/// A playlist's answer, cut off after its first lines came.
static NSDictionary *cutOff(void) {
  return @{@"method": @"GET",
           @"url": @"https://cdn.example.test/v1/video/intro.m3u8",
           @"status": @200,
           @"ms": @30012,
           @"bytes": @6144,
           @"error": kLost,
           @"code": @-1005};
}

/// The pane's requests: one a JSON answer whose shape is known, one whose answer was cut off with a long reason, and one
/// that reached no server.
static void showRequests(MVNetworkPane *pane) {
  // each at its second after 9:41 here, whenever and wherever the picture is taken
  NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
  iso.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
  NSDate *began = [NSCalendar.currentCalendar dateBySettingHour:9 minute:41 second:0 ofDate:MVNow() options:0];
  NSString * (^after)(double) = ^(double seconds) {
    return [iso stringFromDate:[began dateByAddingTimeInterval:seconds]];
  };
  NSMutableDictionary *third = [cutOff() mutableCopy];
  third[@"id"] = @3;
  third[@"at"] = after(14.052);
  third[@"everyMs"] = @30000;
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @(floor(MVNow().timeIntervalSince1970) * 1000 - 90000),
               @"bodies": @YES,
               @"acts": @[@{@"id": @4,
                            @"at": @(floor([began dateByAddingTimeInterval:6].timeIntervalSince1970 * 1000)),
                            @"said": @"Tapped Show more recommendations",
                            @"client": @"Test Client"}],
               @"entries": @[@{@"id": @1,
                               @"act": @4,
                               @"actMs": @120,
                               @"at": after(6.204),
                               @"method": @"GET",
                               @"url": @"https://api.example.test/v1/feed?page=2",
                               @"status": @200,
                               @"ms": @84,
                               @"bytes": @18420},
                             @{@"id": @2,
                               @"act": @4,
                               @"actMs": @3227,
                               @"at": after(9.318),
                               @"method": @"GET",
                               @"url": @"https://api.example.test/v1/feed?page=3",
                               @"status": @200,
                               @"ms": @91,
                               @"bytes": @17980},
                             third,
                             @{@"id": @4,
                               @"at": after(52.77),
                               @"method": @"GET",
                               @"url": @"https://img.example.test/v1/banner.png",
                               @"status": @0,
                               @"ms": @2,
                               @"error": @"The Internet connection appears to be offline.",
                               @"code": @-1009}]}];
}

static NSDictionary *feed(NSNumber *id, NSString *page) {
  return @{@"id": id,
           @"lines": @[],
           @"request": @{@"method": @"GET", @"url": [@"https://api.example.test/v1/feed?page=" stringByAppendingString:page], @"status": @200, @"ms": @84, @"bytes": @18420},
           @"kept": @YES,
           @"requestHeaders": @[@{@"name": @"Authorization", @"value": @"•••"}],
           @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
           @"responseBody": [NSString stringWithFormat:@"{\"page\":%@,\"items\":[{\"id\":7,\"name\":\"Ada\",\"price\":3.5}],\"next\":\"•••\"}", page],
           @"responseBodySize": @18420,
           @"responseShape": @"{page: number, items: [1 × {id: number, name: string, price: number}], next: string}"};
}

/// The list by host and by action, a search of the whole capture under way, a request paused in its editor, the
/// project's scenarios beside New Rule and a rule that pauses, and an iPhone's page over Wi-Fi.
static void sweepMore(MVNetworkPane *pane) {
  NSWindow *home = pane.home;
  [pane choose:@"networkByHost"];
  MVSweepLook(home, @"window: network requests by host");
  [pane choose:@"networkByAct"];
  MVSweepLook(home, @"window: network requests by action");
  [pane choose:@"networkByNone"];
  pane.filter.words = @"banner";
  pane.filter.searching = YES;
  MVSweepLook(home, @"window: network searching the whole capture");
  // the search pictured, which no words asked for, ended; and the words taken out answered at once, as the parent would
  pane.filter.searching = NO;
  pane.filter.words = @"";
  MVPump(0.4);
  [pane searched:@{@"sought": @{}}];
  NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
  iso.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
  NSDate *until = [NSDate dateWithTimeIntervalSinceNow:25.5];
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @(floor(MVNow().timeIntervalSince1970) * 1000 - 90000),
               @"bodies": @YES,
               @"scenarios": @[@"backend-down", @"slow-cdn"],
               @"rules": @[],
               @"entries": @[@{@"id": @5,
                               @"method": @"POST",
                               @"url": @"https://pay.example.test/v1/charge",
                               @"inFlight": @YES,
                               @"ms": @400,
                               @"holding": @{@"at": @"request", @"until": [iso stringFromDate:until], @"key": @"9-5"}}]}];
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKeys:@[@"5"]];
  MVPump(0.05);
  [pane show:@{@"op": @"network",
               @"held": @{@"id": @5,
                          @"at": @"request",
                          @"method": @"POST",
                          @"url": @"https://pay.example.test/v1/charge",
                          @"headers": @[@{@"name": @"Authorization", @"value": @"•••"}, @{@"name": @"Content-Type", @"value": @"application/json"}],
                          @"body": @"{\"amount\":5,\"currency\":\"EUR\"}",
                          @"size": @30,
                          @"until": @(until.timeIntervalSince1970 * 1000),
                          @"most": @(until.timeIntervalSince1970 * 1000 + 570000)}}];
  MVSweepLook(home, @"window: network request paused, in its editor");
  NSButton *send = MVFindControl(pane, @"networkRelease");
  MVWriteHeaders(send.target, @[@[@"Authorization", @"•••"], @[@"Content Type", @"application/json"]]);
  [send sendAction:send.action to:send.target];
  [home.contentView layoutSubtreeIfNeeded];
  MVSweepLook(home, @"window: network request with an invalid header");
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKeys:@[]];
  // a new one, with a query and a body, and as it is refused
  [pane writeNew];
  NSButton *sends = MVFindControl(pane, @"networkNewSend");
  MVRequestEditor *editor = sends.target;
  MVTypeIn((NSTextField *)MVFindNamed(editor, @"networkHeldUrl"), @"https://pay.example.test/v1/charge?locale=en-GB&expand=items,address");
  MVSweepLook(home, @"window: network new request");
  [MVFindControl(editor, @"networkFormBody") performClick:nil];
  NSTextView *body = (NSTextView *)MVFindNamed(editor, @"networkHeldBody");
  body.string = @"{\"amount\":5,\"currency\":\"EUR\",\"gift\":false}";
  [body didChangeText];
  [sends sendAction:sends.action to:sends.target];
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"new": @YES,
               @"text": @"The app has not called https://pay.example.test in this capture. A new request goes only to an address it has called."}];
  [home.contentView layoutSubtreeIfNeeded];
  MVSweepLook(home, @"window: network new request refused");
  [MVFindControl(editor, @"networkRepeatCancel") performClick:nil];
  [pane openRules];
  // the rule opened in its form before, which the list told since no longer holds, put away
  [MVFindControl(pane.rules, @"networkRuleCancel") performClick:nil];
  MVSweepLook(home, @"window: network rules, the project's scenarios beside");
  [pane.rules fill:@{@"rule": @"\"pay.example.test/v1/charge\" method=POST hold=answer holdMs=60000",
                     @"form": @{@"host": @"pay.example.test", @"path": @"/v1/charge", @"method": @"POST", @"does": @"pause", @"at": @"answer", @"holdMs": @"60000"}}];
  MVSweepLook(home, @"window: network rule that pauses");
  [MVFindControl(pane.rules, @"networkRuleCancel") performClick:nil];
  [pane closeRules];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe", @"trace"],
               @"platform": @"ios"}];
  MVSweepNetworkPhone(pane);
  MVSweepNetworkSources(pane);
}

static void choose(MVNetworkPane *pane, NSArray<NSString *> *keys) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKeys:keys];
  MVPump(0.05);
}

/// The one cut off: its headers, and the lines of its answer that came.
static NSDictionary *cutOffDetail(void) {
  return @{@"op": @"network",
           @"detail": @{@"id": @3,
                        @"lines": @[],
                        @"request": cutOff(),
                        @"kept": @YES,
                        @"requestHeaders": @[@{@"name": @"Accept", @"value": @"*/*"}],
                        @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/vnd.apple.mpegurl"}],
                        @"responseBody": @"#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nintro-000.ts\n#EXTINF:6.0,\nintro-001.ts\n#EXTINF:6.0,\nintro-0",
                        @"responseBodySize": @6144}};
}

/// The long reason's request opened first in a window of a width, its card made ahead as the rows showed or as it
/// opened: its head's and its well's heights, and whether the card it opened on was the one made for it.
static NSSize openedFirst(BOOL ahead, CGFloat wide, BOOL *took) {
  MVNetworkPane *fresh = [MVNetworkPane new];
  fresh.onSend = ^(__unused NSDictionary *message) {
  };
  [fresh openWindow:YES];
  [fresh.home setContentSize:NSMakeSize(MAX(wide, fresh.home.contentMinSize.width), 820)];
  showRequests(fresh);
  // opened in the pass that listed it, the card is made as it opens, before the pass that would make it ahead
  if (ahead) MVPumpUntil(2, ^BOOL {
    return [fresh valueForKey:@"_cardAhead"] != nil;
  });
  MVNetworkDetailView *made = [fresh valueForKey:@"_cardAhead"];
  MVNetworkTable *list = [fresh valueForKey:@"_list"];
  [list selectKeys:@[@"3"]];
  list.onSelect(list.selected);
  MVPump(0.05);
  [fresh show:cutOffDetail()];
  [fresh.home layoutIfNeeded];
  MVNetworkDetailView *card = [fresh valueForKey:@"_detailView"];
  *took = ahead ? made && card == made : !made;
  NSSize high = NSMakeSize(NSHeight([[card valueForKey:@"_top"] frame]), NSHeight([[card valueForKey:@"_well"] frame]));
  // what a side does as its device goes: a pane of its own has none, and it and its window would hold each other
  [fresh leaveHome];
  return high;
}

void MVCheckCardAheadStands(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL same = YES;
  for (NSNumber *wide in @[@1240, @0]) {
    BOOL tookAhead = NO, tookAsOpened = NO;
    NSSize ahead = openedFirst(YES, wide.doubleValue, &tookAhead), asOpened = openedFirst(NO, wide.doubleValue, &tookAsOpened);
    same = same && tookAhead && tookAsOpened && fabs(ahead.width - asOpened.width) <= 1 && fabs(ahead.height - asOpened.height) <= 1;
    [said addObject:[NSString stringWithFormat:@"%@: head %.0f, well %.0f made ahead%@; head %.0f, well %.0f made as it opened%@", wide.doubleValue ? @"1240" : @"least", ahead.width, ahead.height, tookAhead ? @"" : @" (not the card made ahead)", asOpened.width, asOpened.height, tookAsOpened ? @"" : @" (one was made ahead)"]];
  }
  MVCheck(@"network: a long reason's card opened first, made ahead as the rows showed, stands as one made as it opened: its head and its well within a point, at 1240 and at the window's least", same, [said componentsJoinedByString:@"; "]);
}

/// What is said of a rule deleted from the form that was open, with its Undo.
static void sweepDelete(MVNetworkPane *pane) {
  [MVFindControl(pane.rules, @"networkRuleRemove") performClick:nil];
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Rule deleted",
               @"undo": @41,
               @"undoes": @"networkRuleRemove"}];
  MVPump(0.1);
  MVToastView *toast = MVToastOf(pane.home);
  if (!toast) return MVSweepMissing(@"network: a rule deleted, with Undo");
  MVSweepLook(pane.home, @"network: a rule deleted, with Undo");
  [toast leave];
}

/// A capture stopped with what its person set kept for the next one, and one that an agent stopped with its bodies.
static void sweepStopped(MVNetworkPane *pane) {
  NSArray *rules = @[@{@"rule": @"\"a.test/pay\" status=503",
                       @"id": @"aa1111",
                       @"hits": @0},
                     @{@"rule": @"\"a.test/me\" status=401",
                       @"id": @"cc3333",
                       @"hits": @0}];
  NSDictionary *stopped = @{@"op": @"network",
                            @"capturing": @NO,
                            @"was": @"probe",
                            @"kept": @YES,
                            @"ways": @[@"probe"],
                            @"entries": @[MVNetworkRequest(1, @"GET", @"https://a.test/pay", 200, 20)],
                            @"rules": rules,
                            @"throttle": @"3g"};
  [pane show:stopped];
  MVSweepLook(pane.home, @"network: a capture stopped, with what is kept");
  NSMutableDictionary *lost = [stopped mutableCopy];
  [lost addEntriesFromDictionary:@{@"kept": @NO,
                                   @"lost": @YES,
                                   @"endedBy": @"Acme Agent"}];
  [pane show:lost];
  MVSweepLook(pane.home, @"network: a capture an agent stopped, its bodies gone");
}

void MVSweepNetworkOpen(MVNetworkPane *pane) {
  sweepDelete(pane);
  [pane closeRules];
  sweepStopped(pane);
  showRequests(pane);
  choose(pane, @[@"1"]);
  [pane show:@{@"op": @"network",
               @"detail": feed(@1, @"2")}];
  MVSweepLook(pane.home, @"window: network request open");
  choose(pane, @[]);
  MVSweepNetworkMore(pane);
}

void MVSweepNetworkActs(MVNetworkPane *pane) {
  NSWindow *home = pane.home;
  MVNetworkDetailView *card = [pane valueForKey:@"detailView"];
  [pane closeRules];
  showRequests(pane);
  choose(pane, @[@"3"]);
  [pane show:cutOffDetail()];
  MVSweepLook(home, @"window: network request with a long reason");
  choose(pane, @[@"1"]);
  [pane show:@{@"op": @"network",
               @"detail": feed(@1, @"2")}];
  [MVFindControl(card, @"networkResponse") performClick:nil];
  NSPopUpButton *actions = (NSPopUpButton *)MVFindControl(card, @"networkActions");
  NSView *menu = openedMenu(actions);
  // where it opens: under its button, its right edge on the button's
  NSRect under = [actions convertRect:actions.bounds toView:home.contentView];
  NSSize fit = menu.fittingSize;
  menu.frame = NSMakeRect(NSMaxX(under) - kMenuWide, NSMinY(under) - fit.height - 2, kMenuWide, fit.height);
  [home.contentView addSubview:menu];
  MVSweepLook(home, @"window: network request with its Actions open");
  [menu removeFromSuperview];
  [MVFindControl(card, @"networkShape") performClick:nil];
  MVSweepLook(home, @"window: network body as its shape");
  [MVFindControl(card, @"networkText") performClick:nil];
  MVSweepLook(home, @"window: network body as its text");
  [MVFindControl(card, @"networkTree") performClick:nil];
  ((MVBodyView *)MVNetworkPageOf(card, @"networkResponse")).words = @"e";
  MVSweepLook(home, @"window: network body as a tree, looked in");
  ((MVBodyView *)MVNetworkPageOf(card, @"networkResponse")).words = @"";
  [pane choose:@"networkRequestWindow"];
  NSWindow *own = [pane.requestWindows objectForKey:@"1"];
  own.appearance = home.appearance;
  [pane show:@{@"op": @"network",
               @"detail": feed(@1, @"2")}];
  if (own) MVSweepLook(own, @"window: network request in a window of its own");
  else MVSweepMissing(@"window: network request in a window of its own");
  [pane closeRequests];
  choose(pane, @[@"1", @"2"]);
  [pane show:@{@"op": @"network",
               @"compare": @{@"id": @2,
                             @"diff": @1,
                             @"was": [(MVNetworkTable *)[pane valueForKey:@"_list"] rows][0].entry,
                             @"now": [(MVNetworkTable *)[pane valueForKey:@"_list"] rows][1].entry,
                             @"differ": @[@{@"in": @"query",
                                            @"at": @"page",
                                            @"was": @"\"2\"",
                                            @"now": @"\"3\""},
                                          @{@"in": @"response",
                                            @"at": @"page",
                                            @"was": @"2",
                                            @"now": @"3"},
                                          @{@"in": @"response",
                                            @"at": @"next",
                                            @"was": @"•••",
                                            @"now": @"•••"}],
                             @"unlike": @[],
                             @"unsure": @[],
                             @"headers": @[]}}];
  [pane choose:@"networkCompare"];
  // its heads and each place: one with no row in it pictured nothing a person compares
  NSInteger rows = MVNetworkComparedRows(pane);
  if (rows >= 5) MVSweepLook(home, @"window: network requests compared");
  else MVSweepMissing(@"window: network requests compared");
  MVNetworkChooseTab([pane valueForKey:@"_detailView"], @"networkResponse");
  choose(pane, @[]);
  sweepMore(pane);
}
