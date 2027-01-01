// A window's bar and what its controls do.
#import "AgentStrip.h"
#import "AppsPane.h"
#import "Choices.h"
#import "Defaults.h"
#import "Network.h"
#import "Open.h"
#import "Peers.h"
#import "SendPanel.h"
#import "Timeline.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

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

@interface MVWindow (KeyParts) <MVKeyParts>
@end

@implementation MVWindow (KeyParts)

/// The keyboard goes through the toolbar, the device's screen, then its Inspector, then what else the window shows.
- (NSArray<NSView *> *)keyParts {
  // the Inspector's tabs stand over it, in what holds the two
  NSArray<NSView *> *parts = @[_view, _inspector.tabs, _inspector, _window.contentView];
  NSView *bar = MVKeyBar(_window);
  return bar ? [@[bar] arrayByAddingObjectsFromArray:parts] : parts;
}

@end

@implementation MVWindow (Controls)

/// How a device is: a colour around it, and the capsule over it in words. The window's title stays for the Window menu and
/// Mission Control, and the bar says it, as the system's own title fades to 2:1 in a window behind others.
- (void)showState {
  // how a click reaches the device where it does not yet, beside the state: a dimmed picture alone said nothing
  NSString *picks = [_view.clickDoes isEqual:@"assert"] ? @"A click checks it is there" : @"A click copies how to find it";
  _line.input = _view.clickDoes ? picks : !_view.inputOn ? @"View only"
                                      : _view.armed      ? nil
                                                         : @"Click to control";
  [_window invalidateCursorRectsForView:_view];
  // VoiceOver hears the screen as a picture of its device, its value how the device is, its help how a click reaches it
  NSString *named = _line.name ?: _name;
  _view.accessibilityLabel = named ? MVFormat(@"Screen of %@", @[named]) : nil;
  _view.accessibilityValue = MVWord(_line.state ?: @"Connecting");
  _view.accessibilityHelp = _line.input ? MVWord(_line.input) : nil;
  // a person asked for comes before a recording: the ring says what the device waits on, and first that what is
  // held over it is taken there
  NSColor *edge = _line.over ? MVToneColor(MVToneDrop) : _line.failing          ? MVToneColor(MVToneFailed)
                                                     : _waitingForPerson        ? MVOrange()
                                                     : _recording || _line.flow ? MVRed()
                                                     : _line.taken              ? MVToneColor(MVToneYours)
                                                     : _line.driven             ? MVAgent()
                                                     : _line.both               ? MVAccent()
                                                                                : nil;
  [_frame setEdge:edge];
  [self showSide];
  _inspector.deviceName = _line.name;
  if (_window.toolbar != _toolbar) return;
  _window.title = _line.name ?: @"";
  if (!_hosted) [self sayToPeers];
  // the model beneath the name, said once where it is the name, as an iPhone's is
  [_bar setName:_line.name ?: @"" about:[_line.about isEqual:_line.name] ? nil : _line.about];
  [_bar.capsule show:_line];
  [self fitBar];
}

/// The app's other windows list this one by its title, and may ask it forward: the one thing they may ask of it.
- (void)sayToPeers {
  __weak MVWindow *weak = self;
  MVPeers.shared.onRaise = ^(__unused NSInteger device) {
    MVWindow *window = weak;
    if (window) MVPresent(window.nsWindow, MVShowFocused);
  };
  [MVPeers.shared sayKind:@"device" title:_window.title devices:@[]];
}

/// What a person may put on the bar alone: each control of the table but those its groups hold, any device's own among
/// them, and the hub's own in a window of its own.
static NSArray<NSString *> *singlesOf(BOOL hosted) {
  NSMutableArray<NSString *> *singles = [NSMutableArray array];
  NSArray *grouped = [BAR_DEVICE arrayByAddingObjectsFromArray:@[@"screenshot", @"record", @"recordFlow", @"more", @"both", @"inspector"]];
  for (NSString *name in MVControlNames())
    if (![grouped containsObject:name] && (hosted || ![@[@"hud", @"beside"] containsObject:name])) [singles addObject:name];
  return singles;
}

/// What is always there, and the rest a click away: a window is for its device, not its controls.
- (void)addControls {
  NSMutableArray *device = [NSMutableArray array];
  for (NSString *name in BAR_DEVICE)
    if ([_view.controls containsObject:name]) [device addObject:name];
  NSMutableDictionary *groups = [@{@"device": device, @"capture": @[@"screenshot", @"record", @"recordFlow"], @"view": _hosted ? @[@"more"] : @[@"hud", @"more"]} mutableCopy];
  if (_look[@"pair"]) groups[@"pair"] = @[@"both"];
  MVToolbar *kept;
  for (MVToolbar *bar in _room ? keptIn(_room) : @[])
    if ([bar.groups isEqual:groups] && bar.current) kept = bar;
  if (kept) [keptIn(_room) removeObject:kept];
  [kept serve:self];
  _bar = kept ?: [self barOf:groups];
  __weak MVWindow *weak = self;
  _bar.onItems = ^{
    [weak sayOnBar];
  };
  [self useToolbar];
  // it has nothing to say until there are two windows
  [_bar buttonNamed:@"both"].enabled = NO;
}

- (MVToolbar *)barOf:(NSDictionary *)groups {
  MVToolbar *bar = [[MVToolbar alloc] initWithGroups:groups kind:_hosted ? @"hub" : @"window" target:self action:@selector(control:)];
  bar.singles = singlesOf(_hosted);
  // a window kept behind reads nothing a person kept, and keeps nothing
  bar.store = self.behind ? nil : MVDefaults();
  return bar;
}

/// What the bar's buttons say of the device, said again on what a person put there.
- (void)sayOnBar {
  [self paintFlow:[(MVFlowPane *)[_inspector madePane:MVPaneFlow] recording]];
  [_bar buttonNamed:@"both"].enabled = _line.pairing != nil;
  [self setRecording:_recording];
  [self paintSelecting];
}

- (void)giveBackBar {
  // a device that leaves the room is no longer the one a person selects on
  [self endSelecting];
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
  // a page that keeps the device stands over it with a bar of its own: the device's comes back as the page goes
  if (_room.place) return;
  _window.toolbar = _toolbar;
  _window.toolbarStyle = NSWindowToolbarStyleUnified;
  _window.titleVisibility = NSWindowTitleHidden;
  // told once the bar is the window's, which the hub fits to the window's width
  if (_room.tookBar) _room.tookBar(_root.stage ?: @"", _look[@"pair"] != nil);
  NSDictionary *row = _room.rowOf ? _room.rowOf(_root.stage ?: @"") : nil;
  _line.about = row[@"about"] ?: _look[@"frame"][@"model"];
  _line.link = row[@"link"];
  // the hub's bar stands over the room, which the Inspector and the sidebar beside it narrow
  if (_room) _bar.within = _room;
  [self showState];
}

- (NSMenu *)moreMenu {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:MVWord(@"More Controls")];
  // what the bar has; a room has no menu bar of a device's, so all the rest must stand here
  NSArray<NSString *> *shown = [BAR_DEVICE arrayByAddingObjectsFromArray:@[@"screenshot", @"record", @"recordFlow"]];
  NSArray<NSMenuItem *> *taken = [MVControlMenu(@"Capture", nil).itemArray arrayByAddingObjectsFromArray:MVControlMenu(@"File", nil).itemArray];
  for (NSMenuItem *item in [[_view deviceMenu].itemArray arrayByAddingObjectsFromArray:taken])
    if (![shown containsObject:item.representedObject]) [menu addItem:[item copy]];
  for (NSString *name in @[@"selectElement", @"compareDesign", @"takeOver", @"tellAgent"]) [menu addItem:MVControlItem(name)];
  [menu addItem:NSMenuItem.separatorItem];
  if (_hosted) {
    NSMenuItem *alone = [menu addItemWithTitle:MVWord(@"Open in New Window") action:@selector(control:) keyEquivalent:@""];
    alone.representedObject = @"newWindow";
  }
  // what the Inspector does is the Inspector's: its pane's Refresh stands in the pane's head
  for (NSMenuItem *item in MVControlMenu(@"View", nil).itemArray)
    if (![@[@"inspector", @"refresh"] containsObject:item.representedObject]) [menu addItem:[item copy]];
  [menu addItem:NSMenuItem.separatorItem];
  for (NSMenuItem *item in MVControlMenu(@"Measure", nil).itemArray) [menu addItem:[item copy]];
  // by target: a window in a room is no delegate of it, so nothing up the responders would answer
  for (NSMenuItem *item in menu.itemArray)
    if (item.action == @selector(control:)) item.target = self;
  return menu;
}

/// Under what was clicked: the bar's button, or from the menu bar the bar's More where it stands, else the device's top.
- (void)showMore:(id)sender {
  [self pop:[self moreMenu] under:sender named:@"more"];
}

- (void)pop:(NSMenu *)menu under:(id)sender named:(NSString *)name {
  NSView *button = [_bar buttonNamed:name];
  NSView *anchor = [sender isKindOfClass:NSView.class] ? sender : button.window == _window && !button.isHiddenOrHasHiddenAncestor ? button
                                                                                                                                  : _stage;
  NSPoint at = anchor == _stage ? NSMakePoint(NSMidX(_stage.bounds), NSMaxY(_stage.bounds) - 8) : NSMakePoint(0, anchor.bounds.size.height + 6);
  [menu popUpMenuPositioningItem:nil atLocation:at inView:anchor];
}

- (void)control:(id)sender {
  // a key acts where a person is: in the window, or in its Send panel, which only a person's click or ask makes key
  if (!MVShortcutMayAct(NSApp.currentEvent, _window) && !_inspector.send.panel.isKeyWindow) return;
  // a menu's item by what it holds, a bar's button by its identifier: a button answers `representedObject` too, with nil
  NSString *name = [sender isKindOfClass:NSMenuItem.class] ? [sender representedObject] : [sender identifier];
  if ([name isEqual:@"more"]) return [self showMore:sender];
  NSMenu *beside = [name isEqual:@"beside"] && _room.besideMenu ? _room.besideMenu() : nil;
  if (beside) return [self pop:beside under:sender named:name];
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
  if ([name isEqual:@"timeline"]) return [self.timeline toggle];
  if ([name isEqual:@"live"]) return (void)[self backToLive];
  if ([name hasPrefix:@"problem"]) return [self.timeline stepBy:[name isEqual:@"problemAfter"] ? 1 : -1 problems:YES];
  // ⌘S saves, as on every Mac: to the folder chosen in Settings, else the Desktop, and copied as well where chosen there
  if ([name isEqual:@"screenshot"]) {
    NSMutableDictionary *save = [@{@"op": @"control", @"name": name} mutableCopy];
    if (MVScreenshotCopies()) save[@"copy"] = @YES;
    save[@"folder"] = MVScreenshotFolder();
    return MVEmitFrom(_view, save);
  }
  if ([@[@"copy", @"record", @"recordFlow", @"reconnect", @"measureLaunch", @"measureScroll", @"measureAgain", @"measureStop", @"dashboard", @"shake"] containsObject:name]) return MVEmitFrom(_view, @{@"op": @"control", @"name": name});
  // the search of the pane shown takes the keyboard: a key typed anywhere else goes to the device
  if ([name isEqual:@"find"]) {
    if (self.inspecting) [_inspector find];
    return;
  }
  if ([name isEqual:@"both"]) return MVEmitFrom(_view, @{@"op": @"control", @"name": name});
  if ([name isEqual:@"journey"]) return [self askJourney];
  // the hub's own stop and start, by the id it lists a running device by: its serial, which a window of its own is named by
  if ([name isEqual:@"power"]) return MVEmit(@{@"op": @"hub", @"action": @"stop", @"id": [self serial]});
  if ([name isEqual:@"start"]) return MVEmit(@{@"op": @"hub", @"action": @"start", @"id": [self serial]});
  if ([name isEqual:@"install"]) return [self chooseInstall];
  if ([name isEqual:@"compareDesign"]) return [self compareWithDesign];
  if ([name isEqual:@"selectElement"]) return [self selectElement];
  if ([name isEqual:@"takeOver"]) return [self.madeStrip turn:nil];
  if ([name isEqual:@"tellAgent"]) return [self.madeStrip tell:nil];
  // a view of the Inspector by its name in View › Inspector
  if ([name hasPrefix:@"pane:"]) {
    NSInteger pane = [_inspector paneNamed:[name substringFromIndex:5]];
    if (pane >= 0) [self showPane:pane];
    return;
  }
  if ([name isEqual:@"openLink"] || [name isEqual:@"push"]) return [_inspector.send show:[name isEqual:@"push"] ? MVPanePush : MVPaneLinks focus:YES];
  [_view pressButton:name];
}

/// Command and an arrow move what has the keyboard where it moves by them: a field's caret, a list's or a tree's rows. Its
/// key goes to it then, not to the device's turn or volume, whose items wait for that key alone: chosen by the pointer
/// they act, and show their keys, as ever.
BOOL MVArrowKeyHeld(NSMenuItem *_Nullable item, NSEvent *_Nullable event) {
  NSString *pressed = event.type == NSEventTypeKeyDown ? event.charactersIgnoringModifiers : @"";
  unichar c = pressed.length == 1 ? [pressed characterAtIndex:0] : 0;
  if (c < NSUpArrowFunctionKey || c > NSRightArrowFunctionKey || (item && ![item.keyEquivalent isEqual:pressed])) return NO;
  NSEventModifierFlags held = event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagShift | NSEventModifierFlagOption | NSEventModifierFlagControl);
  id holder = (event.window ?: NSApp.keyWindow).firstResponder;
  return held == NSEventModifierFlagCommand && ([holder isKindOfClass:NSText.class] || [holder isKindOfClass:NSTableView.class]);
}

NSWindow *_Nullable MVArrowKeyTaker(NSEvent *event) {
  // the key first, by its code and its modifiers alone, as every key a person presses passes here: nothing is made
  NSEventModifierFlags held = event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagShift | NSEventModifierFlagOption | NSEventModifierFlagControl);
  if (event.type != NSEventTypeKeyDown || held != NSEventModifierFlagCommand || event.keyCode < kVK_LeftArrow || event.keyCode > kVK_UpArrow) return nil;
  // the key window as AppKit holds it, read with nothing looked up, where the event's own window is found by its number
  NSWindow *window = MVKeyWindow();
  // the system's Open and Save panels keep their own keys, ⌘↑ to the enclosing folder among them
  if (!window || window.windowNumber != event.windowNumber || [window isKindOfClass:NSSavePanel.class]) return nil;
  NSResponder *holder = window.firstResponder;
  return [holder isKindOfClass:NSText.class] || [holder isKindOfClass:NSTableView.class] ? window : nil;
}

void MVKeepArrowKeys(void) {
  static id monitor;
  if (monitor) return;
  // a menu's item on a key takes it before what has the keyboard does, dimmed too: so the key goes there past the menus
  monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                                  handler:^NSEvent *_Nullable(NSEvent *event) {
                                                    NSWindow *taker = MVArrowKeyTaker(event);
                                                    if (!taker) return event;
                                                    [taker sendEvent:event];
                                                    return nil;
                                                  }];
  [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationWillTerminateNotification
                                                  object:nil
                                                   queue:nil
                                              usingBlock:^(__unused NSNotification *note) {
                                                [NSEvent removeMonitor:monitor];
                                                monitor = nil;
                                              }];
}

/// What a control does now, said by its item in a menu or by its button on the bar.
static void entitle(id item, NSString *title) {
  if ([item isKindOfClass:NSMenuItem.class]) ((NSMenuItem *)item).title = title;
  if (![item isKindOfClass:NSToolbarItem.class] || [((NSToolbarItem *)item).label isEqual:title]) return;
  NSToolbarItem *button = item;
  button.label = button.toolTip = button.view.toolTip = button.view.accessibilityLabel = title;
}

- (BOOL)validateUserInterfaceItem:(id<NSValidatedUserInterfaceItem>)item {
  if (item.action == @selector(toggleBar:)) return MVValidateBarItem(item, _window);
  if (item.action == @selector(openDocument:) && [(id)item isKindOfClass:NSMenuItem.class]) ((NSMenuItem *)item).title = MVOpenName(MVOpenKinds(YES));
  if (item.action != @selector(control:)) return YES;
  if (MVArrowKeyHeld([(id)item isKindOfClass:NSMenuItem.class] ? (NSMenuItem *)item : nil, NSApp.currentEvent)) return NO;
  id object = [(id)item respondsToSelector:@selector(representedObject)] ? [(id)item representedObject] : nil;
  if (![object isKindOfClass:NSString.class]) return YES;
  // a menu's item says what is on; a button on the bar alone does not
  NSMenuItem *menu = [(id)item isKindOfClass:NSMenuItem.class] ? (NSMenuItem *)item : nil;
  BOOL on = [object isEqual:@"frame"] ? _frame.showsFrame : [object isEqual:@"inspector"]   ? self.inspecting
                                                        : [object isEqual:@"timeline"]      ? _timeline.open
                                                        : [object isEqual:@"both"]          ? _line.both
                                                        : [object isEqual:@"selectElement"] ? _selecting
                                                        : [object hasPrefix:@"pane:"]       ? self.inspecting && [_inspector shows:[object substringFromIndex:5]]
                                                                                            : NO;
  menu.state = on ? NSControlStateValueOn : NSControlStateValueOff;
  if ([object isEqual:@"takeOver"]) entitle((id)item, MVWord(_line.taken ? @"Hand Back" : @"Take Over"));
  if ([object isEqual:@"power"]) menu.toolTip = [self shutsDown] ? nil : MVWord(@"Only a simulator or an emulator shuts down from here");
  // a device's own, put on the bar alone, on a device that has none; a menu holds only the device's own
  if (!menu && MVDeviceControl(object) && ![_view.controls containsObject:object]) return NO;
  return [self mayDo:object];
}

/// Whether a control does anything now, where that hangs on the device, its pair or a pane: its item in the menu bar, and
/// its button on the bar where a person put it alone, are dimmed where it would not.
- (BOOL)mayDo:(NSString *)name {
  // only a pane in sight that reads again on its Refresh: Views, Logs and Performance follow as things come, and have none
  if ([name isEqual:@"refresh"]) return self.inspecting && _inspector.canRefresh;
  if ([name isEqual:@"power"]) return [self shutsDown] && _line.live;
  if ([name isEqual:@"both"]) return _look[@"pair"] && _line.pairing;
  if ([name isEqual:@"find"]) return self.inspecting && _inspector.canFind;
  // a measure while none runs, its Stop while one does
  MVPerfPane *perf = (MVPerfPane *)[_inspector madePane:MVPanePerf];
  if ([@[@"measureLaunch", @"measureScroll", @"journey"] containsObject:name]) return !perf.measuring;
  if ([name isEqual:@"measureStop"]) return perf.measuring;
  if ([name isEqual:@"measureAgain"]) return perf.offersAgain;
  if ([name isEqual:@"install"]) return ![(MVAppsPane *)[_inspector madePane:MVPaneApps] answer].waiting;
  // no picture to select on, as under a page of the app's, nor a screen read over a measure's numbers
  if ([name isEqual:@"selectElement"]) return _line.live && !perf.measuring && !self.screenView.isHiddenOrHasHiddenAncestor;
  if ([name isEqual:@"beside"]) return _room.besideMenu && _room.besideMenu();
  if ([name isEqual:@"timeline"]) return _picture.width > 0;
  if ([name isEqual:@"live"]) return _timeline && _timeline.moment != MVLiveMoment;
  if ([name hasPrefix:@"problem"]) return _timeline.problems > 0;
  return YES;
}

/// The id the hub lists the device by while it runs: its serial, which a window of its own is named by.
- (NSString *)serial {
  return (_hosted ? _root.stage : _name) ?: @"";
}

/// A simulator or an emulator, which the app can shut down; a phone is a person's to turn off.
- (BOOL)shutsDown {
  return [_kind isEqual:@"surface"] || [[self serial] hasPrefix:@"emulator-"];
}

/// View › Hide Toolbar, on a window of its own; the hub's is the hub's.
- (void)toggleBar:(id)sender {
  MVToggleBar(_window);
}

@end
