// What each request of the Network window came after: the line of its card that says what was done on the device right
// before it, and the list under a row for each such act, what the app asks on a timer and on its own last.
#import "Activity.h"
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "NetworkScope.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static const double kAt = 1790330400000;

static NSDictionary *asked(NSInteger number, NSString *path, NSInteger status, NSDictionary *more) {
  NSMutableDictionary *e = [MVNetworkRequest(number, @"GET", [@"https://api.test" stringByAppendingString:path], status, 40) mutableCopy];
  [e addEntriesFromDictionary:more];
  return e;
}

/// A capture's list as the parent tells it: a start, an agent's tap, a person's own, and a request asked every 5 s.
static NSDictionary *told(void) {
  NSMutableDictionary *m = [MVNetworkProbing(@[
    asked(0, @"/config", 200, @{}),
    asked(1, @"/orders", 201, @{@"act": @7,
                                @"actMs": @120}),
    asked(2, @"/status", 200, @{@"everyMs": @5000}),
    asked(3, @"/stock", 503, @{@"act": @7,
                               @"actMs": @1840}),
    asked(4, @"/feed", 200, @{@"act": @9,
                              @"actMs": @60}),
    asked(5, @"/status", 200, @{@"everyMs": @5000}),
  ]) mutableCopy];
  m[@"acts"] = @[@{@"id": @7,
                   @"at": @(kAt),
                   @"said": @"Tapped Place order",
                   @"client": @"Test Client"},
                 @{@"id": @9,
                   @"at": @(kAt + 9000),
                   @"said": @"You tapped",
                   @"you": @YES}];
  return m;
}

/// The rows as they stand: a group's words after `-`, or `+` where it is closed, and a request's number.
static NSString *stands(MVNetworkTable *list) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (MVRow *row in list.shown) [said addObject:row.header ? [NSString stringWithFormat:@"%@%@", row.closed ? @"+" : @"-", row.line] : [@"#" stringByAppendingString:row.key]];
  return [said componentsJoinedByString:@" "];
}

static NSString *drawn(MVNetworkTable *list, NSString *words) {
  for (NSUInteger at = 0; at < list.shown.count; at++) {
    MVNetworkGroupCell *cell = [list.shown[at].line isEqual:words] ? [list.tableView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES] : nil;
    if ([cell isKindOfClass:MVNetworkGroupCell.class]) return cell.words;
  }
  return @"none";
}

static void checkGroups(MVNetworkPane *pane, MVNetworkTable *list) {
  NSString *flat = [[list.shown valueForKey:@"key"] componentsJoinedByString:@" "];
  [pane choose:@"networkByAct"];
  MVScopeMenu *menu = (MVScopeMenu *)MVFindControl(pane, @"networkGroupOf");
  NSString *grouped = stands(list);
  MVCheck(@"came: grouped by action, the requests stand under what was done before them, in that order, then those on a timer and on their own", [flat isEqual:@"0 1 2 3 4 5"] && [grouped isEqual:@"-Tapped Place order #1 #3 -You tapped #4 -On a Timer #2 #5 -On Its Own #0"] && [menu.title isEqual:@"Group: Action"], [@[flat, grouped, menu.title] componentsJoinedByString:@" | "]);
  NSString *tap = [@[@"Tapped Place order", MVFormat(@"%@ failed", @[@"1"]), MVFormat(@"%@ requests", @[@"2"]), [NSString stringWithFormat:@"Test Client · %@", MVClockOf(kAt)]] componentsJoinedByString:@"|"];
  NSString *own = [@[@"You tapped", @"", MVFormat(@"%@ request", @[@"1"]), MVClockOf(kAt + 9000)] componentsJoinedByString:@"|"];
  NSString *timer = [@[@"On a Timer", @"", MVFormat(@"%@ requests", @[@"2"])] componentsJoinedByString:@"|"];
  MVCheck(@"came: an action's row says who did it and when, how many requests came after it and how many of them failed", [drawn(list, @"Tapped Place order") isEqual:tap] && [drawn(list, @"You tapped") isEqual:own] && [drawn(list, @"On a Timer") isEqual:timer], [@[drawn(list, @"Tapped Place order"), drawn(list, @"You tapped"), drawn(list, @"On a Timer")] componentsJoinedByString:@" ; "]);
  NSString *says = list.shown[0].says, *want = [@[@"Tapped Place order", @"Test Client", MVClockOf(kAt), MVFormat(@"%@ requests", @[@"2"]), MVFormat(@"%@ failed", @[@"1"])] componentsJoinedByString:@", "];
  MVCheck(@"came: a screen reader hears all of an action's row in words", [says isEqual:want], says);
  MVCheckNetworkGroupsHigh(list, @"and under each action");
  [list turnGroup:list.shown[0].title];
  NSString *closed = stands(list);
  [pane choose:@"networkSortMs"];
  [pane choose:@"networkSortAt"];
  [pane show:told()];
  NSString *kept = stands(list);
  [list turnGroup:list.shown[0].title];
  MVCheck(@"came: an action's row closes over its requests, and stays closed as the list is told again", [closed isEqual:@"+Tapped Place order -You tapped #4 -On a Timer #2 #5 -On Its Own #0"] && [kept isEqual:closed] && [stands(list) isEqual:grouped], [@[closed, kept, stands(list)] componentsJoinedByString:@" | "]);
}

/// What the card says of the request chosen: its line of what came before it, or none.
static NSString *cardSays(MVNetworkPane *pane, NSString *key) {
  [pane chooseRequest:key];
  MVPump(0.02);
  NSTextField *line = (NSTextField *)MVFindNamed([pane valueForKey:@"_detailView"], @"networkCame");
  return !line ? @"no line" : line.hidden ? @"none"
                                          : line.stringValue;
}

static void checkCard(MVNetworkPane *pane) {
  NSArray<NSString *> *said = @[cardSays(pane, @"1"), cardSays(pane, @"3"), cardSays(pane, @"4"), cardSays(pane, @"2"), cardSays(pane, @"0")];
  NSArray<NSString *> *want = @[@"Tapped Place order, 120 ms before · Test Client", @"Tapped Place order, 1.84 s before · Test Client", @"You tapped, 60 ms before", @"The app asks for it on a timer, about every 5 s", @"none"];
  MVCheck(@"came: a request's card says what was done right before it, how long before and by whom, or that the app asks for it on a timer", [said isEqual:want], [said componentsJoinedByString:@" | "]);
  // its parts come after its row did, and know nothing of the act
  [pane chooseRequest:@"1"];
  [pane show:@{@"op": @"network",
               @"detail": @{@"id": @1, @"lines": @[], @"request": MVNetworkRequest(1, @"GET", @"https://api.test/orders", 201, 40), @"kept": @YES}}];
  MVPump(0.02);
  NSTextField *line = (NSTextField *)MVFindNamed([pane valueForKey:@"_detailView"], @"networkCame");
  MVCheck(@"came: the line stays as the request's headers and bodies come, and its tooltip says that time alone ties the two", [line.stringValue isEqual:want[0]] && !line.hidden && [line.toolTip isEqual:MVWord(@"The last thing done on the device before this request began. Only the time ties the two.")], [NSString stringWithFormat:@"%@ | %@", line.stringValue, line.toolTip]);
  [pane openRequest:@"3"];
  id open = ((NSDictionary *)[pane valueForKey:@"_windows"])[@"3"];
  NSTextField *apart = (NSTextField *)MVFindNamed([open valueForKey:@"card"], @"networkCame");
  MVCheck(@"came: a request opened in a window of its own says it there from the start", !apart.hidden && [apart.stringValue isEqual:want[1]], apart.stringValue);
  [(NSWindow *)[open valueForKey:@"window"] close];
  MVTestTurkish(YES);
  NSArray<NSString *> *turkish = @[cardSays(pane, @"3"), cardSays(pane, @"4"), cardSays(pane, @"2")];
  MVTestTurkish(NO);
  MVCheck(@"came: the same in Turkish", [turkish isEqual:@[@"Place order öğesine dokunuldu, 1,84 s önce · Test Client", @"Dokundunuz, 60 ms önce", @"Uygulama bunu bir zamanlayıcıyla, yaklaşık 5 s arayla istiyor"]], [turkish componentsJoinedByString:@" | "]);
}

/// A request the list keeps past the latest it is told still knows its act; and a capture begun anew knows none of them.
static void checkKept(MVNetworkPane *pane, MVNetworkTable *list) {
  [pane chooseRequest:@"1"];
  NSMutableDictionary *next = [told() mutableCopy];
  next[@"entries"] = @[asked(8, @"/later", 200, @{@"act": @9,
                                                  @"actMs": @9000})];
  next[@"acts"] = @[told()[@"acts"][1]];
  next[@"total"] = @7;
  [pane show:next];
  NSString *kept = stands(list);
  next[@"since"] = @([next[@"since"] doubleValue] + 60000);
  next[@"entries"] = @[asked(0, @"/first", 200, @{})];
  next[@"acts"] = nil;
  next[@"total"] = @1;
  [pane show:next];
  MVCheck(@"came: a request kept past the latest told stays under its action, and a new capture has none of the one before", [kept isEqual:@"-Tapped Place order #1 -You tapped #8"] && [stands(list) isEqual:@"-On Its Own #0"], [@[kept, stands(list)] componentsJoinedByString:@" | "]);
}

/// A HAR says nothing of what was done on a device: its list stands with no groups under an action.
static void checkFile(MVNetworkPane *pane, MVNetworkTable *list) {
  [pane show:@{@"op": @"network",
               @"har": @"shop.har",
               @"entries": @[asked(1, @"/a", 200, @{}), asked(2, @"/b", 200, @{})]}];
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(menuChosen:) keyEquivalent:@""];
  item.identifier = @"networkByAct";
  BOOL offered = [pane validateMenuItem:item];
  MVCheck(@"came: a HAR's list has no actions to stand under, and its menu does not offer them", [stands(list) isEqual:@"#1 #2"] && !offered, [NSString stringWithFormat:@"%@, offered %d", stands(list), offered]);
}

void MVCheckNetworkCame(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:told()];
  MVPump(0.05);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  checkGroups(pane, list);
  checkCard(pane);
  checkKept(pane, list);
  checkFile(pane, list);
  [pane leaveHome];
}
