// The keys of the app's menus against the Mac's own (MK4): no key the system keeps for itself, and each standard key
// with its standard meaning, as the Human Interface Guidelines' table of keyboard shortcuts gives it, but for the
// exceptions named here. What breaks a standard key today is listed, and the list may only shrink: a key fixed leaves it.
#import "HubParts.h"
#import "Inspector.h"
#import "SelfTest.h"
#import "Window.h"
#import "Words.h"

/// SelfTestReach.m's: how a person with no pointer reaches a device's screen.
void MVCheckReach(void);

/// What a standard key does: an action by its selector's name, or a title that begins with the words after `title:`.
static NSDictionary<NSString *, NSArray<NSString *> *> *standardKeys(void) {
  return @{
    @"⌘A": @[@"selectAll:"],
    @"⇧⌘A": @[@"title:Deselect All"],
    @"⌘B": @[@"title:Bold"],
    @"⌘C": @[@"copy:"],
    @"⇧⌘C": @[@"orderFrontColorPanel:", @"title:Show Colors"],
    @"⌃⌘C": @[@"title:Copy Style"],
    @"⌘E": @[@"title:Use Selection for Find"],
    @"⌘F": @[@"title:Find", @"performFindPanelAction:", @"performTextFinderAction:"],
    @"⌥⌘F": @[@"title:Search", @"title:Find"],
    @"⌃⌘F": @[@"toggleFullScreen:", @"title:Enter Full Screen"],
    @"⌘G": @[@"title:Find Next"],
    @"⇧⌘G": @[@"title:Find Previous"],
    @"⌘H": @[@"hide:"],
    @"⌥⌘H": @[@"hideOtherApplications:"],
    @"⌘I": @[@"title:Italic", @"title:Get Info"],
    @"⌘J": @[@"title:Jump to Selection"],
    @"⌘M": @[@"performMiniaturize:"],
    @"⌘N": @[@"title:New"],
    @"⌘O": @[@"openDocument:", @"title:Open…"],
    @"⌘P": @[@"print:", @"title:Print"],
    @"⇧⌘P": @[@"runPageLayout:", @"title:Page Setup"],
    @"⌘Q": @[@"terminate:"],
    @"⌘S": @[@"title:Save"],
    @"⇧⌘S": @[@"title:Save", @"title:Duplicate"],
    @"⌘T": @[@"orderFrontFontPanel:", @"title:Show Fonts", @"title:New Tab"],
    @"⌥⌘T": @[@"toggleToolbarShown:", @"title:Show Toolbar", @"title:Hide Toolbar"],
    @"⌘U": @[@"title:Underline"],
    @"⌘W": @[@"performClose:", @"title:Close"],
    @"⌥⌘W": @[@"title:Close All"],
    @"⌘Z": @[@"undo:"],
    @"⇧⌘Z": @[@"redo:"],
    @"⌘,": @[@"title:Settings"],
    @"⌘?": @[@"openHelp:", @"openWindowHelp:", @"showHelp:", @"title:Appdyno Help"],
    @"⌘;": @[@"title:Check Document Now"],
    @"⌘:": @[@"title:Show Spelling"],
  };
}

/// Keys the system keeps: an app's item on one of them never runs, or takes from the system what a person expects.
static NSSet<NSString *> *systemKeys(void) {
  return [NSSet setWithArray:@[@"⌘Space", @"⌃Space", @"⌥⌘Space", @"⌘Tab", @"⇧⌘Tab", @"⌘`", @"⌥⌘Esc", @"⌃⌘Q", @"⇧⌘Q", @"⌥⇧⌘Q", @"⇧⌘3", @"⇧⌘4", @"⇧⌘5", @"⌥⌘D", @"⌃⌘D"]];
}

/// Standard keys the app gives another meaning, kept because the app has no such window or command (HIG/the-menu-bar
/// drops what does not apply): it formats no text, and never prints.
/// ⌃⌘C opens the device's own panel of switches, by its name on each: Control Center on iOS, Quick Settings on Android.
static NSDictionary<NSString *, NSArray<NSString *> *> *namedExceptions(void) {
  return @{@"⇧⌘C": @[@"Copy Screen"],
           @"⇧⌘P": @[@"Send Push"],
           @"⌃⌘C": @[@"Control Center", @"Quick Settings"]};
}

/// What 1.6's keyboard step moved off a standard key: none is left.
static NSSet<NSString *> *knownBroken(void) {
  return [NSSet set];
}

/// The keys 1.6's keyboard step sets, each with the words of its item: in the hub's menu bar or a device's window's, the
/// hub's devices A to H by ⌘ and their number.
static NSDictionary<NSString *, NSString *> *plannedKeys(void) {
  return @{@"⌥⌘T": @"Hide Toolbar",
           @"⌥⇧⌘R": @"Record Flow",
           @"⌥⌘F": @"Search Devices",
           @"⌃⌘F": @"Enter Full Screen",
           @"⌘O": @"Open…",
           @"⇧⌘O": @"Open Link…",
           @"⌃⇧⌘H": @"App Switcher",
           @"⇧⌘A": @"Deselect All",
           @"⌘F": @"Find",
           @"⌘S": @"Save Screenshot",
           @"⌘R": @"Refresh Pane",
           @"⌃⌘1": @"Network",
           @"⌃⌘2": @"Tests",
           @"⌃⌘3": @"AI Clients",
           @"⌃⌘4": @"Help",
           @"⌘1": @"A",
           @"⌘2": @"B",
           @"⌘8": @"H"};
}

/// A key as a person reads it in a menu: ⌃⌥⇧⌘ and the key.
static NSString *keyOf(NSMenuItem *item) {
  NSEventModifierFlags mods = item.keyEquivalentModifierMask;
  NSString *key = item.keyEquivalent;
  // a capital letter is pressed with shift
  if (key.length == 1 && [NSCharacterSet.uppercaseLetterCharacterSet characterIsMember:[key characterAtIndex:0]]) mods |= NSEventModifierFlagShift;
  NSDictionary *named = @{@" ": @"Space", @"\t": @"Tab", @"\x1b": @"Esc", @"\r": @"Return"};
  NSString *shown = named[key] ?: key.uppercaseString;
  return [NSString stringWithFormat:@"%@%@%@%@%@", mods & NSEventModifierFlagControl ? @"⌃" : @"", mods & NSEventModifierFlagOption ? @"⌥" : @"", mods & NSEventModifierFlagShift ? @"⇧" : @"", mods & NSEventModifierFlagCommand ? @"⌘" : @"", shown];
}

static BOOL means(NSMenuItem *item, NSArray<NSString *> *meanings) {
  for (NSString *meaning in meanings)
    if ([meaning hasPrefix:@"title:"] ? [item.title hasPrefix:[meaning substringFromIndex:6]] : item.action == NSSelectorFromString(meaning)) return YES;
  return NO;
}

/// Every item's title not in title case, in a menu and those under it.
static void cased(NSMenu *menu, NSMutableOrderedSet<NSString *> *found) {
  for (NSMenuItem *item in menu.itemArray) {
    // the Window menu's list of open windows, each item aimed at its window: a window's own title, which the app does not
    // write as a command's (known by its target, so the one call that brings a window forward stays the app's only one);
    // and the app's windows in other processes and the hub's devices, by the names they have
    if ([item.target isKindOfClass:NSWindow.class] || [item.identifier hasPrefix:@"windowList"]) continue;
    if (!item.isSeparatorItem && item.title.length && !MVTitleCased(item.title)) [found addObject:[NSString stringWithFormat:@"%@ › %@", menu.title, item.title]];
    if (item.submenu) cased(item.submenu, found);
  }
}

/// Menu items whose titles broke title case before 1.6's words step: each leaves the list as it is fixed.
static NSSet<NSString *> *knownUncased(void) {
  return [NSSet set];
}

/// Every item with a key, in a menu and those under it.
static void keyed(NSMenu *menu, NSMutableArray<NSMenuItem *> *items) {
  for (NSMenuItem *item in menu.itemArray) {
    if (item.keyEquivalent.length) [items addObject:item];
    if (item.submenu) keyed(item.submenu, items);
  }
}

/// Every control a device has, of a phone's and a watch's.
static NSArray<NSString *> *deviceControls(void) {
  return @[@"back", @"home", @"appSwitch", @"lock", @"volumeUp", @"volumeDown", @"quickSettings", @"notifications", @"rotateLeft", @"rotateRight", @"siri", @"shake", @"spotlight"];
}

/// The hub's menu bar with a device's items in it, and a device's window's own with every control a device has.
static NSArray<NSMenu *> *allMenus(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray<NSDictionary *> *devices = [NSMutableArray array];
  for (NSString *name in @[@"A", @"B", @"C", @"D", @"E", @"F", @"G", @"H", @"I"]) [devices addObject:@{@"id": name, @"serial": name, @"kind": @"simulator", @"state": @"shutdown", @"name": name}];
  [hub show:@{@"devices": devices}];
  NSMenu *bar = MVHubMenu(hub);
  NSMenu *device = [bar itemWithTitle:MVWord(@"Device")].submenu;
  if (device) [hub menuNeedsUpdate:device];
  // the hub's devices by number, as the Window menu reads them as it opens
  NSMenu *window = [bar itemWithTitle:MVWord(@"Window")].submenu;
  [window.delegate menuNeedsUpdate:window];
  // each with the Network window's own items, as they stand while it is key
  NSArray<NSMenu *> *bars = @[bar, MVMainMenu(deviceControls())];
  for (NSMenu *one in bars) MVNetworkMenuJoin(one, hub);
  return bars;
}

/// Each item's title in title case (WR1), as the Mac's own menus write theirs.
static void checkCase(NSArray<NSMenu *> *menus) {
  NSMutableOrderedSet<NSString *> *found = [NSMutableOrderedSet orderedSet];
  for (NSMenu *menu in menus) cased(menu, found);
  MVCheckKnown(@"menus: each item's title in title case, but for those known before 1.6", MVSaidAsIs(found.array), knownUncased());
}

/// A menu's titles in their order, a line between groups as a dash.
static NSArray<NSString *> *titles(NSMenu *menu) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray) [said addObject:item.isSeparatorItem ? @"-" : item.title];
  return said;
}

/// The order Apple's guidelines give Edit and View, in both windows; File's Connect a Phone, which asks nothing, without
/// the three points of an item that asks; and each window's Help, which opens on its key and has one name for the report.
static void checkOrder(NSArray<NSMenu *> *menus) {
  NSArray<NSString *> *wants = @[MVWord(@"Hide Toolbar"), MVWord(@"Customize Toolbar…"), MVWord(@"Show Sidebar"), MVWord(@"Enter Full Screen")];
  NSArray<NSString *> *views = titles([menus[0] itemWithTitle:MVWord(@"View")].submenu), *own = titles([menus[1] itemWithTitle:MVWord(@"View")].submenu);
  BOOL last = views.count > 4 && [[views subarrayWithRange:NSMakeRange(views.count - 4, 4)] isEqual:wants];
  MVCheck(@"menus: View ends in the toolbar's items, the sidebar's, then Enter Full Screen, as Apple orders them", last && [own.lastObject isEqual:wants[3]] && ![own containsObject:wants[2]], [[views componentsJoinedByString:@" | "] stringByAppendingFormat:@" // %@", [own componentsJoinedByString:@" | "]]);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSMenu *bar in menus) {
    NSMenu *edit = [bar itemWithTitle:MVWord(@"Edit")].submenu, *help = [bar itemWithTitle:MVWord(@"Help")].submenu;
    NSMenuItem *delete = [edit itemWithTitle:MVWord(@"Delete")];
    if (!delete || delete.action != @selector(delete:) || delete.target || delete.keyEquivalent.length || [edit indexOfItem:delete] != [edit indexOfItemWithTitle:MVWord(@"Paste")] + 1) [wrong addObject:[titles(edit) componentsJoinedByString:@" | "]];
    if (![help itemWithTitle:MVWord(@"Report a Problem…")]) [wrong addObject:[titles(help) componentsJoinedByString:@" | "]];
    NSMenuItem *first = help.itemArray.firstObject;
    if (![first.title isEqual:MVWord(@"Appdyno Help")] || ![first.keyEquivalent isEqual:@"?"] || !first.action) [wrong addObject:[titles(help) componentsJoinedByString:@" | "]];
  }
  MVCheck(@"menus: Edit has Delete under Paste with no key of its own, and Help begins with Appdyno Help, on ⌘?, and names the report alike, in the hub and in a device's window", !wrong.count, [wrong componentsJoinedByString:@" // "]);
  NSMenu *file = [menus[0] itemWithTitle:MVWord(@"File")].submenu;
  MVCheck(@"menus: File's Connect a Phone, which asks nothing, has its page's name", [file itemWithTitle:MVWord(@"Connect a Phone")].action == NSSelectorFromString(@"connectPhone:"), [titles(file) componentsJoinedByString:@" | "]);
}

/// Whether a menu, or one under it, has an item for a control by its name, or one that shows a pane by its name.
static BOOL reaches(NSMenu *menu, NSString *name, NSString *_Nullable titled) {
  for (NSMenuItem *item in menu.itemArray) {
    BOOL named = titled && !item.submenu && ([item.title isEqual:titled] || [item.title isEqual:[@"Show " stringByAppendingString:titled]]);
    if ([item.representedObject isEqual:name] || named) return YES;
    if (item.submenu && reaches(item.submenu, name, titled)) return YES;
  }
  return NO;
}

/// What the menu bar could not reach before 1.6's keyboard step: none is left.
static NSSet<NSString *> *knownUnreached(void) {
  return [NSSet set];
}

/// What a person may put on a bar: each control of the table, a device's own where it has it, and the hub's own in it.
static NSArray<NSString *> *paletteOf(NSArray<NSString *> *controls, BOOL hub) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *name in MVControlNames())
    if ((!MVDeviceControl(name) || [controls containsObject:name]) && (hub || ![name isEqual:@"beside"])) [names addObject:name];
  return names;
}

/// Each toolbar item a person may put on the bar and each Inspector pane reached from the menu bar too (TB5, MK2): a
/// person who works by the keyboard, or looks for a command in the menus, finds every one there.
static void checkParity(NSArray<NSMenu *> *menus) {
  NSArray *panes = MVInspectorNames();
  NSMutableOrderedSet<NSString *> *unreached = [NSMutableOrderedSet orderedSet];
  for (NSMenu *menu in menus) {
    BOOL hub = menu == menus.firstObject;
    NSString *which = hub ? @"hub" : @"window";
    // the hub's with no device chosen, which has none of a device's own: those the bar holds first, known unreached
    for (NSString *name in paletteOf(hub ? @[@"back", @"home", @"appSwitch", @"lock"] : deviceControls(), hub))
      if (!reaches(menu, name, nil)) [unreached addObject:[NSString stringWithFormat:@"%@: toolbar %@", which, name]];
    for (NSString *pane in panes)
      if (!reaches(menu, [@"pane:" stringByAppendingString:pane], MVWord(pane))) [unreached addObject:[NSString stringWithFormat:@"%@: pane %@", which, pane]];
  }
  MVCheckKnown(@"menus: each toolbar item and Inspector pane is reached from the menu bar, but for those known before 1.6", MVSaidAsIs(unreached.array), knownUnreached());
}

/// View › Inspector in a device's own window: ⌥⌘ and a number choose a tab, a segment's name its pane, a tab shows again
/// the segment chosen last, and the tab and segment shown are checked.
static void checkInspectorMenu(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"views",
                      @"look": @{@"controls": @[@"home"]}}];
  NSMenu *menu = MVInspectorMenu(@selector(control:));
  NSMenuItem *third = nil, *views = nil, *screen = nil;
  for (NSMenuItem *item in menu.itemArray) {
    if ([item.keyEquivalent isEqual:@"3"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagOption)) third = item;
    if ([item.representedObject isEqual:@"pane:Views"]) views = item;
    if ([item.representedObject isEqual:@"pane:Screen"]) screen = item;
  }
  if (!third || !views || !screen) {
    MVCheck(@"menus: View › Inspector holds ⌥⌘3, Views and Screen", NO, [NSString stringWithFormat:@"⌥⌘3 %d, Views %d, Screen %d", third != nil, views != nil, screen != nil]);
    [window leave];
    return;
  }
  [window control:third];
  BOOL logs = window.inspecting && window.inspector.chosen == MVPaneLogs;
  [window control:views];
  NSMutableArray<NSString *> *checked = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray) {
    [(id<NSUserInterfaceValidations>)window validateUserInterfaceItem:item];
    if (item.state == NSControlStateValueOn) [checked addObject:item.title];
  }
  MVCheck(@"menus: ⌥⌘3 shows Logs, a segment's name its pane, and View › Inspector checks the tab and the segment shown", logs && window.inspector.chosen == MVPaneViews && [checked isEqual:(@[MVWord(@"Screen"), MVWord(@"Views")])], [checked componentsJoinedByString:@", "]);
  [window showPane:MVPaneLogs];
  [window control:screen];
  MVCheck(@"inspector: a tab chosen again shows the segment it showed last in its window", window.inspector.chosen == MVPaneViews, @(window.inspector.chosen).stringValue);
  [window leave];
}

/// Each key two items of one menu bar share: the hub's, or a device's own window's, each with the Network window's items.
static NSArray<NSString *> *twice(NSArray<NSMenu *> *menus) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSMenu *bar in menus) {
    NSMutableArray<NSMenuItem *> *all = [NSMutableArray array];
    keyed(bar, all);
    NSMutableDictionary<NSString *, NSMenuItem *> *seen = [NSMutableDictionary dictionary];
    for (NSMenuItem *item in all) {
      NSString *key = keyOf(item);
      if (seen[key]) [found addObject:[NSString stringWithFormat:@"%@ %@ and %@", key, seen[key].title, item.title]];
      else seen[key] = item;
    }
  }
  return found;
}

/// Each key 1.6's keyboard step sets that no item has with its words.
static NSArray<NSString *> *unset(NSArray<NSMenuItem *> *items) {
  NSMutableArray<NSString *> *missing = [NSMutableArray array];
  [plannedKeys() enumerateKeysAndObjectsUsingBlock:^(NSString *key, NSString *title, __unused BOOL *stop) {
    NSString *said = title.length == 1 ? title : MVWord(title);
    for (NSMenuItem *item in items)
      if ([keyOf(item) isEqual:key] && [item.title isEqual:said]) return;
    [missing addObject:[NSString stringWithFormat:@"%@ %@", key, title]];
  }];
  return missing;
}

/// What File › Open… opens hangs on the window that takes it, and its name says so before a person is in its panel.
static void checkOpenNamed(void) {
  NSMenuItem *opens = [[NSMenuItem alloc] initWithTitle:MVWord(@"Open…") action:@selector(openDocument:) keyEquivalent:@"o"];
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL (^named)(id) = ^(id taker) {
    BOOL on = [taker respondsToSelector:@selector(validateMenuItem:)] ? [taker validateMenuItem:opens] : [(id<NSUserInterfaceValidations>)taker validateUserInterfaceItem:opens];
    [said addObject:opens.title];
    return on;
  };
  BOOL on = named(hub);
  [hub show:@{@"devices": @[@{@"id": @"SIM", @"serial": @"SIM", @"kind": @"simulator", @"state": @"running", @"name": @"SIM"}],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  [hub choose:@"SIM"];
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  [room configure:@{@"title": @"SIM",
                    @"stage": @"SIM",
                    @"look": @{}}];
  [room useToolbar];
  on = named(hub) && on;
  [room leave];
  MVWindow *own = [MVWindow new];
  own.behind = YES;
  [own configure:@{@"title": @"R5C",
                   @"source": @{@"kind": @"adb"},
                   @"look": @{}}];
  on = named(own) && named(own.inspector.network) && on;
  [own leave];
  MVCheck(@"menus: Open… says what opens here: a HAR file or a report in the hub with no device, a flow too with one, a HAR file or a report in the Network window", on && [said isEqual:@[MVWord(@"Open HAR or Report…"), MVWord(@"Open Report, HAR or Flow…"), MVWord(@"Open Report, HAR or Flow…"), MVWord(@"Open HAR or Report…")]], [said componentsJoinedByString:@"|"]);
}

void MVCheckKeys(void) {
  checkOpenNamed();
  NSArray<NSMenu *> *menus = allMenus();
  checkCase(menus);
  checkParity(menus);
  checkOrder(menus);
  checkInspectorMenu();
  NSMutableArray<NSMenuItem *> *items = [NSMutableArray array];
  for (NSMenu *menu in menus) keyed(menu, items);
  NSDictionary *standard = standardKeys();
  NSDictionary<NSString *, NSArray<NSString *> *> *exceptions = namedExceptions();
  NSSet *system = systemKeys();
  NSMutableOrderedSet<NSString *> *taken = [NSMutableOrderedSet orderedSet];
  NSMutableDictionary<NSString *, NSString *> *broken = [NSMutableDictionary dictionary];
  for (NSMenuItem *item in items) {
    NSString *key = keyOf(item), *said = [NSString stringWithFormat:@"%@ %@", key, item.title];
    if ([system containsObject:key]) [taken addObject:said];
    NSArray *meanings = standard[key];
    if (!meanings || means(item, meanings)) continue;
    // a key with no exception named has none: asked of no list, the index is 0, which is no NSNotFound
    NSArray<NSString *> *named = exceptions[key];
    if (named && [named indexOfObjectPassingTest:^BOOL(NSString *one, __unused NSUInteger i, __unused BOOL *stop) {
                   return [item.title hasPrefix:one];
                 }] != NSNotFound) continue;
    broken[key] = said;
  }
  MVCheck(@"keys: no item takes a key the system keeps", !taken.count, [taken.array componentsJoinedByString:@"; "]);
  MVCheck(@"keys: no two items of a window's menu bar share a key, the Network window's items in it", !twice(menus).count, [twice(menus) componentsJoinedByString:@"; "]);
  MVCheck(@"keys: each key the keyboard step sets stands on its item", !unset(items).count, [unset(items) componentsJoinedByString:@"; "]);
  MVCheck(@"keys: the menus are read", items.count > 20, [NSString stringWithFormat:@"%lu keys", (unsigned long)items.count]);
  MVCheckKnown(@"keys: each standard key keeps its standard meaning, but for the exceptions named and those known before 1.6", broken, knownBroken());
  MVCheckReach();
}
