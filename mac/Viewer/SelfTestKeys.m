// The keys of the app's menus against the Mac's own (MK4): no key the system keeps for itself, and each standard key
// with its standard meaning, as the Human Interface Guidelines' table of keyboard shortcuts gives it, but for the
// exceptions named here. What breaks a standard key today is listed, and the list may only shrink: a key fixed leaves it.
#import "HubParts.h"
#import "Inspector.h"
#import "SelfTest.h"
#import "Window.h"
#import "Words.h"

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
    @"⌘?": @[@"openHelp:", @"showHelp:", @"title:Appdyno Help"],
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

/// What 1.6's keyboard step moves off a standard key; each leaves this list as it is moved.
static NSSet<NSString *> *knownBroken(void) {
  return [NSSet setWithArray:@[@"⌥⌘T", @"⌥⌘F", @"⌃⌘F", @"⌘O", @"⇧⌘A"]];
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
    // write as a command's (known by its target, so the one call that brings a window forward stays the app's only one)
    if ([item.target isKindOfClass:NSWindow.class]) continue;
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
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSMenu *bar = MVHubMenu(hub);
  NSMenu *device = [bar itemWithTitle:MVWord(@"Device")].submenu;
  if (device) [hub menuNeedsUpdate:device];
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

/// Whether a menu, or one under it, has an item for a control by its name, or one that shows a pane by its name.
static BOOL reaches(NSMenu *menu, NSString *name, NSString *_Nullable titled) {
  for (NSMenuItem *item in menu.itemArray) {
    BOOL named = titled && !item.submenu && ([item.title isEqual:titled] || [item.title isEqual:[@"Show " stringByAppendingString:titled]]);
    if ([item.representedObject isEqual:name] || named) return YES;
    if (item.submenu && reaches(item.submenu, name, titled)) return YES;
  }
  return NO;
}

/// What the menu bar could not reach before 1.6's keyboard step: each leaves the list as it is reached.
static NSSet<NSString *> *knownUnreached(void) {
  return [NSSet setWithArray:@[
    @"hub: toolbar appSwitch",
    @"hub: toolbar back",
    @"hub: toolbar home",
    @"hub: toolbar lock"
  ]];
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

/// Each key of the Network menu that another item of the same menu bar has too.
static NSArray<NSString *> *twice(NSArray<NSMenu *> *menus) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSMenu *bar in menus) {
    NSMutableArray<NSMenuItem *> *all = [NSMutableArray array], *network = [NSMutableArray array];
    keyed(bar, all);
    keyed([bar itemWithTitle:MVWord(@"Network")].submenu ?: [NSMenu new], network);
    for (NSMenuItem *mine in network)
      for (NSMenuItem *other in all)
        if (other != mine && [keyOf(other) isEqual:keyOf(mine)]) [found addObject:[NSString stringWithFormat:@"%@ %@ and %@", keyOf(mine), mine.title, other.title]];
  }
  return found;
}

void MVCheckKeys(void) {
  NSArray<NSMenu *> *menus = allMenus();
  checkCase(menus);
  checkParity(menus);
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
  MVCheck(@"keys: the Network menu's keys are no other item's in the menu bar", !twice(menus).count, [twice(menus) componentsJoinedByString:@"; "]);
  MVCheck(@"keys: the menus are read", items.count > 20, [NSString stringWithFormat:@"%lu keys", (unsigned long)items.count]);
  MVCheckKnown(@"keys: each standard key keeps its standard meaning, but for the exceptions named and those known before 1.6", broken, knownBroken());
}
