// The hub's places: how a person comes to each, and what they are told as they do.
#import "FirstRun.h"
#import "HubParts.h"
#import "Paths.h"
#import "Place.h"
#import "Settings.h"
#import "Toast.h"
#import "Words.h"

static const double kNoteSeconds = 12, kNoteWide = 420;
/// How long a row's click is given to come through: a click posted to this process was handled up to 893 ms later on a
/// slowed Mac.
static const double kRowClickSeconds = 3;

@implementation MVHub (Places)

/// Each place's row, from the start, and its page made as it is first asked for: a pass of its own after the window came
/// in, or at once where it is chosen or told something before.
- (void)addOwnPlaces {
  __weak MVHub *weak = self;
  MVPlace * (^made)(NSArray *) = ^(NSArray *one) {
    MVPlace *place = [MVPlace new];
    place.title = MVWord(one[0]);
    place.symbol = one[1];
    place.make = one[2];
    return place;
  };
  // no place to be in, but what a person does to a phone: the + menu, the Phones section and File go to it
  _connectPlace = made(@[@"Connect a Phone", @"cable.connector", ^NSView * {
                           return weak.connectPane;
                         }]);
  NSArray *own = @[@[@"Network", @"network", ^NSView * {
                       return weak.networkPane;
                     }],
                   @[@"Tests", @"checklist", ^NSView * {
                       return weak.testsPane;
                     }],
                   @[@"AI Clients", @"sparkles", ^NSView * {
                       return weak.clientsPane;
                     }],
                   @[@"Help", @"questionmark.circle", ^NSView * {
                       return weak.helpPane;
                     }]];
  if (!_places) _places = [NSMutableArray array];
  for (NSArray *one in own) [_places addObject:made(one)];
  _networkPlace = _places[0];
  [self listPlaces];
}

- (MVConnectPane *)connectPane {
  if (_connect) return _connect;
  _connect = [MVConnectPane new];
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
  return _connect;
}

- (MVHelpPane *)helpPane {
  if (_help) return _help;
  _help = [MVHelpPane new];
  __weak MVHub *weak = self;
  _help.onPlace = ^(NSString *title) {
    [weak goTo:title];
  };
  return _help;
}

- (MVClientsPane *)clientsPane {
  if (_clients) return _clients;
  _clients = [MVClientsPane new];
  __weak MVHub *weak = self;
  _clients.onDoctor = ^(NSArray *checks) {
    [weak.helpPane showDoctor:checks];
  };
  return _clients;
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
  for (MVPlace *place in [@[_connectPlace] arrayByAddingObjectsFromArray:_places])
    if ([place.title isEqual:MVWord(title)]) return [self choosePlace:place];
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
  // what the hub says over a device is said until it is closed
  _note.identifier = MVBannerName;
  ((MVRoomView *)_room).note = _note;
  [_room addSubview:_note];
  return _note;
}

/// One sentence over the device that just came, and AI Clients a click away.
- (void)sayWhatToTry {
  NSView *note = [self standNote:@[MVText(@"Ask your AI app what is on its screen.", MVStyleBody), MVPlaceMain(@"Open AI Clients", @"noteClients", self, @selector(noteClients:))]];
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
  for (NSDictionary *device in _devices) {
    // an emulator is listed by its AVD's name while it is shut down, and by its serial once it runs
    BOOL started = [device[@"kind"] isEqual:@"emulator"] && [_lastDevice[@"kind"] isEqual:@"emulator"] && [device[@"name"] isEqual:_lastDevice[@"name"]];
    if (started || [device[@"id"] isEqual:_lastDevice[@"id"]]) _lastDevice = device;
  }
  // a page that keeps the device keeps it as it now is
  if (_placeShown && _shown) _shown = _lastDevice;
  _tests.devices = _devices;
  [self fillNetwork];
}

- (void)openPlace:(NSMenuItem *)item {
  [self goTo:item.representedObject];
}

- (BOOL)standsAt:(NSString *)title {
  for (MVPlace *place in _places)
    if ([place.title isEqual:MVWord(title)]) return _placeShown && place.view == _placeShown;
  return NO;
}

/// A device chosen in Tests: the hub's choice too, its picture kept behind the page.
- (void)placeChose:(NSDictionary *)device {
  _lastDevice = device;
  if (_placeShown == _tests) {
    _shown = device;
    BOOL here = [device[@"state"] isEqual:@"running"] && ![device[@"mirrored"] boolValue];
    [self tellChosen:here ? device[@"serial"] ?: device[@"id"] : nil];
  }
  [_tests fillDevice:device];
  [self.helpPane fillDevice:device app:MVFrontApp()];
  [self.clientsPane fillDevice:device app:MVFrontApp()];
}

/// The app in front of the device its requests name, asked as AI Clients or Help is shown: the window may have read none,
/// and a person may have opened another since. An iPhone is not asked, as that starts the helper on it, nor a device that
/// another window has or that is measured.
- (void)askFront {
  NSString *serial = _lastDevice[@"serial"] ?: _lastDevice[@"id"];
  BOOL phone = [_lastDevice[@"kind"] isEqual:@"phone"] && [_lastDevice[@"platform"] isEqual:@"ios"];
  if (!serial || phone || ![_lastDevice[@"state"] isEqual:@"running"] || [_lastDevice[@"mirrored"] boolValue] || [_tests measures:serial]) return;
  MVAskClients(@"apps", @{@"device": serial});
}

/// The one in front is named from now on. With none, the one last there stands, as long as the device has it.
- (void)heardFront:(NSDictionary *)apps {
  NSArray<NSDictionary *> *own = apps[@"own"];
  if (![own isKindOfClass:NSArray.class] || ![apps[@"of"] isEqual:_lastDevice[@"serial"] ?: _lastDevice[@"id"]]) return;
  NSString *front = apps[@"front"] ?: MVFrontAppId(), *name = nil;
  for (NSDictionary *app in own)
    if ([app[@"id"] isEqual:front]) name = app[@"name"] ?: front;
  MVNoteFrontApp(name, name ? front : nil);
  [_help fillDevice:_lastDevice app:name];
  [_clients fillDevice:_lastDevice app:name];
}

/// All a place's parent says comes by one word: each part has its own key.
- (void)showClients:(NSDictionary *)message {
  if (message[@"connect"]) return [self.connectPane show:message[@"connect"]];
  if ([message[@"update"] isKindOfClass:NSString.class]) return [self heardUpdate:message[@"update"]];
  if ([message[@"apps"] isKindOfClass:NSDictionary.class]) {
    [self heardFront:message[@"apps"]];
    return [_tests showApps:message];
  }
  if ([message[@"builds"] isKindOfClass:NSDictionary.class]) return [_tests showBuilds:message[@"builds"]];
  if ([message[@"pool"] isKindOfClass:NSDictionary.class]) return [_tests showPool:message[@"pool"]];
  if ([message[@"results"] isKindOfClass:NSDictionary.class]) return [_tests showResults:message[@"results"]];
  if (!message[@"run"]) {
    [self welcomeHeard:message];
    // the welcome asks for the clients too: their page is made as it is first wanted
    return [_clients ?: self.welcomePage ? nil
                                         : self.clientsPane show:message];
  }
  // a report written is a file Open… opens: its tip may come
  if ([message[@"run"][@"file"] length]) {
    MVFirstRunMeet(@"madeFile");
    [self offerTip];
  }
  [_tests heard:message[@"run"]];
  [self.connectPane heard:message[@"run"]];
  [_clients heardRun:message[@"run"]];
  [self welcomeHeard:message];
  [MVSettings.shared heardRun:message[@"run"]];
}

/// `⌘?`, from the first that answers, which is the hub, as its window's delegate.
- (void)openHelp:(id)sender {
  [self choosePlace:_places.lastObject];
}

/// A control where it stands, for a test: scrolled to, then clicked through the window's own hit testing, as a mouse's.
- (void)pokeClick:(NSString *)name {
  // a sheet holds the window's clicks while it stands, as it does a person's
  NSWindow *window = _window.attachedSheet ?: _window;
  // a field as well as a button, as in a device's window
  NSView *button = MVFindControl(window.contentView, name) ?: MVViewNamed(window.contentView, name);
  NSMenuItem *item = button ? nil : MVFindMenuItem(window.contentView, name);
  MVEmit(item ? MVChooseItem(item, name) : MVClickControl(window, button, name));
}

/// What a copy left: a window kept behind for a test copies to a board of its own, which only this can read.
- (void)pokeBoard {
  MVEmit(@{@"op": @"board", @"text": [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @""});
}

/// Whether the row is the one chosen, said once it is or once its click has had the time to come through, `done` first.
static void answerRow(MVList *_Nullable list, NSString *identity, NSString *title, NSDate *until, void (^done)(void)) {
  BOOL chosen = [list.selected.identity isEqual:identity];
  if (chosen || until.timeIntervalSinceNow <= 0) {
    done();
    return MVEmit(MVClickAnswer(@{@"op": @"clicked",
                                  @"name": title,
                                  @"found": @YES,
                                  @"chosen": @(chosen)}));
  }
  __weak MVList *weak = list;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.02 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    answerRow(weak, identity, title, until, done);
  });
}

/// A row of the sidebar by what it says, scrolled to and clicked the same way. The answer says whether the click chose
/// it: a click the window took no part of answered found all the same, and a test went on as if it had chosen.
- (void)pokeRow:(NSString *)title {
  MVList *list = [[_placeList.rows valueForKey:@"title"] containsObject:MVWord(title)] ? _placeList : _list;
  NSUInteger at = [[list.rows valueForKey:@"title"] indexOfObject:MVWord(title)];
  if (at == NSNotFound) return MVEmit(@{@"op": @"clicked", @"name": title, @"found": @NO});
  // a row below the sidebar's end is clicked where it stands in sight, not on whatever is drawn at its place
  [list showRow:at];
  // a person's click makes the window key before its table sees it, and a table chooses no row on a click in a window
  // that is not: a test's window, which is never key, poses as key until its row's click is answered
  // shortcut: a row chosen already is answered before its click comes through, which then lands with no pose; wait for
  // the click itself once a test clicks a chosen row for what that click does
  MVOffscreenWindow *window = _window;
  BOOL pose = !window.poses;
  window.poses = YES;
  MVRealClick(window, [list pointOfRow:at]);
  answerRow(list, list.rows[at].identity, title, [NSDate dateWithTimeIntervalSinceNow:kRowClickSeconds], ^{
    if (pose) window.poses = NO;
  });
}

@end
