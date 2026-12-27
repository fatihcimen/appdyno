// The Network pane on an iPhone over Wi-Fi, in a window kept behind: Wi-Fi among its ways, the page that connects the
// phone with its code and its steps, how each step is ticked, the list as the first request is read whole, and in
// Turkish; what each of its controls asks of the parent; and what the page and its code cost the main thread.
#import "Choices.h"
#import "NetworkSources.h"
#import "SelfTest.h"
#import "Words.h"

static NSString *const kUrl = @"http://192.0.2.20:51234/appdyno-ca.crt?k=AAAAAAAAAAAAAAAAAAAAAA";

/// The phone's card on, with a code of that address where one is given, good for ten minutes, and the paired phone's.
static NSDictionary *onWith(NSString *_Nullable url, NSString *_Nullable paired) {
  NSMutableDictionary *phone = [@{@"on": @YES,
                                  @"addresses": @[@"192.0.2.20", @"198.51.100.4"],
                                  @"address": @"192.0.2.20",
                                  @"port": @51234,
                                  @"profile": @"appdyno – Example Mac",
                                  @"ca": @"appdyno – Example Mac"} mutableCopy];
  if (url) phone[@"url"] = url;
  if (url) phone[@"until"] = @((MVNow().timeIntervalSince1970 + 600) * 1000);
  if (paired) phone[@"paired"] = paired;
  return @{@"op": @"network", @"phone": phone};
}

static NSDictionary *offWith(NSArray<NSString *> *addresses) {
  return @{@"op": @"network",
           @"phone": @{@"on": @NO, @"addresses": addresses}};
}

static NSDictionary *stopped(NSArray<NSString *> *ways) {
  return @{@"op": @"network",
           @"capturing": @NO,
           @"ways": ways,
           @"platform": @"ios"};
}

/// A capture by appdyno's proxy with one request in its list, which came after each told before.
static NSDictionary *captured(NSDictionary *_Nullable entry) {
  static NSInteger last = 0;
  static double since = 0;
  if (!since) since = floor(MVNow().timeIntervalSince1970) * 1000 - 90000;
  NSMutableDictionary *next = [entry mutableCopy];
  next[@"id"] = @(++last);
  return @{@"op": @"network",
           @"capturing": @"proxy",
           @"own": @YES,
           @"since": @(since),
           @"ways": @[@"proxy", @"trace"],
           @"entries": next ? @[next] : @[]};
}

static NSDictionary *hostOnly(void) {
  return @{@"id": @1,
           @"method": @"CONNECT",
           @"url": @"https://shop.test",
           @"error": @"the app did not accept appdyno's certificate"};
}

static NSDictionary *readWhole(void) {
  return @{@"id": @2,
           @"method": @"GET",
           @"url": @"https://shop.test/v2/orders",
           @"status": @200,
           @"ms": @3};
}

static NSDictionary *asked(NSString *act) {
  return @{@"op": @"control", @"name": @"networkPhone", @"act": act};
}

/// Until the code shown last is drawn, or two seconds.
static void waitForQr(MVPhonePage *page) {
  MVPumpUntil(2, ^BOOL {
    return page.picture != nil;
  });
}

static void press(NSView *in, NSString *name) {
  [(NSButton *)MVFindControl(in, name) performClick:nil];
}

/// The field that says just this.
static NSTextField *_Nullable saying(NSView *in, NSString *words) {
  if ([in isKindOfClass:NSTextField.class] && [((NSTextField *)in).stringValue isEqual:words]) return (NSTextField *)in;
  for (NSView *part in in.subviews) {
    NSTextField *found = saying(part, words);
    if (found) return found;
  }
  return nil;
}

static BOOL shown(NSView *in, NSString *name, NSView *pane) {
  NSView *control = MVFindControl(in, name);
  return control && MVStands(control, pane);
}

/// Before the phone is connected: Wi-Fi is the first of its ways, and Connect the room's one button.
static void checkOff(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:stopped(@[@"trace"])];
  NSPopUpButton *way = [pane valueForKey:@"_way"];
  MVCheck(@"phone: no Wi-Fi way and no page where the parent tells of no phone, as on Android", [pane valueForKey:@"_phone"] == nil && way.numberOfItems == 1, way.itemTitles.description);
  [pane show:offWith(@[@"192.0.2.20"])];
  MVPhonePage *page = [pane valueForKey:@"_phone"];
  NSButton *begin = [pane valueForKey:@"_begin"], *bodies = [pane valueForKey:@"_bodies"];
  MVCheck(@"phone: Wi-Fi is the first way of an iPhone, and the room says what it does and that an agent can do it, with Connect iPhone", !page.stands && [way.itemTitles isEqual:(@[@"Wi-Fi", @"Trace"])] && [begin.title isEqual:@"Connect iPhone"] && begin.enabled && MVStands(begin, pane) && MVStands([pane valueForKey:@"_agent"], pane) && [[[pane valueForKey:@"_agent"] stringValue] containsString:@"“Connect my iPhone to the proxy.”"], pane.said);
  [sent removeAllObjects];
  bodies.state = NSControlStateValueOn;
  press(pane, @"networkBegin");
  MVCheck(@"phone: Connect iPhone asks the parent to listen for it", [sent.lastObject isEqual:asked(@"on")], sent.description);
  bodies.state = NSControlStateValueOff;
  press(pane, @"networkBegin");
  MVCheck(@"phone: and to keep no headers and bodies where a person wants none", [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                             @"name": @"networkPhone",
                                                                                                             @"act": @"on",
                                                                                                             @"bodies": @NO})],
          sent.description);
  bodies.state = NSControlStateValueOn;
  [pane show:offWith(@[])];
  MVCheck(@"phone: with no address of this Mac's to listen on, it says so and cannot begin", !begin.enabled && [pane.said containsString:@"This Mac has no address on a network that a phone can reach"], pane.said);
  NSMutableDictionary *failed = [offWith(@[@"192.0.2.20"])[@"phone"] mutableCopy];
  failed[@"fault"] = @"appdyno's proxy cannot listen on 192.0.2.20: permission denied";
  [pane show:@{@"op": @"network", @"phone": failed}];
  MVCheck(@"phone: where it could not listen, it says why and may be tried again", begin.enabled && [pane.said containsString:@"permission denied"], pane.said);
}

/// Its code and its steps, and what is typed on the phone.
static void checkCode(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVPhonePage *page = [pane valueForKey:@"_phone"];
  [pane show:onWith(kUrl, nil)];
  waitForQr(page);
  [pane.window layoutIfNeeded];
  NSView *room = [pane valueForKey:@"_card"], *scope = [pane valueForKey:@"_scope"];
  MVCheck(@"phone: listening, its page takes the room, with the first step to do", page.stands && MVStands(page, pane) && !MVStands(room, pane) && !MVStands(scope, pane) && [page.steps isEqual:(@[@"now", @"later", @"later", @"later"])], page.steps.description);
  NSString *said = page.said;
  BOOL names = [said containsString:@"192.0.2.20"] && [said containsString:@"51234"] && [said containsString:@"Configure Proxy › Manual, then Save"] && [said containsString:@"VPN & Device Management › appdyno – Example Mac › Install"] && [said containsString:@"turn on appdyno – Example Mac"];
  MVCheck(@"phone: it says the server, the port, and each step in the words of the iPhone's own Settings", names, said);
  CGImageRef pixels = [page.picture CGImageForProposedRect:NULL context:nil hints:nil];
  MVCheck(@"phone: its code is made off the main thread, each of its pixels one of the screen's", page.picture && page.made == 1 && page.picture.size.width > 150 && fabs(CGImageGetWidth(pixels) - 2 * page.picture.size.width) < 0.5, [NSString stringWithFormat:@"%@ of %zu pixels, %.1f ms", NSStringFromSize(page.picture.size), CGImageGetWidth(pixels), page.qrMs]);
  MVCheck(@"phone: it waits for the phone, and says how long the code is good for", [said containsString:@"Waiting for the iPhone"] && ([said containsString:@"10:00"] || [said containsString:@"9:5"]), said);
  // the same code told again, as each read of the pane tells it: drawn once
  [pane show:onWith(kUrl, nil)];
  NSString *next = [kUrl stringByReplacingOccurrencesOfString:@"AAAA" withString:@"BBBB"];
  CFAbsoluteTime began = CFAbsoluteTimeGetCurrent();
  [pane show:onWith(next, nil)];
  double took = (CFAbsoluteTimeGetCurrent() - began) * 1000;
  waitForQr(page);
  MVCheck(@"phone: a new code holds the main thread a few milliseconds at most, and is made once", page.made == 2 && page.picture && took < 8, [NSString stringWithFormat:@"%.2f ms on the main thread, %lu made", took, page.made]);
  press(page, @"networkPhoneCopyServer");
  NSString *server = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  press(page, @"networkPhoneCopyPort");
  MVCheck(@"phone: its server and its port are each copied by a click", [server isEqual:@"192.0.2.20"] && [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"51234"], server);
  [sent removeAllObjects];
  NSPopUpButton *servers = (NSPopUpButton *)MVFindControl(page, @"networkPhoneServer");
  [servers selectItemAtIndex:1];
  [servers sendAction:servers.action to:servers.target];
  MVCheck(@"phone: another address of this Mac's chosen, it listens there", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkPhone", @"act": @"on", @"address": @"198.51.100.4"})], sent.description);
  [pane show:onWith(nil, nil)];
  MVCheck(@"phone: a code spent or old gives its place to New Code", [page.said containsString:@"Settings"] && !page.picture && shown(page, @"networkPhoneFresh", pane), page.said);
  [sent removeAllObjects];
  press(page, @"networkPhoneFresh");
  press(page, @"networkPhoneOff");
  MVCheck(@"phone: New Code and Cancel each ask the parent, with nothing asked first of a phone not paired", [sent isEqual:(@[asked(@"fresh"), asked(@"off")])], sent.description);
}

/// Each step ticked as the phone is seen to have done it, and the list as the last one is.
static void checkPaired(MVNetworkPane *pane) {
  MVPhonePage *page = [pane valueForKey:@"_phone"];
  [pane show:onWith(nil, @"192.0.2.30")];
  MVCheck(@"phone: paired with no request of it yet, the step it lacks is the proxy", [page.steps isEqual:(@[@"now", @"done", @"later", @"later"])] && [page.said containsString:@"None of its requests came yet"], page.said);
  [pane show:captured(hostOnly())];
  NSView *split = [pane valueForKey:@"_split"];
  MVCheck(@"phone: a host's name alone says that the proxy is set, and the page stays for the certificate", page.stands && !MVStands(split, pane) && [page.steps isEqual:(@[@"done", @"done", @"now", @"later"])] && [page.said containsString:@"Its requests come through"], page.said);
  NSMutableDictionary *first = [readWhole() mutableCopy];
  first[@"id"] = @0;
  MVPhonePage *early = [[MVPhonePage alloc] initWithAsk:^(__unused NSString *act, __unused NSDictionary *more){}];
  [early show:onWith(nil, @"192.0.2.30")[@"phone"]];
  MVCheck(@"phone: the first request of a capture, whose number is 0, is the phone's too", [early heard:@[first] since:MVNow()] && early.trusts, early.said);
  press(page, @"networkPhoneList");
  MVCheck(@"phone: Show Requests gives the room to the list before that", !page.stands && MVStands(split, pane), nil);
  [pane choose:@"networkPhoneSteps"];
  MVCheck(@"phone: iPhone Connection… brings the page back", page.stands && MVStands(page, pane), nil);
  press(page, @"networkPhoneList");
  [pane show:offWith(@[@"192.0.2.20"])];
  [pane show:onWith(kUrl, nil)];
  [pane show:onWith(nil, @"192.0.2.30")];
  [pane show:captured(hostOnly())];
  BOOL stood = page.stands;
  [pane show:captured(readWhole())];
  MVCheck(@"phone: the first request read whole ends the steps, and the list has the room", stood && !page.stands && MVStands(split, pane) && [page.steps isEqual:(@[@"done", @"done", @"done", @"done"])], page.steps.description);
  [pane choose:@"networkPhoneSteps"];
  [pane show:captured(readWhole())];
  MVCheck(@"phone: asked for after that, the page stays till it is left", page.stands && [page.said containsString:@"HTTPS read whole"], page.said);
  press(page, @"networkPhoneList");
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"proxy", @"trace"],
               @"platform": @"ios"}];
  NSButton *begin = [pane valueForKey:@"_begin"];
  MVCheck(@"phone: paired with no capture, the room says that it is connected and that its requests fail till one starts, with Start", !page.stands && MVStands(begin, pane) && [begin.title isEqual:@"Start"] && [pane.said containsString:@"until a capture starts, they fail"] && [pane.said containsString:@" connected"] && ![pane.said containsString:@"See what goes through"], pane.said);
}

/// What a menu offers of the phone, as it opens.
static NSArray<NSString *> *offers(NSPopUpButton *foot, MVNetworkPane *pane) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSMenuItem *item in foot.itemArray)
    if (item.identifier && [pane validateMenuItem:item] && !item.hidden) [said addObject:item.title];
  return said;
}

/// Each line of the foot whole in both languages at each text size.
static void checkFootFits(MVNetworkPane *pane, NSDictionary *over) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array], *said = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES])
    for (NSNumber *text in @[@(MVPaneTextLarge), @(MVPaneTextSmall)]) {
      MVTestTurkish(turkish.boolValue);
      MVSetPaneText((MVPaneText)text.integerValue);
      [pane.home setContentSize:NSMakeSize(text.integerValue == MVPaneTextLarge ? 1700 : 1280, 720)];
      NSDictionary *agent = @{@"op": @"network",
                              @"phone": @{@"on": @NO, @"addresses": @[], @"by": @"cli", @"trusted": @YES}};
      for (NSArray<NSDictionary *> *told in @[@[onWith(nil, @"192.0.2.30"), captured(hostOnly())], @[onWith(nil, @"192.0.2.30"), captured(readWhole())], @[onWith(nil, @"192.0.2.30"), over], @[agent, captured(readWhole())]]) {
        [pane show:offWith(@[@"192.0.2.20"])];
        for (NSDictionary *one in told) [pane show:one];
        [(MVPhonePage *)[pane valueForKey:@"_phone"] leave];
        [pane layOut];
        MVPumpUntil(3, ^BOOL { return !MVPassesDue(); });
        [pane.home layoutIfNeeded];
        MVPhoneFoot<MVFitsWords> *foot = (MVPhoneFoot<MVFitsWords> *)((MVNetworkSources *)[pane valueForKey:@"_sources"]).foot;
        [said addObject:foot.shownWords ?: @"none"];
        if (!foot || !MVStands(foot, pane) || foot.cut || NSHeight(foot.frame) < 30) [cut addObject:[NSString stringWithFormat:@"%@ at %@: %.0f in %@", foot.shownWords, text, foot.needs, NSStringFromRect(foot.frame)]];
      }
    }
  MVTestTurkish(NO);
  MVSetPaneText(MVPaneTextSmall);
  MVPumpUntil(3, ^BOOL { return !MVPassesDue(); });
  MVCheck(@"phone: no line of the foot is cut in either language, at the smallest text or the largest", !cut.count && [NSSet setWithArray:said].count == 8, [NSString stringWithFormat:@"%@ of %@", cut, said]);
}

/// How the phone stands, at the sidebar's foot: by who connected it, how far it is, and whether a capture runs.
static void checkFoot(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSWindow *home = pane.home;
  NSSize was = home.contentView.frame.size;
  [home setContentSize:NSMakeSize(1280, 720)];
  MVPhonePage *page = [pane valueForKey:@"_phone"];
  MVNetworkSources *sources = [pane valueForKey:@"_sources"];
  NSString *name = page.deviceName;
  page.deviceName = @"iPhone 13 Pro Max";
  MVPhoneFoot * (^foot)(void) = ^{
    [home layoutIfNeeded];
    return (MVPhoneFoot *)sources.foot;
  };
  [pane show:offWith(@[@"192.0.2.20"])];
  [pane show:onWith(nil, @"192.0.2.30")];
  [pane show:captured(hostOnly())];
  press(page, @"networkPhoneList");
  [pane show:captured(readWhole())];
  [pane show:offWith(@[@"192.0.2.20"])];
  [pane show:onWith(nil, @"192.0.2.31")];
  MVCheck(@"phone: another phone paired while the capture runs is not told by the requests that came before it", page.stands && [page.steps isEqual:(@[@"now", @"done", @"later", @"later"])], page.steps.description);
  [pane show:captured(hostOnly())];
  press(page, @"networkPhoneList");
  MVCheck(@"phone: before its certificate is trusted, the sidebar's foot says that no HTTPS was read", pane.sourcesStand && MVStands(foot(), pane) && [foot().said isEqual:[page.deviceName stringByAppendingString:@"\nHTTPS not read yet"]], foot().said);
  [pane show:captured(readWhole())];
  NSArray *all = @[@"iPhone Connection…", @"Unpair", @"Turn Off iPhone over Wi-Fi…"];
  MVCheck(@"phone: connected, the foot says by what, and has in its menu all that may be done of it", [foot().said isEqual:[page.deviceName stringByAppendingString:@"\nConnected over Wi-Fi"]] && foot().enabled && [offers(foot(), pane) isEqual:all], [NSString stringWithFormat:@"%@ %@", foot().said, offers(foot(), pane)]);
  MVCheck(@"phone: a screen reader hears the foot whole", [foot().accessibilityLabel isEqual:[page.deviceName stringByAppendingString:@", Connected over Wi-Fi"]], foot().accessibilityLabel);
  [sent removeAllObjects];
  [pane choose:@"networkPhoneUnpair"];
  MVCheck(@"phone: Unpair in the foot's menu asks the parent", [sent isEqual:@[asked(@"unpair")]], sent.description);
  NSMutableDictionary *over = [captured(readWhole()) mutableCopy];
  [over addEntriesFromDictionary:@{@"capturing": @NO,
                                   @"was": @"proxy",
                                   @"kept": @YES}];
  [pane show:over];
  MVCheck(@"phone: with its capture over and its list left, the foot says that the phone reaches nothing, and why under the pointer", pane.sourcesStand && [foot().said hasSuffix:@"Has no network now"] && [foot().toolTip containsString:@"until a capture starts, they fail"], foot().said);
  [pane show:offWith(@[@"192.0.2.20"])];
  MVCheck(@"phone: off, the sidebar has no foot", pane.sourcesStand && !foot(), foot().said);
  [pane show:@{@"op": @"network",
               @"phone": @{@"on": @NO, @"addresses": @[@"192.0.2.20"], @"by": @"cli", @"proxied": @YES, @"trusted": @YES}}];
  [pane show:captured(readWhole())];
  MVCheck(@"phone: one an agent connected is said to be, with nothing for a person to turn off here", [foot().said hasSuffix:@"Connected by an agent"] && !foot().enabled, foot().said);
  [pane show:offWith(@[@"192.0.2.20"])];
  checkFootFits(pane, over);
  page.deviceName = name;
  [home setContentSize:was];
}

/// It is turned off with a word of what is left to do on the phone.
static void checkTurnedOff(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [sent removeAllObjects];
  [pane choose:@"networkPhoneOff"];
  MVPump(0.1);
  NSWindow *sheet = pane.window.attachedSheet;
  MVCheck(@"phone: turned off once paired, it first says where the iPhone's own proxy is turned off", [sheet.identifier isEqual:@"networkPhoneOffSheet"] && !sent.count, sheet.description);
  press(sheet.contentView, @"networkPhoneOffNow");
  MVPumpUntil(2, ^BOOL {
    return sent.count > 0;
  });
  MVCheck(@"phone: and then asks the parent to stop listening", [sent isEqual:@[asked(@"off")]], sent.description);
  [pane show:offWith(@[@"192.0.2.20"])];
  [pane show:stopped(@[@"trace"])];
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(menuChosen:) keyEquivalent:@""];
  item.identifier = @"networkPhoneSteps";
  MVCheck(@"phone: off, Wi-Fi is the way to connect it again, and the menu has nothing of it", [[pane valueForKey:@"wayNow"] isEqual:MVNetworkWifi] && ![pane validateMenuItem:item] && item.hidden, nil);
}

/// Each state's words whole at the window's least and at a wide one, in both languages.
static void checkWords(MVNetworkPane *pane) {
  MVPhonePage *page = [pane valueForKey:@"_phone"];
  NSWindow *home = pane.home;
  NSSize was = home.contentView.frame.size;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSMutableArray<NSNumber *> *beside = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSValue *size in @[[NSValue valueWithSize:NSMakeSize(760, 480)], [NSValue valueWithSize:NSMakeSize(1180, 760)]]) {
      [home setContentSize:size.sizeValue];
      for (NSDictionary *state in @[onWith(kUrl, nil), onWith(nil, nil), onWith(nil, @"Ada's iPhone 16 Pro Max")]) {
        // made anew in the language of the turn, in the first one's place
        MVPhonePage *own = [[MVPhonePage alloc] initWithAsk:^(__unused NSString *act, __unused NSDictionary *more){}];
        own.deviceName = @"iPhone 13 Pro Max";
        NSStackView *column = [pane valueForKey:@"_column"];
        page.hidden = YES;
        [column insertArrangedSubview:own atIndex:[column.arrangedSubviews indexOfObject:page]];
        [own show:state[@"phone"]];
        MVPump(0.05);
        [home layoutIfNeeded];
        MVCutWords(own, pane, cut);
        // the port on one line, whole
        NSTextField *port = saying(own, @"51234");
        if (!port || NSHeight(port.frame) > 24 || NSWidth(port.frame) + 0.5 < port.intrinsicContentSize.width) [cut addObject:NSStringFromRect(port.frame)];
        [beside addObject:@(NSWidth(own.frame))];
        [own removeFromSuperview];
      }
    }
  }
  MVTestTurkish(NO);
  [home setContentSize:was];
  MVCheck(@"phone: no word of the page is cut in either language, at the window's least or wide", !cut.count, [NSString stringWithFormat:@"%@, wide %@", cut, beside]);
}

/// What a person sees of it: before it, with its code, once paired, and with no capture; the clock is held.
void MVSweepNetworkPhone(MVNetworkPane *pane) {
  NSWindow *home = pane.home;
  [pane show:stopped(@[@"trace"])];
  [pane show:offWith(@[@"192.0.2.20"])];
  MVSweepLook(home, @"window: network iPhone over Wi-Fi, not connected");
  MVPhonePage *page = [pane valueForKey:@"_phone"];
  page.deviceName = @"iPhone 13 Pro Max";
  [pane show:onWith(kUrl, nil)];
  waitForQr(page);
  MVSweepLook(home, @"window: network iPhone over Wi-Fi, its code");
  [pane show:onWith(nil, nil)];
  MVSweepLook(home, @"window: network iPhone over Wi-Fi, its code spent");
  [pane show:onWith(nil, @"192.0.2.30")];
  [pane show:captured(hostOnly())];
  MVSweepLook(home, @"window: network iPhone over Wi-Fi, paired");
  [pane show:captured(readWhole())];
  MVSweepLook(home, @"window: network iPhone over Wi-Fi, connected");
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"proxy", @"trace"],
               @"platform": @"ios"}];
  MVSweepLook(home, @"window: network iPhone over Wi-Fi, with no capture");
  [pane show:offWith(@[@"192.0.2.20"])];
}

/// The device by the name its window has, on the page and at the foot.
static void checkNamed(void) {
  MVInspector *inspector = [[MVInspector alloc] initWithFrame:NSMakeRect(0, 0, 320, 600) target:NSApp];
  MVNetworkSide *side = [MVNetworkSide new];
  side.pane.onSend = ^(__unused NSDictionary *message) {
  };
  [inspector addSubview:side];
  inspector.deviceName = @"Test iPhone";
  [side.pane openWindow:YES];
  [side.pane show:stopped(@[@"trace"])];
  [side.pane show:onWith(kUrl, nil)];
  NSString *before = ((MVPhonePage *)[side.pane valueForKey:@"_phone"]).said;
  [side.pane show:onWith(nil, @"192.0.2.30")];
  [side.pane show:captured(readWhole())];
  NSString *foot = ((MVPhoneFoot *)[side.pane valueForKey:@"_foot"]).said;
  MVCheck(@"phone: the page and the foot name the device as its window does", [before hasPrefix:@"Connect Test iPhone\n"] && [foot hasPrefix:@"Test iPhone\n"], [NSString stringWithFormat:@"%@ | %@", before, foot]);
  [side.pane leaveHome];
}

void MVCheckNetworkPhone(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkNamed();
  checkOff(pane, sent);
  checkCode(pane, sent);
  checkPaired(pane);
  checkFoot(pane, sent);
  [pane show:onWith(nil, @"192.0.2.30")];
  checkTurnedOff(pane, sent);
  [pane show:onWith(kUrl, nil)];
  checkWords(pane);
  [pane show:offWith(@[@"192.0.2.20"])];
}

void MVCheckNetworkPhoneSpeed(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"phone speed",
                      @"look": @{@"controls": @[@"home"]}}];
  [window showPane:MVPaneNetwork];
  MVNetworkPane *pane = window.inspector.network;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:stopped(@[@"trace"])];
  [pane show:offWith(@[@"192.0.2.20"])];
  MVPump(0.2);
  NSWindow *home = pane.home;
  double came = MVShownMs(home, ^{
    [pane show:onWith(kUrl, nil)];
  });
  double paired = MVShownMs(home, ^{
    [pane show:onWith(nil, @"192.0.2.30")];
  });
  double left = MVShownMs(home, ^{
    [pane show:captured(readWhole())];
  });
  MVJudgeTime(@"speed: the iPhone's page as it comes, as the phone is paired and as the list takes its room", came < kStallMs && paired < kStallMs && left < kStallMs, [NSString stringWithFormat:@"%.1f, %.1f and %.1f ms (budget %.0f ms)", came, paired, left, kStallMs]);
  [pane openWindow:NO];
  [window.nsWindow orderOut:nil];
}
