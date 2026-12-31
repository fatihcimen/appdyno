// Changes, the tab of a request's card in the Network window: which request it is compared with where a person chose
// none, the others its pop-up holds, how many differ said on the tab before it opens, an answer of two asked before let
// go, and the row of a request sent again opened beside the one it came from.
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSDictionary *order(NSInteger number, NSInteger item, NSInteger status, NSString *at) {
  return @{@"id": @(number),
           @"method": @"GET",
           @"url": [NSString stringWithFormat:@"https://a.test/orders/%ld", (long)item],
           @"endpoint": @"GET a.test/orders/{id}",
           @"status": @(status),
           @"ms": @120,
           @"at": [NSString stringWithFormat:@"2026-12-01T%@Z", at]};
}

/// Four of one endpoint, the last told made before the third, and one of another; each but the last asked by the app.
static NSArray<NSDictionary *> *orders(void) {
  return @[order(1, 7, 200, @"10:00:00.000"), order(2, 8, 500, @"10:00:20.000"), @{@"id": @3,
                                                                                   @"method": @"GET",
                                                                                   @"url": @"https://a.test/me",
                                                                                   @"endpoint": @"GET a.test/me",
                                                                                   @"status": @200,
                                                                                   @"ms": @5,
                                                                                   @"at": @"2026-12-01T10:00:30.000Z"},
           order(4, 7, 200, @"10:01:00.000"), order(5, 9, 404, @"10:00:50.000")];
}

static NSDictionary *listed(NSArray<NSDictionary *> *entries) {
  return @{@"op": @"network",
           @"capturing": @"probe",
           @"since": @1793000000000,
           @"bodies": @YES,
           @"entries": entries};
}

static NSDictionary *detailOf(NSDictionary *entry) {
  return @{@"op": @"network",
           @"detail": @{@"id": entry[@"id"],
                        @"lines": @[],
                        @"request": entry,
                        @"kept": @YES,
                        @"requestHeaders": @[],
                        @"responseHeaders": @[],
                        @"responseBody": @"{}",
                        @"responseBodySize": @2}};
}

/// What the parent says of those two of a list, `count` of their prices apart.
static NSDictionary *told(NSArray<NSDictionary *> *entries, NSUInteger was, NSUInteger now, NSInteger count) {
  return @{@"op": @"network",
           @"compare": MVNetworkComparison(entries[was], entries[now], count)};
}

static void choose(MVNetworkPane *pane, NSString *number) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKey:number];
}

static NSPopUpButton *against(MVNetworkDetailView *card) {
  return (NSPopUpButton *)MVViewNamed(card, @"networkAgainst");
}

/// The pop-up as its menu is about to open, which is when it holds them all.
static NSPopUpButton *opened(MVNetworkDetailView *card) {
  NSPopUpButton *choice = against(card);
  [choice.menu.delegate menuNeedsUpdate:choice.menu];
  [choice.menu.delegate menuWillOpen:choice.menu];
  return choice;
}

static void shut(NSPopUpButton *choice) {
  [choice.menu.delegate menuDidClose:choice.menu];
  MVPump(0.05);
}

static NSString *asks(NSArray<NSDictionary *> *sent) {
  NSMutableArray<NSString *> *asked = [NSMutableArray array];
  for (NSDictionary *one in sent)
    if ([one[@"name"] isEqual:@"networkCompare"]) [asked addObject:[NSString stringWithFormat:@"%@<%@%@", one[@"id"], one[@"diff"], [one[@"real"] boolValue] ? @" real" : @""]];
  return [asked componentsJoinedByString:@" "];
}

static NSString *countOn(MVNetworkDetailView *card) {
  return MVFindControl(card, @"networkChanges").accessibilityLabel ?: @"";
}

/// The latest earlier one of its endpoint, by when each was made; the pop-up names it and holds the rest.
static void checkWhich(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  choose(pane, @"4");
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSString *before = asks(sent);
  [pane show:detailOf(orders()[3])];
  NSString *asked = asks(sent), *waits = countOn(card);
  [pane show:told(orders(), 4, 3, 3)];
  [pane show:listed(orders())];
  MVCheck(@"changes: as a request's parts come it is compared with the latest earlier one of its endpoint, once, and its tab says how many differ", !before.length && [asked isEqual:@"5<4"] && [asks(sent) isEqual:asked] && [waits isEqual:@"Changes"] && [countOn(card) isEqual:@"Changes, 3"] && [card.tab isEqual:@"networkResponse"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", before, asks(sent), waits, countOn(card)]);
  MVNetworkChooseTab(card, @"networkChanges");
  // thirty in it were measured one by one as the tab opened, 25 ms of its pass
  NSArray<NSString *> *closed = against(card).itemTitles, *names = opened(card).itemTitles;
  NSArray<NSString *> *want = @[@"#5, 404, 10 s before", @"#2, 500, 40 s before", @"#1, 200, 1 min before"];
  MVCheck(@"changes: a pop-up names the one it is compared with and, opened, holds the others, the latest first", [closed isEqual:@[want[0]]] && [names isEqual:want] && against(card).indexOfSelectedItem == 0, [NSString stringWithFormat:@"%@; opened %@", [closed componentsJoinedByString:@" | "], [names componentsJoinedByString:@" | "]]);
  shut(against(card));
  BOOL again = [against(card).itemTitles isEqual:closed];
  [sent removeAllObjects];
  // the menu shuts, and then what was chosen in it is told
  [opened(card) selectItemAtIndex:1];
  [against(card).menu.delegate menuDidClose:against(card).menu];
  [against(card) sendAction:against(card).action to:against(card).target];
  MVPump(0.05);
  MVCheck(@"changes: shut, the pop-up holds the one it is compared with alone, chosen in it or not", again && [against(card).itemTitles isEqual:@[want[1]]], [against(card).itemTitles componentsJoinedByString:@" | "]);
  NSString *other = asks(sent);
  // the answer of the two before comes late
  [pane show:told(orders(), 4, 3, 3)];
  NSInteger late = MVNetworkComparedRows(pane);
  [pane show:told(orders(), 1, 3, 1)];
  MVCheck(@"changes: another chosen there is asked for, and what is said of the one before is let go", [other isEqual:@"4<2"] && late == 0 && MVNetworkComparedRows(pane) == 3 && [countOn(card) isEqual:@"Changes, 1"], [NSString stringWithFormat:@"%@, %ld rows, %ld rows, %@", other, (long)late, (long)MVNetworkComparedRows(pane), countOn(card)]);
}

/// The next request chosen has its own; one with none before it says so, and what asks for it is off with why.
static void checkNext(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  [sent removeAllObjects];
  choose(pane, @"2");
  NSString *asked = asks(sent);
  NSInteger rows = MVNetworkComparedRows(pane);
  choose(pane, @"3");
  // it opens on a tab with something to read, and says why there as a person goes to this one
  NSString *opens = card.tab;
  MVNetworkChooseTab(card, @"networkChanges");
  [pane show:told(orders(), 0, 1, 2)];
  NSString *none = MVWord(@"No earlier request like it. Choose two in the list to compare them.");
  MVCheck(@"changes: a request chosen after is asked for as its tab shows, and never shows what was said of another", [asked isEqual:@"2<1"] && rows == 0 && [opens isEqual:@"networkResponse"] && [card.shown isEqual:none], [NSString stringWithFormat:@"%@, %ld rows, %@, %@", asked, (long)rows, opens, card.shown]);
  // the parent has the parts of one of the two no more
  choose(pane, @"4");
  NSString *kept = @"Their headers and bodies were not kept, so they cannot be compared. Start a capture with them kept.";
  [pane show:@{@"op": @"network",
               @"compare": @{@"id": @5, @"diff": @4, @"why": kept}}];
  NSString *cannot = card.shown;
  MVCheck(@"changes: two that cannot be compared say why in their place, and no number stands on the tab", [cannot hasSuffix:kept] && MVNetworkComparedRows(pane) == 0 && [countOn(card) isEqual:@"Changes"], [NSString stringWithFormat:@"%@, %@", cannot, countOn(card)]);
  NSString *first = [pane whyOff:@"networkCompare" on:@"1"], *lone = [pane whyOff:@"networkCompare" on:@"3"], *has = [pane whyOff:@"networkCompare" on:@"2"];
  MVCheck(@"changes: Compare with Earlier is off, with why, on one that has none before it", first && [lone isEqual:first] && !has, [NSString stringWithFormat:@"%@ | %@ | %@", first, lone, has]);
  // a key of the menu bar opens it from any other tab
  choose(pane, @"2");
  MVNetworkChooseTab(card, @"networkResponse");
  [pane choose:@"networkCompare"];
  MVCheck(@"changes: Compare with Earlier opens them", [card.tab isEqual:@"networkChanges"], card.tab);
  [pane choose:@"networkRequestWindow"];
  NSWindow *own = pane.requestWindows[@"2"];
  [pane show:told(orders(), 0, 1, 2)];
  NSTableView *rowsIn = (NSTableView *)MVViewNamed(own.contentView, @"networkChangeRows");
  MVCheck(@"changes: a window of its own shows them too", rowsIn.numberOfRows == 4 && MVNetworkComparedRows(pane) == 4, [NSString stringWithFormat:@"%ld, %ld", (long)rowsIn.numberOfRows, (long)MVNetworkComparedRows(pane)]);
  [own close];
  MVPump(0.05);
}

/// One sent again: its row is chosen as it is listed, and opens beside the one it came from, whatever its address became.
static void checkSent(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  choose(pane, @"2");
  MVNetworkChooseTab(card, @"networkResponse");
  NSMutableDictionary *again = [order(6, 70, 200, @"10:02:00.000") mutableCopy];
  again[@"how"] = @"resent";
  again[@"again"] = @2;
  [sent removeAllObjects];
  NSDictionary *went = @{@"op": @"answer",
                         @"name": @"network",
                         @"ok": @YES,
                         @"text": @"Sent again from this Mac",
                         @"id": @2,
                         @"sent": @6};
  [pane show:went];
  NSArray<NSDictionary *> *with = [orders() arrayByAddingObject:again];
  [pane show:listed(with)];
  NSString *tab = card.tab, *asked = asks(sent);
  NSArray *chosen = list.selectedKeys;
  [pane show:told(with, 1, 5, 2)];
  NSString *named = against(card).titleOfSelectedItem;
  MVCheck(@"changes: a request sent again is chosen as it is listed, on what differs from the one it came from", [chosen isEqual:@[@"6"]] && [tab isEqual:@"networkChanges"] && [asked isEqual:@"6<2"] && [named hasPrefix:@"#2, 500, "] && MVNetworkComparedRows(pane) == 4, [NSString stringWithFormat:@"%@ %@ %@ %@", chosen, tab, asked, named]);
  choose(pane, @"3");
  NSString *stays = card.tab;
  // a person who went on to another request before it was listed is not taken from it
  NSMutableDictionary *late = [went mutableCopy];
  late[@"sent"] = @7;
  [pane show:late];
  NSMutableDictionary *seventh = [again mutableCopy];
  seventh[@"id"] = @7;
  [pane show:listed([with arrayByAddingObject:seventh])];
  MVCheck(@"changes: the next request opens on the tab a person was at, and one who went on to another stays there", [stays isEqual:@"networkResponse"] && [list.selectedKeys isEqual:@[@"3"]], [NSString stringWithFormat:@"%@ %@", stays, list.selectedKeys]);
}

/// Two made in one millisecond, as an app sends two at once: the one numbered later is compared with the other.
static void checkAtOnce(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *both = @[order(21, 7, 200, @"10:05:00.000"), order(22, 8, 200, @"10:05:00.000")];
  [pane show:listed(both)];
  [sent removeAllObjects];
  choose(pane, @"22");
  [pane show:detailOf(both[1])];
  NSString *later = asks(sent);
  [sent removeAllObjects];
  choose(pane, @"21");
  [pane show:detailOf(both[0])];
  MVCheck(@"changes: of two made in one millisecond the later numbered is compared with the other, which has none before it", [later isEqual:@"22<21"] && !asks(sent).length, [NSString stringWithFormat:@"%@ | %@", later, asks(sent)]);
}

/// What the menu bar's item that compares is called now.
static NSString *titleOf(MVNetworkPane *pane) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"" action:nil keyEquivalent:@""];
  item.identifier = @"networkCompare";
  [pane validateMenuItem:item];
  return item.title;
}

/// Two chosen are those compared, and one chosen again after them is compared with its own; one that waits for its
/// answer is asked for as that comes.
static void checkTwo(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMutableDictionary *waits = [order(6, 7, 0, @"10:03:00.000") mutableCopy];
  [waits removeObjectForKey:@"status"];
  waits[@"inFlight"] = @YES;
  [pane show:listed([orders() arrayByAddingObject:waits])];
  choose(pane, @"4");
  MVNetworkChooseTab(card, @"networkChanges");
  [sent removeAllObjects];
  [list selectKeys:@[@"3", @"4"]];
  NSString *two = asks(sent), *named = against(card).titleOfSelectedItem, *both = titleOf(pane);
  choose(pane, @"3");
  choose(pane, @"4");
  NSString *back = asks(sent), *one = titleOf(pane);
  MVCheck(@"changes: the menu says Compare with two chosen, and Compare with Earlier with one", [both isEqual:@"Compare"] && [one isEqual:@"Compare with Earlier"], [NSString stringWithFormat:@"%@, %@", both, one]);
  MVCheck(@"changes: two chosen are compared with each other, and one alone with its earlier one again", [two isEqual:@"4<3"] && [named hasPrefix:@"#3, GET /me, 200, "] && [back isEqual:@"4<3 5<4"], [NSString stringWithFormat:@"%@ | %@ | %@", two, named, back]);
  [sent removeAllObjects];
  choose(pane, @"6");
  NSString *flying = card.shown, *none = asks(sent);
  [pane show:listed([orders() arrayByAddingObject:order(6, 7, 200, @"10:03:00.000")])];
  MVCheck(@"changes: one that waits for its answer says so, and is compared as that comes", [flying isEqual:MVWord(@"No response yet")] && !none.length && [asks(sent) isEqual:@"6<4"], [NSString stringWithFormat:@"%@ | %@ | %@", flying, none, asks(sent)]);
  // one asked while the earlier still waited for its answer
  [pane show:listed([orders() arrayByAddingObjectsFromArray:@[waits, order(7, 7, 200, @"10:04:00.000")]])];
  [sent removeAllObjects];
  choose(pane, @"7");
  NSString *early = asks(sent);
  NSArray<NSDictionary *> *answered = [orders() arrayByAddingObjectsFromArray:@[order(6, 7, 200, @"10:03:00.000"), order(7, 7, 200, @"10:04:00.000")]];
  [pane show:listed(answered)];
  NSString *late = asks(sent);
  NSMenu *held = opened(card).menu;
  [pane show:listed([answered arrayByAddingObject:order(8, 7, 200, @"10:05:00.000")])];
  MVCheck(@"changes: an earlier one that waited is compared once it has its answer", [early isEqual:@"7<6"] && [late isEqual:@"7<6 7<6"] && [asks(sent) isEqual:late], asks(sent));
  // a person may have it open as the next requests come
  MVCheck(@"changes: the pop-up's list stands as the requests are listed again, where it holds the same", against(card).menu == held && held.numberOfItems == 5, [NSString stringWithFormat:@"%d, %ld", against(card).menu == held, (long)held.numberOfItems]);
  shut(against(card));
  choose(pane, @"6");
  [sent removeAllObjects];
  [pane choose:@"networkReal"];
  NSString *real = asks(sent);
  [pane choose:@"networkReal"];
  MVCheck(@"changes: real values shown, or hidden again, are asked for", [real isEqual:@"6<4 real"] && [asks(sent) isEqual:@"6<4 real 6<4"], asks(sent));
  [opened(card) selectItemAtIndex:1];
  [against(card) sendAction:against(card).action to:against(card).target];
  shut(against(card));
  NSString *mine = asks(sent).copy;
  mine = [mine componentsSeparatedByString:@" "].lastObject;
  [sent removeAllObjects];
  [pane choose:@"networkReal"];
  [pane choose:@"networkReal"];
  NSString *then = asks(sent), *want = [NSString stringWithFormat:@"%@ real %@", mine, mine];
  MVCheck(@"changes: the one a person chose to compare with stays as real values go off", ![mine isEqual:@"6<4"] && [then isEqual:want], [NSString stringWithFormat:@"%@, then %@", mine, then]);
}

/// A problem stands beside the last of its endpoint that worked, and not beside another that failed as it did; and the
/// answer of that one is given to it by a rule.
static void checkWorked(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSArray<NSDictionary *> *tries = @[order(31, 7, 200, @"11:00:00.000"), order(32, 8, 200, @"11:00:10.000"), order(33, 9, 401, @"11:00:20.000"), order(34, 9, 500, @"11:00:30.000"), order(35, 9, 200, @"11:00:40.000")];
  [pane show:listed(tries)];
  [sent removeAllObjects];
  choose(pane, @"34");
  [pane show:detailOf(tries[3])];
  MVNetworkChooseTab(card, @"networkChanges");
  [pane show:told(tries, 1, 3, 2)];
  [pane.home layoutIfNeeded];
  NSString *asked = asks(sent), *names = [opened(card).itemTitles componentsJoinedByString:@" | "];
  shut(against(card));
  NSTextField *words = (NSTextField *)MVViewNamed(card, @"networkAgainstWords"), *line = (NSTextField *)MVViewNamed(card, @"networkSummary");
  NSButton *like = MVFindControl(card, @"networkAnswerLike");
  NSString *why = words.stringValue, *title = like.title;
  MVCheck(@"changes: a problem is compared with the last one like it that worked, which its words say, and the rest follow, the latest first", [asked isEqual:@"34<32"] && [names isEqual:@"#32, 200, 20 s before | #33, 401, 10 s before | #31, 200, 30 s before"] && [why isEqual:@"Last that worked"] && [line.stringValue isEqual:@"#32 → #34 · 200 → 500"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", asked, names, why, line.stringValue]);
  BOOL stands = MVStands(like, card);
  [like performClick:nil];
  NSDictionary *rule = @{@"op": @"control",
                         @"name": @"networkMockFrom",
                         @"id": @34,
                         @"like": @32};
  MVCheck(@"changes: a button makes a rule that answers it as that one was", stands && [title isEqual:@"Answer It Yourself…"] && [like.toolTip isEqual:@"Opens a rule that answers as #32 was answered"] && [sent.lastObject isEqual:rule], [NSString stringWithFormat:@"%@ %@", title, sent.lastObject]);
  [opened(card) selectItemAtIndex:1];
  [against(card) sendAction:against(card).action to:against(card).target];
  shut(against(card));
  [pane show:told(tries, 2, 3, 2)];
  NSString *other = words.stringValue;
  BOOL gone = !MVStands(like, card);
  choose(pane, @"35");
  [pane show:told(tries, 3, 4, 2)];
  NSString *after = asks(sent);
  MVCheck(@"changes: beside one that failed too there is none to give, and one that worked is compared with the one before it", gone && [other isEqual:@"Compared with"] && [after hasSuffix:@"34<33 35<34"] && [words.stringValue isEqual:@"Compared with"] && !MVStands(like, card), [NSString stringWithFormat:@"%@ | %@ | %@", other, after, words.stringValue]);
}

void MVCheckNetworkChanges(void) {
  MVNetworkPane *pane = [[MVNetworkPane alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth - 32, 640)];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  [pane show:listed(orders())];
  checkWhich(pane, sent);
  checkNext(pane, sent);
  checkSent(pane, sent);
  checkTwo(pane, sent);
  checkAtOnce(pane, sent);
  checkWorked(pane, sent);
  MVNetworkChooseTab([pane valueForKey:@"_detailView"], @"networkResponse");
  [pane leaveHome];
}
