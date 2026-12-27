// The Network pane on an iPhone that connects over Wi-Fi: Wi-Fi among its ways to capture, the page that connects the
// phone in the list's place, and what a person does of it from the page, the More menu and the toolbar. Its capture
// begins by itself as the phone is paired, so that nothing is left to start. Nothing here sets anything on the phone.
#import "NetworkPane.h"
#import "Place.h"
#import "Toast.h"
#import "Updates.h"
#import "Words.h"

NSString *const MVNetworkWifi = @"wifi";

@implementation MVNetworkPane (Phone)

/// The parent tells of a phone for an iPhone alone; its page is made then, and stands where there is something to do.
- (void)showPhone:(NSDictionary *)phone {
  if (!_phone) {
    __weak MVNetworkPane *weak = self;
    _phone = [[MVPhonePage alloc] initWithAsk:^(NSString *act, NSDictionary *more) {
      [weak phoneAsks:act more:more];
    }];
    [_column insertArrangedSubview:_phone atIndex:[_column.arrangedSubviews indexOfObject:_cardPlace] + 1];
  }
  [_phone show:[phone isKindOfClass:NSDictionary.class] ? phone : @{}];
  [self fillWays];
  [self hearPhone];
  [self layOut];
}

/// The ways the device has, with Wi-Fi before them on an iPhone till one is paired: from then on it is the proxy's.
- (void)fillWays {
  if (!_waysTold) return;
  BOOL joins = _phone && ![_waysTold containsObject:@"proxy"];
  NSArray<NSString *> *ways = joins ? [@[MVNetworkWifi] arrayByAddingObjectsFromArray:_waysTold] : _waysTold;
  if ([ways isEqual:_ways]) return;
  _ways = ways;
  MVNetworkFillWays(_way, _ways, _proxy);
}

- (nullable NSString *)wayNow {
  return _ways.count ? _ways[(NSUInteger)MAX(0, _way.indexOfSelectedItem)] : nil;
}

/// What the list says of the phone: any request says that its proxy is set, and an HTTPS one read whole that it trusts
/// the certificate, which ends the page.
- (void)hearPhone {
  if (!_phone.paired || !_own) return;
  BOOL whole = NO;
  for (NSDictionary *e in _told) {
    if (![e isKindOfClass:NSDictionary.class] || [e[@"method"] isEqual:@"CONNECT"]) continue;
    whole = [e[@"url"] isKindOfClass:NSString.class] && [e[@"url"] hasPrefix:@"https:"];
    if (whole) break;
  }
  if ([_phone heard:_told.count > 0 whole:whole]) MVToast(_home, MVWord(@"iPhone connected"), nil, nil);
}

- (BOOL)connects {
  return _phone.stands && !_har && !_onRules && !_detailView.writes;
}

/// Connect: this Mac listens, with headers and bodies kept unless a person wants none; where it does already, its page.
- (void)connectPhone {
  if (_phone.listens) {
    [_phone open];
    return [self layOut];
  }
  [self askPhone:@"on" more:_bodies.state == NSControlStateValueOn ? nil : @{@"bodies": @NO}];
}

- (void)askPhone:(NSString *)act more:(nullable NSDictionary *)more {
  NSMutableDictionary *message = [@{@"op": @"control", @"name": @"networkPhone", @"act": act} mutableCopy];
  if (more) [message addEntriesFromDictionary:more];
  MVPaneSend(self, message);
}

- (void)phoneAsks:(NSString *)act more:(nullable NSDictionary *)more {
  if ([act isEqual:@"list"]) {
    [_phone leave];
    return [self layOut];
  }
  if ([act isEqual:@"off"] && _phone.paired) return [self askPhoneOff];
  [self askPhone:act more:more];
}

/// A phone whose proxy still names this Mac reaches nothing once it stops listening: said before, with where it is set.
- (void)askPhoneOff {
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(@"Turn off iPhone over Wi-Fi?");
  alert.informativeText = MVWord(@"Turn its proxy off on the iPhone too: Settings › Wi-Fi › ⓘ › Configure Proxy › Off. Until then its apps reach nothing over this Wi-Fi. The certificate goes with its profile: Settings › General › VPN & Device Management › Remove Profile.");
  [alert addButtonWithTitle:MVWord(@"Turn Off")].identifier = @"networkPhoneOffNow";
  MVAlertCancel(alert, @"networkPhoneOffCancel");
  alert.window.identifier = @"networkPhoneOffSheet";
  __weak MVNetworkPane *weak = self;
  void (^then)(NSModalResponse) = ^(NSModalResponse chosen) {
    if (chosen == NSAlertFirstButtonReturn) [weak askPhone:@"off" more:nil];
  };
  if (self.window) [alert beginSheetModalForWindow:self.window completionHandler:then];
}

/// The More menu's: the page again, a new code, and the end of it.
- (BOOL)validPhone:(NSMenuItem *)item {
  item.hidden = !_phone.listens;
  if ([item.identifier isEqual:@"networkPhoneSteps"]) return _phone.listens && !_phone.stands;
  return _phone.listens;
}

- (void)phoneChosen:(NSString *)name {
  if ([name isEqual:@"networkPhoneSteps"]) [self connectPhone];
  else [self phoneAsks:@"off" more:nil];
}

@end
