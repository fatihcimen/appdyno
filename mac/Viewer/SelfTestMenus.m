// The menus as a person meets them, in each state of the app: each item validated as AppKit validates it as its menu
// opens, none throwing and none left enabled where no window answers it; each item of a menu a click opens on the device,
// a row or a tree with its twin in the menu bar under the same key; Command and an arrow kept by a list that has the
// keyboard; ⌘1 to ⌘8 and ⌥⌘F with Return in the hub; and the app's windows in other processes heard only in its scope.
#import "HubParts.h"
#import "Inspector.h"
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Peers.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>
#import <unistd.h>

/// What an item's action reaches from `window`, as AppKit finds it: its target, else the window's responder chain, its
/// delegate, the app and the app's delegate.
static id _Nullable receiverOf(NSMenuItem *item, NSWindow *_Nullable window) {
  if (item.target) return [item.target respondsToSelector:item.action] ? item.target : nil;
  for (NSResponder *at = window.firstResponder; at; at = at.nextResponder)
    if ([at respondsToSelector:item.action]) return at;
  for (id one in @[(id)window.delegate ?: NSNull.null, NSApp, (id)NSApp.delegate ?: NSNull.null])
    if ([one respondsToSelector:item.action]) return one;
  return nil;
}

/// Whether AppKit leaves it enabled as its menu opens.
static BOOL validated(NSMenuItem *item, id _Nullable to) {
  if (!to) return NO;
  if ([to respondsToSelector:@selector(validateMenuItem:)]) return [to validateMenuItem:item];
  if ([to respondsToSelector:@selector(validateUserInterfaceItem:)]) return [to validateUserInterfaceItem:item];
  return YES;
}

/// An item by the name its twin has too: the identifier it was given, what it holds, or its action. AppKit gives an item
/// with no identifier its action's name for one.
static NSString *nameOf(NSMenuItem *item) {
  NSString *action = item.action ? NSStringFromSelector(item.action) : item.title;
  if (item.identifier.length && ![item.identifier isEqual:action]) return item.identifier;
  if ([item.representedObject isKindOfClass:NSString.class]) return item.representedObject;
  return action;
}

static NSString *keyOf(NSMenuItem *item) {
  return item.keyEquivalent.length ? [NSString stringWithFormat:@"%@ %lu", item.keyEquivalent, (unsigned long)item.keyEquivalentModifierMask] : @"none";
}

/// Each item of a menu and the menus under it, each read as it opens: what is enabled, by name, and what throws or is left
/// enabled with no window to answer it.
static void walk(NSMenu *menu, NSWindow *window, NSString *state, NSMutableSet<NSString *> *enabled, NSMutableArray<NSString *> *faults) {
  if ([menu.delegate respondsToSelector:@selector(menuNeedsUpdate:)]) [menu.delegate menuNeedsUpdate:menu];
  for (NSMenuItem *item in menu.itemArray.copy) {
    if (item.submenu) walk(item.submenu, window, state, enabled, faults);
    if (!item.action || item.isSeparatorItem) continue;
    NSString *said = [NSString stringWithFormat:@"%@: %@ › %@", state, menu.title, item.title];
    @try {
      if (!validated(item, receiverOf(item, window))) continue;
      [enabled addObject:nameOf(item)];
      NSString *name = item.representedObject;
      if (item.action == @selector(control:) && ![MVControlNames() containsObject:name] && ![name hasPrefix:@"pane:"]) [faults addObject:[said stringByAppendingString:@": enabled, and no window answers it"]];
    } @catch (NSException *e) {
      [faults addObject:[NSString stringWithFormat:@"%@: threw %@", said, e.reason]];
    }
  }
}

static NSDictionary *device(NSString *name, NSString *kind, BOOL running) {
  return @{@"id": name, @"serial": name, @"kind": kind, @"state": running ? @"running" : @"shutdown", @"name": name};
}

/// A device's own window, its stream live.
static MVWindow *ownWindow(NSString *title, NSString *source) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": title,
                      @"source": @{@"kind": source},
                      @"look": @{@"controls": @[@"home", @"lock", @"volumeUp", @"volumeDown", @"rotateLeft", @"rotateRight"]}}];
  window.line.live = YES;
  return window;
}

static NSSet<NSString *> *measures(void) {
  return [NSSet setWithArray:@[@"measureLaunch", @"measureScroll", @"journey", @"measureAgain", @"measureStop"]];
}

/// The hub with none chosen, and a device's own window as a simulator, an emulator and a phone, then with a capture on.
static void checkWalk(void) {
  NSMutableArray<NSString *> *faults = [NSMutableArray array];
  NSMutableSet<NSString *> *none = [NSMutableSet set];
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  walk(MVHubMenu(hub), [hub valueForKey:@"_window"], @"no device", none, faults);
  NSMutableSet<NSString *> *dimmed = [NSMutableSet setWithArray:@[@"back", @"home", @"appSwitch", @"lock", @"power"]];
  [dimmed unionSet:measures()];
  MVCheck(@"menus: with no device, the hub's Device and Measure items are dimmed, Open… and Search Devices are not", ![none intersectsSet:dimmed] && [none containsObject:@"openDocument:"] && [none containsObject:@"searchDevices:"], [[none.allObjects sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@" "]);
  NSDictionary<NSString *, NSArray<NSString *> *> *states = @{@"simulator": @[@"SIM", @"surface"],
                                                              @"emulator": @[@"emulator-5554", @"adb"],
                                                              @"phone": @[@"R5C", @"adb"]};
  NSMutableDictionary<NSString *, NSSet *> *each = [NSMutableDictionary dictionary];
  for (NSString *state in states) {
    MVWindow *window = ownWindow(states[state][0], states[state][1]);
    NSMutableSet<NSString *> *enabled = [NSMutableSet set];
    walk(MVMainMenu(nil), window.nsWindow, state, enabled, faults);
    each[state] = enabled;
    [window leave];
  }
  MVWindow *window = ownWindow(@"SIM", @"surface");
  [window showPane:MVPaneNetwork];
  [window.inspector.network show:MVNetworkProbing(@[@{@"id": @1,
                                                      @"method": @"GET",
                                                      @"url": @"https://a.test/x",
                                                      @"status": @200}])];
  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, window.inspector.network);
  NSMutableSet<NSString *> *capture = [NSMutableSet set];
  walk(bar, window.nsWindow, @"capture on", capture, faults);
  MVNetworkMenuLeave(bar);
  [window leave];
  BOOL power = [each[@"simulator"] containsObject:@"power"] && [each[@"emulator"] containsObject:@"power"] && ![each[@"phone"] containsObject:@"power"];
  BOOL measuring = [each[@"phone"] containsObject:@"measureLaunch"] && ![each[@"phone"] containsObject:@"measureStop"] && ![each[@"phone"] containsObject:@"measureAgain"];
  BOOL captured = [capture containsObject:@"networkSave"] && [capture containsObject:@"networkClear"] && [capture containsObject:@"networkByTime"] && ![capture containsObject:@"copyValue"];
  NSMutableArray<NSString *> *told = [NSMutableArray arrayWithObject:[NSString stringWithFormat:@"power %d measuring %d captured %d", power, measuring, captured]];
  each[@"capture on"] = capture;
  for (NSString *state in each) [told addObject:[NSString stringWithFormat:@"%@: %@", state, [[each[state].allObjects sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@" "]]];
  MVCheck(@"menus: in each state an item may act or is dimmed: Shut Down, the measures, and a capture's", power && measuring && captured, [told componentsJoinedByString:@" | "]);
  MVCheck(@"menus: no item throws as it is read, nor is left enabled with no window to answer it, in any state", !faults.count, [faults componentsJoinedByString:@"; "]);
}

/// Every item by its name, with its keys, in a menu bar and those under it.
static void gather(NSMenu *menu, NSMutableDictionary<NSString *, NSMutableSet<NSString *> *> *into) {
  if ([menu.delegate respondsToSelector:@selector(menuNeedsUpdate:)]) [menu.delegate menuNeedsUpdate:menu];
  for (NSMenuItem *item in menu.itemArray) {
    if (item.submenu) gather(item.submenu, into);
    if (item.isSeparatorItem) continue;
    if (!into[nameOf(item)]) into[nameOf(item)] = [NSMutableSet set];
    [into[nameOf(item)] addObject:keyOf(item)];
  }
}

/// Each item of a menu a click opens, on the device, a row of the hub, a request or a JSON tree's row, in the menu bar too
/// under the same key: a person who finds a command there finds it in the menus. A row's and a tree's menus are made as
/// they open from the lists here.
static void checkTwins(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[device(@"Alpha", @"simulator", YES)]}];
  MVWindow *window = ownWindow(@"SIM", @"surface");
  NSMutableDictionary<NSString *, NSMutableSet<NSString *> *> *bars = [NSMutableDictionary dictionary];
  for (NSMenu *bar in @[MVHubMenu(hub), MVMainMenu(nil)]) {
    MVNetworkMenuJoin(bar, window.inspector.network);
    gather(bar, bars);
  }
  NSMenu *tree = [NSMenu new];
  for (NSMenuItem *item in MVJsonTreeItems(nil)) [tree addItem:item];
  NSDictionary<NSString *, NSMenu *> *menus = @{@"device": [(MVView *)window.screenView deviceMenu],
                                                @"hub row": [(MVList *)[hub valueForKey:@"_list"] rowMenu],
                                                @"request": MVNetworkDeedsMenu(@"", nil, @selector(deedChosen:)),
                                                @"tree": tree};
  NSMutableArray<NSString *> *alone = [NSMutableArray array];
  for (NSString *which in menus)
    for (NSMenuItem *item in menus[which].itemArray)
      if (!item.isSeparatorItem && ![bars[nameOf(item)] containsObject:keyOf(item)]) [alone addObject:[NSString stringWithFormat:@"%@: %@ %@ (%@), in the bar %@", which, nameOf(item), item.title, keyOf(item), bars[nameOf(item)]]];
  MVCheck(@"menus: each item of a menu a click opens has its twin in the menu bar, under the same key", !alone.count, [alone componentsJoinedByString:@"; "]);
  [window leave];
}

/// A list of one row in `window`, as the Network window's requests, a log's lines or an Open panel's files.
static MVList *listIn(NSWindow *window) {
  MVRow *row = [MVRow new];
  row.title = row.detail = row.key = @"a";
  MVList *list = [[MVList alloc] initWithFrame:NSMakeRect(0, 0, 200, 200)];
  list.rows = @[row];
  [window.contentView addSubview:list];
  return list;
}

/// A device's own window posing as the key window, the keyboard's where a person clicked, with a list of the app's own in
/// it.
static MVWindow *arrowWindow(MVList *__strong *list) {
  MVWindow *window = ownWindow(@"SIM", @"surface");
  MVOffscreenWindow *own = (MVOffscreenWindow *)window.nsWindow;
  MVPresent(own, MVShowBehind);
  own.poses = own.personHere = YES;
  *list = listIn(own);
  return window;
}

static NSEvent *keyIn(NSWindow *window, unichar character, NSEventModifierFlags held, unsigned short code) {
  NSString *typed = [NSString stringWithCharacters:&character length:1];
  return [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0 windowNumber:window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:code];
}

static const NSEventModifierFlags kArrow = NSEventModifierFlagCommand | NSEventModifierFlagFunction | NSEventModifierFlagNumericPad;

/// A window standing in for the system's Open panel, which a sheet of the app's shows: its kind alone is the panel's, as a
/// real one could ask for access to a person's folders.
@interface MVStandInPanel : MVOffscreenWindow
/// Whether it says it is a panel: only while the key is read, as AppKit's own asks of a panel it closes.
@property(nonatomic) BOOL standsIn;
@end

@implementation MVStandInPanel
- (BOOL)isKindOfClass:(Class)kind {
  return (self.standsIn && kind == NSSavePanel.class) || [super isKindOfClass:kind];
}
@end

/// Command and Up in the Open panel's list of files, the panel key: the monitor leaves it to the panel, whose own it is.
static BOOL panelKeepsArrows(void) {
  MVStandInPanel *panel = [[MVStandInPanel alloc] initWithContentRect:NSMakeRect(0, 0, 200, 200) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  panel.releasedWhenClosed = NO;
  panel.offscreen = panel.poses = YES;
  MVList *files = listIn(panel);
  [panel makeFirstResponder:files.documentView];
  NSEvent *up = keyIn(panel, NSUpArrowFunctionKey, kArrow, kVK_UpArrow);
  // its own window's, as one of the app's; the panel's own, as the panel
  BOOL ours = MVArrowKeyTaker(up) == panel;
  panel.standsIn = YES;
  BOOL left = ours && panel.firstResponder == files.documentView && !MVArrowKeyTaker(up);
  panel.standsIn = panel.poses = NO;
  [panel close];
  return left;
}

/// Command and Up while a list has the keyboard in a device's window: the list's, past the menus, and the device's volume
/// stays; with the device's mirror holding it, the same key turns its volume up by the Device menu's Volume Up. Up and
/// Down, Left and Right go the same way. The monitor takes that key alone: with Shift too, another key, or a window that
/// is not key, it lets the key by.
static void checkArrowInList(void) {
  MVList *list = nil;
  MVWindow *window = arrowWindow(&list);
  NSWindow *own = window.nsWindow;
  NSMenu *device = MVControlMenu(@"Device", @[@"volumeUp"]);
  for (NSMenuItem *item in device.itemArray) item.target = window;
  NSMutableArray<NSString *> *pressed = [NSMutableArray array], *seen = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"button"]) [pressed addObject:message[@"name"]];
  });
  MVKeepArrowKeys();
  // the key as the app takes it: its monitor first, as the key is taken from the queue or dispatched, then the menus
  BOOL (^press)(void) = ^BOOL {
    [NSApp postEvent:keyIn(own, NSUpArrowFunctionKey, kArrow, kVK_UpArrow) atStart:YES];
    NSEvent *key = [NSApp nextEventMatchingMask:NSEventMaskKeyDown untilDate:[NSDate dateWithTimeIntervalSinceNow:0.5] inMode:NSDefaultRunLoopMode dequeue:YES];
    NSWindow *taker = key ? MVArrowKeyTaker(key) : nil;
    [taker sendEvent:key];
    NSString *way = taker ? @"sent past the menus" : @"to the menus";
    [seen addObject:key ? way : @"taken from the queue"];
    return key && !taker && [device performKeyEquivalent:key];
  };
  [own makeFirstResponder:list.documentView];
  BOOL kept = !press() && !pressed.count && own.firstResponder == list.documentView;
  BOOL narrow = MVArrowKeyTaker(keyIn(own, NSUpArrowFunctionKey, kArrow, kVK_UpArrow)) == own && !MVArrowKeyTaker(keyIn(own, NSUpArrowFunctionKey, kArrow | NSEventModifierFlagShift, kVK_UpArrow)) && !MVArrowKeyTaker(keyIn(own, 'a', NSEventModifierFlagCommand, kVK_ANSI_A));
  BOOL panelLeft = panelKeepsArrows();
  ((MVOffscreenWindow *)own).poses = NO;
  narrow = narrow && !MVArrowKeyTaker(keyIn(own, NSUpArrowFunctionKey, kArrow, kVK_UpArrow));
  ((MVOffscreenWindow *)own).poses = YES;
  MVCheck(@"keys: Command and Up in a list that has the keyboard stay the list's, past the menus, and the device's volume stays", kept, [NSString stringWithFormat:@"%@; pressed %@", [seen componentsJoinedByString:@"; "], [pressed componentsJoinedByString:@" "]]);
  MVCheck(@"keys: the arrow keys' monitor takes Command and an arrow alone, in the key window, and lets every other key by", narrow, nil);
  MVCheck(@"keys: the system's Open and Save panels keep Command and an arrow: the monitor leaves their list of files its keys", panelLeft, nil);
  [own makeFirstResponder:window.screenView];
  BOOL turned = press() && [pressed isEqual:@[@"volumeUp"]];
  MVTapEmits(nil);
  MVCheck(@"keys: Command and Up with the device's mirror holding the keyboard still turn its volume up, by Volume Up", turned, [NSString stringWithFormat:@"%@; pressed %@", [seen componentsJoinedByString:@"; "], [pressed componentsJoinedByString:@" "]]);
  [list removeFromSuperview];
  [window leave];
}

double MVArrowKeyCost(NSString *__autoreleasing *said) {
  static const int kTimes = 100000;
  MVList *list = nil;
  MVWindow *window = arrowWindow(&list);
  NSWindow *own = window.nsWindow;
  NSEvent *letter = keyIn(own, 'a', 0, kVK_ANSI_A), *up = keyIn(own, NSUpArrowFunctionKey, kArrow, kVK_UpArrow);
  __block NSUInteger taken = 0;
  double (^cost)(NSEvent *) = ^double(NSEvent *event) {
    uint64_t began = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    for (int i = 0; i < kTimes; i++) taken += MVArrowKeyTaker(event) != nil;
    return (double)(clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - began) / kTimes;
  };
  [own makeFirstResponder:window.screenView];
  double typed = cost(letter), mirror = cost(up);
  [own makeFirstResponder:list.documentView];
  double listed = cost(up);
  *said = [NSString stringWithFormat:@"a key, each of %d: a letter %.0f ns, Command and Up on the mirror %.0f ns, on a list %.0f ns; %lu taken, with %lu windows in the process", kTimes, typed, mirror, listed, (unsigned long)taken, (unsigned long)NSApp.windows.count];
  [list removeFromSuperview];
  [window leave];
  return taken == (NSUInteger)kTimes ? MAX(typed, MAX(mirror, listed)) : INFINITY;
}

/// ⌘1 to ⌘8 in the hub's Window menu: its devices in its sidebar's order, a number choosing one; ⌥⌘F to its search, where
/// Return chooses the first it finds, and ⌘F there too where the pane shown has no search.
static void checkHubKeys(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[device(@"Gamma", @"simulator", NO), device(@"Alpha", @"simulator", YES), device(@"Beta", @"simulator", YES)]}];
  NSMenu *bar = MVHubMenu(hub), *windows = [bar itemWithTitle:MVWord(@"Window")].submenu;
  [windows.delegate menuNeedsUpdate:windows];
  NSMutableArray<NSString *> *titles = [NSMutableArray array], *keys = [NSMutableArray array];
  NSMenuItem *second = nil;
  for (NSMenuItem *item in windows.itemArray)
    if ([item.identifier hasPrefix:@"windowListDevice"]) {
      [titles addObject:item.title];
      [keys addObject:item.keyEquivalentModifierMask == NSEventModifierFlagCommand ? item.keyEquivalent : @"?"];
      if ([item.keyEquivalent isEqual:@"2"]) second = item;
    }
  NSArray *order = [[hub deviceRows] valueForKey:@"title"];
  if (second) [NSApp sendAction:second.action to:second.target from:second];
  MVCheck(@"keys: ⌘1 to ⌘8 are the hub's devices in its sidebar's order, and ⌘2 chooses the second", [titles isEqual:order] && [keys isEqual:(@[@"1", @"2", @"3"])] && order.count > 1 && [hub.chosen isEqual:order[1]], [NSString stringWithFormat:@"%@ %@ chose %@", titles, keys, hub.chosen]);
  NSWindow *window = [hub valueForKey:@"_window"];
  NSSearchField *field = [hub valueForKey:@"_search"];
  NSMenu *edit = [bar itemWithTitle:MVWord(@"Edit")].submenu;
  NSMenuItem *search = [edit itemAtIndex:[edit indexOfItemWithTitle:MVWord(@"Search Devices")]];
  [NSApp sendAction:search.action to:hub from:search];
  BOOL focused = field.currentEditor && window.firstResponder == field.currentEditor;
  [(NSTextView *)field.currentEditor insertText:@"gam" replacementRange:NSMakeRange(NSNotFound, 0)];
  MVPump(0.1);
  MVPressReturn(window);
  BOOL found = [[hub valueForKey:@"_shown"][@"id"] isEqual:@"Gamma"] && window.firstResponder == [(MVList *)[hub valueForKey:@"_list"] documentView];
  MVCheck(@"keys: ⌥⌘F puts the keyboard in the hub's search, and Return chooses the first device it finds", focused && found && [search.keyEquivalent isEqual:@"f"] && search.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagOption), [NSString stringWithFormat:@"focused %d, shown %@", focused, [hub valueForKey:@"_shown"][@"id"]]);
  [window makeFirstResponder:nil];
  [NSApp sendAction:@selector(control:) to:hub from:MVControlItem(@"find")];
  MVCheck(@"keys: ⌘F in the hub, with no pane's search to go to, goes to the sidebar's", field.currentEditor && window.firstResponder == field.currentEditor, NSStringFromClass([window.firstResponder class]));
  [window makeFirstResponder:nil];
}

double MVMenuHold(NSString *__autoreleasing *said) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[device(@"Gamma", @"simulator", NO), device(@"Alpha", @"simulator", YES), device(@"Beta", @"simulator", YES)]}];
  NSMenu *bar = MVHubMenu(hub), *windows = [bar itemWithTitle:MVWord(@"Window")].submenu;
  [windows.delegate menuNeedsUpdate:windows];
  NSMenuItem *first = nil, *second = nil;
  for (NSMenuItem *item in windows.itemArray)
    if ([item.identifier hasPrefix:@"windowListDevice"]) {
      if ([item.keyEquivalent isEqual:@"1"]) first = item;
      if ([item.keyEquivalent isEqual:@"2"]) second = item;
    }
  // a Window menu without the hub's first two devices has nothing to time
  if (!first.action || !second.action) return INFINITY;
  NSWindow *window = [hub valueForKey:@"_window"];
  // each device's room made once, as a person has opened them, which a room's own line times: what is timed here is the
  // menus, and going back to a device by its number
  [NSApp sendAction:second.action to:second.target from:second];
  [NSApp sendAction:first.action to:first.target from:first];
  MVPump(0.2);
  return MVLongestHold(0.3, ^{
    walk(bar, window, @"timed", [NSMutableSet set], [NSMutableArray array]);
    [NSApp sendAction:second.action to:second.target from:second]; }, said);
}

/// The app's windows in other processes: what one says is heard in its scope alone, and only what a window's title shows;
/// a note from no process of this app, or of the wrong kinds, is not heard; and all one may ask is a window forward, or the
/// hub to choose a device by its number. The window it asks for is not brought forward on a screen here.
static void checkPeers(void) {
  NSString *scope = [NSString stringWithFormat:@"dev.appdyno.selftest.%d.%u", getpid(), arc4random()];
  MVPeers *hub = [[MVPeers alloc] initInScope:[scope stringByAppendingString:@".a"]], *other = [[MVPeers alloc] initInScope:[scope stringByAppendingString:@".b"]];
  __block NSInteger raised = -1, elsewhere = -1;
  hub.onRaise = ^(NSInteger number) {
    raised = number;
  };
  other.onRaise = ^(NSInteger number) {
    elsewhere = number;
  };
  [hub sayKind:@"hub" title:@"Devices" devices:@[@"Alpha", @"Beta"]];
  [other sayKind:@"device" title:@"Gamma" devices:@[]];
  MVPumpUntil(3, ^BOOL {
    return hub.peers.count && other.peers.count;
  });
  NSDictionary *heard = hub.peers.firstObject;
  BOOL apart = hub.peers.count == 1 && [heard[@"title"] isEqual:@"Devices"] && other.peers.count == 1 && [other.peers[0][@"title"] isEqual:@"Gamma"];
  BOOL plain = [[NSSet setWithArray:heard.allKeys] isEqual:[NSSet setWithArray:@[@"pid", @"kind", @"title", @"devices"]]];
  pid_t me = getpid();
  [hub hear:@"said"
       info:@{@"pid": @1,
              @"kind": @"hub",
              @"title": @"launchd"}];
  [hub hear:@"said"
       info:@{@"pid": @(me),
              @"kind": @"shell",
              @"title": @"X"}];
  [hub hear:@"said"
       info:@{@"pid": @(me),
              @"kind": @"hub",
              @"title": @"X",
              @"devices": @[@1]}];
  [hub hear:@"raise"
       info:@{@"pid": @1,
              @"to": @(me),
              @"device": @1}];
  [hub hear:@"raise"
       info:@{@"pid": @(me),
              @"to": @(me),
              @"device": @9}];
  [hub hear:@"raise"
       info:@{@"pid": @(me),
              @"to": @(me + 1),
              @"device": @1}];
  [hub hear:@"install"
       info:@{@"pid": @(me),
              @"to": @(me),
              @"file": @"/tmp/x.app"}];
  BOOL refused = hub.peers.count == 1 && [hub.peers[0][@"title"] isEqual:@"Devices"] && raised == -1;
  NSMenu *menu = [NSMenu new];
  [menu addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
  // AppKit's list of this process's own windows, under its line, each item aimed at its window: the others go above it
  [menu addItem:NSMenuItem.separatorItem];
  NSWindow *own = [NSWindow new];
  [menu addItemWithTitle:@"Own" action:@selector(orderFront:) keyEquivalent:@""].target = own;
  [hub menuNeedsUpdate:menu];
  NSArray *titles = menu.numberOfItems > 4 ? [[menu.itemArray subarrayWithRange:NSMakeRange(2, (NSUInteger)menu.numberOfItems - 2)] valueForKey:@"title"] : @[];
  NSMenuItem *second = menu.numberOfItems > 4 ? [menu itemAtIndex:3] : nil;
  if (second) [NSApp sendAction:second.action to:second.target from:second];
  MVPumpUntil(3, ^BOOL {
    return raised != -1;
  });
  MVPump(0.2);
  MVCheck(@"windows: what a window says is heard in its scope alone, and only its kind, title and devices", apart && plain, [NSString stringWithFormat:@"%@ | %@", hub.peers, other.peers]);
  MVCheck(@"windows: a note from no process of the app, or of the wrong kinds, or asking more than a window forward, is not heard", refused, [NSString stringWithFormat:@"%@ raised %ld", hub.peers, (long)raised]);
  MVCheck(@"windows: the Window menu lists the hub's devices by ⌘ and their number and the app's other windows above its own, and ⌘2 asks the hub for its second", [titles isEqual:(@[@"Alpha", @"Beta", @"Devices", @"", @"Own"])] && [second.keyEquivalent isEqual:@"2"] && raised == 2 && elsewhere == -1, [NSString stringWithFormat:@"%@ raised %ld elsewhere %ld", titles, (long)raised, (long)elsewhere]);
  [hub leave];
  [other leave];
}

void MVCheckMenuWalk(void) {
  checkWalk();
  checkTwins();
  checkArrowInList();
  checkHubKeys();
  checkPeers();
}
