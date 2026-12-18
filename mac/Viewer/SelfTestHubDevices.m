// The hub's devices as a person finds them: a section for each kind with every one listed and its Start, why a kind has
// none, and the sheet that makes one, which asks as it opens and says in itself what went wrong.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gSaid;

static NSArray<NSDictionary *> *hubAsked(NSString *action) {
  return [gSaid filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'hub' AND action == %@", action]];
}

static MVRow *_Nullable rowTitled(MVHub *hub, NSString *title) {
  for (MVRow *row in ((MVList *)[hub valueForKey:@"_list"]).rows)
    if ([row.title isEqual:title]) return row;
  return nil;
}

static NSDictionary *device(NSString *id, NSString *kind, NSString *state) {
  return @{@"id": id, @"kind": kind, @"state": state, @"name": id, @"platform": [kind isEqual:@"emulator"] ? @"android" : @"ios"};
}

static void checkSections(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray *devices = [NSMutableArray arrayWithObject:device(@"up", @"simulator", @"running")];
  for (int i = 0; i < 3; i++) [devices addObject:device([NSString stringWithFormat:@"off%d", i], @"simulator", @"stopped")];
  [hub show:@{@"devices": devices,
              @"kinds": @[@{@"kind": @"emulator"}, @{@"kind": @"simulator"}]}];
  NSArray<NSString *> *titles = hub.rowTitles;
  NSUInteger simulators = [titles indexOfObject:MVWord(@"Simulators")], emulators = [titles indexOfObject:MVWord(@"Emulators")];
  MVCheck(@"devices: the places stand over them, where a long list pushes none out of sight", [titles indexOfObject:MVWord(@"Help")] < simulators, [titles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: a section for each kind, simulators first, the shut-down ones listed and not folded away", simulators != NSNotFound && emulators > simulators && [titles containsObject:@"off2"], [titles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: what runs comes first in its section", [titles indexOfObject:@"up"] < [titles indexOfObject:@"off0"], [titles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: a shut-down one has its Start, a running one none", [rowTitled(hub, @"off0").button isEqual:@"Start"] && !rowTitled(hub, @"up").button, nil);
  MVRow *none = rowTitled(hub, MVWord(@"No emulator yet"));
  MVCheck(@"devices: a kind with none says so, with New", [none.button isEqual:@"New…"], [titles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: with devices to choose the window opens on them, not on Connect a Phone", hub.placeShown == nil && [hub.chosen isEqual:@"up"], hub.chosen);
  // a Start pressed: the device is said to start, and its row's button goes
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  NSWindow *window = hub.room.window;
  [window layoutIfNeeded];
  // the button's own action, as a table kept behind takes a test's click on some versions of macOS and not on others
  NSButton *start = MVFindControl(window.contentView, @"Start:off1");
  [start performClick:nil];
  MVPump(0.2);
  MVCheck(@"devices: a row's Start starts it, said as starting", start && [[hubAsked(@"start").lastObject objectForKey:@"id"] isEqual:@"off1"] && [rowTitled(hub, @"off1").detail isEqual:MVWord(@"Starting…")] && !rowTitled(hub, @"off1").button, [gSaid description]);
  [hub sayNote:@"Unable to boot device in current state: Booted"];
  MVCheck(@"devices: a start that failed says why where the device stands, and its Start comes back", [rowTitled(hub, @"off1").button isEqual:@"Start"] && [[hub valueForKey:@"_about"] stringValue].length > 20, [[hub valueForKey:@"_about"] stringValue]);
  // a live picture hides the room's own words: what failed stands over it
  MVRootView *stage = [[MVRootView alloc] initWithFrame:NSMakeRect(0, 0, 400, 600)];
  [hub.room addSubview:stage];
  [hub sayNote:@"could not shut it down"];
  NSView *band = ((MVRoomView *)hub.room).note;
  NSTextField *said = [((NSStackView *)band.subviews.firstObject).arrangedSubviews.firstObject isKindOfClass:NSTextField.class] ? ((NSStackView *)band.subviews.firstObject).arrangedSubviews.firstObject : nil;
  MVCheck(@"devices: what failed over a live picture stands in the band over it, where the room's own words are hidden", band.superview == hub.room && !band.hidden && [said.stringValue isEqual:MVSentence(@"could not shut it down")], said.stringValue);
  [hub leaveNote];
  [stage removeFromSuperview];
  // past eight a section folds at its header, and what runs stays in sight
  for (int i = 3; i < 12; i++) [devices addObject:device([NSString stringWithFormat:@"off%d", i], @"simulator", @"stopped")];
  [hub show:@{@"devices": devices,
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSString *open = MVWord(@"Simulators");
  MVCheck(@"devices: a long section says its count, open", rowTitled(hub, open).count == 13 && !rowTitled(hub, open).closed && [hub.rowTitles containsObject:@"off11"], [hub.rowTitles componentsJoinedByString:@"|"]);
  MVPokeRow(hub, open);
  MVPump(0.2);
  MVCheckRowClick(@"devices: folded, it keeps what runs", ![hub.rowTitles containsObject:@"off11"] && [hub.rowTitles containsObject:@"up"], [hub.rowTitles componentsJoinedByString:@"|"]);
  // a search sets the fold aside on the same heading, drawn anew where rows come and go beside it, and leaves it as it was
  MVList *list = [hub valueForKey:@"_list"];
  // folded as its click folds it: a table chooses no row on a click posted to a window that is not key, as a test's is
  if (!rowTitled(hub, open).closed) list.onSelect(rowTitled(hub, open));
  NSSearchField *search = [hub valueForKey:@"_search"];
  search.stringValue = @"off1";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:search];
  MVPump(0.4);
  NSUInteger heading = [list.rows indexOfObject:rowTitled(hub, MVWord(@"Simulators"))];
  NSView *drawn = heading == NSNotFound ? nil : [list.documentView viewAtColumn:0 row:(NSInteger)heading makeIfNecessary:NO];
  NSString *reads = [drawn.subviews.firstObject isKindOfClass:NSTextField.class] ? ((NSTextField *)drawn.subviews.firstObject).stringValue : drawn.className;
  search.stringValue = @"";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:search];
  MVPump(0.4);
  MVCheck(@"devices: a search sets a heading's fold aside and draws it so, and leaves it folded", [reads isEqual:MVWord(@"Simulators")] && rowTitled(hub, open).closed && rowTitled(hub, open).count == 13 && ![hub.rowTitles containsObject:@"off11"], [NSString stringWithFormat:@"drawn %@; then %@", reads, [hub.rowTitles componentsJoinedByString:@"|"]]);
  // to VoiceOver a button with its name, count and fold, no triangle read out, and its press opens it
  heading = [list.rows indexOfObject:rowTitled(hub, open)];
  drawn = heading == NSNotFound ? nil : [list.documentView viewAtColumn:0 row:(NSInteger)heading makeIfNecessary:YES];
  NSString *heard = [NSString stringWithFormat:@"%@ | %@ | %@", drawn.accessibilityRole, drawn.accessibilityLabel, drawn.accessibilityValue];
  [drawn accessibilityPerformPress];
  MVPump(0.2);
  MVCheck(@"devices: a heading that folds is a button to VoiceOver, its name and count said and whether it is open, and pressed it opens", [heard isEqual:[NSString stringWithFormat:@"%@ | %@, 13 | %@", NSAccessibilityButtonRole, open, MVWord(@"closed")]] && !rowTitled(hub, open).closed && [hub.rowTitles containsObject:@"off11"], heard);
  // why a kind has none, and what to do, where its tool fails; and that a slow one is still asked
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator",
                            @"problem": @{@"said": @"Xcode's license is not agreed to", @"fix": @"run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree"}},
                          @{@"kind": @"emulator",
                            @"waiting": @YES}]}];
  MVRow *why = rowTitled(hub, MVSentence(@"Xcode's license is not agreed to"));
  MVCheck(@"devices: a kind whose tool fails says why, and what to do", why && [why.detail hasPrefix:MVCapitalized(MVSentence(@"run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree"))], [hub.rowTitles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: and one still asked says so", rowTitled(hub, MVWord(@"Asking for them…")) != nil, [hub.rowTitles componentsJoinedByString:@"|"]);
  // an emulator still asked may yet be one this Mac makes: Connect a Phone stands by itself once the list is whole
  BOOL held = hub.placeShown == nil;
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator",
                            @"problem": @{@"said": @"Xcode's license is not agreed to", @"fix": @"run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree"}},
                          @{@"kind": @"emulator",
                            @"problem": @{@"said": @"No Android SDK", @"fix": @"install Android Studio"}}]}];
  MVCheck(@"devices: with no device at all, and none this Mac can make, Connect a Phone stands once the list is whole", held && [hub.placeShown isKindOfClass:MVConnectPane.class], nil);
  MVTapEmits(nil);
  // an emulator chosen shut down runs under its serial, and is still the one chosen
  MVHub *other = MVOpenHub(NO);
  [other show:@{@"devices": @[device(@"up", @"simulator", @"running"), device(@"pixel", @"emulator", @"stopped")]}];
  [other poke:@{@"id": @"pixel"}];
  [other show:@{@"devices": @[device(@"up", @"simulator", @"running"), @{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"kind": @"emulator", @"state": @"running", @"name": @"pixel"}]}];
  MVCheck(@"devices: an emulator chosen as it started stays chosen under its serial", [other.chosen isEqual:@"emulator-5554"], other.chosen);
  // Open in New Window on one that has a window of its own asks for that window, and never closes it
  [gSaid removeAllObjects];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  NSMutableDictionary *mirrored = [device(@"own", @"simulator", @"running") mutableCopy];
  mirrored[@"mirrored"] = @YES;
  [other show:@{@"devices": @[mirrored]}];
  [other poke:@{@"id": @"own", @"press": @"window"}];
  MVTapEmits(nil);
  MVCheck(@"devices: Open in New Window on one with a window of its own brings that one forward, and closes nothing", hubAsked(@"open").count == 1 && !hubAsked(@"close").count, gSaid.description);
  NSMenuItem *opening = [[NSMenuItem alloc] initWithTitle:MVWord(@"Open in New Window") action:NSSelectorFromString(@"openWindow:") keyEquivalent:@""];
  [(id<NSMenuItemValidation>)other validateMenuItem:opening];
  MVCheck(@"devices: the menu names the window a device has as its own, not a new one", [opening.title isEqual:MVWord(@"Show Its Window")], opening.title);
  // one chosen by a message, under the fold of a long list, is brought into view
  NSMutableArray *many = [NSMutableArray array];
  for (int i = 0; i < 26; i++) [many addObject:device([NSString stringWithFormat:@"sim%d", i], @"simulator", @"stopped")];
  [many addObject:device(@"far", @"emulator", @"stopped")];
  MVHub *tall = MVOpenHub(NO);
  [tall show:@{@"devices": many}];
  [tall.room.window layoutIfNeeded];
  NSTableView *table = [[tall valueForKey:@"_list"] valueForKey:@"_table"];
  NSRect far = [table rectOfRow:(NSInteger)[tall.rowTitles indexOfObject:@"far"]];
  BOOL under = !NSContainsRect(table.visibleRect, far);
  [tall poke:@{@"id": @"far"}];
  MVPump(0.3);
  far = [table rectOfRow:(NSInteger)[tall.rowTitles indexOfObject:@"far"]];
  MVCheck(@"devices: one chosen by a message under the fold of a long list is brought into view", under && [((MVList *)[tall valueForKey:@"_list"]).selected.title isEqual:@"far"] && NSContainsRect(table.visibleRect, far), [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(far), NSStringFromRect(table.visibleRect)]);
}

/// A Start at a row's end cut iPhone 18 Pro Max to iPhone 18 Pro… in Turkish, which then read as the row above: it stands
/// only where the pointer is or the row is chosen, the row's dot in its place, and a name too long is cut in its middle.
/// Return on the row chosen presses it, and a screen reader has it as an action of every row that has one.
static void checkStartAtRest(void) {
  NSArray *devices = @[device(@"up", @"simulator", @"running"), device(@"iPhone 18 Pro Max", @"simulator", @"stopped"), device(@"off", @"simulator", @"stopped")];
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": devices}];
  NSWindow *window = hub.room.window;
  [window layoutIfNeeded];
  NSTableView *table = [[hub valueForKey:@"_list"] valueForKey:@"_table"];
  NSButton *start = MVFindControl(window.contentView, @"Start:off");
  MVRowCell *cell = (MVRowCell *)start.superview;
  MVCheck(@"devices: a shut-down row not chosen shows no Start", start.hidden && (!cell.rest || !cell.rest.hidden), nil);
  NSButton *longStart = MVFindControl(window.contentView, @"Start:iPhone 18 Pro Max");
  NSTextField *name = ((MVRowCell *)longStart.superview).title;
  NSRect named = [name convertRect:name.bounds toView:longStart.superview];
  BOOL whole = name.attributedStringValue.size.width <= NSWidth(named) + 0.5;
  MVCheck(@"devices: a name has the room a Start took, whole, and the whole name is its row's tooltip", whole && !((MVRowCell *)longStart.superview).clearOfPress.active && [longStart.superview.toolTip hasPrefix:@"iPhone 18 Pro Max"], [NSString stringWithFormat:@"%@ by %@", NSStringFromRect(named), NSStringFromRect(longStart.frame)]);
  MVCheck(@"devices: its Start is a symbol, said and shown as Start", [longStart isKindOfClass:MVSymbolButton.class] && [longStart.accessibilityLabel isEqual:MVWord(@"Start")] && [longStart.toolTip isEqual:MVWord(@"Start")], longStart.className);
  [cell hover:YES];
  BOOL over = !start.hidden && (!cell.rest || cell.rest.hidden);
  [cell hover:NO];
  MVCheck(@"devices: its Start stands where the pointer is, and goes as it leaves", over && start.hidden, nil);
  NSUInteger at = [hub.rowTitles indexOfObject:@"off"];
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:at] byExtendingSelection:NO];
  MVPump(0.1);
  start = MVFindControl(window.contentView, @"Start:off");
  MVCheck(@"devices: and where the row is chosen", !start.hidden, nil);
  NSMutableArray<NSString *> *unsaid = [NSMutableArray array];
  [hub.rowTitles enumerateObjectsUsingBlock:^(NSString *title, NSUInteger row, __unused BOOL *stop) {
    NSString *button = rowTitled(hub, title).button;
    NSArray *actions = [[table rowViewAtRow:(NSInteger)row makeIfNecessary:NO] accessibilityCustomActions];
    if (button && ![[actions valueForKey:@"name"] containsObject:MVWord(button)]) [unsaid addObject:title];
  }];
  NSAccessibilityCustomAction *said = [[table rowViewAtRow:(NSInteger)[hub.rowTitles indexOfObject:@"iPhone 18 Pro Max"] makeIfNecessary:NO] accessibilityCustomActions].firstObject;
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  BOOL done = said.handler && said.handler();
  MVCheck(@"devices: each row's Start is a screen reader's action on it, which starts it", !unsaid.count && done && [[hubAsked(@"start").lastObject objectForKey:@"id"] isEqual:@"iPhone 18 Pro Max"], [unsaid componentsJoinedByString:@"|"]);
  // Return on the row chosen, in a sidebar of its own
  MVHub *other = MVOpenHub(NO);
  [other show:@{@"devices": devices}];
  [other.room.window layoutIfNeeded];
  NSTableView *keys = [[other valueForKey:@"_list"] valueForKey:@"_table"];
  [keys selectRowIndexes:[NSIndexSet indexSetWithIndex:[other.rowTitles indexOfObject:@"off"]] byExtendingSelection:NO];
  [keys keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:other.room.window.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:36]];
  MVCheck(@"devices: Return on the row chosen presses its Start", [[hubAsked(@"start").lastObject objectForKey:@"id"] isEqual:@"off"], [gSaid description]);
  MVTapEmits(nil);
}

/// The wait that shows under `view`, the first that is not hidden.
MVWaitView *_Nullable MVHubWaitIn(NSView *view) {
  if ([view isKindOfClass:MVWaitView.class] && !view.hiddenOrHasHiddenAncestor) return (MVWaitView *)view;
  for (NSView *sub in view.subviews) {
    MVWaitView *found = MVHubWaitIn(sub);
    if (found) return found;
  }
  return nil;
}

/// A device asked to start said Starting… with nothing turning and no time, for as long as its boot took: the room and
/// its row show it as every wait does, counted from when it was asked.
static void checkStarting(void) {
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *up = device(@"up", @"simulator", @"running");
  NSArray *devices = @[up, device(@"iPhone 17 Pro", @"simulator", @"stopped")];
  [hub show:@{@"devices": devices}];
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  [hub poke:@{@"id": @"iPhone 17 Pro", @"press": @"power"}];
  NSWindow *window = hub.room.window;
  [window layoutIfNeeded];
  MVPump(0.2);
  MVWaitView *room = [hub valueForKey:@"_starts"];
  NSView *list = [hub valueForKey:@"_list"];
  NSString *words = MVFormat(@"Starting %@…", @[@"iPhone 17 Pro"]);
  BOOL spins = room.indicator.style == NSProgressIndicatorStyleSpinning && !room.indicator.hidden;
  MVCheck(@"devices: one starting shows a spinner where it stands, and says it starts by its name", [[hubAsked(@"start").lastObject objectForKey:@"id"] isEqual:@"iPhone 17 Pro"] && !room.hiddenOrHasHiddenAncestor && [room.words isEqual:words] && spins && [[hub valueForKey:@"_about"] isHidden], room.words);
  MVWaitView *listed = MVHubWaitIn(list);
  MVCheck(@"devices: and its row says Starting… beside a spinner of its own", rowTitled(hub, @"iPhone 17 Pro").waitsSince && [listed.words isEqual:MVWord(@"Starting…")] && !listed.indicator.hidden, listed.words);
  // the hub lists its devices every few seconds, a start under way among them
  [hub setValue:[NSDate dateWithTimeIntervalSinceNow:-12] forKey:@"_startingSince"];
  [hub show:@{@"devices": devices}];
  MVPump(0.2);
  listed = MVHubWaitIn(list);
  NSString *twelve = MVFormat(@"%@ s", @[@"12"]);
  MVCheck(@"devices: past 3 s the room and its row say how long it has taken", [room.elapsed isEqual:twelve] && [listed.elapsed isEqual:twelve], [NSString stringWithFormat:@"%@ | %@", room.elapsed, listed.elapsed]);
  MVCheck(@"devices: the room has a Stop, as the hub ends a start it began, and its row has none", room.stop && !room.stop.hiddenOrHasHiddenAncestor && !listed.stop, nil);
  [hub show:@{@"devices": @[up, device(@"iPhone 17 Pro", @"simulator", @"running")]}];
  MVPump(0.2);
  NSTextField *about = [hub valueForKey:@"_about"];
  MVCheck(@"devices: once it runs its wait goes, and the room says it runs", room.hiddenOrHasHiddenAncestor && !room.ticking && !about.hidden && [about.stringValue isEqual:MVWord(@"Running")] && !rowTitled(hub, @"iPhone 17 Pro").waitsSince, about.stringValue);
  MVTapEmits(nil);
  [window orderOut:nil];
}

/// A start a person stops from the room: the hub is asked to stop that device, and the room says at once it is shut down,
/// its wait gone and its Start back, as the hub leaves it.
static void checkStartStopped(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[device(@"iPhone 17 Pro", @"simulator", @"stopped")]}];
  NSArray<NSDictionary *> *kept = MVHubKeepSaid();
  [hub poke:@{@"id": @"iPhone 17 Pro", @"press": @"power"}];
  MVPump(0.2);
  MVWaitView *room = [hub valueForKey:@"_starts"];
  NSButton *stop = MVFindControl(room, @"startStop");
  [stop performClick:nil];
  MVPump(0.2);
  MVCheck(@"devices: the room's Stop is a button by its name, in the Mac's words, and asks the hub to stop that device", stop && stop == room.stop && [stop.title isEqual:MVWord(@"Stop")] && [[hubAsked(@"stop").lastObject objectForKey:@"id"] isEqual:@"iPhone 17 Pro"], kept.description);
  NSTextField *about = [hub valueForKey:@"_about"];
  NSButton *start = [hub valueForKey:@"_start"];
  MVCheck(@"devices: and the room says at once it is shut down, its wait gone and its Start back", room.hiddenOrHasHiddenAncestor && !room.ticking && [about.stringValue isEqual:MVWord(@"Shut down")] && !about.hidden && !start.hidden && !rowTitled(hub, @"iPhone 17 Pro").waitsSince, about.stringValue);
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}

/// What a title field shows, cut at its end where its room ends, as AppKit cuts it.
static NSString *shownOf(NSTextField *field) {
  NSDictionary *font = @{NSFontAttributeName: field.font};
  CGFloat room = NSWidth([field.cell titleRectForBounds:field.bounds]);
  for (NSUInteger n = field.stringValue.length; n > 0; n--) {
    NSString *cut = n == field.stringValue.length ? field.stringValue : [[field.stringValue substringToIndex:n] stringByAppendingString:@"…"];
    if ([cut sizeWithAttributes:font].width <= room) return cut;
  }
  return @"…";
}

/// Cut at its end or in its middle, a name may read as the row's beside it: iPhone 18 Pro Max as iPhone 18 Pro, iPad Pro
/// 13-inch (M5) as iPad Pro 11-inch (M5). No two rows in sight read the same, what is cut read up to its cut, the chosen
/// one with its Start beside it, in Turkish, whose words ran widest.
static void checkNamesApart(void) {
  MVTestTurkish(YES);
  NSMutableArray *devices = [NSMutableArray array];
  for (NSString *name in @[@"iPhone 18 Pro", @"iPhone 18 Pro Max", @"iPad Pro 11-inch (M5)", @"iPad Pro 13-inch (M5)", @"iPad Air 11-inch (M4)", @"iPad Air 13-inch (M4)"]) [devices addObject:device(name, @"simulator", @"stopped")];
  for (int i = 0; i < 24; i++) [devices addObject:device([NSString stringWithFormat:@"iPhone 17 Pro %d", i], @"simulator", @"stopped")];
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": devices}];
  [hub.room.window layoutIfNeeded];
  NSMutableArray<NSString *> *seen = [NSMutableArray array];
  NSString *said = @"";
  for (NSString *name in @[@"iPhone 18 Pro Max", @"iPad Pro 13-inch (M5)"]) {
    [hub poke:@{@"id": name}];
    MVPump(0.2);
    [hub.room.window layoutIfNeeded];
    NSTableView *table = [[hub valueForKey:@"_list"] valueForKey:@"_table"];
    NSRange shown = [table rowsInRect:table.visibleRect];
    NSMutableArray<NSString *> *read = [NSMutableArray array];
    for (NSUInteger at = shown.location; at < NSMaxRange(shown); at++) {
      MVRowCell *cell = [table viewAtColumn:0 row:(NSInteger)at makeIfNecessary:NO];
      if ([cell isKindOfClass:MVRowCell.class] && cell.title && !cell.line.header) [read addObject:[shownOf(cell.title) stringByReplacingOccurrencesOfString:@"…" withString:@""]];
    }
    if ([NSSet setWithArray:read].count != read.count) [seen addObject:[read componentsJoinedByString:@"|"]];
    said = [read componentsJoinedByString:@"|"];
    if (![read containsObject:name]) [seen addObject:[@"cut: " stringByAppendingString:name]];
  }
  MVTestTurkish(NO);
  MVCheck(@"devices: no two rows in sight read the same once cut, and the one chosen beside its Start is whole", !seen.count, seen.count ? [seen componentsJoinedByString:@" / "] : said);
}

/// Who holds a device stands on a line of its own beneath how it stands, whole at the window's first size in each language,
/// an agent's server said as an agent; VoiceOver hears both, read where they are carried, the line's own text field.
static void checkHeldWhole(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array], *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    NSMutableDictionary *plain = [device(@"iPhone 17 Pro Max (iOS 27.2)", @"simulator", @"running") mutableCopy], *named = [device(@"Pixel 9 Pro XL", @"emulator", @"running") mutableCopy];
    plain[@"held"] = @{@"by": @"appdyno mcp"};
    named[@"held"] = @{@"by": @"appdyno mcp",
                       @"as": @"android",
                       @"selected": @YES};
    [hub show:@{@"devices": @[plain, named],
                @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
    [hub.room.window setContentSize:NSMakeSize(1240, 820)];
    [hub.room.window layoutIfNeeded];
    MVPump(0.2);
    MVList *list = [hub valueForKey:@"_list"];
    NSTableView *table = [list valueForKey:@"_table"];
    for (NSDictionary *one in @[plain, named]) {
      NSInteger at = (NSInteger)[list.rows indexOfObject:rowTitled(hub, MVNamedParts(one[@"name"])[0])];
      MVRowCell *cell = at < table.numberOfRows ? [table viewAtColumn:0 row:at makeIfNecessary:YES] : nil;
      NSTextField *beneath = ((NSStackView *)cell.title.superview).arrangedSubviews.lastObject;
      NSString *heard = beneath.accessibilityValue, *how = MVWord(@"Running"), *who = one == plain ? MVWord(@"In use by an agent") : MVFormat(@"In use by an agent as %@, its default", @[@"android"]);
      NSMutableArray<NSString *> *wide = [NSMutableArray array];
      for (NSString *line in [heard componentsSeparatedByString:@"\n"]) [wide addObject:[NSString stringWithFormat:@"%.0f", [line sizeWithAttributes:@{NSFontAttributeName: beneath.font}].width]];
      BOOL inside = NSContainsRect(NSInsetRect(cell.bounds, -0.5, -0.5), [beneath convertRect:beneath.bounds toView:cell]) && [beneath.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(beneath.frame), 10000)].height <= NSHeight(beneath.frame) + 1;
      if (!inside || ![heard containsString:how] || ![heard hasSuffix:[@"\n" stringByAppendingString:who]] || [heard containsString:@"appdyno mcp"]) [wrong addObject:heard ?: @"none"];
      [said addObject:[NSString stringWithFormat:@"%@ “%@” as %@, lines %@ pt in %.0f of a row %.0f by %.0f", beneath.accessibilityRole, heard, inside ? @"whole" : @"cut", [wide componentsJoinedByString:@" and "], NSWidth(beneath.frame), NSWidth(cell.frame), NSHeight(cell.frame)]];
    }
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"held: who holds a device stands whole on a line of its own at the window's first size, in English and Turkish, and VoiceOver hears how it stands and who holds it", !wrong.count && said.count == 4, [said componentsJoinedByString:@"; "]);
}

/// A kind with no device says so beside its New: the window's own words, whole in each language.
static void checkNoneWhole(void) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    [hub show:@{@"devices": @[],
                @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
    [hub.room.window layoutIfNeeded];
    MVPump(0.2);
    NSTableView *table = [[hub valueForKey:@"_list"] valueForKey:@"_table"];
    for (NSInteger at = 0; at < table.numberOfRows; at++) {
      MVRowCell *cell = [table viewAtColumn:0 row:at makeIfNecessary:YES];
      if ([cell isKindOfClass:MVRowCell.class] && cell.title && [shownOf(cell.title) hasSuffix:@"…"] && ![cell.title.stringValue hasSuffix:@"…"]) [cut addObject:shownOf(cell.title)];
    }
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"devices: a kind with none says so whole beside its New, in English and Turkish", !cut.count, [cut componentsJoinedByString:@"|"]);
}

/// What a row says of a device an agent holds, and Side by Side, which asks for the windows of those that run.
static void checkHeld(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableDictionary *ios = [device(@"sim", @"simulator", @"running") mutableCopy], *android = [device(@"emu", @"emulator", @"running") mutableCopy];
  ios[@"held"] = @{@"by": @"appdyno mcp",
                   @"as": @"ios",
                   @"selected": @YES};
  android[@"held"] = @{@"by": @"appdyno mcp", @"as": @"android"};
  [hub show:@{@"devices": @[ios, android, device(@"other", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"emulator"}, @{@"kind": @"simulator"}]}];
  NSString *said = rowTitled(hub, @"sim").detail;
  MVCheck(@"held: a device an agent holds says it is in use, the name it gave it, and which is its default", [said containsString:MVFormat(@"In use by an agent as %@, its default", @[@"ios"])] && [rowTitled(hub, @"emu").detail containsString:MVFormat(@"In use by an agent as %@", @[@"android"])] && ![rowTitled(hub, @"other").detail containsString:MVFormat(@"In use by %@", @[@""])], said);
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  [hub sideBySide:nil];
  NSArray *serials = [hubAsked(@"side").lastObject objectForKey:@"serials"];
  MVCheck(@"held: Side by Side asks for the windows of the devices an agent holds, and of no other", [serials isEqual:@[@"emu", @"sim"]] || [serials isEqual:@[@"sim", @"emu"]], [gSaid description]);
  MVTapEmits(nil);
}

/// Where each part of the hub's window stands, in the window: the sidebar, the room, the search and the list.
static NSString *partsAt(MVHub *hub, NSWindow *window) {
  NSView *side = ((NSSplitViewController *)window.contentViewController).splitViewItems[0].viewController.view;
  NSMutableArray<NSString *> *at = [NSMutableArray array];
  for (NSView *part in @[side, hub.room, [hub valueForKey:@"_search"] ?: NSNull.null, [hub valueForKey:@"_list"] ?: NSNull.null])
    [at addObject:[part isKindOfClass:NSView.class] && part.window ? NSStringFromRect([part convertRect:part.bounds toView:nil]) : @"none"];
  return [at componentsJoinedByString:@", "];
}

/// The hub's window comes in whole, a pass at a time: off screen and empty, its parts made off it, until its sidebar holds
/// its search and its list with the places' rows; and nothing it shows then moves or changes its size as each page is
/// made after it.
static void checkOpensWhole(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSWindow *window = [hub valueForKey:@"_window"];
  BOOL outFirst = !window.isVisible && !window.contentViewController && !hub.opened;
  NSString *cameIn;
  NSUInteger rows = 0;
  for (int pass = 0; pass < 400 && (MVPassesDue() || !cameIn); pass++) {
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.0001, false);
    if (cameIn || !window.isVisible) continue;
    [window layoutIfNeeded];
    cameIn = partsAt(hub, window);
    rows = ((MVList *)[hub valueForKey:@"_list"]).rows.count;
  }
  [window layoutIfNeeded];
  NSString *after = partsAt(hub, window);
  MVCheck(@"hub: its window comes in once its sidebar holds its search and the places' rows, and nothing in it moves as its pages are made after", outFirst && hub.opened && rows >= 5 && ![cameIn containsString:@"none"] && [after isEqual:cameIn], [NSString stringWithFormat:@"out at first %d, %lu rows as it came in at %@; then %@", outFirst, (unsigned long)rows, cameIn, after]);
  [window orderOut:nil];
}

void MVCheckHubDevices(void) {
  checkOpensWhole();
  checkSections();
  MVCheckHubDownload();
  checkHeld();
  checkHeldWhole();
  checkStartAtRest();
  checkStarting();
  checkStartStopped();
  checkNamesApart();
  checkNoneWhole();
  MVCheckHubSheet();
}

NSArray<NSDictionary *> *MVHubKeepSaid(void) {
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  return gSaid;
}

NSArray<NSDictionary *> *MVHubAsked(NSString *action) {
  return hubAsked(action);
}

MVRow *_Nullable MVHubRowTitled(MVHub *hub, NSString *title) {
  return rowTitled(hub, title);
}

NSDictionary *MVHubDevice(NSString *id, NSString *kind, NSString *state) {
  return device(id, kind, state);
}
