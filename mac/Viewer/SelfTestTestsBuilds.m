// The self test of two builds compared in Tests: how the two are chosen and compared in one go, and what each is called
// in the answer and in the newest results.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestTestsPage.h"
#import "Words.h"

/// An answer of these two, as the parent tells it: each its version and when its file was made, with its runs.
static void answered(MVHub *hub, NSDictionary *before, NSDictionary *now) {
  [hub showClients:@{@"results": @{@"rows": @[],
                                   @"compared": @{@"app": @"com.acme.shop",
                                                  @"measure": @"launch",
                                                  @"stands": @"compared",
                                                  @"verdict": @"same",
                                                  @"before": @812,
                                                  @"now": @820,
                                                  @"unit": @"ms",
                                                  @"builds": @{@"before": before, @"now": now},
                                                  @"at": @((NSDate.date.timeIntervalSince1970 - 3700) * 1000)}}}];
  MVPump(0.1);
}

/// When a file was made, this year, in ms.
static NSNumber *made(NSInteger month, NSInteger day, NSInteger hour) {
  NSDateComponents *at = [NSDateComponents new];
  at.year = [NSCalendar.currentCalendar component:NSCalendarUnitYear fromDate:NSDate.date];
  at.month = month;
  at.day = day;
  at.hour = hour;
  at.minute = 5;
  return @([NSCalendar.currentCalendar dateFromComponents:at].timeIntervalSince1970 * 1000);
}

/// Two of one version are told apart by the day of their files, and by the time where that day is one.
static void checkNames(MVHub *hub) {
  NSDictionary *first = @{@"version": @"1.4 (3)",
                          @"made": made(3, 12, 9),
                          @"runs": @3};
  answered(hub, first, @{@"version": @"1.5 (4)",
                         @"made": made(3, 14, 9),
                         @"runs": @3});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: two versions name their builds by themselves", [words containsString:@"Eski derleme 1.4 (3)|"] && [words containsString:@"Yeni derleme 1.5 (4)|"] && [words containsString:@"Her birinde 3 çalıştırma. "], words);
  answered(hub, first, @{@"version": @"1.4 (3)",
                         @"made": made(3, 14, 9),
                         @"runs": @1});
  words = MVTestsWords(hub);
  MVCheck(@"tests: two of one version are told apart by their files' days, and uneven runs are said of each", [words containsString:@"Eski derleme 1.4 (3), 12 Mar|"] && [words containsString:@"Yeni derleme 1.4 (3), 14 Mar|"] && [words containsString:@"Eski derlemede 3, yenisinde 1 çalıştırma. "], words);
  answered(hub, first, @{@"version": @"1.4 (3)",
                         @"made": made(3, 12, 17),
                         @"runs": @3});
  words = MVTestsWords(hub);
  MVCheck(@"tests: and two of one day by the time", [words containsString:@"12 Mar 09:05"] && [words containsString:@"12 Mar 17:05"], words);
  answered(hub, @{@"runs": @3}, @{@"runs": @3});
  words = MVTestsWords(hub);
  MVCheck(@"tests: a build no one named is the old one or the new one alone", [words containsString:@"Eski derleme|"] && [words containsString:@"Yeni derleme|"], words);
}

/// The old build's step says which run it is at, and that the run waits where this Mac is too busy for it.
static void checkWaits(MVHub *hub) {
  void (^at)(NSDictionary *) = ^(NSDictionary *run) {
    MVTellComparison(hub, @[@"what", @"before"], @{@"doing": @"measure-before", @"run": run});
  };
  at(@{@"at": @2,
       @"of": @3,
       @"waits": @YES});
  BOOL waits = [MVTestsWords(hub) containsString:@"Çalıştırma 2/3, bu Mac'in yükü azalınca"];
  at(@{@"at": @2,
       @"of": @3});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: a run that waits for this Mac's load says so, until it begins", waits && [words containsString:@"Çalıştırma 2/3|"], words);
  MVTellComparison(hub, @[@"what", @"before"], @{});
}

static NSButton *pressed(MVHub *hub, NSString *name) {
  return MVFindControl(hub.testsPane, name);
}

/// The builds as the parent read them for the page, of the app it is about.
static void told(MVHub *hub, NSDictionary *more) {
  NSMutableDictionary *all = [@{@"of": @"SIM-A", @"app": @"com.acme.shop"} mutableCopy];
  [all addEntriesFromDictionary:more];
  [hub showClients:@{@"builds": all}];
  MVPump(0.05);
}

static NSDictionary *build(NSString *file, NSString *app, NSString *version, NSDictionary *more) {
  NSMutableDictionary *all = [@{@"file": file, @"app": app, @"name": [app isEqual:@"com.acme.shop"] ? @"Acme Shop" : @"Acme News", @"version": version, @"made": made(3, 14, 9)} mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

static NSString *const kOld = @"/builds/old/Shop.app", *const kNew = @"/builds/new/Shop.app";

/// The two rows: what is on the device is the old build until a file is, and what does not fit is said beside its row.
static void checkChosen(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  NSButton *compare = pressed(hub, @"testsCompare");
  NSDictionary *ask = [heard asked:@"builds"];
  told(hub, @{@"now": @{@"version": @"1.4 (3)"}});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"builds: the one on the device is the old build, read as the page comes", [ask[@"device"] isEqual:@"SIM-A"] && [ask[@"app"] isEqual:@"com.acme.shop"] && [words containsString:@"Eski derleme 1.4 (3)|Şu an cihazda olan|"] && [words containsString:@"Yeni derleme|Dosyasını seçin ya da buraya bırakın.|"], [NSString stringWithFormat:@"%@ %@", ask, words]);
  MVCheck(@"builds: before the press it says what it does to the app, and a dim button why", [words containsString:@"Birkaç dakika sürer. Uygulama yeniden başlar. Verileri de yeni derleme de cihazda kalır."] && !compare.enabled && [compare.toolTip isEqual:@"Önce yeni derlemeyi seçin"], compare.toolTip);
  [heard forget];
  [tests chooseBuild:kNew for:@"new"];
  ask = [heard asked:@"builds"];
  BOOL reads = [ask[@"new"] isEqual:kNew] && !ask[@"old"] && !compare.enabled && [MVTestsWords(hub) containsString:@"Yeni derleme|Shop.app · Okunuyor…|"];
  told(hub, @{@"now": @{@"version": @"1.4 (3)"},
              @"new": build(kNew, @"com.acme.shop", @"1.5 (4)", @{})});
  words = MVTestsWords(hub);
  MVCheck(@"builds: a file chosen is read at once, which its row says, and then its version, its name and its day", reads && [words containsString:@"Yeni derleme 1.5 (4)|Shop.app · 14 Mar|"] && compare.enabled && !compare.toolTip, [NSString stringWithFormat:@"%d %@", reads, words]);
  told(hub, @{@"now": @{},
              @"new": @{@"file": kNew, @"why": @"This is a build for an iPhone, and this is a simulator.", @"fix": @"Install it on an iPhone or a simulator."}});
  words = MVTestsWords(hub);
  MVCheck(@"builds: one the device cannot take says why beside its row, and nothing can be compared", [words containsString:@"Bu bir iPhone derlemesi, bu cihaz ise bir simulator. Onu bir iPhone'a ya da bir simulator'a kurun.|"] && !compare.enabled, words);
  told(hub, @{@"now": @{},
              @"new": build(kNew, @"com.acme.news", @"2.0 (9)", @{})});
  words = MVTestsWords(hub);
  MVCheck(@"builds: another app's build than the one chosen is said", [words containsString:@"Bu, Acme News uygulamasının derlemesi; karşılaştırılacak uygulama "] && !compare.enabled, words);
  told(hub, @{@"new": build(kNew, @"com.acme.shop", @"1.5 (4)", @{})});
  words = MVTestsWords(hub);
  MVCheck(@"builds: where the app is not on the device its old build is asked for", [words containsString:@"Uygulama bu cihazda yok. Eski derlemesinin dosyasını seçin."] && !compare.enabled, words);
}

/// The row a control stands in, which a file is dropped on.
static NSView<NSDraggingDestination> *rowOf(NSView *control) {
  NSView *at = control;
  while (at && ![at.registeredDraggedTypes containsObject:NSPasteboardTypeFileURL]) at = at.superview;
  return (NSView<NSDraggingDestination> *)at;
}

/// A file held over a row is ringed there and dropped is its build; what is no package is not taken.
static void checkDrop(MVHub *hub, MVTestsHeard *heard) {
  NSMutableArray<NSPasteboard *> *boards = [NSMutableArray array];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *side in @[@"old", @"new"]) {
    NSView<NSDraggingDestination> *row = rowOf(pressed(hub, [side isEqual:@"old"] ? @"testsOldBuild" : @"testsNewBuild"));
    BOOL words = [row draggingEntered:MVTestDropOf(@"/builds/notes.txt", boards)] == NSDragOperationNone && row.layer.borderWidth == 0;
    BOOL takes = [row draggingEntered:MVTestDropOf(kNew, boards)] == NSDragOperationCopy && row.layer.borderWidth > 0;
    [row draggingExited:nil];
    BOOL left = row.layer.borderWidth == 0;
    [heard forget];
    BOOL dropped = [row performDragOperation:MVTestDropOf(kNew, boards)] && row.layer.borderWidth == 0;
    if (!words || !takes || !left || !dropped || ![[heard asked:@"builds"][side] isEqual:kNew]) [wrong addObject:[NSString stringWithFormat:@"%@: words refused %d, taken %d, left %d, dropped %d, %@", side, words, takes, left, dropped, [heard asked:@"builds"]]];
    [hub.testsPane chooseBuild:nil for:side];
  }
  for (NSPasteboard *board in boards) [board releaseGlobally];
  MVCheck(@"builds: a file dropped on a row is its build, ringed while it is held there, and no other file is taken", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// Two files: the pair is judged beside the one chosen last, and the one on the device can be had back.
static void checkPair(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  NSButton *compare = pressed(hub, @"testsCompare");
  NSDictionary *now = @{@"version": @"1.4 (3)"}, *next = build(kNew, @"com.acme.shop", @"1.5 (4)", @{});
  [tests chooseBuild:kNew for:@"old"];
  NSString *words = MVTestsWords(hub);
  MVCheck(@"builds: one file in both rows is said, and cannot be compared", [words containsString:@"İki dosya da aynı."] && !compare.enabled, words);
  [tests chooseBuild:kOld for:@"old"];
  told(hub, @{@"now": now,
              @"old": build(kOld, @"com.acme.news", @"2.0 (9)", @{}),
              @"new": next});
  words = MVTestsWords(hub);
  MVCheck(@"builds: two of different apps are said beside the one chosen last", [words containsString:@"Bu, Acme News uygulamasının derlemesi; öbürü Acme Shop uygulamasının."] && !compare.enabled, words);
  told(hub, @{@"now": now,
              @"old": build(kOld, @"com.acme.shop", @"1.3 (2)", @{}),
              @"new": next});
  words = MVTestsWords(hub);
  BOOL both = compare.enabled && [words containsString:@"Eski derleme 1.3 (2)|Shop.app · 14 Mar|"];
  MVPressTests(hub, @"testsOnDevice");
  words = MVTestsWords(hub);
  MVCheck(@"builds: an old build of a file can be given up for the one on the device", both && compare.enabled && [words containsString:@"Eski derleme 1.4 (3)|Şu an cihazda olan|"] && pressed(hub, @"testsOnDevice").hidden, words);
  // both files are of another app than the one chosen: that is the app to compare
  [tests chooseBuild:kOld for:@"old"];
  [heard forget];
  told(hub, @{@"now": now,
              @"old": build(kOld, @"com.acme.news", @"1.9 (8)", @{}),
              @"new": build(kNew, @"com.acme.news", @"2.0 (9)", @{})});
  MVCheck(@"builds: the app both files are of is the one compared", compare.enabled && [[heard asked:@"results"][@"app"] isEqual:@"com.acme.news"], heard.asks.description);
  [tests chooseApp:@"com.acme.shop" folder:@""];
  words = MVTestsWords(hub);
  MVCheck(@"builds: another app chosen has builds of its own", [words containsString:@"Yeni derleme|Dosyasını seçin"] && !compare.enabled, words);
}

/// How each step stands on the card, by one letter each.
static NSString *standing(MVHub *hub) {
  NSMutableString *all = [NSMutableString string];
  for (NSDictionary *item in hub.testsPane.comparingBuilds) [all appendString:[item[@"state"] substringToIndex:1]];
  return all;
}

/// One press: what is asked, each step as the parent tells it, and a Stop that is no failure.
static void checkCompared(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  NSDictionary *files = @{@"old": @{@"file": kOld, @"version": @"1.3 (2)"},
                          @"new": @{@"file": kNew, @"version": @"1.5 (4)"}};
  [tests chooseBuild:kOld for:@"old"];
  [tests chooseBuild:kNew for:@"new"];
  told(hub, @{@"old": build(kOld, @"com.acme.shop", @"1.3 (2)", @{}),
              @"new": build(kNew, @"com.acme.shop", @"1.5 (4)", @{})});
  [heard forget];
  MVPressTests(hub, @"testsCompare");
  NSDictionary *ask = heard.goals.lastObject;
  NSButton *stop = pressed(hub, @"testsCompareStop");
  MVCheck(@"builds: one press asks for both, and Stop stands in its place at once", [ask[@"do"] isEqual:@"begin"] && [ask[@"path"] isEqual:@"check_slowdown"] && [ask[@"builds"] isEqual:@{@"old": kOld, @"new": kNew}] && !ask[@"step"] && [standing(hub) isEqual:@"rllll"] && !stop.hidden && pressed(hub, @"testsCompare").hidden && !pressed(hub, @"testsOldBuild").enabled, [NSString stringWithFormat:@"%@ %@", ask, standing(hub)]);
  // another goal is open on the device: said under the button that was pressed, with what closes that one for this
  [hub showPath:@{@"serial": @"SIM-A", @"other": @"reproduce_bug"}];
  MVPump(0.1);
  NSButton *again = pressed(hub, @"reopen:builds");
  NSString *other = MVTestsWords(hub);
  BOOL said = [other containsString:@"Bu cihazda Bir Hatayı Yakala açık."] && [MVFoundAs(again, hub.room.window.contentView) isEqual:@"stands"] && pressed(hub, @"testsCompare").enabled;
  [heard forget];
  MVPressTests(hub, @"reopen:builds");
  ask = heard.goals.lastObject;
  MVCheck(@"builds: another goal open there is said under Compare, and closed for the two at a press", said && [[heard.goals valueForKey:@"do"] isEqual:@[@"close", @"begin"]] && [ask[@"builds"] isEqual:@{@"old": kOld, @"new": kNew}] && [MVFoundAs(again, hub.room.window.contentView) isEqual:@"hidden"] && [standing(hub) isEqual:@"rllll"], [NSString stringWithFormat:@"%d %@ %@", said, heard.goals, other]);
  MVTellComparison(hub, @[@"what", @"before"], @{@"builds": files,
                                                 @"doing": @"measure-before",
                                                 @"run": @{@"at": @2, @"of": @3}});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"builds: the page says what it does and which run it is at, and the fold for doing it by hand stays closed", [words containsString:@"Eski derleme: 3 çalıştırma|Çalıştırma 2/3|"] && [standing(hub) isEqual:@"drlll"] && [MVFoundAs(pressed(hub, @"goal:check_slowdown"), hub.room.window.contentView) isEqual:@"hidden"], [NSString stringWithFormat:@"%@ %@", standing(hub), words]);
  [heard forget];
  MVPressTests(hub, @"testsCompareStop");
  BOOL asked = [heard.goals.lastObject[@"do"] isEqual:@"stop"] && !stop.enabled && [stop.title isEqual:@"Durduruluyor…"];
  MVTellComparison(hub, @[@"what", @"before"], @{@"builds": files,
                                                 @"failed": @{@"step": @"measure-before", @"said": @"Stopped. The old build stays on the device.", @"stopped": @YES}});
  words = MVTestsWords(hub);
  MVCheck(@"builds: Stop ends it, and which build is on the device is said, as no failure", asked && [words containsString:@"Durduruldu. Cihazda eski derleme duruyor."] && !standing(hub).length && stop.hidden && pressed(hub, @"testsCompare").enabled, [NSString stringWithFormat:@"%d %@ %@", asked, standing(hub), words]);
  MVTellComparison(hub, @[@"what", @"before", @"measure-before"], @{@"builds": files,
                                                                    @"failed": @{@"step": @"install", @"said": @"It is signed with another key than the app on the device."}});
  words = MVTestsWords(hub);
  MVCheck(@"builds: a step that would not be done says why under it, and Compare can be pressed again", [standing(hub) isEqual:@"ddfll"] && [words containsString:MVWord(@"It is signed with another key than the app on the device.")] && pressed(hub, @"testsCompare").enabled, [NSString stringWithFormat:@"%@ %@", standing(hub), words]);
}

/// The build just measured is the old one of the next comparison, where it was compared with what the device had.
static void checkNext(MVHub *hub) {
  [hub.testsPane chooseBuild:nil for:@"old"];
  told(hub, @{@"now": @{@"version": @"1.4 (3)"}});
  NSDictionary *files = @{@"old": @{@"version": @"1.4 (3)"},
                          @"new": @{@"file": kNew, @"version": @"1.5 (4)"}};
  NSArray *all = @[@"what", @"before", @"measure-before", @"install", @"measure-after"];
  MVTellComparison(hub, all, @{@"builds": files,
                               @"doing": @"verdict"});
  BOOL four = [standing(hub) isEqual:@"dddr"];
  MVTellComparison(hub, [all arrayByAddingObject:@"verdict"], @{@"builds": files});
  told(hub, @{@"now": @{@"version": @"1.5 (4)"}});
  answered(hub, @{@"version": @"1.4 (3)",
                  @"runs": @3},
           @{@"version": @"1.5 (4)",
             @"runs": @3});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"builds: then the answer stands, and the build measured last is the old one of the next", four && [words containsString:@"Başka Bir Derlemeyi Karşılaştır|"] && [words containsString:@"Eski derleme 1.5 (4)|Şu an cihazda olan|"] && [words containsString:@"Yeni derleme|Dosyasını seçin"] && ((MVAccentButton *)pressed(hub, @"testsCompare")).quiet, [NSString stringWithFormat:@"%d %@", four, words]);
}

void MVCheckTestsBuilds(void) {
  MVTestsHeard *heard = MVHearTests();
  MVTestTurkish(YES);
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")]}];
  MVOpenTests(hub);
  [hub placeChose:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  [hub.testsPane chooseApp:@"com.acme.shop" folder:@""];
  [hub.testsPane openPage:@"slower"];
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  checkDrop(hub, heard);
  checkChosen(hub, heard);
  checkPair(hub, heard);
  checkCompared(hub, heard);
  checkNext(hub);
  checkNames(hub);
  checkWaits(hub);
  MVTestTurkish(NO);
  MVTapEmits(nil);
  MVTapAsks(nil);
}
