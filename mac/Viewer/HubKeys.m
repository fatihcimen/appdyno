// The hub's own keys: ⌥⌘F to its sidebar's search, Return there to the first device it finds, ⌘F there too where the pane
// shown has no search of its own, and ⌘1 to ⌘8 to the first eight devices as the sidebar lists them, from any of the app's
// windows by their Window menus.
#import "HubParts.h"
#import "Peers.h"

@interface MVHub (KeyParts) <MVKeyParts>
@end

@implementation MVHub (KeyParts)

/// The keyboard goes through the sidebar, then the toolbar, the device's screen, its Inspector and what else the room
/// shows; with no device there, through the sidebar, the toolbar and the page shown.
- (NSArray<NSView *> *)keyParts {
  MVWindow *holder = [self holder];
  NSView *sidebar = _sidebarItem.viewController.view;
  // the Inspector's tabs stand over it, in what holds the two
  NSArray<NSView *> *room = holder ? @[holder.screenView, holder.inspector.tabs, holder.inspector, _room] : @[_room];
  // the toolbar stands over the room, beside the sidebar
  NSView *bar = MVKeyBar(_window);
  return [(bar ? @[sidebar, bar] : @[sidebar]) arrayByAddingObjectsFromArray:room];
}

@end

@implementation MVHub (Keys)

/// Edit › Search Devices.
- (void)searchDevices:(id)sender {
  [_window makeFirstResponder:_search];
}

/// Edit › Find: the pane shown's search, where it has one; else the sidebar's.
- (void)find {
  MVWindow *holder = [self holder];
  NSMenuItem *find = MVControlItem(@"find");
  if (holder && [(id<NSUserInterfaceValidations>)holder validateUserInterfaceItem:find]) return [holder control:find];
  [self searchDevices:nil];
}

- (void)listSearched {
  if (_searchDue) [self listDevices];
}

/// The devices as the sidebar lists them, as a search narrows them.
- (NSArray<MVRow *> *)deviceRows {
  [self listSearched];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (MVRow *row in _list.rows)
    if (!row.header && row.key && [self deviceKeyed:row.key]) [rows addObject:row];
  return rows;
}

/// Return in the search chooses the first device it found, and the list takes the keyboard, as a Mac's sidebar search
/// goes on to what it found. With none found, Return does nothing.
- (BOOL)control:(NSControl *)control textView:(NSTextView *)textView doCommandBySelector:(SEL)command {
  if (control != _search || command != @selector(insertNewline:)) return NO;
  MVRow *first = [self deviceRows].firstObject;
  if (!first) return YES;
  [self chose:first];
  [_window makeFirstResponder:_list.documentView];
  return YES;
}

- (NSArray<NSString *> *)numberedNames {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (MVRow *row in [self deviceRows])
    if (names.count < 8) [names addObject:row.title];
  return names;
}

- (void)chooseNumbered:(NSInteger)number {
  __weak MVHub *weak = self;
  if (!_opened) return [self whenOpen:^{
    [weak chooseNumbered:number];
  }];
  NSArray<MVRow *> *rows = [self deviceRows];
  if (number < 1 || number > (NSInteger)rows.count) return;
  [self chose:rows[(NSUInteger)number - 1]];
  MVPresent(_window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
}

/// The app's windows in other processes, and its menu bar's Window menu, may ask it forward or to choose one of its first
/// eight devices: as it opens, that waits for it.
- (void)hearPeers {
  MVPeers *peers = MVPeers.shared;
  __weak MVHub *weak = self;
  peers.numbered = self;
  peers.onRaise = ^(NSInteger device) {
    if (device) return [weak chooseNumbered:device];
    [weak comeForward];
  };
}

- (void)comeForward {
  __weak MVHub *weak = self;
  [self whenOpen:^{
    MVHub *hub = weak;
    if (hub) MVPresent(hub->_window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
  }];
}

/// They hear its first eight devices, and the hub that listed last answers them.
- (void)sayDevices {
  [self hearPeers];
  [MVPeers.shared sayKind:@"hub" title:_window.title devices:[self numberedNames]];
}

@end
