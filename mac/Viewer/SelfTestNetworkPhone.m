// The Network pane's iPhone over Wi-Fi card, in a window kept behind: off, on with its QR, paired, its code spent, while
// a capture runs, and in Turkish; what each of its controls asks of the parent; and what its QR costs the main thread.
#import "NetworkPane.h"
#import "SelfTest.h"
#import "Words.h"

static NSString *const kUrl = @"http://192.0.2.20:51234/appdyno-ca.crt?k=AAAAAAAAAAAAAAAAAAAAAA";

/// The card on, with a QR of that address where one is given, and the paired phone's where given.
static NSDictionary *onWith(NSString *_Nullable url, NSString *_Nullable paired) {
  NSMutableDictionary *phone = [@{@"on": @YES,
                                  @"addresses": @[@"192.0.2.20", @"198.51.100.4"],
                                  @"address": @"192.0.2.20",
                                  @"port": @51234,
                                  @"profile": @"appdyno – Example Mac",
                                  @"ca": @"appdyno device 1a2b3c4d"} mutableCopy];
  if (url) phone[@"url"] = url;
  if (paired) phone[@"paired"] = paired;
  return @{@"op": @"network", @"phone": phone};
}

static NSDictionary *asked(NSString *act) {
  return @{@"op": @"control", @"name": @"networkPhone", @"act": act};
}

/// Whether two views stand with the same left and right edges, within half a point.
static BOOL sameEdges(NSView *one, NSView *other) {
  NSRect a = [one convertRect:one.bounds toView:nil], b = [other convertRect:other.bounds toView:nil];
  return fabs(NSMinX(a) - NSMinX(b)) < 0.5 && fabs(NSMaxX(a) - NSMaxX(b)) < 0.5;
}

/// Until the QR of the code shown last is drawn, or two seconds.
static void waitForQr(MVPhoneCard *card) {
  for (int i = 0; i < 40 && !card.qr; i++) MVPump(0.05);
}

void MVCheckNetworkPhone(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"trace"],
               @"platform": @"ios"}];
  MVCheck(@"phone: no card where the parent tells of none, as on Android", [pane valueForKey:@"_phone"] == nil, nil);
  [pane show:@{@"op": @"network",
               @"phone": @{@"on": @NO, @"addresses": @[@"192.0.2.20"]}}];
  MVPhoneCard *card = [pane valueForKey:@"_phone"];
  NSSwitch *toggle = [card valueForKey:@"_switch"];
  NSView *where = [card valueForKey:@"_where"], *qrRow = [card valueForKey:@"_qrRow"];
  MVCheck(@"phone: off, it says what it does and offers its switch, and nothing listens", MVStands(card.view, pane) && toggle.state == NSControlStateValueOff && toggle.enabled && [card.said containsString:MVWord(@"While it is on, this Mac listens on its network")] && where.isHiddenOrHasHiddenAncestor && qrRow.isHiddenOrHasHiddenAncestor && card.made == 0, card.said);
  MVLook(window, @"phone-off");
  [sent removeAllObjects];
  toggle.state = NSControlStateValueOn;
  [toggle sendAction:toggle.action to:toggle.target];
  MVCheck(@"phone: its switch asks the parent to turn it on", [sent.lastObject isEqual:asked(@"on")], [sent.lastObject description]);
  [pane show:onWith(kUrl, nil)];
  waitForQr(card);
  NSPopUpButton *servers = [card valueForKey:@"_servers"];
  NSString *said = card.said;
  BOOL steps = [said containsString:MVFormat(@"Settings, General, VPN & Device Management: %@, Install.", @[@"appdyno – Example Mac"])] && [said containsString:MVFormat(@"Settings, General, About, Certificate Trust Settings: full trust for %@.", @[@"appdyno device 1a2b3c4d"])] && [said containsString:@"Configure Proxy, Manual"] && [said containsString:@"Remove Profile"];
  MVCheck(@"phone: on, it names its server, offers a choice where this Mac has two addresses, its port, the steps by the profile's and the CA's names, and the address the QR holds in its tooltip", [servers.itemTitles isEqual:(@[@"192.0.2.20", @"198.51.100.4"])] && [servers.titleOfSelectedItem isEqual:@"192.0.2.20"] && MVStands(servers, pane) && [said containsString:@"51234"] && [[[card valueForKey:@"_qr"] toolTip] isEqual:kUrl] && steps, said);
  CGImageRef pixels = [card.qr CGImageForProposedRect:NULL context:nil hints:nil];
  MVCheck(@"phone: its QR is made off the main thread, every module whole at twice its size", card.qr && card.made == 1 && card.qr.size.width == 148 && CGImageGetWidth(pixels) >= 296 && MVStands(qrRow, pane), [NSString stringWithFormat:@"%.2f ms, the first, CoreImage's start in it", card.qrMs]);
  MVLook(window, @"phone-on");
  // the same code told again, as each read of the pane tells it: drawn once
  [pane show:onWith(kUrl, nil)];
  NSString *next = [kUrl stringByReplacingOccurrencesOfString:@"AAAA" withString:@"BBBB"];
  CFAbsoluteTime began = CFAbsoluteTimeGetCurrent();
  [pane show:onWith(next, nil)];
  double shown = (CFAbsoluteTimeGetCurrent() - began) * 1000;
  waitForQr(card);
  MVCheck(@"phone: a new code's QR holds the main thread under 2 ms, and is made once a code", card.made == 2 && card.qr && shown < 2, [NSString stringWithFormat:@"%.2f ms on the main thread, %.2f ms to make it off it", shown, card.qrMs]);
  [sent removeAllObjects];
  [servers selectItemAtIndex:1];
  [servers sendAction:servers.action to:servers.target];
  MVCheck(@"phone: another address chosen turns it on there", [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkPhone", @"act": @"on", @"address": @"198.51.100.4"})], [sent.lastObject description]);
  [pane show:onWith(nil, @"192.0.2.30")];
  NSButton *unpair = MVFindControl(card.view, @"networkPhoneUnpair"), *fresh = MVFindControl(card.view, @"networkPhoneFresh");
  NSView *paired = [card valueForKey:@"_paired"], *toggled = [card valueForKey:@"_switch"];
  // one line: whom, Unpair and the switch side by side, as laid out
  [card.view.window layoutIfNeeded];
  BOOL line = fabs(NSMidY([paired convertRect:paired.bounds toView:nil]) - NSMidY([toggled convertRect:toggled.bounds toView:nil])) < 2 && fabs(NSMidY([unpair convertRect:unpair.bounds toView:nil]) - NSMidY([toggled convertRect:toggled.bounds toView:nil])) < 2;
  MVCheck(@"phone: paired, it folds to one line of whom it paired, Unpair and its switch, and says the phone has no network through it while no capture runs", card.folded && line && [card.said containsString:MVFormat(@"Paired: %@", @[@"192.0.2.30"])] && [card.said containsString:MVWord(@"While no capture runs, the iPhone's requests through this Mac fail: start one above, or turn its proxy off.")] && qrRow.isHiddenOrHasHiddenAncestor && where.isHiddenOrHasHiddenAncestor && MVStands(unpair, pane) && fresh.isHiddenOrHasHiddenAncestor, card.said);
  MVLook(window, @"phone-paired");
  NSView *drawn = [card valueForKey:@"_card"], *start = [pane valueForKey:@"_card"];
  MVCheck(@"phone: under the card that starts a capture, its edges under that card's, in the middle", MVStands(start, pane) && sameEdges(drawn, start), [NSString stringWithFormat:@"%@ under %@", NSStringFromRect([drawn convertRect:drawn.bounds toView:nil]), NSStringFromRect([start convertRect:start.bounds toView:nil])]);
  // a phone's name too long for its line: cut short on it, whole in its tooltip, the card's own words and Unpair whole
  NSString *longName = @"Ada Lovelace's iPhone 16 Pro Max, the one on the desk by the window";
  [pane show:onWith(nil, longName)];
  [pane.window layoutIfNeeded];
  NSTextField *pairedField = (NSTextField *)paired;
  BOOL shortened = pairedField.intrinsicContentSize.width > NSWidth(pairedField.frame) + 0.5;
  MVCheck(@"phone: a paired name too long for its line is cut short there and whole in its tooltip, Unpair beside it", shortened && [pairedField.toolTip isEqual:MVFormat(@"Paired: %@", @[longName])] && MVStands(unpair, pane) && sameEdges(drawn, start), [NSString stringWithFormat:@"%@ in %.0f of %.0f", pairedField.toolTip, NSWidth(pairedField.frame), pairedField.intrinsicContentSize.width]);
  [pane show:onWith(nil, @"192.0.2.30")];
  [window pokeClick:@"networkPhoneDetails"];
  MVPump(0.1);
  MVCheck(@"phone: its details, clicked open, show where it listens and a new QR in place of the QR, and stay open as it is told again", !card.folded && MVStands(where, pane) && MVStands(fresh, pane), nil);
  [pane show:onWith(nil, @"192.0.2.30")];
  BOOL stays = !card.folded;
  [window pokeClick:@"networkPhoneDetails"];
  MVPump(0.1);
  MVCheck(@"phone: and fold again", stays && card.folded, nil);
  [window pokeClick:@"networkPhoneDetails"];
  MVPump(0.1);
  [sent removeAllObjects];
  [window pokeClick:@"networkPhoneUnpair"];
  [window pokeClick:@"networkPhoneFresh"];
  MVPump(0.1);
  MVCheck(@"phone: Unpair and New QR each ask the parent", [sent isEqual:(@[asked(@"unpair"), asked(@"fresh")])], sent.description);
  [pane show:onWith(nil, nil)];
  MVCheck(@"phone: a code spent or old says so, with New QR", [card.said containsString:MVWord(@"This QR has expired. Make a new one to pair the iPhone.")] && MVStands(fresh, pane) && unpair.isHiddenOrHasHiddenAncestor, card.said);
  NSTextField *stepsField = [card valueForKey:@"_steps"];
  [pane show:@{@"op": @"network",
               @"capturing": @"proxy",
               @"own": @YES,
               @"since": @1793000000000,
               @"entries": @[@{@"id": @0,
                               @"method": @"GET",
                               @"url": @"https://shop.test/a",
                               @"status": @200,
                               @"ms": @3}]}];
  BOOL compact = stepsField.isHiddenOrHasHiddenAncestor && MVStands(card.view, pane);
  [pane.window layoutIfNeeded];
  NSView *split = [pane valueForKey:@"_split"];
  NSRect box = [drawn convertRect:drawn.bounds toView:nil], under = [split convertRect:split.bounds toView:nil];
  MVCheck(@"phone: while a capture runs it stands over the list, as far in from its edges on each side", MVStands(split, pane) && NSMinX(box) - NSMinX(under) > 0 && fabs(NSMinX(box) - NSMinX(under) - (NSMaxX(under) - NSMaxX(box))) < 0.5 && NSWidth(under) - NSWidth(box) < 40, [NSString stringWithFormat:@"%@ over %@", NSStringFromRect([drawn convertRect:drawn.bounds toView:nil]), NSStringFromRect([split convertRect:split.bounds toView:nil])]);
  NSView *group = [pane valueForKey:@"_listHead"];
  NSRect cardAt = [drawn convertRect:drawn.bounds toView:nil], groupAt = [group convertRect:group.bounds toView:nil], listAt = [split convertRect:split.bounds toView:nil];
  CGFloat gap = [(NSStackView *)[pane valueForKey:@"_column"] spacing];
  MVCheck(@"phone: while a capture runs its card stands over Group, and Group's foot meets the list's top", MVStands(group, pane) && NSMinY(cardAt) > NSMaxY(groupAt) && fabs(NSMinY(groupAt) - NSMaxY(listAt) - gap) < 0.5, [NSString stringWithFormat:@"card %@, Group %@, list %@", NSStringFromRect(cardAt), NSStringFromRect(groupAt), NSStringFromRect(listAt)]);
  MVLook(window, @"phone-capturing");
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"proxy", @"trace"],
               @"platform": @"ios"}];
  MVCheck(@"phone: while a capture runs its steps give their room to the list, and come back after", compact && !stepsField.isHiddenOrHasHiddenAncestor, nil);
  MVCheck(@"phone: paired, appdyno's own proxy is a way, said as this tool's own, its headers and bodies kept", [pane.said containsString:MVWord(@"See what goes through appdyno's proxy")] && MVStands([pane valueForKey:@"_bodies"], pane), pane.said);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  [pane show:onWith(kUrl, nil)];
  MVCutWords(card.view, pane, cut);
  // in Turkish, as the card says it there, at the Inspector's width
  MVTestTurkish(YES);
  MVPhoneCard *turkish = [[MVPhoneCard alloc] initWithPane:pane];
  [turkish show:onWith(kUrl, nil)[@"phone"]];
  // in the English one's place, with the room it has
  NSStackView *column = [pane valueForKey:@"_column"];
  card.view.hidden = YES;
  [column insertArrangedSubview:turkish.view atIndex:[column.arrangedSubviews indexOfObject:card.view]];
  // words that wrap take their height from a second pass, once their width is known
  MVPump(0.2);
  [pane.window layoutIfNeeded];
  MVCutWords(turkish.view, pane, cut);
  NSString *inTurkish = turkish.said;
  [turkish.view removeFromSuperview];
  card.view.hidden = NO;
  MVTestTurkish(NO);
  MVCheck(@"phone: in Turkish it says the iPhone's own Settings words, and no word of its own is cut in either language", [inTurkish hasPrefix:@"Wi-Fi üzerinden iPhone"] && [inTurkish containsString:@"Proxy’yi Ayarla, Elle"] && [inTurkish containsString:@"VPN ve Aygıt Yönetimi"] && [inTurkish containsString:@"Sertifika Güven Ayarları"] && !cut.count, [NSString stringWithFormat:@"%@ | %@", [cut componentsJoinedByString:@", "], inTurkish]);
  [sent removeAllObjects];
  toggle.state = NSControlStateValueOff;
  [toggle sendAction:toggle.action to:toggle.target];
  MVCheck(@"phone: its switch turned off asks the parent to stop listening", [sent.lastObject isEqual:asked(@"off")], [sent.lastObject description]);
  [pane show:@{@"op": @"network",
               @"phone": @{@"on": @NO, @"addresses": @[]}}];
  MVCheck(@"phone: with no address of this Mac's to listen on, its switch cannot be turned on", !toggle.enabled && toggle.state == NSControlStateValueOff, nil);
}

void MVCheckNetworkPhoneSpeed(void) {
  // the slowest of three runs at -O2 on this Mac and a fifth, rounded up (37.6 ms), its first open by a posted click:
  // AppKit's disclosure triangle held 145 ms of a press
  const double foldMs = 46;
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"phone speed",
                      @"look": @{@"controls": @[@"home"]}}];
  [window showPane:MVPaneNetwork];
  MVNetworkPane *pane = window.inspector.network;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane show:onWith(nil, @"192.0.2.30")];
  MVPhoneCard *card = [pane valueForKey:@"_phone"];
  NSButton *fold = [card valueForKey:@"_fold"];
  NSWindow *shown = pane.home;
  // a person's first click on its details as the other checks post one; the card's own pass beside it, and a key's press
  void (^turn)(void) = ^{
    [fold setNextState];
    [fold sendAction:fold.action to:fold.target];
  };
  BOOL folded = card.folded;
  double opened = MVShownMs(shown, ^{
    MVClickControl(shown, fold, @"networkPhoneDetails");
  });
  BOOL came = folded && !card.folded;
  turn();
  double own = MVShownMs(shown, turn);
  turn();
  double pressed = MVShownMs(shown, ^{
    [fold performClick:nil];
  });
  MVJudgeTime(@"speed: the iPhone card's details opened by a click", came && opened < foldMs && pressed < kStallMs, [NSString stringWithFormat:@"%.1f ms%@ (budget %.0f ms): its own pass %.1f, a key's press %.1f (at most %.0f)", opened, came ? @"" : @", not opened", foldMs, own, pressed, kStallMs]);
  [pane openWindow:NO];
  [window.nsWindow orderOut:nil];
}
