// The places' own list, under the devices' and out of its scroll, and Network, the one of them that is a device's window
// once a device was chosen.
#import "HubNetwork.h"
#import "HubParts.h"
#import "List.h"
#import "Network.h"
#import "Passes.h"
#import "Words.h"

/// How many of those shut down are offered where none runs, as in the empty room.
static const NSUInteger kMostOff = 4;

@implementation MVHub (PlaceList)

- (void)makePlaceList {
  _placeList = [[MVList alloc] initWithFrame:NSZeroRect];
  [_placeList useSidebarStyle];
  __weak MVHub *weak = self;
  _placeList.onSelect = ^(MVRow *row) {
    [weak chose:row];
  };
  // one the arrows stand on is chosen already as a click comes, which then changes no choice
  _placeList.onClickChosen = ^(MVRow *row) {
    if (row.opens) [weak chose:row];
  };
  ((MVKeyTable *)_list.documentView).accessibilityLabel = MVWord(@"Devices");
  ((MVKeyTable *)_placeList.documentView).accessibilityLabel = MVWord(@"Workspace");
  [_list goOnTo:_placeList];
}

- (void)listPlaces {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  [_places enumerateObjectsUsingBlock:^(MVPlace *place, NSUInteger at, __unused BOOL *stop) {
    MVRow *row = [MVRow new];
    row.title = place.title;
    row.detail = @"";
    row.symbol = place.symbol;
    row.tint = MVAccent();
    row.key = [NSString stringWithFormat:@"%@%lu", MVPlaceKey, (unsigned long)at];
    row.low = YES;
    row.opens = place == self->_networkPlace;
    if ([self opensWindow:row]) {
      row.dot = MVQuietColor();
      row.dotShape = @"arrow.up.forward";
      row.shaped = YES;
      row.help = row.says = MVWord(@"Opens in its own window");
    }
    [rows addObject:row];
  }];
  _placeList.rows = rows;
  [_placeList standWhole];
  _saysWindow = self.networkOpens;
}

- (void)sayWhatOpens {
  if (_placeList && _saysWindow != self.networkOpens) [self listPlaces];
}

/// One row is chosen over the two lists, or none, and the keyboard goes on from it where one of them has it.
- (void)markKey:(nullable NSString *)key scrolls:(BOOL)scrolls {
  BOOL place = [key hasPrefix:MVPlaceKey];
  MVList *list = place ? _placeList : _list, *other = place ? _list : _placeList;
  if (_window.firstResponder == other.documentView) [_window makeFirstResponder:list.documentView];
  _marks = YES;
  [other selectKey:nil];
  [list selectKey:[[list.rows valueForKey:@"key"] containsObject:key ?: @""] ? key : nil scrolls:scrolls];
  _marks = NO;
}

/// The device chosen last, while it runs and has no window of its own: a page that let it go has it back for its window.
- (nullable NSDictionary *)networkDevice {
  NSDictionary *last = [self deviceKeyed:_lastDevice[@"id"]];
  return [last[@"state"] isEqual:@"running"] && ![last[@"mirrored"] boolValue] && !last[@"need"] ? last : nil;
}

/// Network is a window and not a page, whatever the room shows: a row that was the one beside a device and the other on a
/// page beside it could not be known by what it did last.
- (BOOL)networkOpens {
  return [self holder] || self.networkDevice;
}

- (BOOL)opensWindow:(MVRow *)row {
  return row.opens && self.networkOpens;
}

- (BOOL)openNetworkHere {
  MVWindow *holder = [self holder];
  if (holder) [holder.inspector.network openWindowThen:nil];
  else if (self.networkDevice) [self networkOn:self.networkDevice[@"id"]];
  else return NO;
  return YES;
}

- (void)openNetworkWaiting {
  NSDictionary *waits = _networkWaits;
  if (!waits || ![self holder]) return;
  _networkWaits = nil;
  // an emulator that starts runs under its serial, and is told by its AVD's name
  BOOL emulator = [waits[@"kind"] isEqual:@"emulator"] && [_shown[@"name"] isEqual:waits[@"name"]];
  if (emulator || [_shown[@"id"] isEqual:waits[@"id"]]) [self openNetworkHere];
}

- (MVNetworkPlace *)networkPane {
  if (_network) return _network;
  _network = [[MVNetworkPlace alloc] initWithOpener:self];
  __weak MVHub *weak = self;
  _network.onRow = ^(NSString *key) {
    [weak networkOn:key];
  };
  [self fillNetwork];
  return _network;
}

/// What runs, but for one in a window of its own, whose requests are that window's; where none does, what can be started.
- (void)fillNetwork {
  if (!_network) return;
  NSMutableArray<MVRow *> *up = [NSMutableArray array], *off = [NSMutableArray array];
  for (NSDictionary *device in _devices) {
    if (device[@"need"] || [device[@"mirrored"] boolValue]) continue;
    BOOL runs = [device[@"state"] isEqual:@"running"];
    MVRow *row = MVListedRow(device);
    row.button = runs ? @"Open" : @"Start";
    [runs ? up : off addObject:row];
  }
  if (!up.count && !off.count) {
    MVRow *none = [MVRow new];
    none.title = MVWord(@"No Devices Yet");
    none.detail = MVWord(@"Make a simulator or an emulator, or connect a phone.");
    none.symbol = @"cable.connector";
    none.button = @"Connect a Phone";
    none.key = MVPhoneKey;
    [off addObject:none];
  }
  [_network listDevices:up.count ? up : [off subarrayWithRange:NSMakeRange(0, MIN(off.count, kMostOff))]];
}

- (void)networkOn:(NSString *)key {
  if ([key isEqual:MVPhoneKey]) return [self connectPhone:nil];
  NSDictionary *device = [self deviceKeyed:key];
  if (!device) return;
  [self showDevice:device];
  _networkWaits = device;
  if (![device[@"state"] isEqual:@"running"]) return [self start:device];
  // one that stands already has no bar to take
  [self openNetworkWaiting];
}

@end
