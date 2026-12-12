// The hub's own keys: ⌥⌘F to its sidebar's search, Return there to the first device it finds, ⌘F there too where the pane
// shown has no search of its own, and ⌘1 to ⌘8 to the first eight devices as the sidebar lists them, from any of the app's
// windows by their Window menus.
#import "HubParts.h"
#import "Peers.h"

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

/// The devices as the sidebar lists them, as a search narrows them.
- (NSArray<MVRow *> *)deviceRows {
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
  NSArray<MVRow *> *rows = [self deviceRows];
  if (number < 1 || number > (NSInteger)rows.count) return;
  [self chose:rows[(NSUInteger)number - 1]];
  MVPresent(_window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
}

/// The app's windows in other processes hear its first eight devices, and may ask it forward or to choose one.
- (void)sayDevices {
  MVPeers *peers = MVPeers.shared;
  __weak MVHub *weak = self;
  peers.numbered = self;
  peers.onRaise = ^(NSInteger device) {
    MVHub *hub = weak;
    if (device) [hub chooseNumbered:device];
    else if (hub) MVPresent(hub->_window, MVShowFocused);
  };
  [peers sayKind:@"hub" title:_window.title devices:[self numberedNames]];
}

@end
