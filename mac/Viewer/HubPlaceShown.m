// A place chosen in the sidebar: its page in the room where a device would stand, and the way back from it.
#import "HubParts.h"
#import "Window.h"
#import "Words.h"

static const double kPlaceSeconds = 0.18;

@implementation MVHub (PlaceShown)

- (void)addPlace:(MVPlace *)place {
  if (!_places) _places = [NSMutableArray array];
  [_places addObject:place];
  [self listPlaces];
}

/// A place stands where a device would, so what stood there ends as it would for another device. It has no use for an
/// Inspector, which comes back with the next device.
- (void)choosePlace:(MVPlace *)place {
  if (place == _networkPlace && [self openNetworkHere]) return [self markChosen];
  _networkWaits = nil;
  _recordWaits = nil;
  if (place.view == _placeShown) return;
  _placeByItself = NO;
  NSSplitViewItem *inspector = ((MVRoomView *)_room).slot.item;
  // Help is asked for over the pane a person has open, and leads with it: another page is none of the Inspector's
  NSInteger open = !_placeShown && self.holder && !inspector.collapsed ? self.holder.inspector.chosen : -1;
  if (!_placeShown) _inspectorWasOpen = !inspector.collapsed;
  // a page no row names, as the welcome
  NSUInteger listed = [_places indexOfObject:place];
  // Goals, Help and Network act on the device chosen: it stays, its picture and its pair behind the page, and behind the welcome.
  // Tools and the rest let it go, and another tool's UI test may drive it then. Each page stands under the hub's own bar,
  // however it was reached: the bar follows what the sidebar has chosen, and a device's comes back with the device
  if (place.view == _goals || place.view == _tests || place.view == _help || place == _networkPlace || (listed == NSNotFound && place != _connectPlace)) [self leavePlaceFor:nil];
  else [self showDevice:nil];
  _window.toolbar = ((MVRoomView *)_room).bare;
  [self sayTitle:place.title];
  inspector.collapsed = YES;
  [_bare hideInspectorSwitch:YES];
  if (((MVRoomView *)_room).gone == place.view) ((MVRoomView *)_room).gone = nil;
  _placeShown = place.view;
  _placeKey = place == _connectPlace ? MVPhoneKey : listed == NSNotFound ? nil
                                                                         : [NSString stringWithFormat:@"%@%lu", MVPlaceKey, (unsigned long)listed];
  ((MVRoomView *)_room).place = _placeShown;
  // its page comes in the pass after the room makes way for it: with the Inspector shut in one, Help's held it past a hitch
  NSView *page = _placeShown;
  MVInPasses(@[^{
                 if (self->_placeShown != page) return;
                 // one left a moment ago may still stand, hidden
                 page.hidden = NO;
                 if (page.superview != self->_room) [self->_room addSubview:page];
                 // a backdrop fades as a device's would; a person who asked for less motion has a cut
                 page.wantsLayer = YES;
                 MVFade(page.layer, 0, 1, kPlaceSeconds);
               },
               ^{
                 // a row under the fold is scrolled to last: those that come with it held the first pass past a hitch
                 [self markChosen];
               }]);
  // a page no row names keeps the device's row chosen, as the device stays behind it
  [self markChosenScrolling:NO];
  // a place says its own name, large, at the head of its page
  [_bare setName:@"" about:nil];
  ((MVRoomView *)_room).backdrop.ground = MVGroundPage;
  [_help fillDevice:_lastDevice app:MVFrontApp()];
  if (place.view == _help) [_help fillOpen:open];
  [_clients fillDevice:_lastDevice app:MVFrontApp()];
  [_tools fillDevice:_lastDevice];
  [_goals fillDevice:_lastDevice];
  [_tests fillDevice:_lastDevice];
}

- (void)leavePlaceFor:(nullable NSDictionary *)device {
  if (!_placeShown) return;
  // hidden in this pass and taken out in one of its own, after the pass a device chosen puts back its Inspector's pane in:
  // taken out at once, Tools' page held the pass that brings a device back 30 ms more
  NSView *page = _placeShown;
  MVRoomView *room = (MVRoomView *)_room;
  room.gone = page;
  page.hidden = YES;
  __weak MVHub *weak = self;
  MVInPasses(@[^{},
               ^{
                 if (room.gone == page) room.gone = nil;
                 if (weak.placeShown != page) [page removeFromSuperview];
               }]);
  _placeShown = nil;
  _placeKey = nil;
  ((MVRoomView *)_room).place = nil;
  _room.needsLayout = YES;
  ((MVRoomView *)_room).backdrop.ground = MVGroundStage;
  [_bare hideInspectorSwitch:NO];
  if (device && _inspectorWasOpen) ((MVRoomView *)_room).slot.item.collapsed = NO;
  // the device a page kept, back under its own bar
  if (device && [(device[@"serial"] ?: device[@"id"]) isEqual:_chosen]) [(MVWindow *)room.holder useToolbar];
}

- (nullable NSView *)placeShown {
  return _placeShown;
}

@end
