// The hub: every device this Mac can reach in a sidebar, and the one chosen, live, in its room. A stage stands there by
// the same code as in a window of its own; what a person asks goes to the parent as a message.
#import "Defaults.h"
#import "HarWindow.h"
#import "HubParts.h"
#import "Passes.h"
#import "Settings.h"
#import "Window.h"
#import "Words.h"

static const NSSize kOpens = {1240, 820};
// under the first a window gives up its Inspector, and under the second its sidebar
static const double kInspectorFrom = 1100, kSidebarFrom = 860;
static const double kContentLeast = 520;
/// What a device's toolbar takes with every control shown, which the room keeps beside its sidebar while it can.
static const double kContentKeeps = 528;
static const double kWordsWide = 320;
static const double kSidebar = 260;
/// How wide it opens: "Çalışıyor · iOS 27.2 · iPhone 17 Pro" is read whole beneath a name.
static const double kSidebarOpens = 272;
/// The kinds a person folded in the sidebar.
static NSString *const kFoldsKept = @"foldedKinds";

static NSString *stateWords(NSDictionary *device) {
  if ([device[@"mirrored"] boolValue]) return @"Window open";
  return [device[@"state"] isEqual:@"running"] ? @"Running" : @"Shut down";
}

@implementation MVPlace
- (NSView *)view {
  if (!_view && _make) _view = _make();
  return _view;
}
@end

@implementation MVHub

- (instancetype)initWithShow:(MVShow)how poses:(BOOL)poses {
  if ((self = [super init])) {
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable | NSWindowStyleMaskFullSizeContentView;
    _window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(120, 120, kOpens.width, kOpens.height) styleMask:style backing:NSBackingStoreBuffered defer:NO];
    _window.title = MVWord(@"Devices");
    _window.releasedWhenClosed = NO;
    _window.delegate = self;
    _window.poses = poses;
    _window.titlebarAppearsTransparent = YES;
    _window.titleVisibility = NSWindowTitleHidden;
    [_window allowContentFrom:NSMakeSize(kContentLeast, 520)];
    _window.offscreen = how == MVShowBehind;
    _folds = [NSMutableSet setWithArray:how == MVShowBehind ? @[] : [MVDefaults() stringArrayForKey:kFoldsKept] ?
                                                                                                                : @[]];
    // a test's run keeps no frame by the app's id
    if (how != MVShowBehind && !MVDefaultsAreATest()) _window.frameAutosaveName = @"hub";
    _waiting = [NSMutableArray array];
    _shows = how;
    // what the app's items and its windows in other processes ask of the hub reaches it from now, and waits for its open
    [MVAppItems.shared serveHub:self];
    [self hearPeers];
    [self openInPasses];
  }
  return self;
}

/// The room, the sidebar with its search and list, and the bar, made off the window: the split they stand in is given
/// the window's size first, so that it is laid out once, as the window comes in.
- (NSSplitViewController *)makeParts {
  NSViewController *side = [NSViewController new];
  side.view = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, kSidebarOpens, kOpens.height)];
  NSViewController *main = [NSViewController new];
  main.view = [self roomView];
  MVInspectorSlot *slot = [MVInspectorSlot new];
  ((MVRoomView *)_room).slot = slot;
  NSSplitViewController *split = [NSSplitViewController new];
  NSSplitViewItem *sidebar = [NSSplitViewItem sidebarWithViewController:side];
  _sidebarItem = sidebar;
  sidebar.minimumThickness = kSidebar;
  sidebar.maximumThickness = kSidebar + 80;
  [split addSplitViewItem:sidebar];
  [self fillSidebar];
  NSSplitViewItem *content = [NSSplitViewItem splitViewItemWithViewController:main];
  // the device's room runs on under the sidebar, whose glass needs something to bend
  if ([content respondsToSelector:NSSelectorFromString(@"setAutomaticallyAdjustsSafeAreaInsets:")]) [content setValue:@YES forKey:@"automaticallyAdjustsSafeAreaInsets"];
  content.minimumThickness = kContentLeast;
  [split addSplitViewItem:content];
  [split addSplitViewItem:slot.item];
  split.view.frame = NSMakeRect(0, 0, kOpens.width, kOpens.height);
  // between the sidebar and the Inspector, as the room runs on under both: stronger than what holds the sidebar's width,
  // which gives what it opened with over its least, and weaker than what holds the Inspector's
  sidebar.holdingPriority = slot.item.holdingPriority - 4;
  NSLayoutConstraint *keeps = [slot.item.viewController.view.leadingAnchor constraintGreaterThanOrEqualToAnchor:side.view.trailingAnchor constant:kContentKeeps];
  keeps.priority = slot.item.holdingPriority - 2;
  keeps.active = YES;
  _bare = [[MVToolbar alloc] initWithGroups:@{} kind:@"hub" target:self action:@selector(barClicked:)];
  // shown or hidden as a person left the hub's bars; a hub kept behind reads nothing kept
  _bare.store = _shows == MVShowBehind ? nil : MVDefaults();
  _bare.within = _room;
  MVRoomView *room = (MVRoomView *)_room;
  room.bare = _bare.toolbar;
  __weak MVHub *weak = self;
  room.rowOf = ^(NSString *serial) {
    return [weak rowFor:serial];
  };
  room.tookBar = ^(NSString *serial, BOOL paired) {
    [weak barTakenBy:serial paired:paired];
  };
  room.besideMenu = ^NSMenu * {
    return [weak besideMenu];
  };
  [self addOwnPlaces];
  return split;
}

/// The parts in the window, which comes in whole: the split as its content at the size it was laid out for, and the bar.
- (void)holdParts:(NSSplitViewController *)split {
  _window.contentViewController = split;
  [_window setContentSize:kOpens];
  _window.toolbar = ((MVRoomView *)_room).bare;
  _window.toolbarStyle = NSWindowToolbarStyleUnified;
  [self standSidebarSwitch];
}

- (NSView *)room {
  return _room;
}

- (nullable NSString *)chosen {
  return _chosen;
}

/// Where the device chosen stands, and, where none can, what to do next.
- (NSView *)roomView {
  _room = [MVRoomView new];
  _room.wantsLayer = YES;
  ((MVRoomView *)_room).backdrop = [[MVBackdrop alloc] initInView:_room window:_window];
  _name = MVText(@"", MVStyleTitle);
  _about = MVWrappedText(@"", MVStyleBody);
  // a device's name is its own, and a note names an app or a device as it is: each is said where it is set
  MVHoldContent(_name);
  MVHoldContent(_about);
  _about.alignment = NSTextAlignmentCenter;
  _about.preferredMaxLayoutWidth = kWordsWide;
  _starts = [self startWait:MVNewWait(MVStyleBody, kWordsWide)];
  _start = MVPlaceBegin(@"Start", @"start", self, @selector(togglePower:));
  _start.keyEquivalent = @"\r";
  _again = MVPlacePrimary(@"Try Again", @"tryAgain", self, @selector(tryAgain:));
  _again.hidden = YES;
  // a person with a phone on the cable finds its way a click away, whatever the room's own button does
  _phone = MVPlaceButton(@"Connect a Phone", @"roomPhone", self, NSSelectorFromString(@"connectPhone:"));
  _mark = [[MVInk alloc] initWithSymbol:@"iphone" color:MVQuietColor() size:32];
  _column = [NSStackView stackViewWithViews:@[_mark, _name, _about, _starts, _start, _phone, _again, [self offersList]]];
  _column.orientation = NSUserInterfaceLayoutOrientationVertical;
  _column.spacing = 6;
  [_column setCustomSpacing:12 afterView:_mark];
  [_column setCustomSpacing:16 afterView:_about];
  [_column setCustomSpacing:16 afterView:_starts];
  [_column setCustomSpacing:24 afterView:_phone];
  _column.translatesAutoresizingMaskIntoConstraints = NO;
  [_room addSubview:_column];
  [NSLayoutConstraint activateConstraints:@[
    [_column.centerXAnchor constraintEqualToAnchor:_room.safeAreaLayoutGuide.centerXAnchor],
    [_column.centerYAnchor constraintEqualToAnchor:_room.safeAreaLayoutGuide.centerYAnchor],
  ]];
  return _room;
}

- (void)controlTextDidChange:(NSNotification *)notification {
  [self listDevices];
}

- (void)show:(NSDictionary *)message {
  if ([message[@"choices"] isKindOfClass:NSDictionary.class]) return [_asking heard:message[@"choices"]];
  if ([message[@"made"] isKindOfClass:NSDictionary.class]) return [self heardMade:message[@"made"]];
  if ([message[@"making"] isKindOfClass:NSDictionary.class]) return [self heardMaking:message[@"making"]];
  if ([message[@"features"] isKindOfClass:NSDictionary.class]) return [self heardFeatures:message[@"features"]];
  _devices = [message[@"devices"] isKindOfClass:NSArray.class] ? message[@"devices"] : @[];
  _kinds = [message[@"kinds"] isKindOfClass:NSArray.class] ? message[@"kinds"] : nil;
  [self heardStarted:message[@"started"]];
  // a device stops starting once it runs, or once its row of a shut-down one is gone: an emulator runs under another
  NSDictionary *starting = [self deviceKeyed:_starting];
  if (!starting || [starting[@"state"] isEqual:@"running"]) _starting = nil;
  NSDictionary *kept = nil, *first = [self firstRunning];
  for (NSDictionary *device in _devices) {
    // a window that came back after a crash goes on with what stood in it; an emulator that starts runs under its serial,
    // and is the one chosen still by its AVD's name
    BOOL started = [device[@"kind"] isEqual:@"emulator"] && [_shown[@"kind"] isEqual:@"emulator"] && [device[@"name"] isEqual:_shown[@"name"]];
    if ([device[@"id"] isEqual:_shown[@"id"]] || started || (!_shown && [(device[@"serial"] ?: device[@"id"]) isEqual:message[@"showing"]])) kept = device;
  }
  // a phone that left stays what is chosen: it says so where it stood, and comes back by itself
  BOOL left = !kept && [_shown[@"kind"] isEqual:@"phone"];
  // a place a person chose stays chosen while the list changes behind it; one that came by itself gives way
  // what stood by itself gives way to the list once there is a device to choose: the window opens on the devices
  if (!left && (!_placeShown || (_placeByItself && (kept || first || [self hasVirtual])))) [self showDevice:kept ?: first];
  _left = left ? _shown : nil;
  [self standStarted];
  [self fillPlaces];
  [self listDevices];
  [self sayWhatMoved];
  [self openWaiting];
  [self chooseMade];
  [self chooseWanted];
  [self welcomeIfWaiting];
  [self offerConnect];
  [self offerTip];
}

- (void)markChosen {
  [self markChosenScrolling:YES];
}

- (void)markChosenScrolling:(BOOL)scrolls {
  NSString *key = _placeKey ?: _shown[@"id"];
  [_list selectKey:[[_list.rows valueForKey:@"key"] containsObject:key ?: @""] ? key : nil scrolls:scrolls];
}

- (void)chose:(nullable MVRow *)row {
  // the row chosen went from the list, as a phone's place did once one came: nothing was asked
  if (!row) return;
  // the arrows pass a heading and a line that is no device on their way: Return folds the one and presses the other
  BOOL line = [row.key hasPrefix:MVKindKey] || [row.key hasPrefix:MVSearchKey] || [row.key hasPrefix:MVMakingKey];
  BOOL phone = [row.key isEqual:MVPhoneKey];
  if (_list.choosingByKey && !phone && (line || [row.key hasPrefix:MVFoldKey])) return;
  _opening = nil;
  _placeByItself = NO;
  [self leaveNote];
  if ([row.key hasPrefix:MVPlaceKey]) return [self choosePlace:_places[[row.key substringFromIndex:MVPlaceKey.length].integerValue]];
  if ([row.key hasPrefix:MVFoldKey]) return [self fold:[row.key substringFromIndex:MVFoldKey.length]];
  NSDictionary *device = [self deviceKeyed:row.key];
  if (phone || (device[@"need"] && [device[@"kind"] isEqual:@"phone"])) return [self choosePlace:_connectPlace];
  // a line that says why a kind has nothing, or of a search, or one being made, is no device: what is chosen stays
  if (line) return [self markChosen];
  [self choose:row.key];
}

- (void)choose:(nullable NSString *)key {
  for (NSDictionary *device in _devices)
    if ([device[@"id"] isEqual:key]) [self showDevice:device];
}

/// The parent is told once, as it opens and closes a stream by this.
- (void)tellChosen:(nullable NSString *)serial {
  if (_chosen == serial || [_chosen isEqual:serial]) return;
  _chosen = serial;
  [self standPath:NO];
  MVEmit(serial ? @{@"op": @"hub", @"action": @"select", @"serial": serial} : @{@"op": @"hub", @"action": @"select"});
  if (self.onChosen) self.onChosen(serial);
}

- (void)showDevice:(nullable NSDictionary *)device {
  [self leavePlaceFor:device];
  _shown = device;
  if (device) _lastDevice = device;
  [_list selectKey:device[@"id"]];
  BOOL running = [device[@"state"] isEqual:@"running"], elsewhere = [device[@"mirrored"] boolValue];
  [self tellChosen:running && !elsewhere ? device[@"serial"] ?: device[@"id"] : nil];
  _again.hidden = YES;
  BOOL starting = device && [_starting isEqual:device[@"id"]];
  [_mark paint:device ? MVDeviceSymbol(device) : @"iphone.gen3" color:MVQuietColor()];
  // with nothing chosen the room says what to do, and its button is the way to a phone; a list with nothing in it, once
  // whole, is nothing to choose from
  BOOL none = !device && !_devices.count && self.listWhole;
  _name.stringValue = device ? MVNamedParts(device[@"name"] ?: @"")[0] : MVWord(none ? @"No Devices Yet" : @"Choose a Device");
  NSString *next = none ? @"Make a simulator or an emulator, or connect a phone." : @"Start a simulator or an emulator in the list, or connect a phone.";
  _about.stringValue = MVWord(!device ? next : elsewhere ? @"In a window of its own"
                                                         : stateWords(device));
  // one starting says so in the place of its words, as every wait does: its name, and how long once past 3 s
  BOOL waits = starting && !elsewhere;
  if (waits) {
    _starts.words = MVFormat(@"Starting %@…", @[_name.stringValue]);
    _starts.since = _startingSince;
  }
  _starts.hidden = !waits;
  _about.hidden = waits;
  _start.title = !device ? [self primaryTitle] : MVWord(elsewhere ? @"Close That Window" : @"Start");
  _start.begins = !elsewhere;
  [((MVRoomView *)_room).slot sayEmpty:elsewhere ? @"Its numbers are in its own window." : @"Choose a running device to see its numbers."];
  MVRow *row = device ? MVDeviceRow(device) : nil;
  NSString *title = row ? row.title : MVWord(@"Devices");
  [_bare setName:title about:row.detail];
  [self sayTitle:title];
  // it opens a pane of nothing: one that stands open keeps the way to shut it
  [_bare hideInspectorSwitch:none && ((MVRoomView *)_room).slot.item.collapsed];
  _start.hidden = (running && !elsewhere) || starting || [device[@"kind"] isEqual:@"phone"];
  _phone.hidden = device || self.primaryConnects;
  [self standOffers];
}

/// The window goes by what it shows, in the Window menu, in Mission Control and to VoiceOver, as its bar says it.
- (void)sayTitle:(NSString *)title {
  ((MVRoomView *)_room).title = title;
  if ([_window.title isEqual:title]) return;
  _window.title = title;
  [self sayDevices];
}

/// A kind's section folded or opened, as a person left it: a window kept behind for a test leaves nothing kept.
- (void)fold:(NSString *)kind {
  if ([_folds containsObject:kind]) [_folds removeObject:kind];
  else [_folds addObject:kind];
  if (!_window.offscreen) [MVDefaults() setObject:_folds.allObjects forKey:kFoldsKept];
  [self listDevices];
}

/// With no device standing the bar has one control left to answer for.
- (void)barClicked:(NSButton *)sender {
  NSSplitViewItem *item = ((MVRoomView *)_room).slot.item;
  if ([sender.identifier isEqual:@"inspector"]) (MVMoves() ? item.animator : item).collapsed = !item.collapsed;
}

- (BOOL)hasVirtual {
  for (NSDictionary *device in _devices)
    if (![device[@"kind"] isEqual:@"phone"]) return YES;
  return NO;
}

- (nullable NSDictionary *)deviceKeyed:(nullable NSString *)key {
  for (NSDictionary *device in _devices)
    if ([device[@"id"] isEqual:key]) return device;
  return nil;
}

/// Of two standing here, the one whose bar and Inspector are up is the one chosen: the parent was told of both already.
- (void)barTakenBy:(NSString *)serial paired:(BOOL)paired {
  [self standSidebarSwitch];
  // one alone is a stream of a choice the person has left already, which the parent closes: taken for the choice, the
  // device chosen again was told to the parent never, and stood at Connecting
  if (!paired && ![serial isEqual:_chosen]) return;
  if (![serial isEqual:_chosen]) [self askPathOf:serial];
  for (NSDictionary *device in _devices)
    if ([(device[@"serial"] ?: device[@"id"]) isEqual:serial]) {
      _shown = device;
      _chosen = serial;
      [_list selectKey:device[@"id"]];
    }
}

- (void)poke:(NSDictionary *)message {
  if ([message[@"openHar"] isKindOfClass:NSString.class]) return [MVHarWindow open:message[@"openHar"]];
  if (message[@"clickOn"]) return [self pokeClick:message[@"clickOn"]];
  if (message[@"clickRow"]) return [self pokeRow:message[@"clickRow"]];
  if (message[@"board"]) return [self pokeBoard];
  // Settings opened as its menu item opens it, or closed, for a look at it
  if (message[@"settings"]) return [message[@"settings"] boolValue] ? [MVAppItems.shared settings:nil] : [MVSettings.shared.window close];
  // a width a person may give it, as a test's look at where its parts give way
  if ([message[@"size"] isKindOfClass:NSArray.class] && [message[@"size"] count] == 2) return [_window setContentSize:NSMakeSize([message[@"size"][0] doubleValue], [message[@"size"][1] doubleValue])];
  if (message[@"ask"]) return [self ask:message[@"ask"]];
  if (message[@"fill"]) return [self.toolsPane chooseApp:message[@"fill"] folder:message[@"folder"] ?: @""];
  if ([message[@"place"] isKindOfClass:NSString.class]) return [self goTo:message[@"place"]];
  if ([message[@"press"] isEqual:@"create"]) {
    [_asking setName:message[@"name"] ?: @""];
    return [_asking create:self];
  }
  [self choose:message[@"id"]];
  if ([message[@"press"] isEqual:@"window"]) [self openWindow:self];
  if ([message[@"press"] isEqual:@"power"]) [self togglePower:self];
  if ([message[@"press"] isEqual:@"beside"]) [self pairWith:[self others].firstObject];
}

/// What failed, where the device chosen is said: one that was starting starts no more, and its Start comes back.
- (void)sayNote:(NSString *)note {
  if (_starting) {
    _starting = nil;
    [self listDevices];
    if (_shown) [self showDevice:_shown];
  }
  _about.stringValue = MVSentence(note);
  [self sayOverPicture:MVSentence(note)];
}

- (void)showStatus:(NSDictionary *)message {
  BOOL stuck = [message[@"state"] isEqual:@"waiting"] || [message[@"state"] isEqual:@"stopped"];
  if ([message[@"title"] length]) _name.stringValue = MVWord(message[@"title"]);
  // how its stream stands is newer than its start
  _starts.hidden = YES;
  _about.hidden = NO;
  _about.stringValue = MVWord(message[@"fix"] ?: @"");
  [_mark paint:MVNeedSymbol(message[@"need"]) color:stuck ? MVMarkAmber() : MVQuietColor()];
  _held = message[@"stage"];
  _again.hidden = !stuck;
  _start.hidden = YES;
}

- (void)tryAgain:(id)sender {
  if (_held) MVEmit(@{@"op": @"control", @"name": @"reconnect", @"stage": _held});
}

- (nullable NSWindow *)windowNamed:(nullable NSString *)name {
  NSWindow *window = name ? [NSApp.windows filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"identifier == %@", name]].firstObject : _window;
  return window.attachedSheet ?: window;
}

- (void)windowDidResize:(NSNotification *)notification {
  double wide = _window.frame.size.width;
  // a place keeps the Inspector shut, whatever the width says
  // a wider Inspector gives way sooner by what it took
  MVInspectorSlot *slot = ((MVRoomView *)_room).slot;
  if (!_placeShown) [slot fitWindow:wide least:kInspectorFrom + slot.width - MVInspectorWidth];
  // the sidebar gives way once as the window becomes narrow: one a person brings back from the bar stays. Its switch
  // comes in the same pass: a pass later, the bar had put Capture into its overflow menu and left it there
  if (wide < kSidebarFrom) {
    if (!_sidebarGaveWay) MVGiveWay(_sidebarItem, YES, &_sidebarGaveWay);
    [self standSidebarSwitch];
  } else if (_sidebarGaveWay || self.barsToSwitch.count) MVInPasses(@[^{
    [self sidebarComesBack];
  }]);
}

/// A pass after the window grew wide enough for it: laid out in the one that grows, the column held it past a frame.
- (void)sidebarComesBack {
  if (_window.frame.size.width < kSidebarFrom) return;
  MVGiveWay(_sidebarItem, NO, &_sidebarGaveWay);
  [self standSidebarSwitch];
}

/// The bars whose switch for the sidebar does not stand as the window's width has it, each once: with no device the
/// window's own is the room's bare one.
- (NSSet<NSToolbar *> *)barsToSwitch {
  BOOL narrow = _window.frame.size.width < kSidebarFrom;
  NSToolbar *bare = ((MVRoomView *)_room).bare;
  // the window is sized as it is made, before its bar is
  if (!bare) return [NSSet set];
  return [[NSSet setWithObjects:bare, _window.toolbar, nil] objectsPassingTest:^BOOL(NSToolbar *bar, __unused BOOL *stop) {
    return [[bar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarToggleSidebarItemIdentifier] != narrow;
  }];
}

/// The system's switch for the sidebar stands at the bar's start only where the window is too narrow for the sidebar to
/// stand by itself: over a sidebar on a wide window it laid the bar out again at each step of a resize.
- (void)standSidebarSwitch {
  for (NSToolbar *bar in self.barsToSwitch) {
    // wherever a person moved it
    NSUInteger at = [[bar.items valueForKey:@"itemIdentifier"] indexOfObject:NSToolbarToggleSidebarItemIdentifier];
    if (at != NSNotFound) [bar removeItemAtIndex:(NSInteger)at];
    else [bar insertItemWithItemIdentifier:NSToolbarToggleSidebarItemIdentifier atIndex:0];
  }
}

/// The hub closed ends what the device in it started: a capture holding what another made is asked of first, as in a
/// window of its own.
- (BOOL)windowShouldClose:(NSWindow *)sender {
  return MVCapturesClose(_window);
}

- (void)windowWillClose:(NSNotification *)notification {
  MVEndRecordings();
  MVEmit(@{@"op": @"closed"});
  exit(0);
}

@end
