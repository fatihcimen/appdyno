// The conditions of the Network window's list: asked from the scope bar's menus, the menu bar and a field of a card,
// each in its form and its chip, judged by the parent over the whole capture, kept under a name in the sidebar with no
// value a capture hides, and all of it within the window in either language.
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "NetworkSources.h"
#import "NetworkWhere.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSArray<NSDictionary *> *asked(void) {
  return @[MVNetworkRequest(1, @"GET", @"https://api.test/a", 200, 5), MVNetworkRequest(2, @"GET", @"https://api.test/b", 404, 900), MVNetworkRequest(3, @"POST", @"https://pay.test/pay", 503, 1500)];
}

/// A window with those requests, which keeps in `finds` what it looks for.
static MVNetworkPane *opened(NSMutableArray<NSDictionary *> *_Nullable finds) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(NSDictionary *message) {
    if ([message[@"name"] isEqual:@"networkFind"]) [finds addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 760)];
  [pane show:MVNetworkProbing(asked())];
  MVPump(0.05);
  return pane;
}

static MVNetworkWhereBar *barOf(MVNetworkPane *pane) {
  return [pane valueForKey:@"_conditions"];
}

/// The window of a form that is open, by a part of it.
NSView *MVNetworkFormPart(NSString *name) {
  for (NSWindow *window in NSApp.windows) {
    NSView *part = window.isVisible ? MVFindNamed(window.contentView, name) : nil;
    if (part && !part.isHiddenOrHasHiddenAncestor) return part;
  }
  return nil;
}

static void type(NSString *name, NSString *words) {
  NSTextField *field = (NSTextField *)MVNetworkFormPart(name);
  field.stringValue = words;
  [(id<NSTextFieldDelegate>)field.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:field]];
}

static void pick(NSString *name, NSString *value) {
  NSPopUpButton *choice = (NSPopUpButton *)MVNetworkFormPart(name);
  [choice selectItemAtIndex:[choice indexOfItemWithRepresentedObject:value]];
  [choice sendAction:choice.action to:choice.target];
}

static void press(NSString *name) {
  [(NSButton *)MVNetworkFormPart(name) performClick:nil];
  MVPump(0.05);
}

/// What the parent answers: the requests that fit, and the conditions as they may be kept.
static void answer(MVNetworkPane *pane, NSDictionary *_Nullable find, NSArray<NSNumber *> *fits, NSArray *_Nullable safe) {
  NSMutableDictionary *told = [MVNetworkProbing(asked()) mutableCopy];
  NSDictionary *where = find[@"where"];
  if (where) {
    told[@"sought"] = @{@"where": where};
    told[@"fits"] = fits;
    told[@"safe"] = safe ?: where[@"of"];
    told[@"matched"] = @(fits.count);
  }
  [pane show:told];
}

static NSMenuItem *last(MVScopeMenu *menu, NSString *name) {
  [menu.list.delegate menuNeedsUpdate:menu.list];
  for (NSMenuItem *item in menu.list.itemArray)
    if ([item.identifier isEqual:name]) return item;
  return nil;
}

static void checkAsked(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *finds) {
  MVNetworkWhereBar *bar = barOf(pane);
  MVScopeMenu *filter = (MVScopeMenu *)MVFindNamed(pane, @"networkFilterOf"), *status = (MVScopeMenu *)MVFindNamed(pane, @"networkStatusOf");
  NSMenuItem *general = last(filter, @"networkCondition"), *ofStatus = last(status, @"networkCondition");
  MVCheck(@"conditions: the bar's menus end in one more, and with none asked there is no row of them", bar.hidden && [general.title isEqual:@"Add Condition…"] && !general.representedObject && [ofStatus.representedObject isEqual:@"status"], [NSString stringWithFormat:@"%d, %@, %@", bar.hidden, general.title, ofStatus.representedObject]);
  [NSApp sendAction:ofStatus.action to:ofStatus.target from:ofStatus];
  NSButton *set = (NSButton *)MVNetworkFormPart(@"networkWhereSet");
  NSPopUpButton *field = (NSPopUpButton *)MVNetworkFormPart(@"networkWhereField");
  BOOL waits = set && !set.enabled && [field.titleOfSelectedItem isEqual:@"Status"];
  type(@"networkWhereValue", @"wrong");
  NSString *why = ((NSTextField *)MVNetworkFormPart(@"networkWhereWrong")).stringValue;
  BOOL off = !set.enabled;
  type(@"networkWhereValue", @"5xx");
  MVCheck(@"conditions: the form opens on its menu's own field, and says what it takes where what is written is not it", waits && off && [why isEqual:@"Write a status, such as 404 or 5xx"] && set.enabled, [NSString stringWithFormat:@"%d %d %@", waits, off, why]);
  press(@"networkWhereSet");
  MVPumpUntil(2, ^BOOL { return finds.count == 1; });
  BOOL all = [MVListedKeys(pane) isEqual:@"1 2 3"] && !bar.hidden && pane.filter.searching;
  answer(pane, finds.lastObject, @[@3], nil);
  MVCheck(@"conditions: one set is asked of the parent over the whole capture, its chip says it, and the list follows the answer", all && [finds.lastObject[@"where"] isEqual:@{@"of": @[@{@"field": @"status", @"is": @"is", @"value": @"5xx"}]}] && [bar.said isEqual:@[@"Status is 5xx"]] && [MVListedKeys(pane) isEqual:@"3"] && [pane.note isEqual:@"1 of 3 match"], [NSString stringWithFormat:@"%d, %@, %@, %@, %@", all, finds.lastObject, bar.said, MVListedKeys(pane), pane.note]);
  // one more at once, from the row's own button: a field of many names asks which
  [(NSButton *)MVFindNamed(bar, @"networkWhereAdd") performClick:nil];
  MVPump(0.05);
  pick(@"networkWhereField", @"header");
  BOOL named = MVNetworkFormPart(@"networkWhereName") != nil;
  type(@"networkWhereName", @"Content-Type");
  pick(@"networkWhereHow", @"there");
  BOOL none = !MVNetworkFormPart(@"networkWhereValue");
  press(@"networkWhereSet");
  MVPumpUntil(2, ^BOOL { return finds.count == 2; });
  // what stood stands till the parent has judged by both
  BOOL stood = [MVListedKeys(pane) isEqual:@"3"];
  MVScopeMenu *together = (MVScopeMenu *)MVFindNamed(bar, @"networkWhereAny");
  BOOL both = MVStands(together, pane) && [together.title isEqual:@"All of"];
  [together.list performActionForItemAtIndex:1];
  MVPumpUntil(2, ^BOOL { return finds.count == 3; });
  answer(pane, finds.lastObject, @[@1, @3], nil);
  MVCheck(@"conditions: two are all asked or any, a header by its name and with no value where none is asked for", named && none && stood && both && [finds.lastObject[@"where"][@"any"] isEqual:@YES] && [bar.said isEqual:(@[@"Status is 5xx", @"Content-Type is there"])] && [MVListedKeys(pane) isEqual:@"1 3"] && [together.title isEqual:@"Any of"], [NSString stringWithFormat:@"%d %d %d %d, %@, %@", named, none, stood, both, finds.lastObject[@"where"], MVListedKeys(pane)]);
}

/// A chip opened, changed and cleared: by its form, by Delete on it, and all of them at once.
static void checkChips(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *finds) {
  MVNetworkWhereBar *bar = barOf(pane);
  MVScopeMenu *first = (MVScopeMenu *)MVFindNamed(bar, @"networkWhere.0");
  first.onOpen();
  MVPump(0.05);
  NSString *stands = ((NSTextField *)MVNetworkFormPart(@"networkWhereValue")).stringValue;
  type(@"networkWhereValue", @"404");
  press(@"networkWhereSet");
  NSArray<NSString *> *changed = bar.said;
  NSEvent *gone = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:pane.home.windowNumber context:nil characters:@"\x7f" charactersIgnoringModifiers:@"\x7f" isARepeat:NO keyCode:51];
  [first keyDown:gone];
  NSArray<NSString *> *left = bar.said;
  BOOL named = [first.accessibilityLabel isEqual:@"Condition 1"] && [first.accessibilityValue isEqual:@"Content-Type is there"] && first.accessibilityCustomActions.count == 1;
  MVCheck(@"conditions: a chip opens its own in the form, and Delete on it takes it away", [stands isEqual:@"5xx"] && [changed isEqual:(@[@"Status is 404", @"Content-Type is there"])] && [left isEqual:@[@"Content-Type is there"]] && named, [NSString stringWithFormat:@"%@, %@, %@, %@", stands, changed, left, first.accessibilityLabel]);
  [(NSButton *)MVFindNamed(bar, @"networkWhereClear") performClick:nil];
  MVPumpUntil(2, ^BOOL { return finds.lastObject && !finds.lastObject[@"where"]; });
  MVCheck(@"conditions: Clear takes them all and their row, and every request is listed again", bar.hidden && !bar.said.count && [MVListedKeys(pane) isEqual:@"1 2 3"] && !finds.lastObject[@"where"], [NSString stringWithFormat:@"%d, %@, %@", bar.hidden, MVListedKeys(pane), finds.lastObject]);
}

/// From a request's card: a header with its value, one whose value is hidden, and a place in a JSON body.
static void checkFields(MVNetworkPane *pane) {
  MVNetworkWhereBar *bar = barOf(pane);
  [pane chooseRequest:@"2"];
  [pane act:@"networkWhere" field:@{@"field": @"header", @"name": @"Server", @"is": @"is", @"value": @"edge"}];
  [pane act:@"networkWhere" field:@{@"field": @"json", @"name": @"$.error.code", @"is": @"there"}];
  // the same again is no second one
  [pane act:@"networkWhere" field:@{@"field": @"header", @"name": @"Server", @"is": @"is", @"value": @"edge"}];
  MVCheck(@"conditions: a field of a card is one as it stands, and the same one is not asked twice", [bar.said isEqual:(@[@"Server is edge", @"$.error.code is there"])], [bar.said componentsJoinedByString:@" | "]);
  // as the menus of the card make them
  NSMutableArray<NSDictionary *> *made = [NSMutableArray array];
  MVHeadersPage *headers = [[MVHeadersPage alloc] initWithFrame:NSMakeRect(0, 0, 500, 300)];
  headers.onField = ^(__unused NSString *name, NSDictionary<NSString *, NSString *> *field) {
    [made addObject:field];
  };
  [headers showParts:@{@"responseHeaders": @[@{@"name": @"Server", @"value": @"edge"}, @{@"name": @"Set-Cookie", @"value": @"•••"}],
                       @"requestHeaders": @[]}
                  of:@{@"id": @"2"}];
  NSTableView *table = (NSTableView *)MVFindNamed(headers, @"networkHeaderRows");
  for (NSInteger row = 1; row <= 2; row++) {
    [table selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)row] byExtendingSelection:NO];
    [NSApp sendAction:NSSelectorFromString(@"addCondition") to:table from:nil];
  }
  MVCheck(@"conditions: a header's menu makes one of its value, and of a hidden one only that it is there", [made isEqual:(@[@{@"field": @"header", @"name": @"Server", @"is": @"is", @"value": @"edge"}, @{@"field": @"header", @"name": @"Set-Cookie", @"is": @"there"}])], made.description);
}

/// Kept under a name: as the parent gave it back, in the sidebar, chosen and left by its rows, renamed, and deleted.
static void checkKept(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *finds) {
  MVNetworkWhereBar *bar = barOf(pane);
  NSButton *keeps = (NSButton *)MVFindNamed(bar, @"networkWhereKeep");
  [(NSButton *)MVFindNamed(bar, @"networkWhereClear") performClick:nil];
  [pane act:@"networkWhere" field:@{@"field": @"header", @"name": @"Authorization", @"is": @"is", @"value": @"Bearer secret-token"}];
  BOOL waits = !keeps.enabled;
  MVPumpUntil(2, ^BOOL { return finds.lastObject[@"where"] != nil; });
  answer(pane, finds.lastObject, @[], @[@{@"field": @"header", @"name": @"Authorization", @"is": @"is", @"value": @"•••"}]);
  BOOL may = keeps.enabled;
  [keeps performClick:nil];
  MVPump(0.05);
  type(@"networkWhereTitle", @"Signed in");
  press(@"networkWhereSave");
  NSString *said = MVSourcesSaid(pane);
  BOOL row = [said containsString:@"Saved Filters | Signed in | Hosts"];
  MVCheck(@"conditions: they are kept under a name only as the parent gave them back, and have a row of the sidebar", waits && may && row && bar.keepsAny && MVFindNamed(bar, @"networkWhereKeep").hidden, [NSString stringWithFormat:@"%d %d, %@", waits, may, said]);
  // another row of the sidebar lets it go, and its own brings it back with what was kept
  NSTableView *table = MVSourcesOf(pane).tableView;
  NSInteger (^at)(NSString *) = ^(NSString *words) {
    NSArray<NSString *> *all = MVSourcesOf(pane).said;
    for (NSUInteger i = 0; i < all.count; i++)
      if ([all[i] hasPrefix:words]) return (NSInteger)i;
    return (NSInteger)-1;
  };
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)at(@"All Requests")] byExtendingSelection:NO];
  BOOL let = bar.hidden;
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)at(@"Signed in")] byExtendingSelection:NO];
  NSArray<NSString *> *back = bar.said;
  MVCheck(@"conditions: a kept set goes as another row is chosen and comes as its own is, with no value a capture hides", let && [back isEqual:@[@"Authorization is •••"]] && [MVSourcesOf(pane).chosen isEqual:@"Signed in"], [NSString stringWithFormat:@"%d, %@, %@", let, back, MVSourcesOf(pane).chosen]);
  MVScopeMenu *filter = (MVScopeMenu *)MVFindNamed(pane, @"networkFilterOf");
  [filter.list.delegate menuNeedsUpdate:filter.list];
  NSMenuItem *under = filter.list.itemArray.lastObject;
  NSMenu *menu = table.menu;
  [menu.delegate menuNeedsUpdate:menu];
  NSArray<NSString *> *deeds = [menu.itemArray valueForKey:@"title"];
  [menu performActionForItemAtIndex:1];
  BOOL gone = at(@"Signed in") < 0;
  MVCheck(@"conditions: a kept set is in the Filter menu too, and its row renames and deletes it", [under.title isEqual:@"Saved Filters"] && [[under.submenu.itemArray valueForKey:@"title"] isEqual:@[@"Signed in"]] && [deeds isEqual:(@[@"Rename…", @"Delete"])] && gone && !bar.keepsAny, [NSString stringWithFormat:@"%@, %@, %d", under.title, deeds, gone]);
  [(NSButton *)MVFindNamed(bar, @"networkWhereClear") performClick:nil];
}

/// Within the row at each width, none over another, its chips on as many lines as they take, in either language.
static void checkFits(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVNetworkPane *pane = opened(nil);
    for (NSDictionary *one in @[@{@"field": @"status", @"is": @"not", @"value": @"5xx"}, @{@"field": @"json", @"name": @"$.data.customer.addresses[0].postalCode", @"is": @"starts", @"value": @"a value of more letters than any chip has the room to say"}, @{@"field": @"ms", @"is": @"over", @"value": @"500 ms"}, @{@"field": @"url", @"is": @"lacks", @"value": @"/v1"}]) [pane act:@"networkWhere" field:one];
    MVNetworkWhereBar *bar = barOf(pane);
    NSMutableArray<NSString *> *wrong = [NSMutableArray array];
    double was = 0;
    for (NSNumber *wide in @[@1240, @760, @520]) {
      [bar setFrameSize:NSMakeSize(wide.doubleValue, NSHeight(bar.frame))];
      bar.needsLayout = YES;
      [bar layout];
      NSLayoutConstraint *high = [bar.constraints filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"firstAttribute == %d", NSLayoutAttributeHeight]].firstObject;
      if (high.constant < was) [wrong addObject:[NSString stringWithFormat:@"lower at %@", wide]];
      was = high.constant;
      NSArray<NSView *> *parts = [bar.subviews filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"hidden == NO"]];
      for (NSView *part in parts) {
        if (NSMaxX(part.frame) > wide.doubleValue - 13 || NSMaxY(part.frame) > high.constant) [wrong addObject:[NSString stringWithFormat:@"%@ out at %@", part.identifier, wide]];
        for (NSView *other in parts)
          if (other != part && NSIntersectsRect(other.frame, part.frame)) [wrong addObject:[NSString stringWithFormat:@"%@ over %@ at %@", part.identifier, other.identifier, wide]];
      }
    }
    NSString *first = bar.said.firstObject, *sure = turkish.boolValue ? @"Durum 5xx değil" : @"Status is not 5xx";
    MVCheck([NSString stringWithFormat:@"conditions: their row holds them at each width, on more lines where it is narrow, in %@", turkish.boolValue ? @"Turkish" : @"English"], !wrong.count && was > 40 && [first isEqual:sure], [NSString stringWithFormat:@"%@, %@, %.0f", [wrong componentsJoinedByString:@"; "], first, was]);
    [pane leaveHome];
  }
  MVTestTurkish(NO);
}

void MVCheckNetworkWhere(void) {
  NSMutableArray<NSDictionary *> *finds = [NSMutableArray array];
  MVNetworkPane *pane = opened(finds);
  checkAsked(pane, finds);
  checkChips(pane, finds);
  checkFields(pane);
  checkKept(pane, finds);
  [pane leaveHome];
  checkFits();
}
