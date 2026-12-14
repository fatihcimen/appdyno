// The Network window's own items in the menu bar, while it or a request's own window is key: a Network menu of what can
// be done to a request, made from the list its card's Actions and a row's menu are made from; and in File, Save HAR…,
// while File's Open… takes a HAR file into this window. They are joined to whatever menu bar the app has as the window becomes key, and leave it as it resigns, so
// that the bar of every other window stays as it is made.
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

// File's own is Save HAR…, by the name the pane takes it by
static NSString *const kMenu = @"networkMenuBar", *const kFileLine = @"networkFileLine", *const kSave = @"networkSave";

/// Menu items, each by its name, words, symbol and the words under the pointer, sending `menuChosen:`.
static NSArray<NSMenuItem *> *itemsOf(NSArray<NSArray<NSString *> *> *all, id target) {
  NSMutableArray<NSMenuItem *> *items = [NSMutableArray array];
  for (NSArray<NSString *> *one in all) {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:MVWord(one[1]) action:@selector(menuChosen:) keyEquivalent:@""];
    item.target = target;
    item.identifier = one[0];
    item.image = [NSImage imageWithSystemSymbolName:one[2] accessibilityDescription:nil];
    if ([one[3] length]) item.toolTip = MVWord(one[3]);
    [items addObject:item];
  }
  return items;
}

NSArray<NSMenuItem *> *MVNetworkMoreItems(id target) {
  return itemsOf(@[@[@"networkClear", @"Clear List", @"trash", @"Empties this list only: the capture keeps its requests for AI clients"], @[@"networkReal", @"Show Real Values", @"eye", @"Shows headers, cookies and bodies unhidden here; AI clients get them hidden"]], target);
}

NSArray<NSMenuItem *> *MVNetworkGroupItems(id target) {
  return itemsOf(@[@[@"networkByTime", @"By Time", @"clock", @""], @[@"networkByHost", @"By Host", @"server.rack", @""]], target);
}

void MVNetworkMenuLeave(NSMenu *bar) {
  NSArray<NSString *> *ours = @[kMenu, kFileLine, kSave];
  for (NSMenu *menu in @[bar, [bar itemWithTitle:MVWord(@"File")].submenu ?: [NSMenu new]])
    for (NSMenuItem *item in menu.itemArray.reverseObjectEnumerator)
      if ([ours containsObject:item.identifier ?: @""]) [menu removeItem:item];
}

void MVNetworkMenuJoin(NSMenu *bar, id target) {
  MVNetworkMenuLeave(bar);
  NSMenuItem *network = [[NSMenuItem alloc] initWithTitle:MVWord(@"Network") action:NULL keyEquivalent:@""];
  network.identifier = kMenu;
  network.submenu = MVNetworkDeedsMenu(MVWord(@"Network"), target, @selector(deedChosen:));
  // then More's, for the whole capture, the list's order as Group sets it, and a JSON body's tree's copies, for its row
  // chosen while it has the keyboard
  for (NSArray<NSMenuItem *> *group in @[MVNetworkMoreItems(target), MVNetworkGroupItems(target), MVJsonTreeItems(nil)]) {
    [network.submenu addItem:NSMenuItem.separatorItem];
    for (NSMenuItem *item in group) [network.submenu addItem:item];
  }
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
  NSSavePanel *panel = [NSSavePanel savePanel];
  panel.nameFieldStringValue = @"appdyno network.har";
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"har"];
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
