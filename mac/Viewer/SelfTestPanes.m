// The Logs, Network and Accessibility panes in a window kept behind: each asks the parent to read only while it shows,
// says what it is told, and does nothing to the device a person did not ask for.
#import "Activity.h"
#import "AppsPane.h"
#import "AuditPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

static MVWindow *paneWindow(NSString *title) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": title,
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  return window;
}

/// What a pane asked of the parent, kept for a check.
static NSMutableArray<NSDictionary *> *heard(NSView<MVAsks> *pane) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  return sent;
}

/// Whether a view stands whole inside another, as a person sees it: nothing cut at an edge.
static BOOL within(NSView *part, NSView *pane) {
  NSRect at = [part convertRect:part.bounds toView:pane];
  return !part.isHiddenOrHasHiddenAncestor && NSContainsRect(NSInsetRect(pane.bounds, -0.5, -0.5), at) && at.size.width > 0;
}

static void checkLogs(MVWindow *window) {
  MVLogPane *pane = window.inspector.logs;
  NSMutableArray<NSDictionary *> *sent = heard(pane);
  [window pokeClick:@"tabLogs"];
  MVPump(0.2);
  MVCheck(@"logs: shown, it asks for the log of the app in front, at Info", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                                       @"pane": @"logs",
                                                                                                       @"on": @YES,
                                                                                                       @"level": @"info"}],
          sent.description);
  [pane show:@{@"op": @"logs",
               @"reset": @YES,
               @"app": @"Dev App"}];
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Dev: first"}, @{@"text": @"E Dev: it broke", @"level": @"error"}]}];
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Dev: third"}]}];
  MVCheck(@"logs: lines come in as they are told, each once", [pane.shownLines isEqual:@[@"I Dev: first", @"E Dev: it broke", @"I Dev: third"]], [pane.shownLines componentsJoinedByString:@"|"]);
  NSTextField *about = pane.head.line;
  MVCheck(@"logs: its head names the app it follows", [about.stringValue isEqual:MVWord(@"The log of Dev App, as it comes")] && about.superview == pane.head, about.stringValue);
  NSSearchField *search = [pane valueForKey:@"_search"];
  search.stringValue = @"broke";
  [NSApp sendAction:search.action to:search.target from:search];
  MVCheck(@"logs: a search shows only the lines that hold it", [pane.shownLines isEqual:@[@"E Dev: it broke"]], [pane.shownLines componentsJoinedByString:@"|"]);
  search.stringValue = @"";
  [NSApp sendAction:search.action to:search.target from:search];
  [sent removeAllObjects];
  [window pokeClick:@"logPause"];
  MVPump(0.1);
  [pane show:@{@"op": @"logs",
               @"lines": @[@{@"text": @"I Dev: while paused"}]}];
  MVCheck(@"logs: a pause stops the reads and holds what was on its way", [sent.lastObject[@"on"] isEqual:@NO] && pane.shownLines.count == 3, sent.description);
  [window pokeClick:@"logPause"];
  MVPump(0.1);
  MVCheck(@"logs: and Resume shows it, and reads on", [sent.lastObject[@"on"] isEqual:@YES] && [pane.shownLines.lastObject isEqual:@"I Dev: while paused"], sent.description);
  NSPopUpButton *level = [pane valueForKey:@"_level"];
  [level selectItemAtIndex:4];
  [NSApp sendAction:level.action to:level.target from:level];
  MVCheck(@"logs: another level is asked of the parent", [sent.lastObject[@"level"] isEqual:@"error"], sent.description);
  NSTextView *text = [pane valueForKey:@"_text"];
  NSRange broke = [text.string rangeOfString:@"broke"];
  text.selectedRange = NSMakeRange(broke.location, 2);
  [window pokeClick:@"logCopy"];
  MVPump(0.1);
  MVCheck(@"logs: Copy takes the whole lines a selection touches, with the letter of their level", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:@"E  E Dev: it broke\n"], [MVPlaceBoard() stringForType:NSPasteboardTypeString]);
  [sent removeAllObjects];
  [window pokeClick:@"logClear"];
  MVPump(0.1);
  MVCheck(@"logs: Clear empties the view and asks nothing of the device", pane.shownLines.count == 0 && sent.count == 0, sent.description);
  [window.nsWindow layoutIfNeeded];
  MVCheck(@"logs: its controls stand whole in the Inspector", within(level, pane) && within([pane valueForKey:@"_copy"], pane) && within(search, pane), nil);
  NSView *pause = MVFindControl(pane, @"logPause"), *clear = MVFindControl(pane, @"logClear");
  NSView *logCard = [pane valueForKey:@"_logCard"];
  NSRect to = [clear convertRect:clear.bounds toView:pane], card = [logCard convertRect:logCard.bounds toView:pane];
  // Pause, Copy and Clear were three wide buttons on a row of their own, over a card that took what was left
  MVCheck(@"logs: Pause, Copy and Clear are symbols at the end of the search's line, named for a screen reader, and the log takes the room", NSMaxX(to) > NSWidth(pane.bounds) - 1 && NSWidth(to) < 30 && [pause.accessibilityLabel isEqual:MVWord(@"Pause")] && NSHeight(card) > NSHeight(pane.bounds) * 0.6, [NSString stringWithFormat:@"%@, card %@ of %@", NSStringFromRect(to), NSStringFromRect(card), NSStringFromRect(pane.bounds)]);
  // an iPhone gives no log: a level, a search, Pause, Copy, Clear and a big empty box stood over a note that said so
  NSString *noLog = @"An iPhone gives this Mac no log of an app while it runs. Its crash reports are under Crashes, and Console on this Mac shows the phone's own log.";
  [pane show:@{@"op": @"logs",
               @"lines": @[],
               @"note": noLog,
               @"none": @YES}];
  [window.nsWindow layoutIfNeeded];
  MVCheck(@"logs: where no log comes, only its note stands, whole in the band under the head, and Crashes", level.isHiddenOrHasHiddenAncestor && pause.isHiddenOrHasHiddenAncestor && logCard.isHiddenOrHasHiddenAncestor && !pane.head.band.hidden && [pane.head.band.said isEqual:MVWord(noLog)] && [about.stringValue isEqual:MVWord(@"The app's log")] && !MVFindControl(pane, @"logShowCrashes").isHiddenOrHasHiddenAncestor, pane.head.band.said);
  [pane show:@{@"op": @"logs",
               @"lines": @[],
               @"note": @""}];
  MVCheck(@"logs: and they come back with a log to read, the band saying no more", !level.isHiddenOrHasHiddenAncestor && !logCard.isHiddenOrHasHiddenAncestor && pane.head.band.hidden, nil);
  [pane showCrashes:@{@"op": @"crashes",
                      @"reports": @[@{@"at": @"2026-11-09 12:00", @"reason": @"SIGABRT", @"detail": @"0 libsystem abort\n1 Dev main", @"file": @"/tmp/dev.ips"}]}];
  NSButton *crashes = [pane valueForKey:@"_sections"][1];
  [window pokeClick:@"logShowCrashes"];
  MVPump(0.1);
  NSTextView *report = [pane valueForKey:@"_report"];
  MVCheck(@"logs: a crash report opens to its text and where the whole of it is", pane.crashRows.count == 1 && [report.string containsString:@"1 Dev main"] && [report.string containsString:@"/tmp/dev.ips"], report.string);
  MVCheck(@"logs: its section counts the reports, and says it is the one chosen", [crashes.title isEqual:MVWord(@"Crashes: 1")] && [crashes.accessibilityValue isEqual:MVWord(@"selected")], crashes.title);
  [sent removeAllObjects];
  [window pokeClick:@"tabNetwork"];
  MVPump(0.1);
  MVCheck(@"logs: hidden, it stops the reads", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                          @"pane": @"logs",
                                                                          @"on": @NO,
                                                                          @"level": @"error"}],
          sent.description);
}

static void checkNetwork(MVWindow *window) {
  MVNetworkPane *pane = window.inspector.network;
  NSMutableArray<NSDictionary *> *sent = heard(pane);
  [window showPane:MVPaneLogs];
  [window pokeClick:@"tabNetwork"];
  MVPump(0.2);
  MVCheck(@"network: shown, it asks what the device can capture", [sent.lastObject isEqual:@{@"op": @"paneWatch",
                                                                                             @"pane": @"network",
                                                                                             @"on": @YES}],
          sent.description);
  // the window is made as it is first opened: made with the summary, it held that pass 30 ms of 40
  MVCheck(@"network: its summary shown makes no window till one is opened", !pane.madeHome && !window.inspector.networkWindow, pane.madeHome.description);
  // the pane stands in a window of its own, opened from its summary in the Inspector as a person opens it
  NSButton *open = MVFindControl(window.inspector, @"networkOpenWindow");
  [window pokeClick:@"networkOpenWindow"];
  MVPump(0.3);
  MVCheckRowClick(@"network: Open Network Window in the Inspector opens the pane's own window, at a size to read in, and reading goes on", pane.home.isVisible && NSWidth(pane.frame) >= 700 && NSHeight(pane.frame) >= 400 && MVStands(open, window.inspector) && pane.watching, NSStringFromRect(pane.frame));
  if (!pane.home.isVisible) [pane openWindow:YES];
  MVCheckNetwork(window, pane, sent);
  MVCheckNetworkKept(pane, sent);
  MVCheckNetworkPhone(window, pane, sent);
  [sent removeAllObjects];
  [window showPane:MVPaneLogs];
  MVPump(0.1);
  MVCheck(@"network: with its window open, the pane reads on while the Inspector shows another", pane.watching && !sent.count, sent.description);
  // closing the window loses nothing it listed, and its summary leads back to each request
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"ways": @[@"probe"],
               @"entries": @[@{@"id": @1,
                               @"method": @"GET",
                               @"url": @"https://a.test/one",
                               @"status": @200,
                               @"ms": @3},
                             @{@"id": @2,
                               @"method": @"POST",
                               @"url": @"https://a.test/two",
                               @"status": @500,
                               @"ms": @9}]}];
  [pane.home performClose:nil];
  MVPump(0.1);
  NSDictionary *off = @{@"op": @"paneWatch",
                        @"pane": @"network",
                        @"on": @NO};
  MVCheck(@"network: its window closed, and its summary not shown, it reads nothing, and keeps what it listed", !pane.home.isVisible && !pane.watching && [sent.lastObject isEqual:off] && pane.rows.count == 2, sent.description);
  [window showPane:MVPaneNetwork];
  MVPump(0.1);
  MVList *latest = [pane.side valueForKey:@"_latest"];
  NSArray *keys = [latest.rows valueForKey:@"key"];
  MVCheck(@"network: its summary in the Inspector lists the latest requests, the newest first, and reads the device", [keys isEqual:@[@"2", @"1"]] && MVStands(latest, window.inspector) && pane.watching, [keys componentsJoinedByString:@" "]);
  // as a person clicks its row, or by its action where a test's click reaches no table
  MVPokeListRow(latest, @"GET /one");
  MVPump(0.2);
  NSString *chosen = [[pane valueForKey:@"_list"] selected].key;
  MVCheck(@"network: a request clicked in the summary opens the window on it, its card beside the list", pane.home.isVisible && [chosen isEqual:@"1"] && pane.detail.length, chosen);
  [pane.home performClose:nil];
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheckNetworkSaid(pane);
}

/// Every label's words under a view.
static void wordsIn(NSView *view, NSMutableArray<NSString *> *words) {
  if ([view isKindOfClass:NSTextField.class]) [words addObject:((NSTextField *)view).stringValue];
  for (NSView *sub in view.subviews) wordsIn(sub, words);
}

/// On a Turkish Mac the iPhone's Watch app was asked to be removed as `Dikkat kaldırılsın mı?`: Watch is a word of the table.
static void checkRemoveSheet(MVWindow *window) {
  MVTestTurkish(YES);
  [window.inspector showApps:@{@"apps": @[@{@"id": @"com.apple.NanoWatch", @"name": @"Watch"}]}];
  [window.inspector pokeApp:@"com.apple.NanoWatch"];
  MVPump(0.2);
  [window pokeClick:@"appRemove"];
  MVPump(0.3);
  NSWindow *sheet = window.nsWindow.attachedSheet;
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  wordsIn(sheet.contentView, words);
  if (sheet) [window.nsWindow endSheet:sheet returnCode:NSAlertSecondButtonReturn];
  MVTestTurkish(NO);
  ((NSSearchField *)[window.inspector.apps valueForKey:@"_filter"]).stringValue = @"";
  MVCheck(@"apps: Remove names the app as it is, in a question in Turkish", [words containsObject:@"Watch kaldırılsın mı?"], [words componentsJoinedByString:@"|"]);
}

/// w-iphone: Launch listed the apps again, and the app just launched was no longer chosen, so Quit took a second click on it.
static void checkApps(MVWindow *window) {
  [window showPane:MVPaneApps];
  NSArray *apps = @[@{@"id": @"com.apple.Preferences", @"name": @"Settings"}, @{@"id": @"com.apple.mobilesafari", @"name": @"Safari"}, @{@"id": @"dev.appdyno.fixture",
                                                                                                                                         @"name": @"appdyno fixture",
                                                                                                                                         @"own": @YES}];
  [window.inspector showApps:@{@"apps": apps}];
  NSArray *titles = [[(MVList *)[window.inspector.apps valueForKey:@"_apps"] rows] valueForKey:@"title"];
  // an app's icon file stands in its tile's place, and a file that is no picture leaves the tile
  NSString *icon = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-icon-test-%d.png", getpid()]];
  NSBitmapImageRep *dot = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:8 pixelsHigh:8 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
  [[dot representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:icon atomically:YES];
  NSView *pictured = MVPictureTile(icon, NSColor.blueColor, 30), *none = MVPictureTile(@"/nowhere/AppIcon60x60@3x.png", NSColor.blueColor, 30);
  [NSFileManager.defaultManager removeItemAtPath:icon error:nil];
  MVCheck(@"apps: an app's icon file stands as its tile, and a missing one leaves the tile", [pictured isKindOfClass:NSImageView.class] && ![none isKindOfClass:NSImageView.class], [NSString stringWithFormat:@"%@ / %@", pictured.className, none.className]);
  MVCheck(@"apps: the person's own come first, then the system's, each under its heading and by its name", [titles isEqual:@[MVWord(@"Your Apps"), @"appdyno fixture", MVWord(@"System Apps"), @"Safari", @"Settings"]], [titles componentsJoinedByString:@" | "]);
  [window.inspector pokeApp:@"dev.appdyno.fixture"];
  MVPump(0.2);
  NSButton *quit = MVFindControl(window.nsWindow.contentView, @"appQuit");
  MVCheckRowClick(@"apps: an app chosen by a real click can be quit", quit.enabled, nil);
  [window.inspector showApps:@{@"apps": apps, @"note": @"Launched appdyno fixture"}];
  MVCheck(@"apps: and stays chosen as the list comes again after a launch", quit.enabled, nil);
  // the list was asked for once and never again: an app installed since never showed, nor went once removed
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"app"] && [message[@"action"] isEqual:@"list"]) [asked addObject:message];
  });
  [window showPane:MVPaneLogs];
  [window showPane:MVPaneApps];
  [window openInspector:NO];
  MVPump(0.3);
  [window openInspector:YES];
  MVPump(0.3);
  MVTapEmits(nil);
  MVCheck(@"apps: the list is asked for each time it comes into sight, by its tab or with the Inspector", asked.count == 2, asked.description);
  // a Samsung's hub opened on Device first: the room under the list went to the space below, and its rows stood unseen
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  MVWindow *other = [[MVWindow alloc] initInRoom:hub.room];
  [other configure:@{@"title": @"apps after device",
                     @"stage": @"EXAMPLE0SERIAL",
                     @"look": @{@"controls": @[@"home"]}}];
  [other showPane:MVPaneDevice];
  MVPump(0.3);
  [other showPane:MVPaneApps];
  [other.inspector showApps:@{@"apps": apps}];
  [other.inspector.window layoutIfNeeded];
  NSView *list = [other.inspector.apps valueForKey:@"_apps"];
  MVCheck(@"apps: its rows stand in sight whichever pane came first", NSHeight(list.frame) > 40 && !list.hasAmbiguousLayout, [NSString stringWithFormat:@"%@ ambiguous %d", NSStringFromRect(list.frame), list.hasAmbiguousLayout]);
  [other leave];
}

/// The words a list draws in its rows, as a person reads them.
static NSArray<NSString *> *drawn(MVList *list) {
  NSTableView *table = list.documentView;
  [table reloadData];
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    NSMutableArray<NSView *> *views = [NSMutableArray arrayWithObject:[table viewAtColumn:0 row:at makeIfNecessary:YES]];
    while (views.count) {
      NSView *view = views.lastObject;
      [views removeLastObject];
      if ([view isKindOfClass:NSTextField.class] && ((NSTextField *)view).stringValue.length) [words addObject:((NSTextField *)view).stringValue];
      // a row that draws its words itself says them as a text: its line beneath, then its title, as its fields came
      else if (view.isAccessibilityElement && [view.accessibilityRole isEqual:NSAccessibilityStaticTextRole])
        for (id said in @[view.accessibilityValue ?: @"", view.accessibilityLabel ?: @""])
          if ([said isKindOfClass:NSString.class] && [said length]) [words addObject:said];
      [views addObjectsFromArray:view.subviews];
    }
  }
  return words;
}

/// What an app or a device names stands as it came in Turkish too, where the window's own words around it are said.
static void checkContent(MVWindow *window) {
  MVTestTurkish(YES);
  NSArray<NSString *> *names = @[@"Small", @"Settings", @"Continue"];
  NSTextField *field = MVContentText(@"", MVStyleBody);
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  for (NSString *name in names) {
    field.stringValue = name;
    [shown addObject:field.stringValue];
  }
  BOOL ours = [MVWord(@"Small") isEqual:@"Küçük"] && [MVText(@"Search", MVStyleBody).stringValue isEqual:@"Ara"];
  MVCheck(@"content: a field of the app's shows Small, Settings and Continue as they are in Turkish, where the window's own words are said", [shown isEqual:names] && ours, [shown componentsJoinedByString:@"|"]);
  [window.inspector.audit show:@{@"op": @"audit",
                                 @"state": @"done",
                                 @"standard": @"wcag22-aa",
                                 @"summary": @"WCAG 2.2 AA, this screen: 0 failed, 2 for a person; 8 of 55 criteria tested, 47 not. Not a conformance result.",
                                 @"baseline": @"against .appdyno/a11y-baseline.json: new 0; known 5; waived 2; fixed k3m9 p2x4, in it and gone now: --update-baselines takes them out; waivers run out: text-contrast #promo_* (2027-03-31), w7ta (2027-01-01)",
                                 @"issues": @[
                                   @{@"id": @"k2mr",
                                     @"type": @"hitRegion",
                                     @"rule": @"apple:hitRegion",
                                     @"message": @"Hit area is too small",
                                     @"label": @"Small",
                                     @"outcome": @"cantTell",
                                     @"confidence": @"needs-human",
                                     @"class": @"wcag",
                                     @"criteria": @[@"2.5.8"]},
                                   @{@"id": @"7kq2",
                                     @"type": @"contrast",
                                     @"rule": @"text-contrast",
                                     @"message": @"4.4999:1 #6D6D6D on #EFEFEF, 4.2 to 5.1:1 over its background, a second colour beside the text: a link, an icon or a caret?, text size not known",
                                     @"outcome": @"cantTell",
                                     @"confidence": @"needs-human",
                                     @"class": @"wcag",
                                     @"criteria": @[@"1.4.3"]},
                                 ],
                                 @"untested": @[],
                                 @"names": @{@"2.5.8": @"Target Size (Minimum)", @"1.4.3": @"Contrast (Minimum)"}}];
  [window.inspector.audit choose:@"k2mr"];
  NSString *issue = [@[[drawn([window.inspector.audit valueForKey:@"_list"]) componentsJoinedByString:@"|"], [[window.inspector.audit valueForKey:@"_cardWords"] stringValue]] componentsJoinedByString:@"|"];
  [window.inspector.audit choose:nil];
  NSString *head = window.inspector.audit.said;
  MVCheck(@"content: a finding is said in Turkish, a measure's tail and a baseline's line too, and the element it names stands as the app names it", [issue containsString:@"|Target Size (Minimum) · Bir kişi gerekir|“Small”|"] && [issue containsString:@"Dokunma alanı çok küçük"] && ![issue containsString:@"Küçük"] && [issue containsString:@"4.4999:1, #EFEFEF üzerinde #6D6D6D, arka planına göre 4.2 ile 5.1:1 arası, yazının yanında ikinci bir renk: bir bağlantı, bir simge ya da bir imleç mi?, yazı boyutu bilinmiyor"] && [head isEqual:@"WCAG 2.2 AA, bu ekran: 0 hata, kişinin bakacağı 2 bulgu; 55 ölçütten 8 tanesi sınandı, 47 tanesi sınanmadı. Bir uygunluk sonucu değildir.\n.appdyno/a11y-baseline.json dosyasına göre: yeni 0; bilinen 5; muaf 2; düzelen k3m9 p2x4: dosyada var, artık bulunmuyor; --update-baselines onları çıkarır; süresi dolan muafiyetler: text-contrast #promo_* (2027-03-31), w7ta (2027-01-01)"] && !MVClaimsConformance(issue) && !MVClaimsConformance(head), [NSString stringWithFormat:@"%@ / %@", head, issue]);
  // the apps' check before chose one by typing its id in the filter
  ((NSSearchField *)[window.inspector.apps valueForKey:@"_filter"]).stringValue = @"";
  [window.inspector showApps:@{@"op": @"apps",
                               @"apps": @[@{@"id": @"com.example.small", @"name": @"Small"}],
                               @"note": @"Launched Small"}];
  NSArray<NSString *> *apps = drawn([window.inspector.apps valueForKey:@"_apps"]);
  NSTextField *note = [window.inspector.apps valueForKey:@"_appsNote"];
  MVCheck(@"content: an app's name stands as it is in the list and in what was done to it", [apps containsObject:@"Small"] && [note.stringValue isEqual:@"Small başlatıldı"], [NSString stringWithFormat:@"%@ / %@", [apps componentsJoinedByString:@"|"], note.stringValue]);
  [window.inspector.flow showElement:@{@"role": @"button", @"label": @"Continue", @"ref": @"@e3", @"tap": @"tap text=\"Settings\""}];
  MVCheck(@"content: the element under the pointer stands as the app names it", [window.inspector.flow.elementShown hasPrefix:@"Continue | Düğme | Tıklama “Continue” öğesine dokunur"], window.inspector.flow.elementShown);
  // iOS names a Settings cell and its value with a comma between: `Bluetooth, On` read `Bluetooth öğesine dokunuldu, Açık`
  [window addActivity:@{@"calls": @[@{@"at": @0,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tapped Settings"},
                                    @{@"at": @1,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tapped Bluetooth, On"},
                                    @{@"at": @2,
                                      @"ok": @YES,
                                      @"ms": @3,
                                      @"said": @"Tapped Wi-Fi, Off"}]}];
  MVPumpUntilLines(window.inspector.activity, 4);
  NSString *calls = [window.inspector.activity.rowsSeen componentsJoinedByString:@"|"];
  MVCheck(@"content: what an agent did is said, and what it touched kept", [calls containsString:@"Settings öğesine dokunuldu\n"], calls);
  MVCheck(@"content: a label's words after its comma stay as the app has them", [calls containsString:@"Bluetooth öğesine dokunuldu, On\n"] && [calls containsString:@"Wi-Fi öğesine dokunuldu, Off\n"], calls);
  MVTestTurkish(NO);
}

/// A file a drop holds, on a board of its own: a test never touches the Mac's own pasteboard.
@interface MVTestDrop : NSObject
@property(nonatomic) NSPasteboard *draggingPasteboard;
@end
@implementation MVTestDrop
@end

static MVTestDrop *dropOf(NSString *path, NSMutableArray<NSPasteboard *> *boards) {
  MVTestDrop *drop = [MVTestDrop new];
  drop.draggingPasteboard = [NSPasteboard pasteboardWithUniqueName];
  [drop.draggingPasteboard writeObjects:@[[NSURL fileURLWithPath:path]]];
  [boards addObject:drop.draggingPasteboard];
  return drop;
}

/// A package dropped on the device, or on the Apps pane, goes to `manage_app install` by the pane, which opens and says how
/// it goes; one at a time, kept or fresh, and the builds found on this Mac in a menu, in a person's words.
static void checkInstall(MVWindow *window) {
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  NSMutableArray<NSPasteboard *> *boards = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"control"] || [message[@"op"] isEqual:@"app"]) [sent addObject:message];
  });
  [window showPane:MVPanePerf];
  id<NSDraggingDestination> root = [window valueForKey:@"_root"];
  MVTestDrop *apk = dropOf(@"/tmp/builds/Shop.apk", boards);
  NSDragOperation text = [root draggingEntered:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/notes.txt", boards)];
  NSDragOperation taken = [root draggingEntered:(id<NSDraggingInfo>)apk];
  BOOL dropped = [root performDragOperation:(id<NSDraggingInfo>)apk];
  MVAppsPane *apps = window.inspector.apps;
  NSDictionary *install = sent.lastObject;
  MVCheck(@"install: a package dropped on the device goes to the op by the Apps pane, which opens, and a text file is no drop", text == NSDragOperationNone && taken == NSDragOperationCopy && dropped && window.inspector.chosen == MVPaneApps && [install[@"name"] isEqual:@"appInstall"] && [install[@"path"] isEqual:@"/tmp/builds/Shop.apk"] && ![install[@"fresh"] boolValue], sent.description);
  BOOL again = [(id<NSDraggingDestination>)apps performDragOperation:(id<NSDraggingInfo>)apk];
  NSString *first = apps.answer.said;
  [apps show:@{@"op": @"answer", @"name": @"apps", @"line": @"Reading which APKs this device takes"}];
  NSString *going = apps.answer.said;
  [apps show:@{@"op": @"answer",
               @"name": @"apps",
               @"ok": @YES,
               @"text": @"Installed Shop"}];
  MVCheck(@"install: one at a time, its progress, then what came of it, and the apps listed again", !again && [first isEqual:@"Installing Shop.apk"] && [going isEqual:@"Reading which APKs this device takes"] && [apps.answer.said isEqual:@"Installed Shop"] && [sent.lastObject[@"action"] isEqual:@"list"], [NSString stringWithFormat:@"%@ / %@ / %@", first, going, apps.answer.said]);
  ((NSButton *)[apps valueForKey:@"_fresh"]).state = NSControlStateValueOn;
  BOOL onPane = [(id<NSDraggingDestination>)apps performDragOperation:(id<NSDraggingInfo>)dropOf(@"/tmp/builds/Shop.ipa", boards)];
  install = sent.lastObject;
  MVTestTurkish(YES);
  [apps show:@{@"op": @"answer",
               @"name": @"apps",
               @"ok": @NO,
               @"text": @"This is a build for an iPhone, and this is a simulator.",
               @"hint": @"Build it for a simulator: in Xcode, choose a simulator as the destination. An .ipa is always for an iPhone."}];
  NSString *why = apps.answer.said;
  MVCheck(@"install: dropped on the pane, fresh as its box says, and a refusal said in Turkish with what to build", onPane && [install[@"path"] isEqual:@"/tmp/builds/Shop.ipa"] && [install[@"fresh"] boolValue] && [why isEqual:@"Bu bir iPhone derlemesi, bu cihaz ise bir simulator."] && [apps.answer.hint hasPrefix:@"Onu bir simulator için derleyin"], [NSString stringWithFormat:@"%@ | %@", why, apps.answer.hint]);
  [apps show:@{@"op": @"apps",
               @"builds": @[@{@"path": @"/d/Shop.app",
                              @"name": @"Shop.app",
                              @"kind": @"iOS simulator build",
                              @"age": @"3 minutes ago",
                              @"fits": @YES},
                            @{@"path": @"/g/app-debug.apk",
                              @"name": @"app-debug.apk",
                              @"kind": @"Android APK",
                              @"age": @"2 days ago",
                              @"fits": @NO}]}];
  NSArray<NSString *> *shown = apps.buildsShown;
  MVTestTurkish(NO);
  ((NSButton *)[apps valueForKey:@"_fresh"]).state = NSControlStateValueOff;
  NSPopUpButton *menu = [apps valueForKey:@"_builds"];
  [menu.menu.delegate menuNeedsUpdate:menu.menu];
  NSArray *want = @[@"Shop.app  ·  iOS simulator derlemesi  ·  3 dakika önce", @"Bu cihaz için değil", @"app-debug.apk  ·  Android APK'sı  ·  2 gün önce"];
  MVCheck(@"install: the builds found, those for this device first, by name, kind and age in Turkish, asked again as the menu opens", [[shown subarrayWithRange:NSMakeRange(1, shown.count - 1)] isEqual:want] && [sent.lastObject[@"name"] isEqual:@"appBuilds"], [shown componentsJoinedByString:@"|"]);
  // a window of its own, at the size it opens with: the drop opens its Inspector on the Apps pane, in sight
  MVWindow *own = [MVWindow new];
  own.behind = YES;
  [own configure:@{@"title": @"drop",
                   @"look": @{@"controls": @[@"home"]}}];
  [own setPicture:CGSizeMake(1206, 2622)];
  BOOL ownDropped = [(id<NSDraggingDestination>)[own valueForKey:@"_root"] performDragOperation:(id<NSDraggingInfo>)apk];
  [own.nsWindow layoutIfNeeded];
  MVAppsPane *seen = own.inspector.apps;
  NSRect inSight = [seen convertRect:seen.visibleRect toView:nil];
  MVCheck(@"install: a drop on a window of its own opens its Inspector on the Apps pane, in sight", ownDropped && own.inspecting && own.inspector.chosen == MVPaneApps && !seen.hiddenOrHasHiddenAncestor && NSWidth(inSight) > 200 && NSHeight(inSight) > 200, NSStringFromRect(inSight));
  [own.nsWindow orderOut:nil];
  MVTapEmits(nil);
  for (NSPasteboard *board in boards) [board releaseGlobally];
}

void MVCheckPanes(void) {
  MVWindow *window = paneWindow(@"panes");
  [window showPane:MVPanePerf];
  MVPump(0.3);
  checkApps(window);
  MVCheckAppsRead(window);
  checkRemoveSheet(window);
  checkInstall(window);
  checkLogs(window);
  MVCheckBusyLog(window);
  checkNetwork(window);
  MVCheckAudit(window, heard(window.inspector.audit));
  checkContent(window);
  [window openInspector:NO];
  MVPump(0.3);
  MVCheck(@"panes: a closed Inspector reads nothing", !window.inspector.logs.watching && !window.inspector.network.watching && !window.inspector.audit.watching, nil);
}
