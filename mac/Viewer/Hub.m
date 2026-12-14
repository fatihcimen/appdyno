// The hub: every device this Mac can reach in a sidebar, and the one chosen, live, in its room. A stage stands there by
// the same code as in a window of its own; what a person asks goes to the parent as a message.
#import "Defaults.h"
#import "HubParts.h"
#import "Settings.h"
#import "Window.h"
#import "Words.h"

static const NSSize kOpens = {1240, 820};
// under the first a window gives up its Inspector, and under the second its sidebar
static const double kInspectorFrom = 1100, kSidebarFrom = 860;
static const double kContentLeast = 520;
static const double kWordsWide = 320;
static const double kSidebar = 260;
// a window's three buttons stand above the sidebar's first line
static const double kBelowLights = 46;
/// The kinds a person folded in the sidebar.
static NSString *const kFoldsKept = @"foldedKinds";

static NSString *stateWords(NSDictionary *device) {
  if ([device[@"mirrored"] boolValue]) return @"Window open";
  return [device[@"state"] isEqual:@"running"] ? @"Running" : @"Shut down";
}

@implementation MVPlace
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
    _window.contentMinSize = NSMakeSize(kContentLeast, 520);
    _window.offscreen = how == MVShowBehind;
    _folds = [NSMutableSet setWithArray:how == MVShowBehind ? @[] : [MVDefaults() stringArrayForKey:kFoldsKept] ?
                                                                                                                : @[]];
    // a test's run keeps no frame by the app's id
    if (how != MVShowBehind && !MVDefaultsAreATest()) _window.frameAutosaveName = @"hub";
    NSViewController *side = [NSViewController new];
    side.view = [self sidebarView];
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
    NSSplitViewItem *content = [NSSplitViewItem splitViewItemWithViewController:main];
    // the device's room runs on under the sidebar, whose glass needs something to bend
    if ([content respondsToSelector:NSSelectorFromString(@"setAutomaticallyAdjustsSafeAreaInsets:")]) [content setValue:@YES forKey:@"automaticallyAdjustsSafeAreaInsets"];
    content.minimumThickness = kContentLeast;
    [split addSplitViewItem:content];
    [split addSplitViewItem:slot.item];
    _window.contentViewController = split;
    [_window setContentSize:kOpens];
    _bare = [[MVToolbar alloc] initWithGroups:@{} kind:@"hub" target:self action:@selector(barClicked:)];
    // shown or hidden as a person left the hub's bars; a hub kept behind reads nothing kept
    _bare.store = how == MVShowBehind ? nil : MVDefaults();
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
    _window.toolbar = room.bare;
    _window.toolbarStyle = NSWindowToolbarStyleUnified;
    [self addOwnPlaces];
    // AppKit's choice is the first field, a caret blinking in Search on a window that has nothing for it yet
    _window.initialFirstResponder = _list.documentView;
    MVPresent(_window, how);
    [self standSidebarSwitch];
    [MVAppItems.shared serveHub:self];
    // a person typing keeps a tip away, and Esc puts one away: a hub kept behind for a test hears no keys
    if (how != MVShowBehind) [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                                                   handler:^NSEvent *(NSEvent *event) {
                                                                     return [weak tipHeardKey:event] ? nil : event;
                                                                   }];
  }
  return self;
}

- (NSView *)room {
  return _room;
}

- (nullable NSString *)chosen {
  return _chosen;
}

- (NSView *)sidebarView {
  NSView *view = [NSView new];
  _search = [NSSearchField new];
  _search.placeholderString = MVWord(@"Search");
  _search.delegate = self;
  _new = [MVBarButton buttonWithImage:[NSImage new] target:self action:@selector(askNew:)];
  _new.bordered = NO;
  _new.identifier = @"new";
  _new.toolTip = MVWord(@"New simulator or emulator");
  _new.accessibilityLabel = _new.toolTip;
  MVInk *plus = [[MVInk alloc] initWithSymbol:@"plus" color:MVInkColor() size:16];
  plus.frame = NSMakeRect(0, 0, 24, 24);
  plus.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  [_new addSubview:plus];
  [_new.widthAnchor constraintEqualToConstant:24].active = YES;
  [_new.heightAnchor constraintEqualToConstant:24].active = YES;
  _list = [[MVList alloc] initWithFrame:NSZeroRect];
  [_list useSidebarStyle];
  __weak MVHub *weak = self;
  _list.onSelect = ^(MVRow *row) {
    [weak chose:row];
  };
  _list.onButton = ^(MVRow *row) {
    [weak rowPressed:row];
  };
  // each by the name of its twin in the menu bar, with its key there
  NSMenu *rowMenu = [[NSMenu alloc] initWithTitle:@"Device"];
  for (NSArray<NSString *> *one in @[@[@"Start", @"startClicked:", @"power"], @[@"Show Beside This One", @"besideClicked:", @"beside"], @[@"Open in New Window", @"openClicked:", @"openWindow"], @[@"Shut Down", @"shutDownClicked:", @"power"]]) {
    NSMenuItem *item = [rowMenu addItemWithTitle:MVWord(one[0]) action:NSSelectorFromString(one[1]) keyEquivalent:[one[2] isEqual:@"openWindow"] ? @"n" : @""];
    item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
    item.identifier = one[2];
    item.target = self;
  }
  _list.rowMenu = rowMenu;
  NSStackView *top = [NSStackView stackViewWithViews:@[_search, _new]];
  top.spacing = 6;
  // a tip stands under the search, while one does
  _sideHead = MVPlaceColumn(@[top], 8);
  for (NSView *part in @[_sideHead, _list]) {
    part.translatesAutoresizingMaskIntoConstraints = NO;
    [view addSubview:part];
  }
  [NSLayoutConstraint activateConstraints:@[
    [_sideHead.topAnchor constraintEqualToAnchor:view.topAnchor
                                        constant:kBelowLights],
    [_sideHead.leadingAnchor constraintEqualToAnchor:view.leadingAnchor
                                            constant:12],
    [_sideHead.trailingAnchor constraintEqualToAnchor:view.trailingAnchor
                                             constant:-10],
    [_list.topAnchor constraintEqualToAnchor:_sideHead.bottomAnchor
                                    constant:8],
    [_list.leadingAnchor constraintEqualToAnchor:view.leadingAnchor],
    [_list.trailingAnchor constraintEqualToAnchor:view.trailingAnchor],
    [_list.bottomAnchor constraintEqualToAnchor:view.bottomAnchor],
  ]];
  return view;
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
  _start = MVPlacePrimary(@"Start", @"start", self, @selector(togglePower:));
  _start.keyEquivalent = @"\r";
  _again = MVPlacePrimary(@"Try Again", @"tryAgain", self, @selector(tryAgain:));
  _again.hidden = YES;
  // a person with a phone on the cable finds its way a click away, whatever the room's own button does
  _phone = MVPlaceButton(@"Connect a Phone", @"roomPhone", self, NSSelectorFromString(@"connectPhone:"));
  _mark = [[MVInk alloc] initWithSymbol:@"iphone" color:MVQuietColor() size:32];
  _column = [NSStackView stackViewWithViews:@[_mark, _name, _about, _starts, _start, _phone, _again]];
  _column.orientation = NSUserInterfaceLayoutOrientationVertical;
  _column.spacing = 6;
  [_column setCustomSpacing:12 afterView:_mark];
  [_column setCustomSpacing:16 afterView:_about];
  [_column setCustomSpacing:16 afterView:_starts];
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
  [self welcomeIfWaiting];
  [self offerConnect];
  [self offerTip];
}

- (void)chose:(nullable MVRow *)row {
  _opening = nil;
  _placeByItself = NO;
  [self leaveNote];
  if ([row.key hasPrefix:MVPlaceKey]) return [self choosePlace:_places[[row.key substringFromIndex:MVPlaceKey.length].integerValue]];
  if ([row.key hasPrefix:MVFoldKey]) return [self fold:[row.key substringFromIndex:MVFoldKey.length]];
  // a line that says why a kind has nothing, or one being made, is no device: what is chosen stays
  if ([row.key hasPrefix:MVKindKey] || [row.key hasPrefix:MVMakingKey]) return [_list selectKey:_placeKey ?: _shown[@"id"]];
  if ([self deviceKeyed:row.key][@"need"] && [[self deviceKeyed:row.key][@"kind"] isEqual:@"phone"]) return [self choosePlace:_connectPlace];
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
  // with nothing chosen the room says what to do, and its button is the way to a phone
  _name.stringValue = device ? MVNamedParts(device[@"name"] ?: @"")[0] : MVWord(@"Choose a Device");
  _about.stringValue = !device ? MVWord(@"Start a simulator or an emulator in the list, or connect a phone.") : MVWord(elsewhere ? @"In a window of its own" : stateWords(device));
  // one starting says so in the place of its words, as every wait does: its name, and how long once past 3 s
  BOOL waits = starting && !elsewhere;
  if (waits) {
    _starts.words = MVFormat(@"Starting %@…", @[_name.stringValue]);
    _starts.since = _startingSince;
  }
  _starts.hidden = !waits;
  _about.hidden = waits;
  _start.title = !device ? [self primaryTitle] : MVWord(elsewhere ? @"Close That Window" : @"Start");
  [((MVRoomView *)_room).slot sayEmpty:elsewhere ? @"Its numbers are in its own window." : @"Choose a running device to see its numbers."];
  if (device) [_bare setName:MVDeviceRow(device).title about:MVDeviceRow(device).detail];
  else [_bare setName:@"appdyno" about:nil];
  _start.hidden = (running && !elsewhere) || starting || [device[@"kind"] isEqual:@"phone"];
  _phone.hidden = device || self.primaryConnects;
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
  if (message[@"clickOn"]) return [self pokeClick:message[@"clickOn"]];
  if (message[@"clickRow"]) return [self pokeRow:message[@"clickRow"]];
  if (message[@"board"]) return [self pokeBoard];
  // Settings opened as its menu item opens it, or closed, for a look at it
  if (message[@"settings"]) return [message[@"settings"] boolValue] ? [MVAppItems.shared settings:nil] : [MVSettings.shared.window close];
  // a width a person may give it, as a test's look at where its parts give way
  if ([message[@"size"] isKindOfClass:NSArray.class] && [message[@"size"] count] == 2) return [_window setContentSize:NSMakeSize([message[@"size"][0] doubleValue], [message[@"size"][1] doubleValue])];
  if (message[@"ask"]) return [self ask:message[@"ask"]];
  if (message[@"fill"]) return [_tools chooseApp:message[@"fill"] folder:message[@"folder"] ?: @""];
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
  [_mark paint:MVNeedSymbol(message[@"need"]) color:stuck ? MVOrange() : MVQuietColor()];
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
  // the sidebar gives way once as the window becomes narrow: one a person brings back from the bar stays
  if (!_sidebarGaveWay || wide >= kSidebarFrom) MVGiveWay(_sidebarItem, wide < kSidebarFrom, &_sidebarGaveWay);
  [self standSidebarSwitch];
}

/// The system's switch for the sidebar stands at the bar's start only where the window is too narrow for the sidebar to
/// stand by itself: over a sidebar on a wide window it laid the bar out again at each step of a resize.
- (void)standSidebarSwitch {
  BOOL narrow = _window.frame.size.width < kSidebarFrom;
  NSToolbar *bare = ((MVRoomView *)_room).bare;
  // the window is sized as it is made, before its bar is
  if (!bare) return;
  for (NSToolbar *bar in @[bare, _window.toolbar ?: bare]) {
    // wherever a person moved it
    NSUInteger at = [[bar.items valueForKey:@"itemIdentifier"] indexOfObject:NSToolbarToggleSidebarItemIdentifier];
    if (at != NSNotFound && !narrow) [bar removeItemAtIndex:(NSInteger)at];
    if (at == NSNotFound && narrow) [bar insertItemWithItemIdentifier:NSToolbarToggleSidebarItemIdentifier atIndex:0];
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
