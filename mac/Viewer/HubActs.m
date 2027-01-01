// What a person asks of a device from the hub: start and stop it, make one, open it in a window, pair it.
#import "HarWindow.h"
#import "HubParts.h"
#import "Open.h"
#import "RunPage.h"
#import "Viewer.h"
#import "WindowParts.h"
#import "Words.h"

@implementation MVHub (Acts)

- (NSMenu *)newMenu {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:@"New"];
  [menu addItemWithTitle:MVWord(@"New Simulator…") action:@selector(newSimulator:) keyEquivalent:@""].target = self;
  [menu addItemWithTitle:MVWord(@"New Emulator…") action:@selector(newEmulator:) keyEquivalent:@""].target = self;
  [menu addItem:NSMenuItem.separatorItem];
  [menu addItemWithTitle:MVWord(@"Connect a Phone") action:@selector(connectPhone:) keyEquivalent:@""].target = self;
  return menu;
}

- (void)askNew:(NSButton *)sender {
  [[self newMenu] popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, sender.bounds.size.height + 6) inView:sender];
}

/// The sheet stands at once and asks what can be made as it opens: what failed or was slow at the hub's start may answer now.
- (void)ask:(NSString *)kind {
  if (_window.attachedSheet || _asking.opening) return;
  _asking = [MVNewDevice new];
  __weak MVHub *weak = self;
  _asking.onDownload = ^(NSString *ask, NSString *made, NSString *title, double bytes) {
    [weak beginMaking:ask kind:made title:title bytes:bytes];
  };
  [_asking askIn:_window kind:kind];
}

- (void)newSimulator:(id)sender {
  [self ask:@"simulator"];
}

- (void)newEmulator:(id)sender {
  [self ask:@"emulator"];
}

/// One made is chosen as soon as it is listed, and started by the hub; a failure stays in the sheet. What a download on a
/// row came to is that row's, and what another sheet asked for is no business of this one.
- (void)heardMade:(NSDictionary *)made {
  if ([self madeOnRow:made]) return;
  if (made[@"ask"] && ![made[@"ask"] isEqual:_asking.ask]) return;
  if (!made[@"id"]) return [_asking failed:made[@"problem"]];
  [_asking done];
  // the hub starts what it made as soon as it is made
  _starting = made[@"id"];
  _startingSince = [NSDate date];
  _made = made[@"id"];
  [self chooseMade];
}

/// What was just made, chosen once the list has it: the hub lists it a moment after it says it made it.
- (void)chooseMade {
  NSDictionary *device = [self deviceKeyed:_made];
  if (!device) return;
  _made = nil;
  _opening = nil;
  if (self.welcomePage) return [self standBehind:device];
  _placeByItself = NO;
  [self showDevice:device];
}

/// Starting takes seconds to a minute: the device says so meanwhile, where its Start was.
- (void)start:(NSDictionary *)device {
  if ([device[@"kind"] isEqual:@"phone"] || [device[@"state"] isEqual:@"running"]) return;
  _starting = device[@"id"];
  _startingSince = [NSDate date];
  MVEmit(@{@"op": @"hub", @"action": @"start", @"id": device[@"id"]});
  [self listDevices];
  if ([_shown[@"id"] isEqual:device[@"id"]]) [self showAgain];
}

/// The device chosen, as it now stands: in the room, or behind the welcome, which stays.
- (void)showAgain {
  if (self.welcomePage) return [self tickWelcome];
  if (_shown) [self showDevice:_shown];
}

/// The wait of a device starting, hidden until one starts, with its Stop: the hub can end any start it began.
- (MVWaitView *)startWait:(MVWaitView *)wait {
  wait.hidden = YES;
  [wait stopWith:@"Stop" name:@"startStop" target:self action:@selector(stopStarting:)];
  return wait;
}

/// The hub ends the start and shuts the device down, whatever it had started of it: its Start is back at once.
- (void)stopStarting:(id)sender {
  NSString *starting = _starting;
  if (!starting) return;
  _starting = nil;
  MVEmit(@{@"op": @"hub", @"action": @"stop", @"id": starting});
  [self listDevices];
  [self showAgain];
}

- (nullable NSString *)chosenSerial {
  return _chosen;
}

/// As a click on its row: what was said over the device before goes, and a place makes way.
- (void)bringForward:(NSString *)serial {
  for (NSDictionary *device in _devices) {
    if (![(device[@"serial"] ?: device[@"id"]) isEqual:serial]) continue;
    _opening = nil;
    _placeByItself = NO;
    [self leaveNote];
    return [self choose:device[@"id"]];
  }
}

- (void)want:(NSString *)serial {
  _wanted = serial;
  [self chooseWanted];
}

- (void)chooseWanted {
  NSString *serial = _wanted;
  for (NSDictionary *device in _devices)
    if ([(device[@"serial"] ?: device[@"id"]) isEqual:serial]) {
      _wanted = nil;
      return [self bringForward:serial];
    }
}

/// A row's own button: Start where it is shut down, New or Connect where its kind has none yet, Stop where one downloads.
- (void)rowPressed:(MVRow *)row {
  if ([row.key hasPrefix:MVSearchKey]) {
    _search.stringValue = @"";
    [self listDevices];
    // the button goes with its row, and the keyboard would go to nothing
    return (void)[_window makeFirstResponder:_search];
  }
  if ([row.key isEqual:MVPhoneKey]) return [self connectPhone:nil];
  if ([row.key hasPrefix:MVKindKey]) return [self ask:[row.key substringFromIndex:MVKindKey.length]];
  if ([row.key hasPrefix:MVMakingKey]) return [self stopMaking:[row.key substringFromIndex:MVMakingKey.length]];
  NSDictionary *device = [self deviceKeyed:row.key];
  [self showDevice:device];
  [self start:device];
}

- (void)togglePower:(id)sender {
  if (!_shown) return [self doPrimary:sender];
  if ([_shown[@"mirrored"] boolValue]) return MVEmit(@{@"op": @"hub", @"action": @"close", @"serial": _shown[@"serial"] ?: _shown[@"id"]});
  if ([_shown[@"state"] isEqual:@"running"]) return MVEmit(@{@"op": @"hub", @"action": @"stop", @"id": _shown[@"id"]});
  [self start:_shown];
}

/// The row a person's secondary click is on, beside the device shown.
- (void)besideClicked:(id)sender {
  [self pairWith:[self deviceKeyed:_menuKey]];
}

- (void)startClicked:(id)sender {
  [self start:[self deviceKeyed:_menuKey]];
}

/// The window of the device chosen, whose bar and Inspector stand: the menu bar's items of a device go to it. One just
/// left holds the room until the parent closes it.
- (nullable MVWindow *)holder {
  MVWindow *holder = _chosen ? ((MVRoomView *)_room).holder : nil;
  return [MVStageOf(holder.screenView) isEqual:_chosen] ? holder : nil;
}

- (NSString *)whyNoHolder {
  return _chosen ? [NSString stringWithFormat:MVWord(@"%@ isn't connected yet."), _shown[@"name"] ?: _chosen] : MVWord(@"Choose a running device first.");
}

- (void)control:(id)sender {
  if ([sender respondsToSelector:@selector(representedObject)] && [[sender representedObject] isEqual:@"find"]) return [self find];
  [[self holder] control:sender];
}

- (void)connectPhone:(id)sender {
  [self goTo:@"Connect a Phone"];
}

/// File › Open…: a run's page, as `appdyno test` leaves one, on the run page, any other page in the browser; a HAR file,
/// in the Network window of the device chosen, or in one of its own where none is; and with a device chosen, a flow.
- (void)openDocument:(id)sender {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"open panel");
  MVWindow *holder = [self holder];
  __weak MVHub *weak = self;
  MVChooseFile(_window, holder ? @"Choose a run's report, a HAR file, a flow or a Maestro test." : @"Choose a run's report or a HAR file. For a flow, choose a device in the hub first.", MVOpenKinds(holder != nil), ^(NSString *file) {
    [weak openFile:file];
  });
}

- (BOOL)opensFlows {
  return [self holder] != nil;
}

- (void)openFile:(NSString *)file {
  MVWindow *holder = [self holder];
  if (holder) return [holder openFile:file];
  if (![file.pathExtension.lowercaseString isEqual:@"har"]) return MVOpenPage(file);
  [MVRecentFiles opened:file];
  [MVHarWindow open:file];
}

/// The menu bar's Device menu, read as it opens: Start or Shut Down, then what the device chosen has, with Shake said
/// where it has none. And a row's, which keeps the device it opens for: a list told again under it names another row.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  if (menu == _list.rowMenu) {
    _menuKey = _list.clickedKey;
    return;
  }
  [menu removeAllItems];
  // by the names the bar's own go by, as the menu bar is read for each control a person may put on the bar
  [menu addItemWithTitle:MVWord(@"Start") action:@selector(power:) keyEquivalent:@""].representedObject = @"power";
  NSMenuItem *beside = [menu addItemWithTitle:MVWord(@"Show Beside This One") action:NULL keyEquivalent:@""];
  beside.representedObject = @"beside";
  beside.submenu = [self besideMenu] ?: [[NSMenu alloc] initWithTitle:beside.title];
  if (!beside.submenu.numberOfItems) [beside.submenu addItemWithTitle:MVWord(@"No Other Device Runs") action:NULL keyEquivalent:@""];
  [menu addItem:[self lighterItem:@selector(lighterShown:)]];
  [menu addItem:NSMenuItem.separatorItem];
  // with none chosen, what the bar holds first, each dimmed until a device is
  NSArray<NSString *> *controls = ((MVView *)[self holder].screenView).controls ?: @[@"back", @"home", @"appSwitch", @"lock"];
  MVFillDeviceMenu(menu, controls);
  if ([controls containsObject:@"shake"]) return;
  // before what is taken of the screen, as a shake stands with the device's own
  NSUInteger capture = [menu.itemArray indexOfObjectWithOptions:NSEnumerationReverse
                                                    passingTest:^BOOL(NSMenuItem *item, __unused NSUInteger at, __unused BOOL *stop) {
                                                      return item.separatorItem;
                                                    }];
  NSMenuItem *shake = [menu insertItemWithTitle:MVWord(@"Shake") action:NULL keyEquivalent:@"" atIndex:(NSInteger)capture];
  shake.toolTip = MVWord(@"Only an Android emulator can be shaken from here");
}

/// The menu bar's Start and Shut Down, for the device chosen, whatever window it stands in.
- (void)power:(id)sender {
  if ([_shown[@"kind"] isEqual:@"phone"] || !_shown) return;
  if ([_shown[@"state"] isEqual:@"running"]) return MVEmit(@{@"op": @"hub", @"action": @"stop", @"id": _shown[@"id"]});
  [self start:_shown];
}

/// A row's menu offers what its device can do now: Start where it is shut down, the rest where it runs; the menu bar's,
/// what the device chosen can, and says why where it cannot.
- (BOOL)validateMenuItem:(NSMenuItem *)item {
  if (item.action == @selector(toggleBar:)) return MVValidateBarItem(item, _window);
  if (item.action == @selector(openPlace:)) {
    item.state = [self standsAt:item.representedObject] ? NSControlStateValueOn : NSControlStateValueOff;
    return YES;
  }
  // the sidebar's search stands whatever is chosen, and Find goes there where the pane shown has none
  if (item.action == @selector(openDocument:)) item.title = MVOpenName(MVOpenKinds([self holder] != nil));
  if (item.action == @selector(searchDevices:) || item.action == @selector(openDocument:)) return YES;
  if (item.action == @selector(control:) && [item.representedObject isEqual:@"find"]) return YES;
  if (item.action == @selector(control:)) {
    MVWindow *holder = [self holder];
    item.toolTip = holder ? nil : self.whyNoHolder;
    return holder && [(id<NSUserInterfaceValidations>)holder validateUserInterfaceItem:item];
  }
  if (item.action == @selector(power:)) {
    BOOL running = [_shown[@"state"] isEqual:@"running"], virtual = _shown && ![_shown[@"kind"] isEqual:@"phone"];
    item.title = MVWord(running ? @"Shut Down" : @"Start");
    item.toolTip = virtual ? nil : MVWord(@"Choose a simulator or an emulator first.");
    return virtual && ![_starting isEqual:_shown[@"id"]];
  }
  if (item.action == @selector(lighterShown:)) return _shown && ![_shown[@"kind"] isEqual:@"phone"];
  if (item.action == @selector(sideBySide:)) {
    BOOL two = [self heldRunning].count > 1;
    item.toolTip = MVWord(two ? @"Each device in use in a window of its own, in a row" : @"No two running devices are in use");
    return two;
  }
  // a device with a window of its own has it brought forward, and the command says so
  if (item.action == @selector(openWindow:)) {
    item.title = MVWord([_shown[@"mirrored"] boolValue] ? @"Show Its Window" : @"Open in New Window");
    item.toolTip = [_shown[@"state"] isEqual:@"running"] ? nil : MVWord(@"Choose a running device first.");
    return [_shown[@"state"] isEqual:@"running"] && ![_shown[@"recorded"] boolValue];
  }
  NSDictionary *device = [self deviceKeyed:_menuKey];
  BOOL running = [device[@"state"] isEqual:@"running"], phone = [device[@"kind"] isEqual:@"phone"];
  if (item.action == @selector(startClicked:)) return device && !phone && !running && ![_starting isEqual:device[@"id"]];
  if (item.action == @selector(lighterClicked:)) return device && !phone;
  if (item.action == @selector(shutDownClicked:)) return device && !phone && running;
  if (item.action == @selector(handBackClicked:)) return MVDeviceTaken(device);
  if (item.action == @selector(besideClicked:)) return running && _shown && ![device[@"id"] isEqual:_shown[@"id"]];
  if (item.action == @selector(openClicked:)) {
    item.title = MVWord([device[@"mirrored"] boolValue] ? @"Show Its Window" : @"Open in New Window");
    return running && ![device[@"recorded"] boolValue];
  }
  return YES;
}

/// A phone is a person's to turn off.
- (void)shutDownClicked:(id)sender {
  NSDictionary *device = [self deviceKeyed:_menuKey];
  if (![device[@"kind"] isEqual:@"phone"] && [device[@"state"] isEqual:@"running"]) MVEmit(@{@"op": @"hub", @"action": @"stop", @"id": device[@"id"]});
}

/// Taken over in this window or in one of its own, or left with the person still having it: given back from its row.
- (void)handBackClicked:(id)sender {
  NSDictionary *device = [self deviceKeyed:_menuKey];
  if (MVDeviceTaken(device)) MVEmit(@{@"op": @"hub", @"action": @"handBack", @"serial": device[@"serial"] ?: device[@"id"]});
}

- (void)openClicked:(id)sender {
  // gone meanwhile, there is none to open, and the one shown is not it
  if (![self deviceKeyed:_menuKey]) return;
  [self choose:_menuKey];
  [self openWindow:sender];
}

/// One with a window of its own already has that window brought forward: it is no toggle that closes it.
- (void)openWindow:(id)sender {
  if (!_shown) return;
  MVEmit(@{@"op": @"hub", @"action": @"open", @"id": _shown[@"id"], @"serial": _shown[@"serial"] ?: _shown[@"id"]});
}

/// What is up to stand beside the device shown.
- (NSArray<NSDictionary *> *)others {
  NSMutableArray *others = [NSMutableArray array];
  for (NSDictionary *device in _devices)
    if ([device[@"state"] isEqual:@"running"] && ![device[@"id"] isEqual:_shown[@"id"]]) [others addObject:device];
  return others;
}

/// The running devices held beside the hub, by an agent's server or another command, as their rows mark them.
- (NSArray<NSString *> *)heldRunning {
  NSMutableArray<NSString *> *held = [NSMutableArray array];
  for (NSDictionary *device in _devices)
    if (device[@"held"] && [device[@"state"] isEqual:@"running"]) [held addObject:device[@"serial"] ?: device[@"id"]];
  return held;
}

/// The windows of the devices held beside the hub, each of its own, laid out in a row across the screen.
- (void)sideBySide:(id)sender {
  NSArray<NSString *> *held = [self heldRunning];
  if (held.count > 1) MVEmit(@{@"op": @"hub", @"action": @"side", @"serials": held});
}

/// Each running device but the one chosen, to show beside it; none where no other runs.
- (nullable NSMenu *)besideMenu {
  NSArray<NSDictionary *> *others = _shown ? [self others] : @[];
  if (!others.count) return nil;
  NSMenu *menu = [[NSMenu alloc] initWithTitle:MVWord(@"Show Beside This One")];
  for (NSDictionary *device in others) {
    NSMenuItem *item = [menu addItemWithTitle:MVDeviceRow(device).title action:@selector(besideChosen:) keyEquivalent:@""];
    item.target = self;
    item.representedObject = device;
  }
  return menu;
}

/// View › Hide Toolbar: the bar the hub's window holds now, a device's or its own.
- (void)toggleBar:(id)sender {
  MVToggleBar(_window);
}

- (void)besideChosen:(NSMenuItem *)item {
  [self pairWith:item.representedObject];
}

- (void)pairWith:(nullable NSDictionary *)device {
  if (!_shown || !device) return;
  _pairAsked = @[_shown[@"serial"] ?: _shown[@"id"], device[@"serial"] ?: device[@"id"]];
  MVEmit(@{@"op": @"hub", @"action": @"pair", @"serial": _pairAsked[0], @"with": _pairAsked[1]});
}

- (BOOL)awaits:(NSString *)serial paired:(BOOL)paired {
  return paired ? [_pairAsked containsObject:serial] : [serial isEqual:_chosen];
}

@end
