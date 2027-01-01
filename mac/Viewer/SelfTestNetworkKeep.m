// What a person keeps of the Network window's requests: Space and the deed that keep them and let them go, the mark and
// the words a row has for it, those the list has no room for, the chip that shows them alone, and the requests chosen
// saved as a HAR of their own.
#import "NetworkPane.h"
#import "NetworkScope.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Toast.h"
#import "Words.h"

/// Requests as a capture lists them, by their numbers, the last of them under way.
static NSArray<NSDictionary *> *asked(NSInteger from, NSInteger to) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSInteger id = from; id <= to; id++) [all addObject:MVNetworkRequest(id, @"GET", [NSString stringWithFormat:@"https://api.test/v1/orders/%ld", (long)id], id % 4 ? 200 : 500, 20)];
  NSMutableDictionary *last = [all.lastObject mutableCopy];
  last[@"inFlight"] = @YES;
  last[@"status"] = @0;
  all[all.count - 1] = last;
  return all;
}

/// A list told, with those kept and those of them it has no room for.
static NSDictionary *told(NSArray<NSDictionary *> *entries, NSArray<NSNumber *> *pins, NSArray<NSDictionary *> *past, NSUInteger total) {
  NSMutableDictionary *m = [MVNetworkProbing(entries) mutableCopy];
  m[@"since"] = @1766600000000;
  m[@"total"] = @(total);
  if (pins.count) {
    m[@"pins"] = pins;
    m[@"past"] = past;
  }
  return m;
}

static NSString *keys(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
}

/// The keys of the rows whose path has the mark of one kept.
static NSString *marked(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSInteger path = [list.tableView columnWithIdentifier:@"path"];
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (NSUInteger at = 0; at < list.shown.count; at++) {
    MVNetworkCell *cell = list.shown[at].header ? nil : [list.tableView viewAtColumn:path row:(NSInteger)at makeIfNecessary:YES];
    if (cell.kept) [all addObject:list.shown[at].key];
  }
  return [all componentsJoinedByString:@" "];
}

static NSString *heardOf(MVNetworkPane *pane, NSString *key) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSUInteger at = [[list.shown valueForKey:@"key"] indexOfObject:key];
  return at == NSNotFound ? @"no row" : [list.tableView rowViewAtRow:(NSInteger)at makeIfNecessary:YES].accessibilityLabel;
}

static void space(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list.tableView keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:pane.home.windowNumber context:nil characters:@" " charactersIgnoringModifiers:@" " isARepeat:NO keyCode:49]];
}

/// A row's menu as it opens on a row, and its item of that name.
static NSMenuItem *itemOf(MVNetworkPane *pane, NSString *key, NSString *name) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMenu *menu = list.rowMenu;
  [pane.home layoutIfNeeded];
  NSEvent *right = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:[list pointOfRow:[[list.rows valueForKey:@"key"] indexOfObject:key]] modifierFlags:0 timestamp:0 windowNumber:pane.home.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  [list.tableView menuForEvent:right];
  [(id<NSMenuDelegate>)pane menuNeedsUpdate:menu];
  [list.tableView didCloseMenu:menu withEvent:right];
  for (NSMenuItem *item in menu.itemArray)
    if ([item.identifier isEqual:name]) {
      item.enabled = [pane validateMenuItem:item];
      return item;
    }
  return nil;
}

static NSString *sentOf(NSArray<NSDictionary *> *sent) {
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (NSDictionary *m in sent)
    if ([@[@"networkPin", @"networkSave", @"networkApi"] containsObject:m[@"name"]]) [all addObject:[NSString stringWithFormat:@"%@ %@%@", m[@"name"], [m[@"ids"] componentsJoinedByString:@","], m[@"on"] ? [m[@"on"] boolValue] ? @" on" : @" off" : @""]];
  return [all componentsJoinedByString:@" | "];
}

static void checkSpace(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:told(asked(5, 10), nil, nil, 9)];
  [list selectKeys:@[@"6", @"8"]];
  [sent removeAllObjects];
  space(pane);
  NSString *kept = sentOf(sent);
  // the parent's answer, by itself: the list it told last stands
  [pane show:@{@"op": @"network",
               @"pins": @[@6, @8],
               @"past": @[]}];
  MVPump(0.02);
  NSString *marks = marked(pane), *says = heardOf(pane, @"8");
  BOOL runs = [[pane valueForKey:@"_capturing"] isEqual:@"probe"] && [keys(pane) isEqual:@"5 6 7 8 9 10"];
  MVCheck(@"keep: Space keeps the requests chosen, each has its mark at the end of its path, and it is said", [kept isEqual:@"networkPin 6,8 on"] && [marks isEqual:@"6 8"] && [says containsString:MVWord(@"pinned")] && ![heardOf(pane, @"7") containsString:MVWord(@"pinned")] && runs, [@[kept, marks, says, keys(pane)] componentsJoinedByString:@" | "]);
  [sent removeAllObjects];
  [list selectKeys:@[@"6", @"7"]];
  space(pane);
  [list selectKeys:@[@"6", @"8"]];
  space(pane);
  [list selectKey:nil];
  space(pane);
  MVCheck(@"keep: where one chosen is not kept Space keeps all, where all are it lets them go, and with none chosen it does nothing", [sentOf(sent) isEqual:@"networkPin 6,7 on | networkPin 6,8 off"], sentOf(sent));
}

static void checkMenu(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:told(asked(5, 10), @[@6, @8], @[], 9)];
  [list selectKeys:@[@"5", @"7", @"10"]];
  [sent removeAllObjects];
  NSMenuItem *keep = itemOf(pane, @"7", @"networkPin");
  NSString *all = [NSString stringWithFormat:@"%@ [%@]", keep.title, keep.keyEquivalent];
  [NSApp sendAction:keep.action to:keep.target from:keep];
  NSMenuItem *one = itemOf(pane, @"6", @"networkPin");
  NSString *other = one.title;
  [NSApp sendAction:one.action to:one.target from:one];
  MVCheck(@"keep: a row's menu keeps every request chosen where it is one of them, and it alone where not, and says when it lets go", [all isEqual:[MVWord(@"Pin") stringByAppendingString:@" [ ]"]] && [other isEqual:MVWord(@"Unpin")] && [sentOf(sent) isEqual:@"networkPin 5,7,10 on | networkPin 6 off"], [@[all, other, sentOf(sent)] componentsJoinedByString:@" | "]);
  [sent removeAllObjects];
  NSMenuItem *save = itemOf(pane, @"7", @"networkSaveSome");
  BOOL offered = save.enabled;
  [NSApp sendAction:save.action to:save.target from:save];
  NSMenuItem *flying = itemOf(pane, @"10", @"networkSaveSome");
  // one of those chosen has ended, and is saved without the one under way
  BOOL some = flying.enabled;
  [list selectKeys:@[@"10"]];
  NSMenuItem *alone = itemOf(pane, @"10", @"networkSaveSome");
  MVCheck(@"keep: Save as HAR… saves those chosen by their numbers, and is off where none of them has ended", offered && [sentOf(sent) isEqual:@"networkSave 5,7,10"] && some && !alone.enabled && [alone.toolTip isEqual:MVWord(@"No response yet")] && [save.keyEquivalent isEqual:@"s"] && save.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagShift), [NSString stringWithFormat:@"%d %d %d %@ %@", offered, some, alone.enabled, alone.toolTip, sentOf(sent)]);
  NSMenuItem *bare = itemOf(pane, @"10", @"networkApi");
  [list selectKeys:@[@"5", @"7"]];
  [sent removeAllObjects];
  NSMenuItem *api = itemOf(pane, @"7", @"networkApi");
  [NSApp sendAction:api.action to:api.target from:api];
  MVCheck(@"keep: Save as OpenAPI… asks for the endpoints of those chosen, and is off as Save as HAR… is", api.enabled && [sentOf(sent) isEqual:@"networkApi 5,7"] && !bare.enabled && [bare.toolTip isEqual:MVWord(@"No response yet")], [NSString stringWithFormat:@"%@ %@", sentOf(sent), bare.toolTip]);
  NSArray<NSString *> *told = @[@"OpenAPI saved: 1 endpoint", @"OpenAPI saved: 12 endpoints", @"OpenAPI saved: 1 endpoint. Requests left out: 2", @"OpenAPI saved: 12 endpoints. Requests left out: 2", @"An OpenAPI file can hold none of these requests", @"At most 1,000 requests can be saved as OpenAPI together"];
  NSMutableArray<NSString *> *english = [NSMutableArray array];
  MVTestTurkish(YES);
  for (NSString *one in told)
    if ([MVSentence(one) isEqual:one]) [english addObject:one];
  MVTestTurkish(NO);
  MVCheck(@"keep: what is said of it is said in Turkish too", !english.count, [english componentsJoinedByString:@" | "]);
}

/// The card's own button for it, beside the list and in a window of its own, which acts on its request alone.
static void checkCard(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:told(asked(5, 10), nil, nil, 9)];
  [list selectKey:@"6"];
  [pane showDetail:@"6"];
  NSView *card = [pane valueForKey:@"_detailView"];
  NSButton *keep = (NSButton *)MVFindNamed(card, @"networkPin");
  NSString *before = [NSString stringWithFormat:@"%@ [%@]", keep.title, keep.toolTip];
  [sent removeAllObjects];
  [keep performClick:nil];
  NSString *asks = sentOf(sent);
  [pane show:@{@"op": @"network",
               @"pins": @[@6],
               @"past": @[]}];
  MVPump(0.02);
  NSString *after = [NSString stringWithFormat:@"%@ [%@]", keep.title, keep.toolTip];
  [list selectKey:@"7"];
  [pane showDetail:@"7"];
  NSString *next = keep.title;
  NSString *offers = [NSString stringWithFormat:@"%@ [%@]", MVWord(@"Pin"), MVWord(@"Pin")], *holds = [NSString stringWithFormat:@"%@ [%@]", MVWordFor(@"Pinned", @"request"), MVWord(@"Unpin")];
  MVCheck(@"keep: the card has a button that keeps its request, says when it is kept, and lets it go", MVStands(keep, pane) && [before isEqual:offers] && [asks isEqual:@"networkPin 6 on"] && [after isEqual:holds] && [next isEqual:MVWord(@"Pin")], [@[before, asks, after, next] componentsJoinedByString:@" | "]);
  [list selectKeys:@[@"6", @"8"]];
  [pane openRequest:@"6"];
  id own = ((NSDictionary *)[pane valueForKey:@"_windows"])[@"6"];
  NSButton *there = (NSButton *)MVFindNamed([own valueForKey:@"card"], @"networkPin");
  NSString *kept = there.title;
  [sent removeAllObjects];
  [there performClick:nil];
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(deedChosen:) keyEquivalent:@""];
  item.identifier = @"networkPin";
  [(id<NSMenuItemValidation>)own validateMenuItem:item];
  MVCheck(@"keep: in a window of its own a request is kept and let go alone, whatever is chosen in the list", [kept isEqual:MVWordFor(@"Pinned", @"request")] && [sentOf(sent) isEqual:@"networkPin 6 off"] && [item.title isEqual:MVWord(@"Unpin")], [@[kept ?: @"no button", sentOf(sent), item.title] componentsJoinedByString:@" | "]);
  [(NSWindow *)[own valueForKey:@"window"] close];
  MVPump(0.02);
  [list selectKey:nil];
  [pane showDetail:nil];
}

/// What was kept stands past the latest the list holds, where it began, and goes as it is let go; the count of the
/// whole is the parent's.
static void checkPast(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  // one chosen stays listed past the latest for being chosen
  [list selectKey:nil];
  NSArray<NSDictionary *> *old = asked(2, 4);
  [pane show:told(asked(100, 105), @[@2, @3, @104], @[old[0], old[1]], 104)];
  NSString *all = keys(pane), *marks = marked(pane), *note = pane.note;
  MVScopeChip *chip = (MVScopeChip *)MVViewNamed(pane, @"networkKept");
  // in a window with no room for the sidebar, which has a row in its place
  NSSize was = pane.home.contentView.frame.size;
  [pane.home setContentSize:NSMakeSize(1040, was.height)];
  BOOL stands = MVStands(chip, pane) && [chip.count isEqual:@"3"];
  [chip performClick:nil];
  NSString *alone = keys(pane), *count = pane.note;
  [chip performClick:nil];
  MVCheck(@"keep: what is kept stands past the latest the list holds, and a chip counts all of it and shows it alone", [all isEqual:@"2 3 100 101 102 103 104 105"] && [marks isEqual:@"2 3 104"] && [note containsString:@"6"] && stands && [alone isEqual:@"2 3 104"] && [count isEqual:@"3 of 105 match"] && [keys(pane) isEqual:all], [@[all, marks, note ?: @"", alone, count ?: @"", chip.count ?: @"no count"] componentsJoinedByString:@" | "]);
  [pane.home setContentSize:was];
  // the one a person reads stays till they choose another, let go or not
  [list selectKey:@"2"];
  [pane showDetail:@"2"];
  [pane show:@{@"op": @"network",
               @"pins": @[@104],
               @"past": @[]}];
  MVPump(0.02);
  NSString *left = keys(pane), *still = marked(pane);
  [pane show:told(asked(100, 105), nil, nil, 104)];
  [pane.home layoutIfNeeded];
  MVCheck(@"keep: let go, it leaves the list unless it is the one open, and a list told with none kept has no mark and no chip", [left isEqual:@"2 100 101 102 103 104 105"] && [still isEqual:@"104"] && !marked(pane).length && MVViewNamed(pane, @"networkKept").hidden, [@[left, still, marked(pane)] componentsJoinedByString:@" | "]);
  [list selectKey:nil];
  [pane showDetail:nil];
}

/// A HAR file has its own, for as long as it is open; and what counts packets by host has none to keep.
static void checkWhere(MVNetworkPane *pane) {
  [pane show:told(asked(1, 5), @[@1, @2], @[], 4)];
  [pane show:@{@"op": @"network",
               @"har": @"ci.har",
               @"total": @4,
               @"entries": [asked(0, 4) subarrayWithRange:NSMakeRange(0, 4)]}];
  BOOL none = !marked(pane).length;
  [pane show:@{@"op": @"network",
               @"pins": @[@0]}];
  MVPump(0.02);
  NSString *inFile = marked(pane), *of = pane.home.title;
  BOOL offered = ![pane whyOff:@"networkPin" on:@"1"] && ![pane whyOff:@"networkSaveSome" on:@"1"];
  MVCheck(@"keep: a HAR file has its own kept requests, and none of the capture's", none && [inFile isEqual:@"0"] && [of isEqual:@"ci.har"] && offered, [NSString stringWithFormat:@"%d | %@ | %@ | %d", none, inFile, of, offered]);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"kept": @YES,
               @"bodies": @YES,
               @"total": @4,
               @"entries": [asked(1, 5) subarrayWithRange:NSMakeRange(0, 4)],
               @"pins": @[@3],
               @"past": @[]}];
  BOOL stopped = ![pane whyOff:@"networkPin" on:@"1"] && ![pane whyOff:@"networkSaveSome" on:@"1"] && [marked(pane) isEqual:@"3"];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"kept": @NO,
               @"total": @4,
               @"entries": [asked(1, 5) subarrayWithRange:NSMakeRange(0, 4)]}];
  NSString *gone = [pane whyOff:@"networkPin" on:@"1"], *lost = [pane whyOff:@"networkSaveSome" on:@"1"];
  MVCheck(@"keep: a stopped capture keeps too while its requests are held here, and one that is not says why it cannot", stopped && [gone isEqual:@"Requires an active capture"] && [lost isEqual:gone], [NSString stringWithFormat:@"%d %@ %@", stopped, gone, lost]);
}

static NSString *namesIn(NSArray<NSDictionary *> *sent) {
  return [[sent valueForKey:@"name"] componentsJoinedByString:@" "];
}

/// A new capture numbers its requests anew, so what was kept of the last one goes: it starts at once, and what is said of
/// it still saves them.
static void checkStart(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMutableDictionary *stopped = [@{@"op": @"network",
                                    @"capturing": @NO,
                                    @"was": @"probe",
                                    @"ways": @[@"probe"],
                                    @"kept": @YES,
                                    @"bodies": @YES,
                                    @"total": @4,
                                    @"entries": [asked(1, 5) subarrayWithRange:NSMakeRange(0, 4)],
                                    @"pins": @[@2, @3],
                                    @"past": @[]} mutableCopy];
  [pane show:stopped];
  [sent removeAllObjects];
  [pane choose:@"networkGo"];
  MVPump(0.05);
  BOOL starts = [namesIn(sent) isEqual:@"networkStart"] && !pane.home.attachedSheet;
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Capture started",
               @"undo": @8,
               @"undoes": @"networkStart"}];
  MVToastView *toast = MVToastOf(pane.home);
  NSString *said = toast.words, *title = toast.action.title;
  BOOL undoes = pane.home.undoManager.canUndo && [pane.home.undoManager.undoActionName isEqual:MVWord(@"Save…")];
  [toast.action performClick:nil];
  MVCheck(@"keep: a new capture starts at once, and what is said of it still saves the requests kept of the last one", starts && [said isEqual:MVFormat(@"Capture started. The %@ requests you pinned are no longer in the list.", @[@"2"])] && [title isEqual:MVWord(@"Save…")] && !undoes && [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                                                                                                                                                                                                           @"name": @"undo",
                                                                                                                                                                                                                                                                                                                           @"id": @8})],
          [NSString stringWithFormat:@"%@ | “%@” [%@] | %@", namesIn(sent), said, title, sent.lastObject]);
  [stopped removeObjectsForKeys:@[@"pins", @"past"]];
  [pane show:stopped];
  [sent removeAllObjects];
  [pane choose:@"networkGo"];
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Capture started"}];
  MVCheck(@"keep: with none kept nothing more is said of it than that it started", [namesIn(sent) isEqual:@"networkStart"] && !MVToastOf(pane.home), namesIn(sent));
}

void MVCheckNetworkKeep(void) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  MVPump(0.05);
  checkSpace(pane, sent);
  checkMenu(pane, sent);
  checkCard(pane, sent);
  checkPast(pane);
  checkWhere(pane);
  checkStart(pane, sent);
  [pane leaveHome];
}
