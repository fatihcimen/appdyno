// What a person made of a bar, kept for its window's kind: the items they put on it, in their order, and whether it
// shows. A set is kept as the palette it was changed in goes, or as a Command-drag on the bar ends, and only where it
// differs from the bar as made; what the app puts there of its own, the hub's sidebar switch and the pair's group, is
// never part of it.
#import "Defaults.h"
#import "WindowParts.h"
#import "Words.h"

/// How many times a person's set was kept: a bar made before the last stands as they had it then.
static NSUInteger gKept;

NSUInteger MVBarsKept(void) {
  return gKept;
}

/// Every bar that stands, by its kind, which shows or hides as one.
static NSHashTable<MVToolbar *> *bars(void) {
  static NSHashTable *all;
  if (!all) all = [NSHashTable weakObjectsHashTable];
  return all;
}

static NSString *setKey(NSString *kind) {
  return [@"toolbar." stringByAppendingString:kind];
}

static NSString *hiddenKey(NSString *kind) {
  return [NSString stringWithFormat:@"toolbar.%@.hidden", kind];
}

/// What of a bar's items is a person's: what the app puts there of its own is not.
static NSArray<NSString *> *theirs(NSArray *items) {
  NSSet *own = [NSSet setWithObjects:NSToolbarToggleSidebarItemIdentifier, @"group.pair", nil];
  NSSet *repeats = [NSSet setWithObjects:NSToolbarSpaceItemIdentifier, NSToolbarFlexibleSpaceItemIdentifier, nil];
  NSMutableArray *kept = [NSMutableArray array];
  for (id item in items)
    if ([item isKindOfClass:NSString.class] && ![own containsObject:item] && ([repeats containsObject:item] || ![kept containsObject:item])) [kept addObject:item];
  return kept;
}

void MVToggleBar(NSWindow *window) {
  NSToolbar *bar = window.toolbar;
  if ([(id)bar.delegate isKindOfClass:MVToolbar.class]) [(MVToolbar *)bar.delegate keepHidden:bar.visible];
  else bar.visible = !bar.visible;
}

BOOL MVValidateBarItem(id<NSValidatedUserInterfaceItem> item, NSWindow *window) {
  if ([(id)item isKindOfClass:NSMenuItem.class]) ((NSMenuItem *)item).title = window.toolbar.visible ? MVWord(@"Hide Toolbar") : MVWord(@"Show Toolbar");
  return window.toolbar != nil;
}

@implementation MVToolbar (Kept)

- (NSArray<NSToolbarItemIdentifier> *)keptItems {
  NSArray *kept = _groups.count ? [self.store arrayForKey:setKey(self.kind)] : nil;
  if (!kept) return [self defaults];
  NSSet *makes = [NSSet setWithArray:[self toolbarAllowedItemIdentifiers:_made]];
  NSMutableArray *items = [NSMutableArray array];
  for (NSString *item in theirs(kept))
    if ([makes containsObject:item]) [items addObject:item];
  // the pair's group while windows are paired, where it stands as made: before the first group after it
  if (_groups[@"pair"]) {
    NSUInteger at = items.count;
    for (NSString *group in @[@"group.device", @"group.capture", @"group.view", @"inspector"])
      if ([items containsObject:group]) at = MIN(at, [items indexOfObject:group]);
    [items insertObject:@"group.pair" atIndex:at];
  }
  // a hub's bar kept before it had the line between its columns: before the Inspector's switch and the space it has, as made
  if (@available(macOS 14, *)) {
    if ([self.kind isEqual:@"hub"] && ![items containsObject:NSToolbarInspectorTrackingSeparatorItemIdentifier]) {
      NSUInteger at = MIN([items indexOfObject:@"inspector"], items.count);
      if (at < items.count && at > 0 && [items[at - 1] isEqual:NSToolbarFlexibleSpaceItemIdentifier]) at--;
      [items insertObject:NSToolbarInspectorTrackingSeparatorItemIdentifier atIndex:at];
    }
  }
  return items;
}

- (void)keepItems {
  if (!self.store || !_groups.count) return;
  NSArray *now = theirs([_made.items valueForKey:@"itemIdentifier"]);
  if ([now isEqual:theirs([self defaults])]) [self.store removeObjectForKey:setKey(self.kind)];
  else [self.store setObject:now forKey:setKey(self.kind)];
  _keptAt = ++gKept;
  if (self.onItems) self.onItems();
}

- (void)standAsKept {
  BOOL hidden = self.store ? [self.store boolForKey:hiddenKey(self.kind)] : _hiddenHere;
  if (!_made || _made.visible != hidden) return;
  _applying = YES;
  _made.visible = !hidden;
  _applying = NO;
}

- (void)keepWatch {
  _keptAt = gKept;
  [bars() addObject:self];
  [self standAsKept];
  [_made addObserver:self forKeyPath:@"visible" options:0 context:NULL];
  if (!_made.allowsUserCustomization) return;
  __weak MVToolbar *weak = self;
  // the palette is a sheet on the bar's window: what a person did in it is kept as it goes
  _watchSheet = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowDidEndSheetNotification
                                                                object:nil
                                                                 queue:NSOperationQueue.mainQueue
                                                            usingBlock:^(NSNotification *note) {
                                                              [weak paletteWent:note.object];
                                                            }];
}

- (void)stopWatch {
  if (_watchSheet) [NSNotificationCenter.defaultCenter removeObserver:_watchSheet];
  if (_made) [_made removeObserver:self forKeyPath:@"visible"];
}

/// A sheet on a window ended: where it was the palette a person changed this bar in, what they left is kept.
- (void)paletteWent:(NSWindow *)window {
  if (window.toolbar != _made || !_changed) return;
  _changed = NO;
  [self keepItems];
}

/// Shown or hidden by AppKit itself, as a window it is put on shows it: it stands again as a person left it. A person's
/// switch, the system's own as well, is MVToggleBar.
- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
  if (!_applying) [self standAsKept];
}

- (void)keepHidden:(BOOL)hidden {
  _hiddenHere = hidden;
  if (self.store) [self.store setBool:hidden forKey:hiddenKey(self.kind)];
  for (MVToolbar *bar in bars())
    if ([bar.kind isEqual:self.kind]) [bar standAsKept];
}

/// A person's change: in the palette, kept as it goes; by a Command-drag on the bar, kept as the drag ends. What the app
/// puts there of its own, as the hub's sidebar switch where its sidebar gave way, is none.
- (void)itemChanged:(NSToolbarItem *)item {
  if (_applying || ![theirs(@[item.itemIdentifier ?: @""]) count]) return;
  if (_made.customizationPaletteIsRunning) {
    _changed = YES;
    return;
  }
  NSEvent *event = NSApp.currentEvent;
  BOOL dragged = (event.modifierFlags & NSEventModifierFlagCommand) && (event.type == NSEventTypeLeftMouseDragged || event.type == NSEventTypeLeftMouseUp);
  if (dragged) dispatch_async(dispatch_get_main_queue(), ^{
    [self keepItems];
  });
}

- (void)toolbarWillAddItem:(NSNotification *)note {
  [self itemChanged:note.userInfo[@"item"]];
}

- (void)toolbarDidRemoveItem:(NSNotification *)note {
  NSToolbarItem *item = note.userInfo[@"item"];
  // a control no longer on the bar is no button of it: what is painted or clicked by its name reaches none
  NSArray<NSToolbarItem *> *gone = [item isKindOfClass:NSToolbarItemGroup.class] ? ((NSToolbarItemGroup *)item).subitems : @[item];
  for (NSToolbarItem *one in gone)
    if (one.itemIdentifier && _buttons[one.itemIdentifier] == one.view) [_buttons removeObjectForKey:one.itemIdentifier];
  [self itemChanged:item];
}

@end

@implementation MVOffscreenWindow (Bar)

/// The system's switch for a window's bar, as a menu or the bar's own may send it: kept as View's item keeps it.
- (void)toggleToolbarShown:(id)sender {
  MVToggleBar(self);
}

/// Customize Toolbar… on a bar hidden: it is shown first, and kept so, as AppKit's own showing of it is put back.
- (void)runToolbarCustomizationPalette:(id)sender {
  if (self.toolbar && !self.toolbar.visible) MVToggleBar(self);
  [super runToolbarCustomizationPalette:sender];
}

@end
