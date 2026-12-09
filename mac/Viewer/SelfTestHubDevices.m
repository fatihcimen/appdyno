// The hub's devices as a person finds them: a section for each kind with every one listed and its Start, why a kind has
// none, and the sheet that makes one, which asks as it opens and says in itself what went wrong.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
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

/// Where each field and menu of a view ends on the right, in its window.
static void addEdges(NSView *view, NSMutableSet<NSNumber *> *edges) {
  BOOL field = [view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable;
  if (field || [view isKindOfClass:NSPopUpButton.class]) [edges addObject:@(round(NSMaxX([view convertRect:view.bounds toView:nil])))];
  for (NSView *sub in view.subviews) addEdges(sub, edges);
}

/// The first control under `view` that does not stand inside `sheet` with a margin, by name or kind; nil where all do.
static NSString *_Nullable outOfSheet(NSView *view, NSView *sheet) {
  for (NSView *part in view.subviews) {
    if (part.isHiddenOrHasHiddenAncestor) continue;
    BOOL control = [part isKindOfClass:NSControl.class] && (![part isKindOfClass:NSTextField.class] || ((NSTextField *)part).editable);
    if (control && !NSContainsRect(NSInsetRect(sheet.bounds, 12, 12), [part convertRect:part.bounds toView:sheet])) return part.identifier ?: NSStringFromClass(part.class);
    NSString *deeper = outOfSheet(part, sheet);
    if (deeper) return deeper;
  }
  return nil;
}

/// The first field a person types in under a view.
static NSTextField *_Nullable fieldIn(NSView *view) {
  if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).editable) return (NSTextField *)view;
  for (NSView *sub in view.subviews)
    if (fieldIn(sub)) return fieldIn(sub);
  return nil;
}

static void checkSections(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
  NSString *open = [NSString stringWithFormat:@"▾ %@ (13)", MVWord(@"Simulators")];
  MVCheck(@"devices: a long section says its count, open", [hub.rowTitles containsObject:open] && [hub.rowTitles containsObject:@"off11"], [hub.rowTitles componentsJoinedByString:@"|"]);
  MVPokeRow(hub, open);
  MVPump(0.2);
  MVCheckRowClick(@"devices: folded, it keeps what runs", ![hub.rowTitles containsObject:@"off11"] && [hub.rowTitles containsObject:@"up"], [hub.rowTitles componentsJoinedByString:@"|"]);
  // a search sets the fold aside on the same heading, drawn anew where rows come and go beside it, and leaves it as it was
  MVList *list = [hub valueForKey:@"_list"];
  // folded as its click folds it, where this macOS takes no click a test sends
  if ([hub.rowTitles containsObject:open]) list.onSelect(rowTitled(hub, open));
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
  MVCheck(@"devices: a search sets a heading's fold aside and draws it so, and leaves it folded", [reads isEqual:MVWord(@"Simulators")] && [hub.rowTitles containsObject:[open stringByReplacingOccurrencesOfString:@"▾" withString:@"▸"]] && ![hub.rowTitles containsObject:@"off11"], [NSString stringWithFormat:@"drawn %@; then %@", reads, [hub.rowTitles componentsJoinedByString:@"|"]]);
  // why a kind has none, and what to do, where its tool fails; and that a slow one is still asked
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator",
                            @"problem": @{@"said": @"Xcode's license is not agreed to", @"fix": @"run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree"}},
                          @{@"kind": @"emulator",
                            @"waiting": @YES}]}];
  MVRow *why = rowTitled(hub, MVSentence(@"Xcode's license is not agreed to"));
  MVCheck(@"devices: a kind whose tool fails says why, and what to do", why && [why.detail hasPrefix:MVCapitalized(MVSentence(@"run `sudo xcodebuild -license accept` in a terminal, or open Xcode once and agree"))], [hub.rowTitles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: and one still asked says so", rowTitled(hub, MVWord(@"Asking for them…")) != nil, [hub.rowTitles componentsJoinedByString:@"|"]);
  MVCheck(@"devices: with no device at all Connect a Phone stands", hub.placeShown != nil, nil);
  MVTapEmits(nil);
  // an emulator chosen shut down runs under its serial, and is still the one chosen
  MVHub *other = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
  MVHub *tall = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
  MVHub *other = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [other show:@{@"devices": devices}];
  [other.room.window layoutIfNeeded];
  NSTableView *keys = [[other valueForKey:@"_list"] valueForKey:@"_table"];
  [keys selectRowIndexes:[NSIndexSet indexSetWithIndex:[other.rowTitles indexOfObject:@"off"]] byExtendingSelection:NO];
  [keys keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:other.room.window.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:36]];
  MVCheck(@"devices: Return on the row chosen presses its Start", [[hubAsked(@"start").lastObject objectForKey:@"id"] isEqual:@"off"], [gSaid description]);
  MVTapEmits(nil);
}

/// The wait that shows under `view`, the first that is not hidden.
static MVWaitView *_Nullable waitIn(NSView *view) {
  if ([view isKindOfClass:MVWaitView.class] && !view.hiddenOrHasHiddenAncestor) return (MVWaitView *)view;
  for (NSView *sub in view.subviews) {
    MVWaitView *found = waitIn(sub);
    if (found) return found;
  }
  return nil;
}

/// A device asked to start said Starting… with nothing turning and no time, for as long as its boot took: the room and
/// its row show it as every wait does, counted from when it was asked.
static void checkStarting(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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
  MVWaitView *listed = waitIn(list);
  MVCheck(@"devices: and its row says Starting… beside a spinner of its own", rowTitled(hub, @"iPhone 17 Pro").waitsSince && [listed.words isEqual:MVWord(@"Starting…")] && !listed.indicator.hidden, listed.words);
  // the hub lists its devices every few seconds, a start under way among them
  [hub setValue:[NSDate dateWithTimeIntervalSinceNow:-12] forKey:@"_startingSince"];
  [hub show:@{@"devices": devices}];
  MVPump(0.2);
  listed = waitIn(list);
  NSString *twelve = MVFormat(@"%@ s", @[@"12"]);
  MVCheck(@"devices: past 3 s the room and its row say how long it has taken", [room.elapsed isEqual:twelve] && [listed.elapsed isEqual:twelve], [NSString stringWithFormat:@"%@ | %@", room.elapsed, listed.elapsed]);
  MVCheck(@"devices: and neither has a Stop, as the hub takes nothing that stops a start", !room.stop && !listed.stop, nil);
  [hub show:@{@"devices": @[up, device(@"iPhone 17 Pro", @"simulator", @"running")]}];
  MVPump(0.2);
  NSTextField *about = [hub valueForKey:@"_about"];
  MVCheck(@"devices: once it runs its wait goes, and the room says it runs", room.hiddenOrHasHiddenAncestor && !room.ticking && !about.hidden && [about.stringValue isEqual:MVWord(@"Running")] && !rowTitled(hub, @"iPhone 17 Pro").waitsSince, about.stringValue);
  MVTapEmits(nil);
  [window orderOut:nil];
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
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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

/// A kind with no device says so beside its New: the window's own words, whole in each language.
static void checkNoneWhole(void) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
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

static NSDictionary *catalog(void) {
  return @{@"models": @[@{@"name": @"iPhone 18 Pro", @"id": @"a"}, @{@"name": @"iPhone Duo", @"id": @"b"}],
           @"systems": @[@{@"name": @"iOS 26.5",
                           @"id": @"s1",
                           @"models": @[@"a"]},
                         @{@"name": @"iOS 27.2",
                           @"id": @"s2",
                           @"models": @[@"b"]},
                         @{@"name": @"iOS 27.2",
                           @"id": @"s3",
                           @"models": @[@"a", @"b"]}]};
}

static void checkSheet(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[device(@"up", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSWindow *window = hub.room.window;
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  [hub poke:@{@"ask": @"simulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSWindow *panel = window.attachedSheet;
  NSView *sheet = panel.contentView;
  if (!panel || !sheet) return MVCheck(@"sheet: it stands at once", NO, nil);
  NSButton *create = MVFindControl(sheet, @"create");
  [sheet layoutSubtreeIfNeeded];
  NSString *out = outOfSheet(sheet, sheet);
  MVCheck(@"sheet: as it waits, each control stands inside it with its margin", !out, [NSString stringWithFormat:@"%@ out of %@", out, NSStringFromRect(sheet.bounds)]);
  MVCheck(@"sheet: it stands at once, asks what can be made, and waits", sheet && [[hubAsked(@"choices").lastObject objectForKey:@"kind"] isEqual:@"simulator"] && !create.enabled && [((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue isEqual:MVWord(@"Reading what this Mac can make…")], [gSaid description]);
  NSTextField *name = fieldIn(sheet);
  MVCheck(@"sheet: its name field is heard by the name beside it, typed in or not", [name.accessibilityLabel isEqual:MVWord(@"Name")], name.accessibilityLabel);
  [hub show:@{@"choices": @{@"simulator": @{@"problem": @{@"said": @"No iOS runtime is installed", @"fix": @"Xcode, Settings, Components: get iOS, then try again"}}}}];
  MVPump(0.1);
  NSString *status = ((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue;
  MVCheck(@"sheet: what failed is said in it, with what to do and Try Again", [status hasPrefix:MVSentence(@"No iOS runtime is installed")] && !MVFindControl(sheet, @"newRetry").hidden && !create.enabled, status);
  MVClickControl(panel, MVFindControl(sheet, @"newRetry"), @"newRetry");
  MVPump(0.1);
  MVCheck(@"sheet: Try Again asks again", hubAsked(@"choices").count == 2, [gSaid description]);
  [hub show:@{@"choices": @{@"simulator": catalog()}}];
  MVPump(0.1);
  NSPopUpButton *system = (NSPopUpButton *)MVViewNamed(sheet, @"system"), *model = (NSPopUpButton *)MVViewNamed(sheet, @"model");
  // two runtimes of one name, as iOS 27.2 and the iOS 27.2 of one model: each a row, and the newest chosen
  NSRect pressed = [create convertRect:create.bounds toView:nil];
  MVCheck(@"sheet: filled, it is as tall as its rows, its buttons as far from its foot as its title from its head", NSMinY(pressed) < 26, [NSString stringWithFormat:@"%.0f under Create", NSMinY(pressed)]);
  MVCheck(@"sheet: a system of a name another has is a row of its own, and the last is chosen", system.numberOfItems == 3 && system.indexOfSelectedItem == 2 && create.enabled, [NSString stringWithFormat:@"%ld rows, %ld chosen", (long)system.numberOfItems, (long)system.indexOfSelectedItem]);
  [model selectItemAtIndex:1];
  [system selectItemAtIndex:1];
  [system sendAction:system.action to:system.target];
  MVCheck(@"sheet: a system offers only the models it runs, and the one chosen stays", model.numberOfItems == 1 && [model.selectedItem.representedObject isEqual:@"b"], [model.itemTitles componentsJoinedByString:@"|"]);
  [system selectItemAtIndex:0];
  [system sendAction:system.action to:system.target];
  MVCheck(@"sheet: and where it does not run it, the first it does", model.numberOfItems == 1 && [model.selectedItem.representedObject isEqual:@"a"], [model.itemTitles componentsJoinedByString:@"|"]);
  NSMutableSet<NSNumber *> *edges = [NSMutableSet set];
  [sheet layoutSubtreeIfNeeded];
  addEdges(sheet, edges);
  MVCheck(@"sheet: its name, model and system end on one edge", edges.count == 1, edges.description);
  [hub poke:@{@"press": @"create", @"name": @"Made"}];
  NSDictionary *asked = hubAsked(@"new").lastObject;
  MVCheck(@"sheet: Create asks for the model and system chosen, and the sheet stays, making it", [asked[@"model"] isEqual:@"a"] && [asked[@"system"] isEqual:@"s1"] && [asked[@"name"] isEqual:@"Made"] && window.attachedSheet && !create.enabled, [asked description]);
  [hub show:@{@"made": @{@"kind": @"simulator", @"problem": @{@"said": @"Incompatible device"}}}];
  MVPump(0.1);
  MVCheck(@"sheet: why it was not made is said in it, and Create can be pressed again", window.attachedSheet && create.enabled && [((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue isEqual:@"Incompatible device"], nil);
  [hub show:@{@"made": @{@"kind": @"simulator", @"id": @"new"}}];
  MVPump(0.6);
  [hub show:@{@"devices": @[device(@"up", @"simulator", @"running"), device(@"new", @"simulator", @"stopped")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  MVPump(0.1);
  MVCheck(@"sheet: one made closes it, and is chosen, said as starting", !window.attachedSheet && [rowTitled(hub, @"new").detail isEqual:MVWord(@"Starting…")] && [[hub valueForKey:@"_shown"][@"id"] isEqual:@"new"], hub.chosen);
  // under a device allow list Create is refused, and the reason is said before it is pressed
  NSString *why = @"The hub was started with a list of allowed devices, so it makes no new one: start it without --allow-devices to make one.";
  [hub poke:@{@"ask": @"emulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  [hub show:@{@"choices": @{@"emulator": @{@"models": @[@{@"name": @"Pixel 9", @"id": @"p"}], @"systems": @[@{@"name": @"API 36", @"id": @"i"}], @"refused": why}}}];
  MVPump(0.1);
  sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"sheet: New Emulator stands", NO, nil);
  NSTextField *refused = (NSTextField *)MVViewNamed(sheet, @"newRefused");
  MVCheck(@"sheet: a sheet that can make none says why, whole, and cannot be sent", [refused.stringValue isEqual:MVWord(why)] && !refused.hidden && NSHeight(refused.frame) > 20 && !MVFindControl(sheet, @"create").enabled, refused.stringValue);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}

/// What a row says of a device an agent holds, and Side by Side, which asks for the windows of those that run.
static void checkHeld(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSMutableDictionary *ios = [device(@"sim", @"simulator", @"running") mutableCopy], *android = [device(@"emu", @"emulator", @"running") mutableCopy];
  ios[@"held"] = @{@"by": @"appdyno mcp",
                   @"as": @"ios",
                   @"selected": @YES};
  android[@"held"] = @{@"by": @"appdyno mcp", @"as": @"android"};
  [hub show:@{@"devices": @[ios, android, device(@"other", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"emulator"}, @{@"kind": @"simulator"}]}];
  NSString *said = rowTitled(hub, @"sim").detail;
  MVCheck(@"held: a device an agent holds says the name it gave it, and which is its default", [said containsString:MVFormat(@"Held as %@, the default", @[@"ios"])] && [rowTitled(hub, @"emu").detail containsString:MVFormat(@"Held as %@", @[@"android"])] && ![rowTitled(hub, @"other").detail containsString:MVWord(@"Held")], said);
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  [hub sideBySide:nil];
  NSArray *serials = [hubAsked(@"side").lastObject objectForKey:@"serials"];
  MVCheck(@"held: Side by Side asks for the windows of the devices an agent holds, and of no other", [serials isEqual:@[@"emu", @"sim"]] || [serials isEqual:@[@"sim", @"emu"]], [gSaid description]);
  MVTapEmits(nil);
}

/// A system to download says how large and whose terms before Create, which says it downloads; a bar fills as it comes.
static void checkDownload(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  NSWindow *window = hub.room.window;
  gSaid = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSaid addObject:message];
  });
  [hub poke:@{@"ask": @"emulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSDictionary *fetch = @{@"parts": @[@"the emulator"],
                          @"bytes": @2293321026,
                          @"disk": @7789740007,
                          @"terms": @"Google's terms"};
  [hub show:@{@"choices": @{@"emulator": @{@"models": @[@{@"id": @"pixel_7", @"name": @"Pixel 7"}], @"systems": @[@{@"id": @"i",
                                                                                                                    @"name": @"API 36, google apis",
                                                                                                                    @"models": @[@"pixel_7"],
                                                                                                                    @"fetch": fetch}]}}}];
  MVPump(0.1);
  NSView *sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"download: the sheet stands", NO, nil);
  // answered as it still opens, as a hub answers at once: what it holds stands inside it, its margin kept
  [sheet layoutSubtreeIfNeeded];
  NSString *out = outOfSheet(sheet, sheet);
  MVCheck(@"sheet: answered as it opens, each control stands inside it with its margin", !out, [NSString stringWithFormat:@"%@ out of %@", out, NSStringFromRect(sheet.bounds)]);
  NSTextField *said = (NSTextField *)MVViewNamed(sheet, @"newFetch");
  NSButton *create = MVFindControl(sheet, @"create");
  MVCheck(@"download: the sheet says how large and whose terms, whole, before its button, which says it downloads", !said.hidden && [said.stringValue containsString:MVDecimal(2.3)] && [said.stringValue containsString:@"https://developer.android.com/studio/terms"] && NSHeight(said.frame) > 30 && [create.title isEqual:MVWord(@"Download and Create")] && create.enabled, said.stringValue);
  [hub poke:@{@"press": @"create", @"name": @""}];
  MVCheck(@"download: the press says the person read what it downloads", [[hubAsked(@"new").lastObject objectForKey:@"fetch"] isEqual:@YES], [gSaid description]);
  [hub show:@{@"making": @{@"kind": @"emulator", @"said": @"downloading", @"done": @0.25}}];
  MVPump(0.1);
  NSProgressIndicator *bar = (NSProgressIndicator *)MVViewNamed(sheet, @"newProgress");
  NSString *status = ((NSTextField *)MVViewNamed(sheet, @"newStatus")).stringValue;
  MVCheck(@"download: a bar fills as it comes, and the sheet stays", !bar.hidden && bar.doubleValue == 0.25 && window.attachedSheet && !create.enabled && [status isEqual:MVFormat(@"Downloading from Google, %@", @[MVPercent(25)])], status);
  [hub show:@{@"made": @{@"kind": @"emulator", @"problem": @{@"said": @"The download failed"}}}];
  MVPump(0.1);
  MVCheck(@"download: one that failed leaves the bar, says why, and can be pressed again", bar.hidden && create.enabled, nil);
  [hub poke:@{@"press": @"create", @"name": @""}];
  MVClickControl(window.attachedSheet, MVFindControl(sheet, @"cancel"), @"cancel");
  MVPump(0.1);
  MVCheck(@"download: Cancel while it downloads stops it, and the sheet goes", [[hubAsked(@"cancel").lastObject objectForKey:@"kind"] isEqual:@"emulator"] && !window.attachedSheet, [gSaid description]);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}

void MVCheckHubDevices(void) {
  checkSections();
  checkDownload();
  checkHeld();
  checkStartAtRest();
  checkStarting();
  checkNamesApart();
  checkNoneWhole();
  checkSheet();
}
