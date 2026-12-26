// What reaches the hub as it opens, before its window is whole: the parent's lines, a menu item, a device by its number
// from the Window menu and from another window, a click on the Dock tile and a look for an update. Each waits for the
// open and is done then, in the order it came; the welcome waits on the parent's first list with them. The app opens no
// URL or file of its own, so none reaches the hub that way.
#import "FirstRun.h"
#import "HubParts.h"
#import "Peers.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Settings.h"
#import "Toast.h"
#import "Words.h"

static NSDictionary *running(NSString *id) {
  return @{@"id": id, @"serial": id, @"name": id, @"kind": @"simulator", @"platform": @"ios", @"state": @"running"};
}

static NSArray<NSString *> *selected(NSArray<NSDictionary *> *said) {
  NSMutableArray<NSString *> *serials = [NSMutableArray array];
  for (NSDictionary *one in said)
    if ([one[@"op"] isEqual:@"hub"] && [one[@"action"] isEqual:@"select"]) [serials addObject:one[@"serial"] ?: @"none"];
  return serials;
}

MVApp *MVHubBehind(NSMutableArray<NSDictionary *> *said) {
  MVApp *app = [[MVApp alloc] initWithWindow:YES];
  [app setBehind:YES];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  [app openHub:NO];
  return app;
}

static void checkEntriesWait(void) {
  NSMenu *menu = NSApp.mainMenu;
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVApp *app = MVHubBehind(said);
  MVHub *hub = [app valueForKey:@"_hub"];
  NSWindow *window = [hub valueForKey:@"_window"];
  BOOL early = !hub.opened && !hub.room && !window.contentViewController;
  // the menu bar's Device menu, read as it opens: the hub fills it, with no room yet
  NSMenu *device = [NSMenu new];
  [hub menuNeedsUpdate:device];
  BOOL deviceMenu = device.numberOfItems > 3;
  // Help › Appdyno Help, chosen before the hub is in any window's chain: the app's delegate, which AppKit asks last, takes it
  BOOL menuTaken = [app respondsToSelector:NSSelectorFromString(@"openHelp:")] && [NSApp sendAction:NSSelectorFromString(@"openHelp:") to:app from:nil];
  // the parent's first list and a note, as its first lines say them
  [app handle:@"hub"
      message:@{@"op": @"hub",
                @"devices": @[running(@"open-a"), running(@"open-b"), running(@"open-c")],
                @"kinds": @[@{@"kind": @"simulator"}]}];
  // ⌘2 in the Window menu, then another window of the app asking for the third
  NSMenuItem *second = [NSMenuItem new];
  second.tag = 2;
  [NSApp sendAction:NSSelectorFromString(@"chooseDevice:") to:MVPeers.shared from:second];
  MVPeers.shared.onRaise(3);
  [app handle:@"note" message:@{@"op": @"note", @"text": @"the parent said this as the hub opened"}];
  // Check for Updates…, which the app's items serve the hub, and a click on the Dock tile
  [MVAppItems.shared checkForUpdates:nil];
  BOOL reopened = [app applicationShouldHandleReopen:NSApp hasVisibleWindows:NO];
  NSUInteger waiting = [[hub valueForKey:@"_waiting"] count];
  BOOL stillClosed = !hub.opened && !hub.room && !window.isVisible;
  BOOL opensNone = ![app respondsToSelector:@selector(application:openURLs:)] && ![app respondsToSelector:@selector(application:openFiles:)] && ![app respondsToSelector:@selector(application:openFile:)];
  MVPumpUntilOpen(hub);
  MVPump(0.1);
  NSArray<MVRow *> *rows = [hub deviceRows];
  NSArray<NSString *> *serials = selected(said);
  NSString *about = [[hub valueForKey:@"_about"] stringValue];
  MVToastView *toast = MVToastOf(window);
  MVCheck(@"open: what reaches the hub before its window is whole waits for it, none of it lost or done on parts not made yet", early && stillClosed && deviceMenu && menuTaken && reopened && opensNone && waiting == 7 && hub.opened && window.isVisible && ![[hub valueForKey:@"_waiting"] count], [NSString stringWithFormat:@"early %d, still closed %d, Device menu read %d, menu taken %d, reopen handed on %d, opens no URL or file %d, %lu waiting", early, stillClosed, deviceMenu, menuTaken, reopened, opensNone, (unsigned long)waiting]);
  // Help first: the list that came after it chose no device of itself
  MVCheck(@"open: and is done once it is open, in the order it came: Help, the list, ⌘2, the third asked for, the note, the look for an update, the Dock's click", rows.count == 3 && [serials isEqual:@[rows[1].key, rows[2].key]] && [hub.chosen isEqual:rows[2].key] && [about containsString:@"the parent said this"] && [toast.words isEqual:MVWord(@"Checking for updates…")], [NSString stringWithFormat:@"selected %@, chosen %@, about %@, toast %@", serials, hub.chosen, about, toast.words]);
  MVTapEmits(nil);
  [window orderOut:nil];
  NSApp.mainMenu = menu;
}

/// A first run's welcome waits on the parent's first list, which waits for the open: it stands once both are in.
static void checkWelcomeWaits(void) {
  MVResetFirstRun();
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub welcomeOnce];
  [hub whenOpen:^{
    [hub show:@{@"devices": @[],
                @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
  }];
  BOOL early = hub.welcomePage == nil;
  MVPumpUntilOpen(hub);
  BOOL stood = MVPumpUntil(2, ^BOOL {
    return hub.welcomePage != nil;
  });
  MVCheck(@"open: a first run's welcome waits for the open and the parent's first list, and stands after them", early && stood && hub.placeShown == hub.welcomePage, nil);
  [[hub valueForKey:@"_window"] orderOut:nil];
  MVResetFirstRun();
}

void MVCheckHubOpen(void) {
  checkEntriesWait();
  checkWelcomeWaits();
}
