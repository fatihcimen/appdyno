// The Network window's own items in the menu bar, while it or a request's own window is key: a Network menu of what can
// be done to a request, made from the list its card's Actions and a row's menu are made from; and in File, Open HAR… and
// Save HAR…. They are joined to whatever menu bar the app has as the window becomes key, and leave it as it resigns, so
// that the bar of every other window stays as it is made.
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

static NSString *const kMenu = @"networkMenuBar", *const kFileLine = @"networkFileLine";

/// File's two, by the names the pane takes them by.
static NSArray<NSArray<NSString *> *> *fileItems(void) {
  return @[@[@"networkHarOpen", @"Open HAR…"], @[@"networkSave", @"Save HAR…"]];
}

void MVNetworkMenuLeave(NSMenu *bar) {
  NSMutableArray<NSString *> *ours = [NSMutableArray arrayWithObjects:kMenu, kFileLine, nil];
  for (NSArray<NSString *> *one in fileItems()) [ours addObject:one[0]];
  for (NSMenu *menu in @[bar, [bar itemWithTitle:MVWord(@"File")].submenu ?: [NSMenu new]])
    for (NSMenuItem *item in menu.itemArray.reverseObjectEnumerator)
      if ([ours containsObject:item.identifier ?: @""]) [menu removeItem:item];
}

void MVNetworkMenuJoin(NSMenu *bar, id target) {
  MVNetworkMenuLeave(bar);
  NSMenuItem *network = [[NSMenuItem alloc] initWithTitle:MVWord(@"Network") action:NULL keyEquivalent:@""];
  network.identifier = kMenu;
  network.submenu = MVNetworkDeedsMenu(MVWord(@"Network"), target, @selector(deedChosen:));
  // before Window, as an app's own menus stand
  NSInteger window = [bar indexOfItemWithTitle:MVWord(@"Window")];
  [bar insertItem:network atIndex:window >= 0 ? window : bar.numberOfItems];
  // in File, a group of their own above Close Window, which a line already stands over
  NSMenu *file = [bar itemWithTitle:MVWord(@"File")].submenu;
  NSInteger at = [file indexOfItemWithTarget:nil andAction:@selector(performClose:)];
  if (!file || at < 0) return;
  for (NSArray<NSString *> *one in fileItems()) {
    NSMenuItem *item = [file insertItemWithTitle:MVWord(one[1]) action:@selector(fileChosen:) keyEquivalent:@"" atIndex:at++];
    item.identifier = one[0];
    item.target = target;
  }
  NSMenuItem *line = NSMenuItem.separatorItem;
  line.identifier = kFileLine;
  [file insertItem:line atIndex:at];
}

@implementation MVNetworkPane (Bar)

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
  NSSavePanel *panel = [NSSavePanel savePanel];
  panel.nameFieldStringValue = @"appdyno network.har";
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"har"];
#pragma clang diagnostic pop
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK && panel.URL.path) [self saveHarTo:panel.URL.path];
                }];
}

- (void)saveHarTo:(NSString *)file {
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkSave", @"file": file});
}

@end
