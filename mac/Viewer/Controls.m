// Every control of a window, once: its name, its words, its symbol and its shortcut. The menus and the glass bar
// are both made from this table, so that a control cannot be in one and missing from the other.
#import "HelpSearch.h"
#import "HubParts.h"
#import "Inspector.h"
#import "Peers.h"
#import "Settings.h"
#import "Words.h"

static const NSEventModifierFlags kCmd = NSEventModifierFlagCommand, kShift = NSEventModifierFlagShift, kOpt = NSEventModifierFlagOption, kCtl = NSEventModifierFlagControl;

typedef struct {
  const char *name, *title, *symbol;
  unichar key;
  NSEventModifierFlags mods;
  const char *menu;
} MVControlRow;

static const MVControlRow kControls[] = {
    {"screenshot", "Save Screenshot", "camera", 's', kCmd, "Capture"},
    {"copy", "Copy Screen", "doc.on.doc", 'c', kCmd | kShift, "Capture"},
    {"record", "Record Screen", "record.circle", 'r', kCmd | kOpt, "Capture"},
    {"recordFlow", "Record Flow", "hand.tap", 'r', kCmd | kOpt | kShift, "Capture"},
    {"openLink", "Open Link…", "link", 'o', kCmd | kShift, "File"},
    {"push", "Send Push…", "bell.badge", 'p', kCmd | kShift, "File"},
    // as a package dropped on the device installs it
    {"install", "Install App…", "square.and.arrow.down", 0, 0, "File"},
    // the search of the pane shown, else the hub's sidebar's
    {"find", "Find", "magnifyingglass", 'f', kCmd, "Edit"},
    {"zoomFit", "Zoom to Fit", "arrow.up.left.and.down.right.magnifyingglass", '9', kCmd, "View"},
    {"zoomActual", "Actual Size", "1.magnifyingglass", '0', kCmd, "View"},
    {"zoomIn", "Zoom In", "plus.magnifyingglass", '=', kCmd, "View"},
    {"zoomOut", "Zoom Out", "minus.magnifyingglass", '-', kCmd, "View"},
    // a setting that stays: ⌥⌘F is the Mac's for a search field
    {"frame", "Show Device Frame", "iphone", 0, 0, "View"},
    {"inspector", "Show Inspector", "sidebar.trailing", 'i', kCmd | kOpt, "View"},
    // the Inspector's pane shown, read again as its own Refresh reads it: no key of the Mac's own meaning
    {"refresh", "Refresh Pane", "arrow.clockwise", 'r', kCmd, "View"},
    {"hud", "Show Performance", "gauge.with.dots.needle.67percent", 'p', kCmd | kOpt, "View"},
    // what happened on the device, at its foot, by the key that shows the foot of a developer's window elsewhere on a Mac;
    // and gone through by what failed
    {"timeline", "Show Timeline", "timeline.selection", 'y', kCmd | kShift, "View"},
    {"problemBefore", "Previous Problem", "chevron.backward.circle", NSLeftArrowFunctionKey, kCmd | kOpt, "View"},
    {"problemAfter", "Next Problem", "chevron.forward.circle", NSRightArrowFunctionKey, kCmd | kOpt, "View"},
    {"live", "Back to Live", "play.circle", 0, 0, "View"},
    // what the Performance pane measures, in a menu of their own
    {"measureLaunch", "Measure Launch", "timer", 0, 0, "Measure"},
    {"measureScroll", "Measure Scroll", "scroll", 0, 0, "Measure"},
    {"journey", "Measure a Flow…", "stopwatch", 0, 0, "Measure"},
    // the Performance pane's, while what it measured last could be decided by one more go
    {"measureAgain", "Measure Again", "arrow.clockwise", 0, 0, "Measure"},
    // the measure under way, as the pane's Stop beside it
    {"measureStop", "Stop Measuring", "stop.circle", 0, 0, "Measure"},
    {"dashboard", "Open Dashboard", "chart.line.uptrend.xyaxis", 0, 0, "Measure"},
    // in the Device menu of every device, under its own: the pair's, and the bar's More
    {"both", "Touches Go to Both", "link", 0, 0, "None"},
    {"more", "More Controls", "ellipsis", 0, 0, "None"},
    // the hub's own, for a simulator or an emulator: by the Device menu's Start, and in the hub by a row's menu
    {"power", "Shut Down", "power", 0, 0, "None"},
    {"beside", "Show Beside This One", "rectangle.split.2x1", 0, 0, "None"},
    // in the Device menu of every device, last, and on the bar where a person puts them: the bar of a window as it opens
    // has room for no more, and a tenth button sent Save Screenshot and the recordings into its overflow
    {"selectElement", "Select Element", "scope", 'i', kCmd | kShift, "None"},
    {"compareDesign", "Compare with Design…", "square.on.square.dashed", 0, 0, "None"},
    // the strip's at the device's foot, for a device no agent is on yet too; the first reads Hand Back while it is taken
    {"takeOver", "Take Over", "person", 't', kCmd | kCtl, "None"},
    {"tellAgent", "Leave the Agent a Note…", "text.bubble", 'm', kCmd | kCtl, "None"},
    {"reconnect", "Reconnect", "arrow.clockwise", 'r', kCmd | kShift, "View"},
    {"back", "Back", "chevron.backward", '[', kCmd, "Device"},
    {"home", "Home", "house", 'h', kCmd | kShift, "Device"},
    // ⇧⌘A deselects all, as on every Mac; this is the key Apple's Simulator gives it
    {"appSwitch", "App Switcher", "square.stack", 'h', kCmd | kShift | kCtl, "Device"},
    {"lock", "Lock", "lock", 'l', kCmd, "Device"},
    {"volumeUp", "Volume Up", "speaker.plus", NSUpArrowFunctionKey, kCmd, "Device"},
    {"volumeDown", "Volume Down", "speaker.minus", NSDownArrowFunctionKey, kCmd, "Device"},
    {"siri", "Siri", "mic", 'k', kCmd | kShift, "Device"},
    // a watch's: its crown pressed, and turned to scroll up or down
    {"crown", "Press Digital Crown", "digitalcrown.press", 0, 0, "Device"},
    {"crownUp", "Turn Digital Crown Up", "digitalcrown.arrow.counterclockwise", 0, 0, "Device"},
    {"crownDown", "Turn Digital Crown Down", "digitalcrown.arrow.clockwise", 0, 0, "Device"},
    {"controlCenter", "Control Center", "switch.2", 'c', kCmd | kCtl, "Device"},
    {"quickSettings", "Quick Settings", "switch.2", 'c', kCmd | kCtl, "Device"},
    {"notifications", "Notifications", "bell", 'n', kCmd | kCtl, "Device"},
    // ⌃⌘F enters full screen, as on every Mac
    {"spotlight", "Spotlight", "magnifyingglass", 0, 0, "Device"},
    {"rotateLeft", "Rotate Left", "rotate.left", NSLeftArrowFunctionKey, kCmd, "Device"},
    {"rotateRight", "Rotate Right", "rotate.right", NSRightArrowFunctionKey, kCmd, "Device"},
    {"shake", "Shake", "iphone.radiowaves.left.and.right", 'z', kCmd | kCtl, "Device"},
};

static const MVControlRow *rowNamed(NSString *name) {
  for (size_t i = 0; i < sizeof kControls / sizeof kControls[0]; i++)
    if ([name isEqual:@(kControls[i].name)]) return &kControls[i];
  return NULL;
}

NSString *MVControlTitle(NSString *name) {
  const MVControlRow *row = rowNamed(name);
  return row ? MVWord(@(row->title)) : name;
}

NSString *MVControlSymbol(NSString *name) {
  const MVControlRow *row = rowNamed(name);
  return row ? @(row->symbol) : @"questionmark";
}

NSImage *MVControlImage(NSString *name) {
  const MVControlRow *row = rowNamed(name);
  return row ? MVSystemSymbol(@(row->symbol), MVWord(@(row->title))) : nil;
}

NSArray<NSString *> *MVControlNames(void) {
  NSMutableArray *names = [NSMutableArray array];
  for (size_t i = 0; i < sizeof kControls / sizeof kControls[0]; i++) [names addObject:@(kControls[i].name)];
  return names;
}

BOOL MVDeviceControl(NSString *name) {
  const MVControlRow *row = rowNamed(name);
  return row && !strcmp(row->menu, "Device");
}

static NSMenuItem *itemFor(const MVControlRow *row) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@(row->title)) action:@selector(control:) keyEquivalent:row->key ? [NSString stringWithCharacters:&row->key length:1] : @""];
  item.keyEquivalentModifierMask = row->mods;
  item.representedObject = @(row->name);
  return item;
}

NSMenuItem *MVControlItem(NSString *name) {
  return itemFor(rowNamed(name));
}

NSMenu *MVControlMenu(NSString *title, NSArray<NSString *> *_Nullable names) {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
  for (size_t i = 0; i < sizeof kControls / sizeof kControls[0]; i++) {
    const MVControlRow *row = &kControls[i];
    if (![title isEqual:@(row->menu)] || (names && ![names containsObject:@(row->name)])) continue;
    [menu addItem:itemFor(row)];
  }
  return menu;
}

static NSMenuItem *menuOf(NSMenu *bar, NSString *title, NSMenu *menu) {
  NSMenuItem *item = [bar addItemWithTitle:MVWord(title) action:NULL keyEquivalent:@""];
  menu.title = MVWord(title);
  item.submenu = menu;
  return item;
}

static NSMenuItem *add(NSMenu *menu, NSString *title, SEL action, NSString *key, NSEventModifierFlags mods) {
  NSMenuItem *item = [menu addItemWithTitle:MVWord(title) action:action keyEquivalent:key];
  item.keyEquivalentModifierMask = mods;
  return item;
}

/// As every Mac app's: About with the version and how it is updated, a look for a release, Settings, then the system's own.
static NSMenu *appMenu(void) {
  NSMenu *menu = [NSMenu new];
  MVAppItems *own = MVAppItems.shared;
  add(menu, @"About Appdyno", @selector(about:), @"", 0).target = own;
  [menu addItem:NSMenuItem.separatorItem];
  add(menu, @"Check for Updates…", @selector(checkForUpdates:), @"", 0).target = own;
  add(menu, @"Settings…", @selector(settings:), @",", kCmd).target = own;
  [menu addItem:NSMenuItem.separatorItem];
  NSMenu *services = [[NSMenu alloc] initWithTitle:MVWord(@"Services")];
  add(menu, @"Services", NULL, @"", 0).submenu = services;
  NSApp.servicesMenu = services;
  [menu addItem:NSMenuItem.separatorItem];
  add(menu, @"Hide Appdyno", @selector(hide:), @"h", kCmd);
  add(menu, @"Hide Others", @selector(hideOtherApplications:), @"h", kCmd | kOpt);
  add(menu, @"Show All", @selector(unhideAllApplications:), @"", 0);
  [menu addItem:NSMenuItem.separatorItem];
  add(menu, @"Quit Appdyno", @selector(terminate:), @"q", kCmd);
  return menu;
}

/// The system's own, to whatever has the keyboard: a field's words, or the device, which takes a paste as typing. Then
/// what a window's own table puts here.
static NSMenu *editMenu(void) {
  NSMenu *menu = [NSMenu new];
  add(menu, @"Undo", NSSelectorFromString(@"undo:"), @"z", kCmd);
  add(menu, @"Redo", NSSelectorFromString(@"redo:"), @"z", kCmd | kShift);
  [menu addItem:NSMenuItem.separatorItem];
  add(menu, @"Cut", @selector(cut:), @"x", kCmd);
  add(menu, @"Copy", @selector(copy:), @"c", kCmd);
  add(menu, @"Paste", @selector(paste:), @"v", kCmd);
  add(menu, @"Delete", @selector(delete:), @"", 0);
  add(menu, @"Select All", @selector(selectAll:), @"a", kCmd);
  // a list's, where one has the keyboard: the Network window's requests, a log's lines, a store's files
  add(menu, @"Deselect All", NSSelectorFromString(@"deselectAll:"), @"a", kCmd | kShift);
  [menu addItem:NSMenuItem.separatorItem];
  for (NSMenuItem *item in MVControlMenu(@"Edit", nil).itemArray) [menu addItem:[item copy]];
  return menu;
}

static NSMenu *windowMenu(void) {
  NSMenu *menu = [NSMenu new];
  add(menu, @"Minimize", @selector(performMiniaturize:), @"m", kCmd);
  add(menu, @"Zoom", @selector(performZoom:), @"", 0);
  [menu addItem:NSMenuItem.separatorItem];
  add(menu, @"Bring All to Front", @selector(arrangeInFront:), @"", 0);
  // the app's windows in other processes, and the hub's first eight devices, as it opens
  menu.delegate = MVPeers.shared;
  NSApp.windowsMenu = menu;
  return menu;
}

/// Where to read more, on the project's own pages, and how to say what went wrong.
static NSMenu *helpMenu(BOOL hub) {
  NSMenu *menu = [NSMenu new];
  MVAppItems *own = MVAppItems.shared;
  // the hub's Help is a place of its own, and a device's window, which has no hub, opens the page on it
  if (hub) add(menu, @"Appdyno Help", NSSelectorFromString(@"openHelp:"), @"?", kCmd);
  else add(menu, @"Appdyno Help", @selector(openWindowHelp:), @"?", kCmd).target = own;
  if (hub) add(menu, @"Welcome", NSSelectorFromString(@"openWelcome:"), @"", 0);
  add(menu, @"Documentation", @selector(openDocs:), @"", 0).target = own;
  add(menu, @"Tools Reference", @selector(openTools:), @"", 0).target = own;
  // the hub writes a report to show first; a device's own window has no hub to ask, and opens the page
  add(menu, @"Report a Problem…", hub ? @selector(reportProblem:) : @selector(reportIssue:), @"", 0).target = own;
  NSApp.helpMenu = menu;
  [NSApp registerUserInterfaceItemSearchHandler:MVHelpSearch()];
  return menu;
}

/// What a device does, the pair's touches and the bar's More, then what is taken of its screen, then an element of it
/// selected and the screen compared with a design, then the agents on it: the same items in a window of its own and in
/// the hub's.
void MVFillDeviceMenu(NSMenu *menu, NSArray<NSString *> *_Nullable names) {
  for (NSMenuItem *item in MVControlMenu(@"Device", names).itemArray) [menu addItem:item];
  [menu addItem:MVControlItem(@"both")];
  [menu addItem:MVControlItem(@"more")];
  [menu addItem:NSMenuItem.separatorItem];
  for (NSMenuItem *item in MVControlMenu(@"Capture", nil).itemArray) [menu addItem:item];
  [menu addItem:NSMenuItem.separatorItem];
  [menu addItem:MVControlItem(@"selectElement")];
  [menu addItem:MVControlItem(@"compareDesign")];
  [menu addItem:NSMenuItem.separatorItem];
  [menu addItem:MVControlItem(@"takeOver")];
  [menu addItem:MVControlItem(@"tellAgent")];
}

/// As a Mac app's File has it, after what `file` makes: Open…, for a run's report, a HAR file or a flow in one panel, those
/// opened last, and what else opens; then what is sent to or installed on the device; Close Window last.
static NSMenu *fileMenu(NSMenu *file, NSArray<NSMenuItem *> *opens) {
  add(file, @"Open…", NSSelectorFromString(@"openDocument:"), @"o", kCmd);
  NSMenu *recent = [[NSMenu alloc] initWithTitle:MVWord(@"Open Recent")];
  recent.delegate = MVRecentFiles.shared;
  add(file, @"Open Recent", NULL, @"", 0).submenu = recent;
  for (NSMenuItem *item in opens) [file addItem:item];
  [file addItem:NSMenuItem.separatorItem];
  for (NSMenuItem *item in MVControlMenu(@"File", nil).itemArray) [file addItem:item];
  [file addItem:NSMenuItem.separatorItem];
  add(file, @"Close Window", @selector(performClose:), @"w", kCmd);
  return file;
}

/// View's, under Show Inspector: every view of it by name; then the hub's places, for a sidebar put away; and at its end the
/// bar's own and full screen, by the system's keys, the hub's sidebar between them. Hide Toolbar is the window's own, which
/// keeps what it did.
static NSMenu *withInspector(NSMenu *view, BOOL hub) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@"Inspector") action:NULL keyEquivalent:@""];
  item.submenu = MVInspectorMenu(@selector(control:));
  [view insertItem:item atIndex:[view indexOfItemWithRepresentedObject:@"inspector"] + 1];
  [view addItem:NSMenuItem.separatorItem];
  if (hub) {
    // in the sidebar's order, by Control, Command and a number: a device is by ⌘ and one, a tab of the Inspector by ⌥⌘
    NSUInteger number = 0;
    for (NSString *place in @[@"Network", @"Tests", @"AI Clients", @"Help"]) add(view, place, NSSelectorFromString(@"openPlace:"), @(++number).stringValue, kCmd | kCtl).representedObject = place;
    [view addItem:NSMenuItem.separatorItem];
  }
  add(view, @"Hide Toolbar", @selector(toggleBar:), @"t", kCmd | kOpt);
  add(view, @"Customize Toolbar…", @selector(runToolbarCustomizationPalette:), @"", 0);
  if (hub) add(view, @"Show Sidebar", @selector(toggleSidebar:), @"s", kCmd | kCtl);
  // the system's own action, so that it adds no second item of its own
  add(view, @"Enter Full Screen", @selector(toggleFullScreen:), @"f", kCmd | kCtl);
  return view;
}

/// What the Performance pane measures, then the page of it all.
static NSMenu *measureMenu(void) {
  NSMenu *menu = MVControlMenu(@"Measure", nil);
  [menu insertItem:NSMenuItem.separatorItem atIndex:[menu indexOfItemWithRepresentedObject:@"dashboard"]];
  return menu;
}

NSMenu *MVMainMenu(NSArray<NSString *> *_Nullable names) {
  NSMenu *bar = [NSMenu new];
  menuOf(bar, @"Appdyno", appMenu());
  menuOf(bar, @"File", fileMenu([NSMenu new], @[]));
  menuOf(bar, @"Edit", editMenu());
  menuOf(bar, @"View", withInspector(MVControlMenu(@"View", nil), NO));
  NSMenu *device = [NSMenu new];
  // the hub's stop: a window of its own stands only while its device runs, so it has no Start
  [device addItem:MVControlItem(@"power")];
  [device addItem:NSMenuItem.separatorItem];
  MVFillDeviceMenu(device, names);
  menuOf(bar, @"Device", device);
  menuOf(bar, @"Measure", measureMenu());
  menuOf(bar, @"Window", windowMenu());
  menuOf(bar, @"Help", helpMenu(NO));
  return bar;
}

/// The hub's: what it makes and opens, then the device chosen's own items, which go to it, and its sidebar.
NSMenu *MVHubMenu(id<NSMenuDelegate> devices) {
  NSMenu *bar = [NSMenu new];
  menuOf(bar, @"Appdyno", appMenu());
  NSMenu *file = [NSMenu new];
  // to the first that answers, which is the hub, as its window's delegate
  add(file, @"New Simulator…", NSSelectorFromString(@"newSimulator:"), @"n", kCmd);
  add(file, @"New Emulator…", NSSelectorFromString(@"newEmulator:"), @"n", kCmd | kOpt);
  add(file, @"Connect a Phone", NSSelectorFromString(@"connectPhone:"), @"", 0);
  [file addItem:NSMenuItem.separatorItem];
  NSMenuItem *alone = [[NSMenuItem alloc] initWithTitle:MVWord(@"Open in New Window") action:NSSelectorFromString(@"openWindow:") keyEquivalent:@"n"];
  alone.keyEquivalentModifierMask = kCmd | kShift;
  alone.identifier = @"openWindow";
  menuOf(bar, @"File", fileMenu(file, @[alone]));
  NSMenu *edit = editMenu();
  // the sidebar's search, by the system's key for a search field; Return in it chooses its first device
  add(edit, @"Search Devices", NSSelectorFromString(@"searchDevices:"), @"f", kCmd | kOpt);
  menuOf(bar, @"Edit", edit);
  menuOf(bar, @"View", withInspector(MVControlMenu(@"View", nil), YES));
  // the device chosen's, read as it opens
  NSMenu *device = [NSMenu new];
  device.delegate = devices;
  menuOf(bar, @"Device", device);
  menuOf(bar, @"Measure", measureMenu());
  NSMenu *window = windowMenu();
  [window addItem:NSMenuItem.separatorItem];
  add(window, @"Side by Side", NSSelectorFromString(@"sideBySide:"), @"", 0);
  menuOf(bar, @"Window", window);
  menuOf(bar, @"Help", helpMenu(YES));
  return bar;
}

NSSet<NSString *> *MVHubActions(NSMenu *menu, id hub) {
  NSMutableSet<NSString *> *actions = [NSMutableSet set];
  for (NSMenuItem *item in menu.itemArray)
    if (item.submenu) [actions unionSet:MVHubActions(item.submenu, hub)];
    else if (!item.target && item.action && [hub respondsToSelector:item.action]) [actions addObject:NSStringFromSelector(item.action)];
  return actions;
}
