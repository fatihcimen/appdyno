// The hub's places: how a person comes to each, and what they are told as they do.
#import "FirstRun.h"
#import "HubParts.h"
#import "Place.h"
#import "Settings.h"
#import "Toast.h"
#import "Words.h"

static const double kNoteSeconds = 12, kNoteWide = 420;

@implementation MVHub (Places)

- (void)addOwnPlaces {
  _clients = [MVClientsPane new];
  _help = [MVHelpPane new];
  _connect = [MVConnectPane new];
  _tools = [MVToolsPane new];
  [self addGoals];
  __weak MVHub *weak = self;
  _connect.onReady = ^(NSString *serial) {
    [weak openGuided:serial];
  };
  _connect.onOpen = ^(NSString *serial) {
    [weak openWhenListed:serial];
  };
  _connect.onNew = ^(NSString *kind) {
    [weak ask:kind];
  };
  _connect.onPlace = ^(NSString *title) {
    [weak goTo:title];
  };
  _help.onPlace = _connect.onPlace;
  _tools.onDevice = ^(NSDictionary *device) {
    [weak placeChose:device];
  };
  _goals.onDevice = _tools.onDevice;
  __weak MVHelpPane *help = _help;
  _clients.onNotes = ^(NSArray *notes) {
    [help showNotes:notes];
  };
  _clients.onDoctor = ^(NSArray *checks) {
    [help showDoctor:checks];
  };
  NSArray *own = @[@[@"Connect a Phone", @"cable.connector", _connect], @[@"Goals", @"flag.checkered", _goals], @[@"Tools", @"wrench.and.screwdriver", _tools], @[@"AI Clients", @"sparkles", _clients], @[@"Help", @"questionmark.circle", _help]];
  for (NSArray *one in own) {
    MVPlace *place = [MVPlace new];
    place.title = MVWord(one[0]);
    place.symbol = one[1];
    place.view = one[2];
    [self addPlace:place];
  }
  _connectPlace = _places.firstObject;
}

- (void)offerConnect {
  // where this Mac can make a simulator or an emulator, the room's own button offers that, which a kind still being listed
  // may yet say; a first run's welcome comes first
  if (_placeShown || _shown || _left || _welcomeWaits || !self.listWhole || [self hasVirtual] || [self makes:@"simulator"] || [self makes:@"emulator"]) return;
  [self choosePlace:_connectPlace];
  _placeByItself = YES;
}

- (void)goTo:(NSString *)title {
  [self leaveNote];
  for (MVPlace *place in _places)
    if ([place.title isEqual:MVWord(title)]) [self choosePlace:place];
}

/// By itself only while a person stands at the guide, with no device on the stage: elsewhere a phone gets its row, and nothing moves.
- (void)openGuided:(NSString *)serial {
  if (_placeShown == _connect) [self openWhenListed:serial];
}

- (void)openWhenListed:(NSString *)serial {
  _opening = serial;
  [self openWaiting];
}

- (void)openWaiting {
  for (NSDictionary *device in _devices) {
    if (!_opening || ![(device[@"serial"] ?: device[@"id"]) isEqual:_opening]) continue;
    _opening = nil;
    [self showDevice:device];
    [self sayWhatToTry];
  }
}

/// A line in the band over the device, with Close. Solid and no glass: it is no control of the device.
- (NSView *)standNote:(NSArray<NSView *> *)parts {
  [self leaveNote];
  NSStackView *line = [NSStackView stackViewWithViews:[parts arrayByAddingObject:MVPlaceButton(@"Close", @"noteClose", self, @selector(leaveNote))]];
  line.spacing = 8;
  _note = MVNote(line);
  // what the hub says over a device is said until it is closed: a toast stands below it
  _note.identifier = MVBannerName;
  ((MVRoomView *)_room).note = _note;
  [_room addSubview:_note];
  return _note;
}

/// One sentence over the device that just came, and AI Clients a click away.
- (void)sayWhatToTry {
  NSView *note = [self standNote:@[MVText(@"Ask your AI app what is on its screen.", MVStyleBody), MVPlacePrimary(@"AI Clients", @"noteClients", self, @selector(noteClients:))]];
  __weak MVHub *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kNoteSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [weak leaveNoteOf:note];
  });
}

/// A live picture hides the room's own words: what failed stands in the band over it too, and stays until it is closed
/// or another device is chosen.
- (void)sayOverPicture:(NSString *)said {
  if (!((MVRoomView *)_room).stages.count) return;
  NSTextField *words = MVWrappedText(said, MVStyleBody);
  words.preferredMaxLayoutWidth = kNoteWide;
  words.selectable = YES;
  [self standNote:@[words]];
  MVAnnounce(said);
}

- (void)leaveNoteOf:(NSView *)note {
  if (note == _note) [self leaveNote];
}

- (void)noteClients:(id)sender {
  [self goTo:@"AI Clients"];
}

- (void)leaveNote {
  [_note removeFromSuperview];
  _note = nil;
  ((MVRoomView *)_room).note = nil;
  _room.needsLayout = YES;
}

/// The device the places act on, as the list now says it is, and the list their heads offer.
- (void)fillPlaces {
  for (NSDictionary *device in _devices)
    if ([device[@"id"] isEqual:_lastDevice[@"id"]]) _lastDevice = device;
  // a page that keeps the device keeps it as it now is
  if (_placeShown && _shown) _shown = _lastDevice;
  _tools.devices = _devices;
  _goals.devices = _devices;
}

/// A device chosen at a place's head: the one Tools acts on, its picture left out; for Goals the one chosen, its picture
/// kept behind the page.
- (void)placeChose:(NSDictionary *)device {
  _lastDevice = device;
  if (_placeShown == _goals) {
    _shown = device;
    BOOL here = [device[@"state"] isEqual:@"running"] && ![device[@"mirrored"] boolValue];
    [self tellChosen:here ? device[@"serial"] ?: device[@"id"] : nil];
  }
  [_tools fillDevice:device];
  [_goals fillDevice:device];
  [_help fillDevice:device app:MVFrontApp()];
}

- (MVToolsPane *)toolsPane {
  return _tools;
}

/// All a place's parent says comes by one word: each part has its own key.
- (void)showClients:(NSDictionary *)message {
  if (message[@"connect"]) return [_connect show:message[@"connect"]];
  if ([message[@"update"] isKindOfClass:NSString.class]) return [self heardUpdate:message[@"update"]];
  if (message[@"apps"]) return [_tools showApps:message];
  if ([message[@"pool"] isKindOfClass:NSDictionary.class]) return [_tools showPool:message[@"pool"]];
  if (!message[@"run"]) return [_clients show:message];
  // a report written is a file Open… opens: its tip may come
  if ([message[@"run"][@"file"] length]) {
    MVFirstRunMeet(@"madeFile");
    [self offerTip];
  }
  [_tools heard:message[@"run"]];
  [_connect heard:message[@"run"]];
}

/// `⌘?`, from the first that answers, which is the hub, as its window's delegate.
- (void)openHelp:(id)sender {
  [self choosePlace:_places.lastObject];
}

/// A control where it stands, for a test: scrolled to, then clicked through the window's own hit testing, as a mouse's.
- (void)pokeClick:(NSString *)name {
  // a sheet holds the window's clicks while it stands, as it does a person's
  NSWindow *window = _window.attachedSheet ?: _window;
  NSButton *button = MVFindControl(window.contentView, name);
  MVEmit(MVClickControl(window, button, name));
}

/// What a copy left: a window kept behind for a test copies to a board of its own, which only this can read.
- (void)pokeBoard {
  MVEmit(@{@"op": @"board", @"text": [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @""});
}

/// A row of the sidebar by what it says, scrolled to and clicked the same way.
- (void)pokeRow:(NSString *)title {
  NSUInteger at = [[_list.rows valueForKey:@"title"] indexOfObject:MVWord(title)];
  if (at == NSNotFound) return MVEmit(@{@"op": @"clicked", @"name": title, @"found": @NO});
  // a row below the sidebar's end is clicked where it stands in sight, not on whatever is drawn at its place
  [_list showRow:at];
  MVRealClick(_window, [_list pointOfRow:at]);
  MVEmit(MVClickAnswer(@{@"op": @"clicked", @"name": title, @"found": @YES}));
}

@end
