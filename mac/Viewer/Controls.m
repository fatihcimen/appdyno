// Every control of a window, once: its name, its words, its symbol and its shortcut. The menus and the glass bar
// are both made from this table, so that a control cannot be in one and missing from the other.
#import "Window.h"
#import "Words.h"

static const NSEventModifierFlags kCmd = NSEventModifierFlagCommand, kShift = NSEventModifierFlagShift, kOpt = NSEventModifierFlagOption, kCtl = NSEventModifierFlagControl;

typedef struct {
  const char *name, *title, *symbol;
  unichar key;
  NSEventModifierFlags mods;
  const char *menu;
} MVControlRow;

static const MVControlRow kControls[] = {
    {"screenshot", "Save Screenshot", "camera", 's', kCmd, "File"},
    {"copy", "Copy Screen", "doc.on.doc", 'c', kCmd, "File"},
    {"record", "Record Screen", "record.circle", 'r', kCmd | kOpt, "File"},
    {"recordFlow", "Record Flow", "hand.tap", 't', kCmd | kOpt, "File"},
    {"openLink", "Open Link…", "link", 'o', kCmd, "File"},
    {"push", "Send Push…", "bell.badge", 'p', kCmd | kShift, "File"},
    {"paste", "Paste", "doc.on.clipboard", 'v', kCmd, "Edit"},
    {"find", "Find in Requests", "magnifyingglass", 'f', kCmd, "Edit"},
    {"zoomFit", "Zoom to Fit", "arrow.up.left.and.down.right.magnifyingglass", '9', kCmd, "View"},
    {"zoomActual", "Actual Size", "1.magnifyingglass", '0', kCmd, "View"},
    {"zoomIn", "Zoom In", "plus.magnifyingglass", '=', kCmd, "View"},
    {"zoomOut", "Zoom Out", "minus.magnifyingglass", '-', kCmd, "View"},
    {"frame", "Show Device Frame", "iphone", 'f', kCmd | kOpt, "View"},
    {"inspector", "Show Inspector", "sidebar.trailing", 'i', kCmd | kOpt, "View"},
    {"hud", "Show Performance", "gauge.with.dots.needle.67percent", 'p', kCmd | kOpt, "View"},
    {"measureLaunch", "Measure Launch", "timer", 0, 0, "View"},
    {"measureScroll", "Measure Scroll", "scroll", 0, 0, "View"},
    {"dashboard", "Open Dashboard", "chart.line.uptrend.xyaxis", 0, 0, "View"},
    {"journey", "Measure Journey…", "point.topleft.down.to.point.bottomright.curvepath", 0, 0, "View"},
    {"both", "Touches Go to Both", "link", 0, 0, "None"},
    {"more", "More Controls", "ellipsis", 0, 0, "None"},
    {"reconnect", "Reconnect", "arrow.clockwise", 'r', kCmd | kShift, "View"},
    {"back", "Back", "chevron.backward", '[', kCmd, "Device"},
    {"home", "Home", "house", 'h', kCmd | kShift, "Device"},
    {"appSwitch", "App Switcher", "square.stack", 'a', kCmd | kShift, "Device"},
    {"lock", "Lock", "lock", 'l', kCmd, "Device"},
    {"volumeUp", "Volume Up", "speaker.plus", NSUpArrowFunctionKey, kCmd, "Device"},
    {"volumeDown", "Volume Down", "speaker.minus", NSDownArrowFunctionKey, kCmd, "Device"},
    {"siri", "Siri", "mic", 'k', kCmd | kShift, "Device"},
    {"controlCenter", "Control Center", "switch.2", 'c', kCmd | kCtl, "Device"},
    {"quickSettings", "Quick Settings", "switch.2", 'c', kCmd | kCtl, "Device"},
    {"notifications", "Notifications", "bell", 'n', kCmd | kCtl, "Device"},
    {"spotlight", "Spotlight", "magnifyingglass", 'f', kCmd | kCtl, "Device"},
    {"rotateLeft", "Rotate Left", "rotate.left", NSLeftArrowFunctionKey, kCmd, "Device"},
    {"rotateRight", "Rotate Right", "rotate.right", NSRightArrowFunctionKey, kCmd, "Device"},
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
  return row ? [NSImage imageWithSystemSymbolName:@(row->symbol) accessibilityDescription:MVWord(@(row->title))] : nil;
}

static NSMenuItem *itemFor(const MVControlRow *row) {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@(row->title)) action:@selector(control:) keyEquivalent:row->key ? [NSString stringWithCharacters:&row->key length:1] : @""];
  item.keyEquivalentModifierMask = row->mods;
  item.representedObject = @(row->name);
  return item;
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

static NSMenu *appMenu(void) {
  NSMenu *menu = [NSMenu new];
  [menu addItemWithTitle:MVWord(@"Hide appdyno") action:@selector(hide:) keyEquivalent:@"h"];
  [menu addItem:NSMenuItem.separatorItem];
  [menu addItemWithTitle:MVWord(@"Quit appdyno") action:@selector(terminate:) keyEquivalent:@"q"];
  return menu;
}

static NSMenu *windowMenu(void) {
  NSMenu *menu = [NSMenu new];
  [menu addItemWithTitle:MVWord(@"Minimize") action:@selector(performMiniaturize:) keyEquivalent:@"m"];
  [menu addItemWithTitle:MVWord(@"Zoom") action:@selector(performZoom:) keyEquivalent:@""];
  [menu addItemWithTitle:MVWord(@"Close") action:@selector(performClose:) keyEquivalent:@"w"];
  NSApp.windowsMenu = menu;
  return menu;
}

NSMenu *MVMainMenu(NSArray<NSString *> *_Nullable names) {
  NSMenu *bar = [NSMenu new];
  menuOf(bar, @"appdyno", appMenu());
  menuOf(bar, @"File", MVControlMenu(@"File", nil));
  menuOf(bar, @"Edit", MVControlMenu(@"Edit", nil));
  menuOf(bar, @"View", MVControlMenu(@"View", nil));
  menuOf(bar, @"Device", MVControlMenu(@"Device", names));
  menuOf(bar, @"Window", windowMenu());
  return bar;
}

/// The app's switch for telling a person, unasked, that a device waits for them: its parent keeps it where every server
/// on this Mac reads it, and starts the hub with `--notices-off` while it is off.
@interface MVNoticesSwitch : NSObject
@end

@implementation MVNoticesSwitch
- (void)toggle:(NSMenuItem *)item {
  BOOL on = item.state != NSControlStateValueOn;
  item.state = on ? NSControlStateValueOn : NSControlStateValueOff;
  MVEmit(@{@"op": @"hub", @"action": @"notices", @"on": @(on)});
}
@end

static NSMenuItem *noticesItem(void) {
  // a menu item holds its target weakly
  static MVNoticesSwitch *target;
  target = target ?: [MVNoticesSwitch new];
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(@"Notify When a Device Waits for You") action:@selector(toggle:) keyEquivalent:@""];
  item.target = target;
  item.identifier = @"notices";
  item.state = [NSProcessInfo.processInfo.arguments containsObject:@"--notices-off"] ? NSControlStateValueOff : NSControlStateValueOn;
  return item;
}

NSMenu *MVHubMenu(void) {
  NSMenu *bar = [NSMenu new];
  NSMenu *app = appMenu();
  [app insertItem:NSMenuItem.separatorItem atIndex:0];
  [app insertItem:noticesItem() atIndex:0];
  menuOf(bar, @"appdyno", app);
  NSMenu *file = [[NSMenu alloc] initWithTitle:@"File"];
  // to the first that answers, which is the hub, as its window's delegate
  [file addItemWithTitle:MVWord(@"Open in New Window") action:NSSelectorFromString(@"openWindow:") keyEquivalent:@"N"];
  menuOf(bar, @"File", file);
  menuOf(bar, @"Window", windowMenu());
  NSMenu *help = [[NSMenu alloc] initWithTitle:@"Help"];
  [help addItemWithTitle:MVWord(@"appdyno Help") action:NSSelectorFromString(@"openHelp:") keyEquivalent:@"?"];
  menuOf(bar, @"Help", help);
  NSApp.helpMenu = help;
  return bar;
}
