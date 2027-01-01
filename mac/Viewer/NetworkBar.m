// The Network window's own items in the menu bar, while it or a request's own window is key: a Network menu of what can
// be done to a request, made from the list its card's Actions and a row's menu are made from; in Edit, the find in what
// its card shows; and in File, Save HAR…, while File's Open… takes a HAR file into this window. They are joined to whatever menu bar the app has as the window becomes key, and leave it as it resigns, so
// that the bar of every other window stays as it is made.
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

// File's own is Save HAR…, by the name the pane takes it by
static NSString *const kMenu = @"networkMenuBar", *const kFileLine = @"networkFileLine", *const kSave = @"networkSave", *const kFind = @"networkFindIn";

/// Menu items, each by its name, words, symbol and the words under the pointer, sending `menuChosen:`.
static NSArray<NSMenuItem *> *itemsOf(NSArray<NSArray<NSString *> *> *all, id target) {
  NSMutableArray<NSMenuItem *> *items = [NSMutableArray array];
  for (NSArray<NSString *> *one in all) {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(one[1]) action:@selector(menuChosen:) keyEquivalent:@""];
    item.target = target;
    item.identifier = one[0];
    item.image = MVSystemSymbol(one[2], nil);
    if ([one[3] length]) item.toolTip = MVWord(one[3]);
    [items addObject:item];
  }
  return items;
}

/// What the toolbar has, by its name there: a deed of the window's, or a menu of what may be chosen, which `target` fills
/// as it opens. The words of some say which is next, as the pane reads them.
NSMenuItem *MVNetworkBarItem(NSString *name, id target) {
  NSArray *all = @[@[@"networkGo", @"Start Capture", @"record.circle", @""],
                   @[@"networkRead", @"Refresh", @"arrow.clockwise", @""],
                   @[@"networkWay", @"Way to Capture", @"arrow.triangle.branch", @""],
                   @[@"networkThrottle", @"Network Speed", @"hare", @""],
                   @[@"networkClear", @"Clear List", @"trash", @"Empties this list, except for the requests you pinned. AI clients can still read all of them"],
                   @[@"networkRules", @"Show Rules", @"arrow.triangle.turn.up.right.diamond", @""],
                   @[@"networkNew", @"New Request…", @"square.and.pencil", @""],
                   @[@"networkLayout", @"Details Under the List", @"rectangle.bottomhalf.inset.filled", @""],
                   @[@"networkSidebar", @"Show Sidebar", @"sidebar.leading", @""],
                   @[@"networkSpread", @"Show Request Density", @"chart.bar", @""],
                   @[@"networkCondition", @"Add Condition…", @"line.3.horizontal.decrease.circle", @""],
                   @[@"networkKeptConditions", @"Saved Filters", @"", @""],
                   @[@"networkColumns", @"Columns", @"rectangle.split.3x1", @""]];
  for (NSArray<NSString *> *one in all) {
    if (![one[0] isEqual:name]) continue;
    NSMenuItem *item = itemsOf(@[one], target).firstObject;
    if ([@[@"networkWay", @"networkThrottle", @"networkColumns", @"networkKeptConditions"] containsObject:name]) {
      item.submenu = [[NSMenu alloc] initWithTitle:item.title];
      item.submenu.identifier = name;
      item.submenu.delegate = target;
    }
    if ([name isEqual:@"networkClear"]) item.keyEquivalent = @"k";
    if ([@[@"networkRules", @"networkNew"] containsObject:name]) {
      item.keyEquivalent = [name isEqual:@"networkNew"] ? @"c" : @"l";
      item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption;
    }
    if ([name isEqual:@"networkCondition"]) {
      item.keyEquivalent = @"f";
      item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption | NSEventModifierFlagShift;
    }
    if ([name isEqual:@"networkSidebar"]) {
      item.keyEquivalent = @"s";
      item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
    }
    return item;
  }
  return [NSMenuItem new];
}

NSArray<NSMenuItem *> *MVNetworkMoreItems(id target) {
  return [@[MVNetworkBarItem(@"networkClear", target)] arrayByAddingObjectsFromArray:itemsOf(@[@[@"networkReal", @"Show Real Values", @"eye", @"Shows headers, cookies and bodies unhidden here; AI clients get them hidden"], @[@"networkPhoneSteps", @"iPhone Connection…", @"iphone", @"The code and the steps that connect this iPhone"], @[@"networkPhoneUnpair", @"Unpair", @"iphone.slash", @""], @[@"networkPhoneOff", @"Turn Off iPhone over Wi-Fi…", @"wifi.slash", @""]], target)];
}

/// The key Repeat had up to 1.6.1, taken for one release more and shown to no one.
static NSMenuItem *oldRepeat(id target) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@"Repeat") action:@selector(deedChosen:) keyEquivalent:@"r"];
  item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
  item.identifier = @"networkRepeat";
  item.target = target;
  item.hidden = YES;
  item.allowsKeyEquivalentWhenHidden = YES;
  return item;
}

/// Edit's find in what the card shows, under the window's own Find, by the keys every Mac app has for it.
static void joinFind(NSMenu *edit, id target) {
  NSInteger at = [edit indexOfItemWithRepresentedObject:@"find"];
  if (!edit || at < 0) return;
  NSArray *rows = @[@[@"Find in Body", @"f", @(NSEventModifierFlagShift), @(NSTextFinderActionShowFindInterface)], @[@"Find Next", @"g", @0, @(NSTextFinderActionNextMatch)], @[@"Find Previous", @"g", @(NSEventModifierFlagShift), @(NSTextFinderActionPreviousMatch)]];
  for (NSArray *row in rows) {
    NSMenuItem *item = [edit insertItemWithTitle:MVWord(row[0]) action:@selector(findChosen:) keyEquivalent:row[1] atIndex:++at];
    item.keyEquivalentModifierMask = NSEventModifierFlagCommand | [row[2] unsignedIntegerValue];
    item.identifier = kFind;
    item.tag = [row[3] integerValue];
    item.target = target;
  }
}

/// How the list may be grouped, with all its groups closed or opened under a line; and what it may be sorted by.
static NSArray<NSMenuItem *> *groupItems(id target) {
  NSArray<NSMenuItem *> *kinds = itemsOf(@[@[@"networkByNone", @"None", @"", @""], @[@"networkByHost", @"Host", @"", @""], @[@"networkByEndpoint", @"Endpoint", @"", @"The same method and path, whatever the ids in it"], @[@"networkByAct", @"Action", @"", @"What was done on the device right before"]], target);
  return [kinds arrayByAddingObjectsFromArray:[@[NSMenuItem.separatorItem] arrayByAddingObjectsFromArray:itemsOf(@[@[@"networkFold", @"Collapse All", @"", @""]], target)]];
}

static NSArray<NSMenuItem *> *sortItems(id target) {
  return itemsOf(@[@[@"networkSortAt", @"Started", @"", @""], @[@"networkSortMs", @"Duration", @"", @"The longest first"], @[@"networkSortStatus", @"Status", @"", @""], @[@"networkSortSize", @"Size", @"", @"The largest first"]], target);
}

NSString *MVNetworkGroupingName(MVNetworkGrouping grouping) {
  return @[@"networkByNone", @"networkByHost", @"networkByEndpoint", @"networkByAct"][(NSUInteger)grouping];
}

void MVNetworkArrange(NSMenu *menu, id target) {
  for (NSMenuItem *item in groupItems(target)) [menu addItem:item];
  [menu addItem:NSMenuItem.separatorItem];
  // a name over what follows, which is nothing to choose
  [menu addItemWithTitle:MVWord(@"Sort By") action:NULL keyEquivalent:@""].enabled = NO;
  for (NSMenuItem *item in sortItems(target)) [menu addItem:item];
}

/// The same in the menu bar, a menu of its own for each.
static NSArray<NSMenuItem *> *arrangeItems(id target) {
  NSMutableArray<NSMenuItem *> *items = [NSMutableArray array];
  for (NSArray *one in @[@[@"networkGroupBy", @"Group By", @"rectangle.3.group", groupItems(target)], @[@"networkSortBy", @"Sort By", @"arrow.up.arrow.down", sortItems(target)]]) {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(one[1]) action:NULL keyEquivalent:@""];
    item.identifier = one[0];
    item.image = MVSystemSymbol(one[2], nil);
    item.submenu = [[NSMenu alloc] initWithTitle:item.title];
    for (NSMenuItem *under in (NSArray *)one[3]) [item.submenu addItem:under];
    [items addObject:item];
  }
  return items;
}

void MVNetworkMenuLeave(NSMenu *bar) {
  NSArray<NSString *> *ours = @[kMenu, kFileLine, kSave, kFind];
  for (NSMenu *menu in @[bar, [bar itemWithTitle:MVWord(@"File")].submenu ?: [NSMenu new], [bar itemWithTitle:MVWord(@"Edit")].submenu ?: [NSMenu new]])
    for (NSMenuItem *item in menu.itemArray.reverseObjectEnumerator)
      if ([ours containsObject:item.identifier ?: @""]) [menu removeItem:item];
}

void MVNetworkMenuJoin(NSMenu *bar, id target) {
  MVNetworkMenuLeave(bar);
  NSMenuItem *network = [[NSMenuItem alloc] initWithTitle:MVWord(@"Network") action:NULL keyEquivalent:@""];
  network.identifier = kMenu;
  network.submenu = MVNetworkDeedsMenu(MVWord(@"Network"), target, @selector(deedChosen:));
  // then what the toolbar has: the capture's own, More's, and what the list's place shows and in which order; and a JSON
  // body's tree's copies, for its row chosen while it has the keyboard
  NSArray<NSMenuItem *> * (^bars)(NSArray<NSString *> *) = ^(NSArray<NSString *> *names) {
    NSMutableArray<NSMenuItem *> *items = [NSMutableArray array];
    for (NSString *name in names) [items addObject:MVNetworkBarItem(name, target)];
    return items;
  };
  NSArray<NSMenuItem *> *shows = [bars(@[@"networkSidebar", @"networkRules", @"networkLayout", @"networkSpread"]) arrayByAddingObjectsFromArray:arrangeItems(target)];
  for (NSArray<NSMenuItem *> *group in @[bars(@[@"networkNew"]), bars(@[@"networkCondition", @"networkKeptConditions"]), bars(@[@"networkGo", @"networkRead", @"networkWay", @"networkThrottle"]), MVNetworkMoreItems(target), [shows arrayByAddingObjectsFromArray:bars(@[@"networkColumns"])], MVJsonTreeItems(nil), MVNetworkTabItems(target)]) {
    [network.submenu addItem:NSMenuItem.separatorItem];
    for (NSMenuItem *item in group) [network.submenu addItem:item];
  }
  // the hub's View has the sidebar's key already, which reaches the window in front
  if ([[bar itemWithTitle:MVWord(@"View")].submenu indexOfItemWithTarget:nil andAction:@selector(toggleSidebar:)] >= 0) shows.firstObject.keyEquivalent = @"";
  [network.submenu addItem:oldRepeat(target)];
  joinFind([bar itemWithTitle:MVWord(@"Edit")].submenu, target);
  // before Window, as an app's own menus stand
  NSInteger window = [bar indexOfItemWithTitle:MVWord(@"Window")];
  [bar insertItem:network atIndex:window >= 0 ? window : bar.numberOfItems];
  // in File, a group of its own above Close Window, which a line already stands over
  NSMenu *file = [bar itemWithTitle:MVWord(@"File")].submenu;
  NSInteger at = [file indexOfItemWithTarget:nil andAction:@selector(performClose:)];
  if (!file || at < 0) return;
  NSMenuItem *save = [file insertItemWithTitle:MVWord(@"Save HAR…") action:@selector(fileChosen:) keyEquivalent:@"" atIndex:at++];
  save.identifier = kSave;
  save.target = target;
  NSMenuItem *line = NSMenuItem.separatorItem;
  line.identifier = kFileLine;
  [file insertItem:line atIndex:at];
}

@implementation MVNetworkPane (Bar)

/// File › Open… while this window or a request's own is key: a HAR file into its list, or a run's report.
- (void)openDocument:(id)sender {
  [self pickHarOn:self.window];
}

/// Edit › Find while this window is key: its search. The menu's other controls are a device's, and dimmed here.
- (void)control:(NSMenuItem *)item {
  if ([item.representedObject isEqual:@"find"]) [self focusFilter];
}

/// The window's items stand in the menu bar while it is key, and the menu bar is another window's as it is not.
- (void)windowDidBecomeKey:(NSNotification *)note {
  MVNetworkMenuJoin(NSApp.mainMenu, self);
}

- (void)windowDidResignKey:(NSNotification *)note {
  MVNetworkMenuLeave(NSApp.mainMenu);
}

/// To a file a person names, in a panel on the window; a window kept behind opens none, and its test names the file. A
/// capture saved with no file named goes to the Desktop, as the question before a stop saves it.
- (void)saveHar {
  if (MVPlaceIsBehind() || !self.window) return MVPaneSend(self, @{@"op": @"control", @"name": @"networkSave"});
  __weak MVNetworkPane *weak = self;
  [self pickHarTo:self.window
             then:^(NSString *file) {
               [weak saveHarTo:file];
             }];
}

- (void)pickHarTo:(NSWindow *)window then:(void (^)(NSString *file))then {
  [self pick:@"appdyno network.har" on:window then:then];
}

- (void)pick:(NSString *)name on:(NSWindow *)window then:(void (^)(NSString *file))then {
  NSSavePanel *panel = [NSSavePanel savePanel];
  panel.nameFieldStringValue = name;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[name.pathExtension];
#pragma clang diagnostic pop
  [panel beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL.path) then(panel.URL.path);
                }];
}

- (void)saveHarTo:(NSString *)file {
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkSave", @"file": file});
}

@end
