// A window's bar and what its controls do.
#import "Network.h"
#import "SendPanel.h"
#import "WindowParts.h"
#import "Words.h"

// The device's own on the bar, where it has them: a watch's are its crown's.
#define BAR_DEVICE (@[@"back", @"home", @"appSwitch", @"lock", @"crown", @"crownUp", @"crownDown"])

/// The bars of the devices that left each room, one for each set of controls: a bar made anew held a choice 28 ms more,
/// as the system laid its groups out again.
static NSMutableArray<MVToolbar *> *keptIn(NSView *room) {
  static NSMapTable<NSView *, NSMutableArray<MVToolbar *> *> *kept;
  if (!kept) kept = [NSMapTable weakToStrongObjectsMapTable];
  NSMutableArray *bars = [kept objectForKey:room];
  if (!bars) [kept setObject:bars = [NSMutableArray array] forKey:room];
  return bars;
}

@implementation MVWindow (Controls)

/// How a device is, said once: a colour around it and the capsule over it. The window's title stays for the Window menu and
/// Mission Control, and the bar says it, as the system's own title fades to 2:1 in a window behind others.
- (void)showState {
  // how a click reaches the device where it does not yet, beside the state: a dimmed picture alone said nothing
  NSString *picks = [_view.clickDoes isEqual:@"assert"] ? @"Click asserts an element" : @"Click copies an element";
  _line.input = _view.clickDoes ? picks : !_view.inputOn ? @"View only"
                                      : _view.armed      ? nil
                                                         : @"Click to control";
  [_window invalidateCursorRectsForView:_view];
  // a person asked for comes before a recording: the ring says what the device waits on
  NSColor *edge = _line.failing ? MVToneColor(MVToneFailed) : _waitingForPerson ? MVOrange()
                                                          : _recording          ? MVRed()
                                                          : _line.tool          ? MVAgent()
                                                          : _line.both          ? MVAccent()
                                                                                : nil;
  [_frame setEdge:edge];
  [self showSide];
  _inspector.deviceName = _line.name;
  if (_window.toolbar != _toolbar) return;
  _window.title = _line.name ?: @"";
  // the model beneath the name, said once where it is the name, as an iPhone's is
  [_bar setName:_line.name ?: @"" about:[_line.about isEqual:_line.name] ? nil : _line.about];
  [_bar.capsule show:_line];
}

/// What is always there, and the rest a click away: a window is for its device, not its controls.
- (void)addControls {
  NSMutableArray *device = [NSMutableArray array];
  for (NSString *name in BAR_DEVICE)
    if ([_view.controls containsObject:name]) [device addObject:name];
  NSArray *groups = @[device, @[@"screenshot", @"record", @"recordFlow"], _hosted ? @[@"more"] : @[@"hud", @"more"]];
  if (_look[@"pair"]) groups = [@[@[@"both"]] arrayByAddingObjectsFromArray:groups];
  MVToolbar *kept;
  for (MVToolbar *bar in _room ? keptIn(_room) : @[])
    if ([bar.groups isEqual:groups]) kept = bar;
  if (kept) [keptIn(_room) removeObject:kept];
  [kept serve:self];
  _bar = kept ?: [[MVToolbar alloc] initWithGroups:groups target:self action:@selector(control:)];
  [self useToolbar];
  // it has nothing to say until there are two windows
  [_bar buttonNamed:@"both"].enabled = NO;
}

- (void)giveBackBar {
  if (!_room || !_bar) return;
  NSMutableArray<MVToolbar *> *bars = keptIn(_room);
  for (MVToolbar *bar in [bars copy])
    if ([bar.groups isEqual:_bar.groups]) [bars removeObject:bar];
  [bars addObject:_bar];
  _bar = nil;
  _toolbar = nil;
}

/// The bar is the system's, one to a window: of two devices in a room, the one last touched has it.
- (void)useToolbar {
  // a window that stands still, its stream not come yet, has no bar of its own to take; nor one that left its room
  if (!_bar || (_room && !_root.superview)) return;
  if (!_toolbar) _toolbar = _bar.toolbar;
  [self holdInspector];
  if (_window.toolbar == _toolbar) return;
  _room.holder = self;
  _window.toolbar = _toolbar;
  _window.toolbarStyle = NSWindowToolbarStyleUnified;
  _window.titleVisibility = NSWindowTitleHidden;
  // told once the bar is the window's, which the hub fits to the window's width
  if (_room.tookBar) _room.tookBar(_root.stage ?: @"", _look[@"pair"] != nil);
  NSDictionary *row = _room.rowOf ? _room.rowOf(_root.stage ?: @"") : nil;
  _line.about = row[@"about"] ?: _look[@"frame"][@"model"];
  _line.link = row[@"link"];
  [self showState];
}

- (NSMenu *)moreMenu {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:MVWord(@"More Controls")];
  // what the bar has; a room has no menu bar of a device's, so all the rest must stand here
  NSArray<NSString *> *shown = [BAR_DEVICE arrayByAddingObjectsFromArray:@[@"screenshot", @"record", @"recordFlow"]];
  NSArray<NSMenuItem *> *taken = [MVControlMenu(@"Capture", nil).itemArray arrayByAddingObjectsFromArray:MVControlMenu(@"File", nil).itemArray];
  for (NSMenuItem *item in [[_view deviceMenu].itemArray arrayByAddingObjectsFromArray:taken])
    if (![shown containsObject:item.representedObject]) [menu addItem:[item copy]];
  [menu addItem:NSMenuItem.separatorItem];
  if (_hosted) {
    NSMenuItem *alone = [menu addItemWithTitle:MVWord(@"Open in New Window") action:@selector(control:) keyEquivalent:@""];
    alone.representedObject = @"newWindow";
  }
  // what the Inspector does is the Inspector's: its pane's Refresh stands on the line of the pane's name
  for (NSMenuItem *item in MVControlMenu(@"View", nil).itemArray)
    if (![@[@"inspector", @"refresh"] containsObject:item.representedObject]) [menu addItem:[item copy]];
  // by target: a window in a room is no delegate of it, so nothing up the responders would answer
  for (NSMenuItem *item in menu.itemArray)
    if (item.action == @selector(control:)) item.target = self;
  return menu;
}

- (void)showMore:(NSView *)anchor {
  [[self moreMenu] popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, anchor.bounds.size.height + 6) inView:anchor];
}

- (void)control:(id)sender {
  // a key acts where a person is: in the window, or in its Send panel, which only a person's click or ask makes key
  if (!MVShortcutMayAct(NSApp.currentEvent, _window) && !_inspector.send.panel.isKeyWindow) return;
  // a menu's item by what it holds, a bar's button by its identifier: a button answers `representedObject` too, with nil
  NSString *name = [sender isKindOfClass:NSMenuItem.class] ? [sender representedObject] : [sender identifier];
  if ([name isEqual:@"more"]) return [self showMore:sender];
  if ([name isEqual:@"status"]) return [self showNumbers:sender];
  [self perform:name];
}

- (BOOL)numbersShown {
  return _numbers.shown;
}

/// What is underneath the capsule's words: the stream, and what it costs this Mac.
- (void)showNumbers:(NSView *)anchor {
  if (!_numbers) {
    NSViewController *holder = [NSViewController new];
    holder.view = _inspector.numbers;
    holder.preferredContentSize = NSMakeSize(MVInspectorWidth - 40, 240);
    _numbers = [NSPopover new];
    _numbers.behavior = NSPopoverBehaviorTransient;
    _numbers.contentViewController = holder;
  }
  if (_numbers.shown) return [_numbers close];
  [_numbers showRelativeToRect:anchor.bounds ofView:anchor preferredEdge:NSRectEdgeMaxY];
}

- (void)perform:(NSString *)name {
  if ([name isEqual:@"newWindow"]) return MVEmit(@{@"op": @"hub", @"action": @"open", @"serial": _root.stage ?: @""});
  // a person's zoom takes the window as narrow as its least: no wider than the device then, where it opened 780 points wide
  if ([name hasPrefix:@"zoom"]) _zoomChosen = YES;
  if ([name isEqual:@"zoomIn"] || [name isEqual:@"zoomOut"]) return [self setZoom:MVZoomStep(_zoom, [name isEqual:@"zoomIn"])];
  if ([name isEqual:@"zoomFit"]) return [self setZoom:[self fitZoom]];
  if ([name isEqual:@"zoomActual"]) return [self setZoom:MIN(_picture.width, _picture.height) > 0 ? _frame.spec.points / MIN(_picture.width, _picture.height) : 1];
  if ([name isEqual:@"frame"]) return [self setFrameShown:!_frame.showsFrame];
  if ([name isEqual:@"inspector"]) return [self toggleInspector];
  if ([name isEqual:@"refresh"]) {
    if (self.inspecting) [_inspector refreshPane];
    return;
  }
  if ([name isEqual:@"hud"]) return [self toggleHud];
  if ([@[@"screenshot", @"copy", @"record", @"recordFlow", @"reconnect", @"measureLaunch", @"measureScroll", @"measureAgain", @"dashboard", @"shake"] containsObject:name]) return MVEmitFrom(_view, @{@"op": @"control", @"name": name});
  // the Network pane's filter takes the keyboard: a key typed anywhere else goes to the device
  if ([name isEqual:@"find"]) {
    [self showPane:MVPaneNetwork];
    [_inspector.network openWindow:YES];
    return [_inspector.network focusFilter];
  }
  if ([name isEqual:@"both"]) return MVEmitFrom(_view, @{@"op": @"control", @"name": name});
  if ([name isEqual:@"journey"]) return [self askJourney];
  // a view of the Inspector by its name in View › Inspector
  if ([name hasPrefix:@"pane:"]) {
    NSInteger pane = [_inspector paneNamed:[name substringFromIndex:5]];
    if (pane >= 0) [self showPane:pane];
    return;
  }
  if ([name isEqual:@"openLink"] || [name isEqual:@"push"]) return [_inspector.send show:[name isEqual:@"push"] ? MVPanePush : MVPaneLinks focus:YES];
  [_view pressButton:name];
}

/// Command and an arrow move the caret of a field a person types in, and a menu's keys go before the field's: while one
/// has the keyboard, the device's turn and volume on those keys wait, and the field has them. The Send panel's field has
/// it while the panel is key, or nothing is, as for a test.
static BOOL caretKey(id<NSValidatedUserInterfaceItem> item, NSWindow *window, NSPanel *_Nullable send) {
  NSString *key = [(id)item isKindOfClass:NSMenuItem.class] ? ((NSMenuItem *)item).keyEquivalent : @"";
  unichar c = key.length == 1 ? [key characterAtIndex:0] : 0;
  BOOL typing = [window.firstResponder isKindOfClass:NSText.class];
  if (send.isVisible && (send.isKeyWindow || !NSApp.keyWindow)) typing |= [send.firstResponder isKindOfClass:NSText.class];
  return c >= NSUpArrowFunctionKey && c <= NSRightArrowFunctionKey && typing;
}

- (BOOL)validateUserInterfaceItem:(id<NSValidatedUserInterfaceItem>)item {
  if (item.action != @selector(control:)) return YES;
  if (caretKey(item, _window, _inspector.send.panel)) return NO;
  id object = [(id)item respondsToSelector:@selector(representedObject)] ? [(id)item representedObject] : nil;
  if ([object isEqual:@"frame"]) [(NSMenuItem *)item setState:_frame.showsFrame ? NSControlStateValueOn : NSControlStateValueOff];
  if ([object isEqual:@"inspector"]) [(NSMenuItem *)item setState:self.inspecting ? NSControlStateValueOn : NSControlStateValueOff];
  if ([object isKindOfClass:NSString.class] && [object hasPrefix:@"pane:"]) [(NSMenuItem *)item setState:self.inspecting && [_inspector shows:[object substringFromIndex:5]] ? NSControlStateValueOn : NSControlStateValueOff];
  // only a pane in sight that reads again on its Refresh: Views, Logs and Performance follow as things come, and have none
  if ([object isEqual:@"refresh"]) return self.inspecting && _inspector.canRefresh;
  return YES;
}

@end
