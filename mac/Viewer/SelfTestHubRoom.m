// What the hub's window and its room say of what stands in them: a title that is the place's own, a room with nothing to
// choose from, and what VoiceOver hears as a device comes or goes.
#import "HubParts.h"
#import "Peers.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

static NSArray *bothKinds(void) {
  return @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}];
}

static NSString *barName(MVHub *hub) {
  return [[[hub valueForKey:@"_bare"] valueForKey:@"_name"] stringValue];
}

/// The hub's window is called what it shows, wherever AppKit says its name, and the app's other windows hear it as it turns.
static void checkTitles(void) {
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  MVCheck(@"title: with nothing chosen the window and its bar are called by what it lists, not by the app", [window.title isEqual:MVWord(@"Devices")] && [barName(hub) isEqual:MVWord(@"Devices")], [NSString stringWithFormat:@"“%@”, bar “%@”", window.title, barName(hub)]);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL own = YES;
  for (NSString *place in @[@"Help", @"Goals", @"Tools", @"AI Clients", @"Connect a Phone"]) {
    [hub goTo:place];
    NSString *heard = [[MVPeers.shared valueForKey:@"_said"] objectForKey:@"title"];
    own = own && [window.title isEqual:MVWord(place)] && [heard isEqual:MVWord(place)];
    [said addObject:[NSString stringWithFormat:@"“%@” heard as “%@”", window.title, heard]];
  }
  [hub openWelcome:nil];
  own = own && [window.title isEqual:MVWord(@"Welcome")];
  [said addObject:window.title];
  MVCheck(@"title: a place names the window, and the app's other windows hear it", own, [said componentsJoinedByString:@", "]);
  [hub skipWelcome:nil];
  [hub show:@{@"devices": @[MVHubDevice(@"iPhone 17 Pro (iOS 27.2)", @"simulator", @"stopped")],
              @"kinds": bothKinds()}];
  [hub choose:@"iPhone 17 Pro (iOS 27.2)"];
  MVCheck(@"title: a device shut down names the window, as one that runs does", [window.title isEqual:@"iPhone 17 Pro"], window.title);
  [window orderOut:nil];
}

/// A device that left its room gives the window's name back to what the hub shows.
static void checkTitleLeft(void) {
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": @[MVHubDevice(@"sim", @"simulator", @"running")],
              @"kinds": bothKinds()}];
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"sim"}];
  [room setStatus:@{@"state": @"live"}];
  [room useToolbar];
  NSString *live = window.title;
  [room leave];
  NSString *left = window.title;
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  MVCheck(@"title: a device that leaves the room leaves the window the name of what the hub shows", [live isEqual:@"sim"] && [left isEqual:@"sim"] && [window.title isEqual:MVWord(@"Devices")], [@[live, left, window.title] componentsJoinedByString:@", "]);
  MVTapEmits(nil);
  [window orderOut:nil];
}

/// With no device listed the room tells of making one, not of a list with nothing in it, and offers no pane of nothing.
static void checkNoDevices(void) {
  MVHub *hub = MVOpenHub(NO);
  NSString * (^words)(void) = ^NSString * {
    return [NSString stringWithFormat:@"%@ | %@", [[hub valueForKey:@"_name"] stringValue], [[hub valueForKey:@"_about"] stringValue]];
  };
  BOOL (^switchHidden)(void) = ^BOOL {
    for (NSToolbarItem *item in ((MVRoomView *)hub.room).bare.items)
      if ([item.itemIdentifier isEqual:@"inspector"]) return [[item valueForKey:@"hidden"] boolValue];
    return YES;
  };
  // one that stands open keeps the way to shut it
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  BOOL openHidden = switchHidden();
  ((MVRoomView *)hub.room).slot.item.collapsed = YES;
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  NSString *none = words();
  BOOL noneHidden = switchHidden();
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator",
                            @"waiting": @YES}]}];
  NSString *asking = words();
  [hub show:@{@"devices": @[MVHubDevice(@"off", @"simulator", @"stopped")],
              @"kinds": bothKinds()}];
  NSString *some = words();
  BOOL someHidden = switchHidden();
  NSString *choose = [NSString stringWithFormat:@"%@ | %@", MVWord(@"Choose a Device"), MVWord(@"Start a simulator or an emulator in the list, or connect a phone.")];
  MVCheck(@"room: with no device listed it says there is none yet and how one comes; a list still being asked for, or with one in it, is chosen from", [none isEqual:([NSString stringWithFormat:@"%@ | %@", MVWord(@"No Devices Yet"), MVWord(@"Make a simulator or an emulator, or connect a phone.")])] && [asking isEqual:choose] && [some isEqual:choose], [@[none, asking, some] componentsJoinedByString:@" / "]);
  if (@available(macOS 15, *)) MVCheck(@"room: with no device listed the bar has no switch for an Inspector of nothing, and has it back with one", !openHidden && noneHidden && !someHidden, nil);
  NSSearchField *search = [hub valueForKey:@"_search"];
  MVCheck(@"room: the sidebar's search is called what the Edit menu calls it", [search.placeholderString isEqual:MVWord(@"Search Devices")] && [search.accessibilityLabel isEqual:search.placeholderString], search.placeholderString);
  [hub.room.window orderOut:nil];
}

/// A simulator or an emulator is shut down or started; a phone is unplugged or connected: VoiceOver hears which.
static void checkMoved(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray<NSString *> *said = [NSMutableArray array], *want = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSString *kind in @[@"simulator", @"emulator", @"phone"]) {
      NSArray *up = @[MVHubDevice(@"Pro, 17", kind, @"running")];
      BOOL phone = [kind isEqual:@"phone"];
      [hub show:@{@"devices": @[],
                  @"kinds": bothKinds()}];
      [hub show:@{@"devices": up, @"kinds": bothKinds()}];
      [said addObject:MVLastAnnounced() ?: @"none"];
      [want addObject:MVFormat(phone ? @"%@ connected" : @"%@ started", @[@"Pro, 17"])];
      [hub show:@{@"devices": @[],
                  @"kinds": bothKinds()}];
      [said addObject:MVLastAnnounced() ?: @"none"];
      [want addObject:MVFormat(phone ? @"%@ unplugged" : @"%@ shut down", @[@"Pro, 17"])];
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"voiceover: a simulator or an emulator that comes or goes is said to start or shut down, a phone to be connected or unplugged, whatever its name holds", [said isEqual:want], [NSString stringWithFormat:@"%@, for %@", [said componentsJoinedByString:@" / "], [want componentsJoinedByString:@" / "]]);
  [hub.room.window orderOut:nil];
}

void MVCheckHubRoom(void) {
  checkTitles();
  checkTitleLeft();
  checkNoDevices();
  checkMoved();
}
