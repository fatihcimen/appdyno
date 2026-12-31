// The hub's sidebar: devices over the workspace, one plain mark a row, a place's row as low as the Mac's own and a
// device's two lines high; a Phones section that stands with no phone in it; and a way through all of it by the keys alone.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Style.h"
#import "Words.h"

static NSArray *bothKinds(void) {
  return @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}];
}

static NSDictionary *named(NSDictionary *device, NSDictionary *more) {
  NSMutableDictionary *one = [device mutableCopy];
  [one addEntriesFromDictionary:more];
  return one;
}

/// A phone that runs, one that waits for a person, and a simulator and an emulator of each state.
static NSArray<NSDictionary *> *someOfEach(void) {
  return @[
    MVHubDevice(@"iPhone 17 Pro (iOS 27.2)", @"simulator", @"running"),
    MVHubDevice(@"iPhone 16e (iOS 26.5)", @"simulator", @"stopped"),
    MVHubDevice(@"Pixel 9 Pro XL (API 36)", @"emulator", @"stopped"),
    named(MVHubDevice(@"Galaxy S25", @"phone", @"running"), @{@"platform": @"android", @"link": @"USB"}),
    named(MVHubDevice(@"iPhone 15", @"phone", @"running"), @{@"platform": @"ios", @"need": @"not-trusted", @"needSaid": @"Not trusted"}),
  ];
}

static MVList *listOf(MVHub *hub) {
  return [hub valueForKey:@"_list"];
}

static NSTableView *tableOf(MVHub *hub) {
  return [listOf(hub) valueForKey:@"_table"];
}

static MVRowCell *_Nullable cellTitled(MVHub *hub, NSString *title) {
  MVList *list = MVHubListOf(hub, MVWord(title));
  NSUInteger at = [[list.rows valueForKey:@"title"] indexOfObject:MVWord(title)];
  if (at == NSNotFound) return nil;
  MVRowCell *cell = [(NSTableView *)list.documentView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES];
  [cell layoutSubtreeIfNeeded];
  return cell;
}

/// The same colour as drawn: one that follows the look is a new object each time it is asked for.
static BOOL same(NSColor *_Nullable one, NSColor *_Nullable other) {
  return one && [[one colorUsingColorSpace:NSColorSpace.sRGBColorSpace] isEqual:[other colorUsingColorSpace:NSColorSpace.sRGBColorSpace]];
}

/// What is there to test stands first: what waits for a person, phones, simulators, emulators; then the places, under a
/// heading of their own. Connecting a phone is no place among them.
static void checkOrder(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    [hub show:@{@"devices": someOfEach(),
                @"kinds": bothKinds()}];
    NSMutableArray<NSString *> *want = [NSMutableArray array];
    for (NSString *one in @[@"Needs You", @"iPhone 15", @"Phones", @"Galaxy S25", @"Simulators", @"iPhone 17 Pro", @"iPhone 16e", @"Emulators", @"Pixel 9 Pro XL", @"Workspace", @"Network", @"Goals", @"Tools", @"AI Clients", @"Help"]) [want addObject:MVWord(one)];
    if (![hub.rowTitles isEqual:want]) [wrong addObject:[hub.rowTitles componentsJoinedByString:@"|"]];
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"sidebar: devices stand over the workspace, what waits for a person first, and connecting a phone is no place", !wrong.count, [wrong componentsJoinedByString:@" / "]);
}

/// One plain mark a row: the window's accent for a place and a device that runs, quiet ink for one shut down, and no
/// tile.
static void checkMarks(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": someOfEach(),
              @"kinds": bothKinds()}];
  NSMutableArray<NSString *> *tiled = [NSMutableArray array];
  for (MVRow *row in listOf(hub).rows)
    if (row.tile) [tiled addObject:row.title];
  MVCheck(@"sidebar: no row has a coloured tile", !tiled.count, [tiled componentsJoinedByString:@"|"]);
  NSColor *accent = MVAccent();
  NSMutableArray<NSString *> *off = [NSMutableArray array];
  for (NSString *title in @[@"Network", @"Goals", @"Tools", @"AI Clients", @"Help", @"Galaxy S25", @"iPhone 17 Pro"])
    if (!same(MVHubRowTitled(hub, title).tint, accent)) [off addObject:title];
  for (NSString *title in @[@"iPhone 16e", @"Pixel 9 Pro XL", @"iPhone 15"])
    if (!same(MVHubRowTitled(hub, title).tint, MVQuietColor())) [off addObject:title];
  MVCheck(@"sidebar: a place's mark and a running device's take the accent the buttons beside them wear, and one that cannot be used yet is quiet", !off.count, [off componentsJoinedByString:@"|"]);
  MVRow *needs = MVHubRowTitled(hub, @"iPhone 15");
  MVCheck(@"sidebar: a phone that waits for a person has that mark at its end, not the green of one that runs", same(needs.dot, MVMarkAmber()) && [needs.dotShape isEqual:@"exclamationmark.triangle.fill"], needs.dotShape);
  [hub.room.window orderOut:nil];
}

/// A place's row is 28 points high and a device's 40, their marks in one column and their names in another, and a device
/// has one line beneath its name: a phone too, which says how it is joined where it has nothing more to say.
static void checkRows(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": someOfEach(),
              @"kinds": bothKinds()}];
  [hub.room.window layoutIfNeeded];
  MVPump(0.1);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  NSMutableSet<NSNumber *> *names = [NSMutableSet set], *marks = [NSMutableSet set];
  BOOL high = YES, lined = YES;
  MVList *places = MVHubListOf(hub, MVWord(@"Help"));
  for (MVRow *row in [listOf(hub).rows arrayByAddingObjectsFromArray:places.rows]) {
    if (row.header) continue;
    MVRowCell *cell = cellTitled(hub, row.title);
    MVList *list = [places.rows containsObject:row] ? places : listOf(hub);
    double tall = NSHeight([(NSTableView *)list.documentView rectOfRow:(NSInteger)[list.rows indexOfObject:row]]);
    BOOL place = [row.key hasPrefix:MVPlaceKey];
    high = high && fabs(tall - (place ? 28 : 40)) < 0.5;
    lined = lined && (place ? cell.subtitle.hidden : !cell.subtitle.hidden && cell.subtitle.stringValue.length > 0 && ![cell.subtitle.stringValue containsString:@"\n"]);
    [names addObject:@(NSMinX(cell.title.frame))];
    [marks addObject:@(NSMidX(cell.mark.frame))];
    [said addObject:[NSString stringWithFormat:@"%@ %.0f high, mark at %.0f, name at %.0f, “%@”", row.title, tall, NSMidX(cell.mark.frame), NSMinX(cell.title.frame), cell.subtitle.stringValue]];
  }
  MVCheck(@"sidebar: a place's row is 28 points high and a device's 40", high, [said componentsJoinedByString:@"; "]);
  MVCheck(@"sidebar: every mark stands in one column and every name in another", names.count == 1 && marks.count == 1, [said componentsJoinedByString:@"; "]);
  MVCheck(@"sidebar: a device has one quiet line beneath its name, a phone on a cable too, and a place has none", lined && [MVHubRowTitled(hub, @"Galaxy S25").detail containsString:@"USB"], [said componentsJoinedByString:@"; "]);
  [hub.room.window orderOut:nil];
}

/// A device's name too long for its row keeps both its ends: two phones apart in their last word alone read alike.
static void checkNameCut(void) {
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *held = @{@"held": @{@"by": @"appdyno mcp"}};
  [hub show:@{@"devices": @[MVHubDevice(@"Samsung Galaxy S25 Ultra", @"phone", @"running"), named(MVHubDevice(@"Samsung Galaxy S25 Edge", @"phone", @"running"), held)],
              @"kinds": bothKinds()}];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL middle = YES;
  for (NSString *title in @[@"Samsung Galaxy S25 Ultra", @"Samsung Galaxy S25 Edge"]) {
    MVRowCell *cell = cellTitled(hub, title);
    middle = middle && cell.title.lineBreakMode == NSLineBreakByTruncatingMiddle;
    if (cell) [said addObject:[NSString stringWithFormat:@"%@ %lu", cell.title.stringValue, (unsigned long)cell.title.lineBreakMode]];
  }
  MVCheck(@"sidebar: a device's name too long for its row is cut in its middle, both its ends in sight", middle && said.count == 2, [said componentsJoinedByString:@", "]);
  [hub.room.window orderOut:nil];
}

/// Whether the words of a row of one line, and its button, stand whole.
static BOOL whole(MVRowCell *_Nullable cell, NSButton *_Nullable button) {
  NSTextField *title = cell.title;
  if (!title || !button || button.hiddenOrHasHiddenAncestor) return NO;
  return NSIsEmptyRect([title.cell expansionFrameWithFrame:title.bounds inView:title]) && NSMaxX(title.frame) <= NSMinX(button.frame) && NSMaxX(button.frame) <= NSWidth(cell.bounds) && NSWidth(button.frame) >= button.intrinsicContentSize.width - 0.5;
}

/// The Phones section says there is none and connects one, as the others say so and make one; not before the list is
/// heard, nor where the one phone here waits for a person above, nor with no device at all: the page beside the list has
/// the three ways to a first one then, and each stood twice.
static void checkPhones(void) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    BOOL early = [hub.rowTitles containsObject:MVWord(@"Phones")];
    [hub show:@{@"devices": @[],
                @"kinds": bothKinds()}];
    if (listOf(hub).rows.count) [cut addObject:[NSString stringWithFormat:@"with no device it lists %@", [hub.rowTitles componentsJoinedByString:@", "]]];
    if (early) [cut addObject:@"stood before the list was heard"];
    // each kind's, beside a device of another
    for (NSArray<NSString *> *one in @[@[@"No phone yet", @"Connect…:kind:phone", @"emulator"], @[@"No simulator yet", @"New…:kind:simulator", @"emulator"], @[@"No emulator yet", @"New…:kind:emulator", @"simulator"]]) {
      [hub show:@{@"devices": @[MVHubDevice(@"Other", one[2], @"stopped")],
                  @"kinds": bothKinds()}];
      [hub.room.window layoutIfNeeded];
      NSButton *button = MVFindControl(listOf(hub), one[1]);
      if (!whole(cellTitled(hub, one[0]), button)) [cut addObject:[NSString stringWithFormat:@"%@ beside %@", MVWord(one[0]), button.title]];
    }
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"sidebar: with no phone the Phones section stands, says so and has a button that connects one, whole in English and in Turkish, as the kinds beneath it, and with no device at all the list is empty", !cut.count, [cut componentsJoinedByString:@"; "]);

  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"Other", @"simulator", @"stopped")],
              @"kinds": bothKinds()}];
  MVRow *none = MVHubRowTitled(hub, MVWord(@"No phone yet"));
  if (none) listOf(hub).onButton(none);
  MVCheck(@"sidebar: its button opens Connect a Phone, the section's row chosen while the page stands", [hub.placeShown isKindOfClass:MVConnectPane.class] && [listOf(hub).selected.title isEqual:MVWord(@"No phone yet")], NSStringFromClass(hub.placeShown.class));
  // a phone came meanwhile: the page stays, and no row is left chosen for it
  [hub show:@{@"devices": @[MVHubDevice(@"Galaxy S25", @"phone", @"running")],
              @"kinds": bothKinds()}];
  MVPump(0.3);
  MVCheck(@"sidebar: a phone that comes takes the place of that row, the page left as it stands", ![hub.rowTitles containsObject:MVWord(@"No phone yet")] && [hub.rowTitles containsObject:@"Galaxy S25"] && [hub.placeShown isKindOfClass:MVConnectPane.class] && !listOf(hub).selected, listOf(hub).selected.title);
  [hub show:@{@"devices": @[named(MVHubDevice(@"iPhone 15", @"phone", @"running"), @{@"need": @"not-trusted", @"needSaid": @"Not trusted"})],
              @"kinds": bothKinds()}];
  MVCheck(@"sidebar: one that waits for a person is not said to be missing beneath", ![hub.rowTitles containsObject:MVWord(@"No phone yet")] && ![hub.rowTitles containsObject:MVWord(@"Phones")], [hub.rowTitles componentsJoinedByString:@"|"]);
  [hub.room.window orderOut:nil];

  MVHub *other = MVOpenHub(NO);
  [other show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running")],
                @"kinds": bothKinds()}];
  NSMenu *menu = [other newMenu];
  NSMenuItem *last = menu.itemArray.lastObject;
  [NSApp sendAction:last.action to:last.target from:last];
  MVCheck(@"sidebar: the + menu makes a simulator, an emulator, or connects a phone", [[menu.itemArray valueForKey:@"title"] isEqual:(@[MVWord(@"New Simulator…"), MVWord(@"New Emulator…"), @"", MVWord(@"Connect a Phone")])] && [other.placeShown isKindOfClass:MVConnectPane.class], [[menu.itemArray valueForKey:@"title"] componentsJoinedByString:@"|"]);
  [other.room.window orderOut:nil];
}

static void press(NSTableView *table, unichar key, unsigned short code) {
  NSString *typed = [NSString stringWithCharacters:&key length:1];
  [table keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:table.window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:code]];
}

/// The places stand under the devices, so the arrow keys go to them through what is no device: a line that says a kind has
/// none, whose button is then Return's, and a heading, which only Return folds.
static void checkKeys(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray *devices = [NSMutableArray array];
  for (int i = 0; i < 10; i++) [devices addObject:MVHubDevice([NSString stringWithFormat:@"off%d", i], @"simulator", @"stopped")];
  [hub show:@{@"devices": devices,
              @"kinds": bothKinds()}];
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  NSTableView *table = tableOf(hub);
  NSMutableArray<NSString *> *through = [NSMutableArray array];
  NSUInteger before = hub.rowTitles.count;
  NSWindow *window = hub.room.window;
  [window makeFirstResponder:table];
  for (int i = 0; i < 24 && ![through.lastObject isEqual:MVWord(@"Help")]; i++) {
    press((NSTableView *)window.firstResponder, NSDownArrowFunctionKey, 125);
    [through addObject:(listOf(hub).selected ?: MVHubListOf(hub, MVWord(@"Help")).selected).title ?: @"none"];
    if (![through.lastObject isEqual:MVWord(@"No emulator yet")]) continue;
    press(table, '\r', 36);
    MVPump(0.3);
    [through addObject:[MVHubAsked(@"choices").lastObject objectForKey:@"kind"] ?: @"asked nothing"];
  }
  NSString *way = [through componentsJoinedByString:@"|"];
  MVCheck(@"sidebar: the down arrow goes from the first device to Help, past a heading it does not fold and a line that is no device", [through.lastObject isEqual:MVWord(@"Help")] && hub.rowTitles.count == before && [through containsObject:MVWord(@"Goals")], way);
  MVCheck(@"sidebar: Return on the line that says a kind has none makes one, as its button does", [through containsObject:@"emulator"], [NSString stringWithFormat:@"%@; %@", way, kept]);
  // back up to the heading, by the keys as well: a click on it would fold it
  for (int i = 0; i < 24 && !listOf(hub).selected.header; i++) press((NSTableView *)window.firstResponder, NSUpArrowFunctionKey, 126);
  press(table, '\r', 36);
  MVCheck(@"sidebar: Return on a heading that folds folds it", MVHubRowTitled(hub, MVWord(@"Simulators")).closed && hub.rowTitles.count == before - 10, [hub.rowTitles componentsJoinedByString:@"|"]);
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}

/// The places are in sight at all times, so none of them moves: the last one chosen scrolled them all up by the room left
/// over the first, and there they stayed.
static void checkPlacesStand(void) {
  MVHub *hub = MVOpenHub(NO);
  MVList *list = MVHubListOf(hub, MVWord(@"Help"));
  NSTableView *table = (NSTableView *)list.documentView;
  double (^first)(void) = ^double {
    [list layoutSubtreeIfNeeded];
    return NSMinY([table convertRect:[table rectOfRow:0] toView:nil]);
  };
  double was = first();
  NSMutableArray<NSString *> *moved = [NSMutableArray array];
  for (NSString *place in @[@"Goals", @"AI Clients", @"Help", @"Goals"]) {
    [hub goTo:place];
    MVPump(0.1);
    if (fabs(first() - was) > 0.1) [moved addObject:[NSString stringWithFormat:@"%@: by %.1f", place, first() - was]];
  }
  [hub.room.window makeFirstResponder:table];
  for (int i = 0; i < 6; i++) press(table, NSDownArrowFunctionKey, 125);
  if (fabs(first() - was) > 0.1) [moved addObject:[NSString stringWithFormat:@"the arrows: by %.1f", first() - was]];
  MVCheck(@"sidebar: whichever place is chosen, the places stand where they stood", !moved.count, [moved componentsJoinedByString:@", "]);
  MVCheck(@"sidebar: and the list has nothing to scroll", NSHeight(table.frame) <= NSHeight(list.contentView.bounds) + 0.1, [NSString stringWithFormat:@"%.1f in %.1f", NSHeight(table.frame), NSHeight(list.contentView.bounds)]);
  [hub.room.window orderOut:nil];
}

/// The row menu opened on a device, as AppKit opens it.
static NSMenu *menuOn(MVHub *hub, NSString *title) {
  MVList *list = listOf(hub);
  NSPoint at = [list pointOfRow:[list.rows indexOfObject:MVHubRowTitled(hub, title)]];
  NSMenu *menu = [tableOf(hub) menuForEvent:[NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:list.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  if ([menu.delegate respondsToSelector:@selector(menuNeedsUpdate:)]) [menu.delegate menuNeedsUpdate:menu];
  return menu;
}

/// What one item of that menu asks of the parent once the list was told again under it: each deed and the device it is for.
static NSString *askedUnder(NSString *deed, NSArray<NSDictionary *> *before, NSArray<NSDictionary *> *after) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": before, @"kinds": bothKinds()}];
  NSMenu *menu = menuOn(hub, @"Charlie");
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  [hub show:@{@"devices": after, @"kinds": bothKinds()}];
  NSUInteger told = kept.count;
  for (NSMenuItem *item in menu.itemArray)
    if (item.action == NSSelectorFromString(deed) && [hub validateMenuItem:item]) [NSApp sendAction:item.action to:item.target from:item];
  NSMutableArray<NSString *> *asked = [NSMutableArray array];
  for (NSDictionary *one in [kept subarrayWithRange:NSMakeRange(told, kept.count - told)])
    if ([one[@"op"] isEqual:@"hub"]) [asked addObject:[NSString stringWithFormat:@"%@ %@", one[@"action"], one[@"with"] ?: one[@"id"] ?
                                                                                                                                      : one[@"serial"]]];
  MVTapEmits(nil);
  [NSNotificationCenter.defaultCenter postNotificationName:NSMenuDidEndTrackingNotification object:menu];
  NSWindow *window = hub.room.window;
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.05);
  [window orderOut:nil];
  return [asked componentsJoinedByString:@", "];
}

/// A device that comes above the row a menu stands open on, or takes its place, changes nothing of whose menu it is: each
/// item acts on the device it was opened for, and on none once that one has gone. Shut Down shut down the one above.
static void checkRowMenu(void) {
  NSDictionary *alpha = MVHubDevice(@"Alpha", @"simulator", @"running"), *bravo = MVHubDevice(@"Bravo", @"simulator", @"running"), *charlie = MVHubDevice(@"Charlie", @"simulator", @"running");
  NSDictionary *bravoOff = MVHubDevice(@"Bravo", @"simulator", @"stopped"), *charlieOff = MVHubDevice(@"Charlie", @"simulator", @"stopped");
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^want)(NSString *, NSString *, NSArray *, NSArray *) = ^(NSString *deed, NSString *what, NSArray *before, NSArray *after) {
    for (NSNumber *still in @[@YES, @NO]) {
      MVHoldStill(still.boolValue);
      NSString *asked = askedUnder(deed, before, after);
      if (![asked isEqual:what]) [wrong addObject:[NSString stringWithFormat:@"%@%@: “%@”, not “%@”", deed, still.boolValue ? @" held still" : @"", asked, what]];
    }
  };
  NSArray *two = @[bravo, charlie], *three = @[alpha, bravo, charlie];
  want(@"shutDownClicked:", @"stop Charlie", two, three);
  want(@"shutDownClicked:", @"stop Charlie", two, @[alpha, MVHubDevice(@"Delta", @"simulator", @"running"), charlie, bravoOff]);
  want(@"besideClicked:", @"pair Charlie", two, three);
  want(@"openClicked:", @"select Charlie, open Charlie", two, three);
  want(@"lighterClicked:", @"features Charlie", two, three);
  want(@"startClicked:", @"start Charlie", @[bravoOff, charlieOff], @[alpha, bravoOff, charlieOff]);
  for (NSString *deed in @[@"shutDownClicked:", @"besideClicked:", @"openClicked:", @"lighterClicked:"]) want(deed, @"", @[alpha, charlie, bravo], @[alpha, bravo]);
  MVHoldStill(NO);
  MVCheck(@"sidebar: a row's menu acts on the device it was opened for, whatever comes or goes above it meanwhile, and on none once that has gone", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

void MVCheckHubSidebar(void) {
  checkPlacesStand();
  checkOrder();
  checkMarks();
  checkRows();
  checkNameCut();
  checkPhones();
  checkKeys();
  checkRowMenu();
}
