// The Network pane on a WebSocket and on a capture by appdyno's own proxy: a socket's card has its headers and its
// messages, asked of the op as more come and as a person's words change; appdyno's proxy's capture takes rules and a
// speed as the probe's does; a host whose connections passed unread says so; and none of it is cut, in either language
// or look.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "WindowParts.h"
#import "Words.h"

/// A capture by `via`, with appdyno's own proxy's where `own`, holding a WebSocket open with `in` and `out` messages
/// counted, a request answered, and a host whose connections passed by their host.
static NSDictionary *socketCapture(NSString *via, BOOL own, NSInteger in, NSInteger out) {
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": via,
                              @"since": @1793000000000,
                              @"bodies": @YES,
                              @"entries": @[@{@"id": @3,
                                              @"method": @"GET",
                                              @"url": @"wss://live.example.test/orders",
                                              @"kind": @"ws",
                                              @"inFlight": @YES,
                                              @"ms": @720000,
                                              @"messages": @{@"in": @(in), @"out": @(out)}},
                                            @{@"id": @4,
                                              @"method": @"GET",
                                              @"url": @"https://a.example.test/v1/me",
                                              @"status": @200,
                                              @"ms": @12},
                                            @{@"id": @5,
                                              @"method": @"CONNECT",
                                              @"url": @"https://pinned.example.test",
                                              @"status": @200,
                                              @"how": @"passed",
                                              @"ms": @40,
                                              @"bytes": @5200},
                                            @{@"id": @6,
                                              @"method": @"CONNECT",
                                              @"url": @"https://cdn.example.test:8443",
                                              @"inFlight": @YES,
                                              @"ms": @900}]} mutableCopy];
  if (own) [m addEntriesFromDictionary:@{@"own": @YES,
                                         @"rules": @[],
                                         @"throttle": @"full"}];
  return m;
}

static NSDictionary *messages(NSString *_Nullable words) {
  NSArray *all = @[@{@"at": @"2026-11-18T10:00:00.100Z",
                     @"dir": @"out",
                     @"type": @"text",
                     @"bytes": @5,
                     @"text": @"hello"},
                   @{@"at": @"2026-11-18T10:00:00.200Z",
                     @"dir": @"in",
                     @"type": @"text",
                     @"bytes": @25,
                     @"text": @"{\"order\":42,\"state\":\"late\"}"},
                   @{@"at": @"2026-11-18T10:00:00.300Z",
                     @"dir": @"in",
                     @"type": @"binary",
                     @"bytes": @3}];
  NSMutableDictionary *said = [@{@"id": @3,
                                 @"list": words ? @[all[1]] : all,
                                 @"matched": words ? @1 : @3,
                                 @"kept": @3} mutableCopy];
  if (words) said[@"words"] = words;
  return @{@"op": @"network", @"messages": said};
}

static NSArray<NSDictionary *> *asked(NSMutableArray<NSDictionary *> *sent) {
  return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkMessages'"]];
}

/// A socket goes on after its parts were read, which are read once: its card says what the list has heard since, as the
/// count in its tab does.
static void checkOpenSocket(MVNetworkPane *pane) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSMutableDictionary * (^at)(NSInteger, NSInteger) = ^(NSInteger ms, NSInteger in) {
    NSMutableDictionary *m = [socketCapture(@"probe", NO, in, 1) mutableCopy];
    NSMutableArray *entries = [m[@"entries"] mutableCopy];
    NSMutableDictionary *socket = [entries[0] mutableCopy];
    socket[@"ms"] = @(ms);
    entries[0] = socket;
    m[@"entries"] = entries;
    return m;
  };
  NSMutableDictionary *was = [at(300, 1)[@"entries"][0] mutableCopy];
  was[@"url"] = @"wss://live.example.test/orders?token=real";
  [pane show:at(300, 1)];
  [pane show:@{@"op": @"network",
               @"detail": @{@"id": @3, @"kept": @YES, @"request": was, @"requestHeaders": @[], @"responseHeaders": @[]}}];
  [pane show:at(6100, 5)];
  NSString *tab = MVFindControl(card, @"networkMessages").accessibilityLabel;
  MVCheck(@"messages: a socket still open is said to be, for as long as the list says, and its tab counts what came since", [card.head containsString:MVFormat(@"Open for %@", @[@"6.1 s"])] && [tab hasSuffix:@", 6"], [NSString stringWithFormat:@"%@ | %@", card.head, tab]);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSString * (^status)(NSInteger) = ^(NSInteger row) {
    return ((MVNetworkCell *)[list.tableView viewAtColumn:[list.tableView columnWithIdentifier:@"status"] row:row makeIfNecessary:YES]).words;
  };
  MVRow *open = pane.rows.firstObject, *tunnel = pane.rows.lastObject;
  MVCheck(@"messages: an open socket's row says that it is live and turns no spinner, as a request under way does", [status(0) isEqual:MVWord(@"Live")] && !open.spins && [open.symbol isEqual:@"dot.radiowaves.left.and.right"] && [status(3) isEqual:@"…"] && tunnel.spins, [NSString stringWithFormat:@"%@ %@ | %@ %@", open.symbol, status(0), tunnel.symbol, status(3)]);
  NSString *address = MVViewNamed(card, @"networkTitle").toolTip;
  MVCheck(@"messages: its address stays as its parts have it, which may be the real one", [address containsString:@"token=real"], address);
}

/// Once its capture has ended the op has none of its messages: those the card had are sought here.
static void checkSoughtAfter(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:socketCapture(@"probe", NO, 2, 1)];
  [list selectKey:@"3"];
  list.onSelect(list.selected);
  [pane show:messages(nil)];
  NSSearchField *find = (NSSearchField *)MVViewNamed(card, @"networkMessagesFind");
  NSTextField *count = (NSTextField *)MVViewNamed(card, @"networkMessagesCount");
  void (^seek)(NSString *) = ^(NSString *words) {
    find.stringValue = words;
    [find sendAction:find.action to:find.target];
  };
  seek(@"late");
  [pane show:messages(@"late")];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"ways": @[@"probe"]}];
  [sent removeAllObjects];
  seek(@"");
  NSString *all = [NSString stringWithFormat:@"%@ | %@", count.stringValue, card.shown];
  MVCheck(@"messages: with the words cleared after the capture ended every message is back", [card.shown containsString:@"hello"] && [count.stringValue isEqual:MVFormat(@"%@ messages", @[@"3"])], all);
  seek(@"HELLO");
  NSString *one = [NSString stringWithFormat:@"%@ | %@", count.stringValue, card.shown];
  MVCheck(@"messages: and other words are found among them, with nothing asked", [card.shown containsString:@"hello"] && ![card.shown containsString:@"late"] && [count.stringValue isEqual:MVFormat(@"%@ of %@ messages match", @[@"1", @"3"])] && !asked(sent).count, one);
  seek(@"");
}

/// A socket's card: its sections, its messages as the op gave them, the words they are sought by, and follow.
static void checkSocket(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:socketCapture(@"probe", NO, 2, 1)];
  [sent removeAllObjects];
  [list selectKey:@"3"];
  list.onSelect(list.selected);
  MVPump(0.1);
  NSView *request = MVFindControl(card, @"networkRequest"), *messageTab = MVFindControl(card, @"networkMessages");
  MVCheck(@"messages: a socket's card has its headers and its messages, opens on them, and asks the op for them", [card.tab isEqual:@"networkMessages"] && !request && messageTab && !messageTab.hidden && !MVNetworkOffers(pane, @"networkMockFrom") && [asked(sent) isEqual:@[@{@"op": @"control",
                                                                                                                                                                                                                                                                                  @"name": @"networkMessages",
                                                                                                                                                                                                                                                                                  @"id": @3}]],
          sent.description);
  MVCheck(@"messages: until the op answers, the card says it reads", [card.shown isEqual:MVWord(@"Reading")], card.shown);
  [pane show:messages(nil)];
  NSString *shown = card.shown;
  MVCheck(@"messages: each says when, which way, what and how long, then its text", [shown containsString:[NSString stringWithFormat:@"↑ %@ · %@ · 5 B\nhello", MVWord(@"Sent"), MVWord(@"Text")]] && [shown containsString:@"↓ "] && [shown containsString:[NSString stringWithFormat:@"%@ · 3 B", MVWord(@"Binary")]] && [card.head length], shown);
  // the list is read again every few seconds: asked again only where its row counts more
  [pane show:socketCapture(@"probe", NO, 2, 1)];
  NSUInteger before = asked(sent).count;
  [pane show:socketCapture(@"probe", NO, 3, 1)];
  MVCheck(@"messages: read again as its row counts more, and not before", before == 1 && asked(sent).count == 2, sent.description);
  NSSearchField *find = (NSSearchField *)MVViewNamed(card, @"networkMessagesFind");
  // typed, as a person types: the op is asked once they pause
  find.stringValue = @"late ";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:find];
  MVPump(0.5);
  MVCheck(@"messages: a person's words are the op's to choose by", [asked(sent).lastObject isEqual:@{@"op": @"control",
                                                                                                     @"name": @"networkMessages",
                                                                                                     @"id": @3,
                                                                                                     @"words": @"late"}],
          sent.description);
  [pane show:messages(@"late")];
  NSString *count = [(NSTextField *)MVViewNamed(card, @"networkMessagesCount") stringValue];
  MVCheck(@"messages: what the op found is shown, and how many of those kept match, beside the words", [card.shown containsString:@"late"] && ![card.shown containsString:@"hello"] && [count isEqual:MVFormat(@"%@ of %@ messages match", @[@"1", @"3"])], count);
  NSMutableDictionary *none = [messages(@"nothing")[@"messages"] mutableCopy];
  none[@"list"] = @[];
  none[@"matched"] = @0;
  [pane show:@{@"op": @"network", @"messages": none}];
  MVCheck(@"messages: words no message has are said to be", [card.shown isEqual:MVWord(@"No message has these words.")], card.shown);
  // an answer for a request no longer shown is not this one's
  [pane show:@{@"op": @"network",
               @"messages": @{@"id": @4, @"list": @[], @"matched": @0, @"kept": @0}}];
  MVCheck(@"messages: what was asked for another request is not shown on this one", [card.shown isEqual:MVWord(@"No message has these words.")], card.shown);
  find.stringValue = @"";
  [find sendAction:find.action to:find.target];
  [pane show:messages(nil)];
  MVLook(window, @"messages");
  [sent removeAllObjects];
  [list selectKey:@"4"];
  list.onSelect(list.selected);
  [list selectKey:@"3"];
  list.onSelect(list.selected);
  MVCheck(@"messages: a socket left for another request and chosen again asks for its messages again", asked(sent).count == 1, sent.description);
  [pane show:messages(nil)];
  // more than the well holds: it opens at the newest, and follows the end as more come
  NSMutableArray *many = [NSMutableArray array];
  for (int i = 0; i < 41; i++) [many addObject:@{@"at": @"2026-11-18T10:00:01.000Z",
                                                 @"dir": @"in",
                                                 @"type": @"text",
                                                 @"bytes": @9,
                                                 @"text": [NSString stringWithFormat:@"update %d", i]}];
  NSTextView *well = MVFindText(card, @"networkMessagesText");
  BOOL (^atEnd)(void) = ^BOOL {
    [card layoutSubtreeIfNeeded];
    return NSMaxY(well.enclosingScrollView.contentView.documentVisibleRect) >= NSHeight(well.frame) - 2 && NSHeight(well.frame) > NSHeight(well.enclosingScrollView.bounds);
  };
  [pane show:@{@"op": @"network",
               @"messages": @{@"id": @3, @"list": [many subarrayWithRange:NSMakeRange(0, 40)], @"matched": @40, @"kept": @40}}];
  BOOL opened = atEnd();
  [pane show:@{@"op": @"network",
               @"messages": @{@"id": @3, @"list": many, @"matched": @41, @"kept": @41}}];
  MVCheck(@"messages: more than the well holds open at the newest, and follow the end as more come", opened && atEnd() && [card.shown hasSuffix:@"update 40"], NSStringFromRect(well.enclosingScrollView.contentView.documentVisibleRect));
}

/// The next capture numbers its requests anew, and is told as it begins, before it has a list: a socket still chosen in
/// the one before was asked of it, which refused by a number no person knows.
static void checkNextCapture(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSNumber *heard in @[@YES, @NO]) {
    [pane show:socketCapture(@"probe", NO, 2, 1)];
    [list selectKey:@"3"];
    list.onSelect(list.selected);
    if (heard.boolValue) [pane show:@{@"op": @"network",
                                      @"capturing": @NO,
                                      @"was": @"probe",
                                      @"ways": @[@"probe"]}];
    [sent removeAllObjects];
    [pane show:@{@"op": @"network",
                 @"capturing": @"probe",
                 @"since": @1793000060000,
                 @"bodies": @YES}];
    if (pane.rows.count || asked(sent).count) [found addObject:[NSString stringWithFormat:@"%@: %lu rows, %@", heard.boolValue ? @"after its end" : @"its end not heard", pane.rows.count, asked(sent)]];
  }
  MVCheck(@"messages: a capture that begins has none of the requests of the one before, and nothing of theirs is asked of it", !found.count, [found componentsJoinedByString:@" | "]);
}

/// A capture by appdyno's own proxy, beside one through a person's proxy.
static void checkOwn(MVWindow *window, MVNetworkPane *pane) {
  NSControl *rules = [pane valueForKey:@"_ruled"], *throttle = [pane valueForKey:@"_throttle"];
  NSButton *more = [pane valueForKey:@"_more"];
  [pane show:socketCapture(@"proxy", NO, 2, 1)];
  MVCheck(@"own: through a person's proxy the list has no rules and no speed, and is ordered by host or time all the same", !rules.enabled && !throttle.enabled && !more.hidden && more.enabled && MVNetworkOffers(pane, @"networkByNone") && !MVNetworkOffers(pane, @"networkSave"), nil);
  [pane show:socketCapture(@"proxy", YES, 2, 1)];
  MVCheck(@"own: appdyno's own proxy's capture has its rules, its speed and its More menu, as the probe's", rules.enabled && throttle.enabled && !more.hidden && more.enabled && MVNetworkOffers(pane, @"networkSave") && MVNetworkOffers(pane, @"networkByNone"), nil);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  MVRow *passed = nil, *tunnel = nil;
  for (MVRow *row in pane.rows) {
    if ([row.key isEqual:@"5"]) passed = row;
    if ([row.key isEqual:@"6"]) tunnel = row;
  }
  MVCheck(@"own: a connection through the proxy is named by its host, with no request's method or status", !tunnel.method && !tunnel.code && [tunnel.line isEqual:@"cdn.example.test"], tunnel.line);
  MVCheck(@"own: a host whose connections passed unread is no rule's doing and nothing that failed, and says so", [passed.symbol isEqual:@"lock.fill"] && !passed.bad && !passed.method && !passed.code && [passed.line isEqual:[@"pinned.example.test · " stringByAppendingString:MVWord(@"Host only")]] && [passed.detail containsString:MVWord(@"Host only")], passed.line);
  [list selectKey:@"5"];
  list.onSelect(list.selected);
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVCheck(@"own: its card says why only its host is seen, and what reads it whole, and offers no rule of an answer it never saw", [card.shown hasPrefix:MVWord(@"Only its host is seen")] && [card.shown containsString:@"CA"] && !MVNetworkOffers(pane, @"networkMockFrom") && !MVNetworkOffers(pane, @"networkCurl"), card.shown);
  MVLook(window, @"own-host-only");
  NSMutableDictionary *ruled = [socketCapture(@"proxy", YES, 2, 1) mutableCopy];
  ruled[@"rules"] = @[@{@"rule": @"\"pinned.example.test/v1/pay\" status=503",
                        @"id": @"aa1111",
                        @"hits": @0,
                        @"unread": @YES,
                        @"form": @{@"host": @"pinned.example.test", @"path": @"/v1/pay", @"does": @"answer", @"status": @"503"}},
                      @{@"rule": @"\"pinned.example.test\" fail=offline",
                        @"id": @"bb2222",
                        @"hits": @1,
                        @"form": @{@"host": @"pinned.example.test", @"does": @"fail", @"fail": @"offline"}}];
  [pane show:ruled];
  NSArray<NSString *> *says = pane.rules.says;
  MVCheck(@"own: a rule that asks more than the host of one read by its host alone stands greyed, and says so", says.count == 2 && [says[0] containsString:MVWord(@"Host only")] && ![says[1] containsString:MVWord(@"Host only")], [says componentsJoinedByString:@" | "]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"proxy",
               @"own": @YES,
               @"ways": @[@"bytes"],
               @"entries": socketCapture(@"proxy", YES, 2, 1)[@"entries"]}];
  MVCheck(@"own: once it ends its list stays, searched and ordered, with why nothing else can be done", !more.hidden && [((MVNetworkKept *)MVViewNamed(pane, @"networkStopped")).said hasSuffix:MVWord(@"You can still search its requests.")], ((MVNetworkKept *)MVViewNamed(pane, @"networkStopped")).said);
  [list selectKey:nil];
  list.onSelect(nil);
}

/// The socket's card in the Network window at its least size, in both languages and both looks: no word of the pane's own is cut.
static void checkFits(void) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES])
    for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
      MVTestTurkish(turkish.boolValue);
      MVNetworkPane *fresh = [MVNetworkPane new];
      fresh.onSend = ^(__unused NSDictionary *message) {
      };
      fresh.home.appearance = [NSAppearance appearanceNamed:look];
      [fresh openWindow:YES];
      [fresh.home setContentSize:fresh.home.contentMinSize];
      [fresh show:socketCapture(@"proxy", YES, 2, 1)];
      MVNetworkTable *list = [fresh valueForKey:@"_list"];
      [list selectKey:@"3"];
      list.onSelect(list.selected);
      NSMutableArray<NSString *> *here = [NSMutableArray array];
      // a busy socket: the latest 50 of 340 kept, by none and by words, its count beside the search kept whole, and the
      // search left room to type in
      NSMutableArray *fifty = [NSMutableArray array];
      for (int i = 0; i < 50; i++) [fifty addObject:@{@"at": @"2026-11-18T10:00:01.000Z",
                                                      @"dir": @"in",
                                                      @"type": @"text",
                                                      @"bytes": @12,
                                                      @"text": @"order shipped"}];
      for (NSString *words in @[@"", @"shipped"]) {
        [fresh show:@{@"op": @"network",
                      @"messages": @{@"id": @3, @"list": fifty, @"matched": words.length ? @120 : @340, @"kept": @340, @"words": words}}];
        [fresh.home layoutIfNeeded];
        MVNetworkDetailView *card = [fresh valueForKey:@"_detailView"];
        NSTextField *count = (NSTextField *)MVViewNamed(card, @"networkMessagesCount");
        NSView *find = MVViewNamed(card, @"networkMessagesFind");
        // the count wraps where it must: cut is a line it needs and has not got
        CGFloat needs = [count.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(count.frame), 10000)].height;
        if (needs > NSHeight(count.frame) + 1 || NSWidth(find.frame) < 200) [here addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f high), search %.0f", count.stringValue, NSHeight(count.frame), needs, NSWidth(find.frame)]];
      }
      [fresh show:messages(@"late")];
      [fresh.home layoutIfNeeded];
      MVCutWords(MVNetworkTop(fresh), MVNetworkTop(fresh), here);
      if (here.count) [found addObject:[NSString stringWithFormat:@"%@ %@: %@", turkish.boolValue ? @"tr" : @"en", look, [here componentsJoinedByString:@", "]]];
      [fresh leaveHome];
    }
  MVTestTurkish(NO);
  MVCheck(@"messages: a socket's card and its messages fit the Network window at its least size, no word cut, in English and Turkish, light and dark", found.count == 0, [found componentsJoinedByString:@" | "]);
}

/// The probe's card on each platform: what goes in and what it asks of a pin differ.
static void checkProbeCard(MVWindow *window) {
  MVNetworkPane *fresh = [[MVNetworkPane alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth - 32, 640)];
  fresh.onSend = ^(__unused NSDictionary *message) {
  };
  [window.nsWindow.contentView addSubview:fresh];
  [fresh show:@{@"op": @"network",
                @"capturing": @NO,
                @"ways": @[@"probe", @"bytes"],
                @"platform": @"android"}];
  MVEmptyState *room = [fresh valueForKey:@"_card"];
  NSString *android = [NSString stringWithFormat:@"%@ %@", fresh.said, room.detail];
  [fresh show:@{@"op": @"network",
                @"capturing": @NO,
                @"ways": @[@"probe"],
                @"platform": @"ios"}];
  NSString *ios = [NSString stringWithFormat:@"%@ %@", fresh.said, room.detail];
  [fresh removeFromSuperview];
  MVCheck(@"probe: on Android its card offers it first and says it goes through the system's proxy and fails a pinned host; on iOS, URLSession", [android containsString:@"HttpURLConnection and OkHttp"] && [android containsString:@"pins a certificate"] && ![android containsString:@"URLSession"] && [ios containsString:@"URLSession"], [NSString stringWithFormat:@"%@ | %@", android, ios]);
}

void MVCheckNetworkMessages(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkProbeCard(window);
  checkSocket(window, pane, sent);
  checkOpenSocket(pane);
  checkSoughtAfter(pane, sent);
  checkNextCapture(pane, sent);
  checkOwn(window, pane);
  checkFits();
  // a HAR file a person opens, after a capture by appdyno's proxy: it takes the list over a capture that runs
  MVCheckNetworkHar(window, pane, sent);
  MVCheckNetworkSource(pane, sent);
  MVCheckNetworkNext(pane, sent);
  MVCheckNetworkFind(window, pane, sent);
  MVCheckNetworkApart(pane);
  MVCheckNetworkInk(pane);
  MVCheckNetworkKeys(pane, sent);
}
