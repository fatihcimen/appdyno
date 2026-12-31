// A device a person quits, with all it had open: its window, its Inspector with every pane made, and its Network
// window, each freed once its passes of letting go are through, through the app as the parent drives it. And a window with
// a field to type in, whose plate watches it for the keyboard.
#import "HubParts.h"
#import "Network.h"
#import "Place.h"
#import "SelfTest.h"

/// Waits until a window is gone, each turn with a pool of its own, as what a pass took hold of goes with its pool.
static BOOL goes(NSWindow *_Nullable (^left)(void)) {
  for (int i = 0; i < 60; i++) {
    @autoreleasepool {
      if (!left()) return YES;
      MVPump(0.05);
    }
  }
  return NO;
}

/// A field's plate held its window for good, and the window the plate: each one closed stayed, all that was in it too,
/// and each pane opened after it took longer to fill.
static void checkPlates(void) {
  __weak NSWindow *own;
  __weak NSWindow *sheet;
  __weak NSWindow *plain;
  __weak NSView *device;
  NSView *kept;
  @autoreleasepool {
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"Pixel 9",
                        @"look": @{@"frame": @{@"platform": @"android"}, @"controls": @[@"back"]}}];
    [window showPane:MVPaneDevice];
    MVPumpUntil(5, ^BOOL {
      return window.inspector.settled && !MVPassesDue();
    });
    own = window.nsWindow;
    device = window.inspector.device;
    [own orderOut:nil];
  }
  @autoreleasepool {
    MVHub *hub = MVOpenHub(NO);
    MVNewDevice *asks = [MVNewDevice new];
    [asks askIn:hub.room.window kind:@"simulator"];
    MVPumpUntil(5, ^BOOL {
      return hub.room.window.attachedSheet != nil;
    });
    sheet = hub.room.window.attachedSheet;
    [asks done];
    [hub.room.window orderOut:nil];
  }
  @autoreleasepool {
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 200, 80) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
    window.releasedWhenClosed = NO;
    kept = MVFieldPlate([NSTextField textFieldWithString:@""], nil);
    [window.contentView addSubview:kept];
    plain = window;
  }
  BOOL first = goes(^{ return own; }), second = goes(^{ return sheet; }), third = goes(^{ return plain; });
  MVCheck(@"a window with a field to type in is freed as it is let go: a device's own with its pane, the new device's sheet, and one whose plate outlives it", first && !device && second && third && !kept.window, [NSString stringWithFormat:@"gone: own %d, its pane %d, sheet %d, plain %d", first, device == nil, second, third]);
}

void MVCheckFreed(void) {
  checkPlates();
  NSMenu *menu = NSApp.mainMenu;
  MVApp *app = [[MVApp alloc] initWithWindow:YES];
  [app setBehind:YES];
  [app openHub:NO];
  MVPumpUntilOpen([app valueForKey:@"_hub"]);
  [app receive:@{@"op": @"hub",
                 @"devices": @[@{@"id": @"freed", @"serial": @"freed", @"name": @"Pixel 9", @"kind": @"emulator", @"state": @"running"}]}];
  MVPump(0.1);
  __weak MVWindow *window;
  __weak MVInspector *inspector;
  __weak MVNetworkPane *network;
  __weak NSWindow *home;
  NSPointerArray *panes = [NSPointerArray weakObjectsPointerArray];
  BOOL opened;
  @autoreleasepool {
    [app receive:@{@"op": @"attach",
                   @"stage": @"freed",
                   @"title": @"Pixel 9",
                   @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                   @"look": @{@"frame": @{@"platform": @"android"}, @"controls": @[@"back", @"home"]}}];
    MVPump(0.2);
    MVWindow *shown = [[app stageNamed:@"freed"] valueForKey:@"_window"];
    for (NSInteger at = 0; at < MVPanes; at++) {
      [shown showPane:at];
      [panes addPointer:(__bridge void *)[shown.inspector madePane:at]];
    }
    MVNetworkPane *pane = ((MVNetworkSide *)[shown.inspector madePane:MVPaneNetwork]).pane;
    [pane openWindow:YES];
    MVPump(0.2);
    opened = pane.madeHome.isVisible;
    window = shown;
    inspector = shown.inspector;
    network = pane;
    home = pane.madeHome;
    [app receive:@{@"op": @"quit", @"stage": @"freed"}];
  }
  // its parts go from half a second on, a pass each
  for (int i = 0; i < 60 && (window || inspector || network || home || panes.allObjects.count); i++) {
    @autoreleasepool {
      MVPump(0.05);
    }
  }
  MVCheck(@"a device quit with every pane and its Network window open frees them all", opened && !window && !inspector && !network && !home && !panes.allObjects.count, [NSString stringWithFormat:@"Network window opened %d; alive: window %d, Inspector %d, Network pane %d, its window %d, panes %lu", opened, window != nil, inspector != nil, network != nil, home != nil, (unsigned long)panes.allObjects.count]);
  [[[app valueForKey:@"_hub"] room].window orderOut:nil];
  NSApp.mainMenu = menu;
}
