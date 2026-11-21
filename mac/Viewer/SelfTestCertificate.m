// The Device pane's Trust a Certificate in a window kept behind: what it offers, a file read and shown in a sheet before
// anything is sent, Trust and Cancel, the badge while one is trusted and Take Back, the steps on a phone, Put Back All,
// and none of its words cut, in English and Turkish, light and dark.
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

static NSString *const kSha = @"3F:9A:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD";

static NSDictionary *caRead(NSString *file, NSString *_Nullable steps) {
  NSMutableDictionary *ca = [@{@"file": file, @"who": @"CN=Example Proxy CA, O=Example", @"valid": @"2026-11-18 to 2027-11-18", @"sha256": kSha} mutableCopy];
  if (steps) ca[@"steps"] = steps;
  return @{@"op": @"answer", @"name": @"device", @"ca": ca};
}

static NSDictionary *state(BOOL held, BOOL capture) {
  NSMutableDictionary *now = [NSMutableDictionary dictionary];
  if (held) now[@"held"] = @{@"who": @"CN=Example Proxy CA, O=Example", @"sha256": kSha};
  if (capture) now[@"capture"] = @YES;
  return now;
}

/// What the certificate's sheet says, its words and its buttons, its buttons cut added to `cut`; ended with `answer`,
/// or left where none.
static NSString *sheetSays(MVWindow *window, NSModalResponse answer, NSMutableArray<NSString *> *cut) {
  if (![window.nsWindow.attachedSheet.identifier isEqual:@"certificate"]) return @"";
  NSString *cutHere = nil;
  NSString *says = [MVSheetSays(window, answer, &cutHere) componentsJoinedByString:@"\n"];
  if (cutHere.length) [cut addObject:cutHere];
  return says;
}

static NSArray<NSDictionary *> *named(NSMutableArray<NSDictionary *> *sent, NSString *name) {
  return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == %@", name]];
}

void MVCheckCertificate(MVWindow *window, MVDevicePane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSView *root = window.nsWindow.contentView;
  NSButton *choose = MVFindControl(root, @"certificateChoose"), *capture = MVFindControl(root, @"certificateCapture"), *back = MVFindControl(root, @"certificateBack");
  [pane show:@{@"op": @"answer", @"name": @"device", @"certificate": state(NO, NO)}];
  MVCheck(@"certificate: the row offers a file, and the capture's CA only while appdyno's proxy captures", !choose.hidden && choose.enabled && capture.hidden && back.hidden && [[pane shown:@"certificate"] isEqual:@"none"], [pane shown:@"certificate"]);
  [pane show:@{@"op": @"answer", @"name": @"device", @"certificate": state(NO, YES)}];
  MVCheck(@"certificate: and offers it while one does", !capture.hidden && [[pane shown:@"certificate"] isEqual:@"none, capture"], nil);
  [sent removeAllObjects];
  [window pokeClick:@"certificateChoose"];
  MVPump(0.1);
  MVCheck(@"certificate: Choose File opens no panel from a window kept behind", [MVLastOpened() isEqual:@"certificate panel"] && !sent.count, MVLastOpened());
  [pane set:@"certificate" to:@"/Users/a/Downloads/proxy-ca.pem"];
  MVCheck(@"certificate: a file picked is read first, by its path, and nothing waits on it", [named(sent, @"deviceCaRead") isEqual:@[@{@"op": @"control",
                                                                                                                                       @"name": @"deviceCaRead",
                                                                                                                                       @"args": @{@"file": @"/Users/a/Downloads/proxy-ca.pem"}}]] &&
                                                                                                 !pane.answer.waiting,
          sent.description);
  [pane show:caRead(@"/Users/a/Downloads/proxy-ca.pem", nil)];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSString *asks = sheetSays(window, 0, cut);
  NSString *days = MVFormat(@"Valid from %@ to %@", @[@"2026-11-18", @"2027-11-18"]);
  MVCheck(@"certificate: the sheet shows whose it is, its days and its SHA-256 whole, and asks with Cancel first", [asks containsString:MVWord(@"Trust this certificate on the device?")] && [asks containsString:@"CN=Example Proxy CA, O=Example"] && [asks containsString:days] && [asks containsString:[@"SHA-256 " stringByAppendingString:kSha]] && [asks hasSuffix:[NSString stringWithFormat:@"button: %@\nbutton: %@", MVWord(@"Cancel"), MVWord(@"Trust")]], asks);
  MVLook(window, @"certificate-asks");
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_NETPANE_LOOK"];
  if (folder.length) MVWriteWindow(window.nsWindow.attachedSheet, [folder stringByAppendingPathComponent:@"certificate-asks-sheet.png"]);
  sheetSays(window, NSAlertFirstButtonReturn, cut);
  MVCheck(@"certificate: Cancel trusts nothing", !named(sent, @"deviceCaTrust").count && !window.nsWindow.attachedSheet, sent.description);
  [pane show:caRead(@"/Users/a/Downloads/proxy-ca.pem", nil)];
  sheetSays(window, NSAlertSecondButtonReturn, cut);
  MVCheck(@"certificate: Trust sends the one shown, by its SHA-256, and waits for the device", [named(sent, @"deviceCaTrust") isEqual:@[@{@"op": @"control",
                                                                                                                                          @"name": @"deviceCaTrust",
                                                                                                                                          @"args": @{@"file": @"/Users/a/Downloads/proxy-ca.pem", @"sha256": kSha}}]] &&
                                                                                                   pane.answer.waiting,
          sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"The certificate is trusted on this device",
               @"certificate": state(YES, NO)}];
  NSView *badge = [[pane valueForKey:@"_certificate"] valueForKey:@"_badge"];
  MVCheck(@"certificate: trusted, the row wears a badge with whose it is, Take Back is offered and Put Back All counts it", !badge.hidden && [badge.toolTip containsString:kSha] && !back.hidden && back.enabled && choose.hidden && MVFindControl(root, @"deviceBack").enabled && [pane.answer.said isEqual:MVWord(@"The certificate is trusted on this device")], badge.toolTip);
  MVLook(window, @"certificate-held");
  [sent removeAllObjects];
  [window pokeClick:@"certificateBack"];
  MVPump(0.1);
  MVCheck(@"certificate: Take Back takes it off by the op, by a real click", named(sent, @"deviceCaBack").count == 1 && pane.answer.waiting, sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"The certificate was taken back",
               @"certificate": state(NO, NO)}];
  MVCheck(@"certificate: and the badge goes with it", badge.hidden && !choose.hidden && [[pane shown:@"certificate"] isEqual:@"none"], [pane shown:@"certificate"]);
  // Put Back All says the certificate went back with the rest
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"conditions": @[@{@"name": @"text_size", @"value": @"1.3"}],
               @"certificate": state(YES, NO)}];
  [window pokeClick:@"deviceBack"];
  MVPump(0.1);
  [pane show:@{@"op": @"answer",
               @"name": @"device",
               @"ok": @YES,
               @"text": @"restored certificate: none",
               @"conditions": @[],
               @"certificate": state(NO, NO)}];
  MVCheck(@"certificate: Put Back All takes it back with the rest, and says so", [pane.answer.said containsString:MVWord(@"Certificate")] && badge.hidden, pane.answer.said);
  // on a phone: the person's steps, the file to send them, and nothing trusted
  NSString *steps = @"an iPhone trusts a CA only by a person's hands: open /Users/a/Downloads/proxy-ca.pem on it (AirDrop it from this Mac, or mail it), install the profile in Settings, General, VPN & Device Management, then turn on full trust for it in Settings, General, About, Certificate Trust Settings. Remove Profile in Settings, General, VPN & Device Management takes it back";
  [sent removeAllObjects];
  [pane show:caRead(@"/Users/a/Downloads/proxy-ca.pem", steps)];
  NSString *guide = sheetSays(window, 0, cut);
  if (folder.length) MVWriteWindow(window.nsWindow.attachedSheet, [folder stringByAppendingPathComponent:@"certificate-steps-sheet.png"]);
  MVCheck(@"certificate: on a phone the sheet gives the person's steps, begun as a sentence, with no Trust", [guide containsString:MVWord(@"Only a person can trust it on this device")] && [guide containsString:@"An iPhone trusts a CA only"] && ![guide containsString:[@"button: " stringByAppendingString:MVWord(@"Trust")]] && [guide containsString:MVWord(@"Show in Finder")], guide);
  sheetSays(window, NSAlertSecondButtonReturn, cut);
  MVCheck(@"certificate: Show in Finder shows the file, to AirDrop, and sends nothing", [MVLastOpened() isEqual:@"/Users/a/Downloads/proxy-ca.pem"] && !sent.count, MVLastOpened());
  MVCheck(@"certificate: no button of its sheets is cut", !cut.count, [cut componentsJoinedByString:@", "]);
  // the row and its sheets in both languages and both looks
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  NSAppearance *was = window.nsWindow.appearance;
  for (NSNumber *turkish in @[@NO, @YES])
    for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
      MVTestTurkish(turkish.boolValue);
      window.nsWindow.appearance = [NSAppearance appearanceNamed:look];
      MVDevicePane *fresh = [[MVDevicePane alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth - 32, 900)];
      fresh.onSend = ^(__unused NSDictionary *message) {
      };
      [root addSubview:fresh];
      // its rows past its first pass, the proxy's and the certificate's among them, come a pass at a time
      for (int pass = 0; pass < 50 && ![[fresh valueForKey:@"_certificate"] view].window; pass++) MVPump(0.02);
      for (NSDictionary *now in @[state(NO, YES), state(YES, NO)]) {
        [fresh show:@{@"op": @"answer",
                      @"name": @"device",
                      @"platform": @"android",
                      @"conditions": @[],
                      @"certificate": now}];
        [fresh layoutSubtreeIfNeeded];
        NSView *row = [[fresh valueForKey:@"_certificate"] view];
        NSMutableArray<NSString *> *here = [NSMutableArray array];
        MVCutWords(row, row, here);
        if (here.count) [found addObject:[NSString stringWithFormat:@"%@ %@: %@", turkish.boolValue ? @"tr" : @"en", look, [here componentsJoinedByString:@", "]]];
      }
      [fresh removeFromSuperview];
      [pane show:caRead(@"/Users/a/Downloads/proxy-ca.pem", nil)];
      sheetSays(window, NSAlertFirstButtonReturn, found);
      [pane show:caRead(@"/Users/a/Downloads/proxy-ca.pem", steps)];
      // a person's steps in the window's language, the file's path as it came
      if (folder.length) MVWriteWindow(window.nsWindow.attachedSheet, [folder stringByAppendingPathComponent:[NSString stringWithFormat:@"certificate-steps-%@-%@.png", turkish.boolValue ? @"tr" : @"en", look]]);
      NSString *said = sheetSays(window, NSAlertFirstButtonReturn, found);
      NSString *begun = turkish.boolValue ? @"Bir iPhone bir CA'ya yalnızca bir kişinin eliyle güvenir: /Users/a/Downloads/proxy-ca.pem dosyasını" : @"An iPhone trusts a CA only by a person's hands: open /Users/a/Downloads/proxy-ca.pem";
      if (![said containsString:begun]) [found addObject:[@"steps: " stringByAppendingString:said]];
    }
  MVTestTurkish(NO);
  window.nsWindow.appearance = was;
  MVCheck(@"certificate: its row and its sheets keep every word whole, in English and Turkish, light and dark", !found.count, [found componentsJoinedByString:@" | "]);
}
