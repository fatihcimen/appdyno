// A device a person quits, with all it had open: its window, its Inspector with every pane made, and its Network
// window, each freed once its passes of letting go are through, through the app as the parent drives it.
#import "HubParts.h"
#import "Network.h"
#import "SelfTest.h"

void MVCheckFreed(void) {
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
