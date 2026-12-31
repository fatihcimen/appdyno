// The run page with no hub: a run's folder under a path with a space in it, its page loaded behind, Share and Run Again
// each by a real click, and what they ask of the hub heard here. In English and Turkish, light and dark, no word cut.
#import "Place.h"
#import "RunPage.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"
#import <WebKit/WebKit.h>

/// What `test share` says of a folder of one failed and one passed file, with a video, as the hub sends it.
static NSArray<NSString *> *holds(void) {
  return @[@"This folder holds:",
           @"  1 video, NOT painted: anything shown on screen is in them, typed passwords included",
           @"  2 pictures: painted over where an element is a password field or holds a listed secret (1 had one); text drawn with no element behind it is not, and neither is a picture a screenshot step saved",
           @"  1 screen tree, 1 log tail and 0 crash reports, with listed secrets and what looks like a credential hidden",
           @"  0 network captures",
           @"  0.8 MB. Listed secrets: 1."];
}

static NSDictionary *factsOf(NSString *folder) {
  return @{@"folder": folder,
           @"verdict": @"FAIL",
           @"said": @"Some failed",
           @"passed": @1,
           @"all": @2,
           @"cases": @[@{@"n": @1,
                         @"label": @"b.flow",
                         @"device": @"S",
                         @"outcome": @"failed",
                         @"look": @YES},
                       @{@"n": @0,
                         @"label": @"a.flow",
                         @"device": @"S",
                         @"outcome": @"passed",
                         @"look": @NO}],
           @"holds": holds(),
           @"kinds": @{@"video": @1, @"logs": @1, @"trees": @1}};
}

/// A run's folder: its page, with links to a file of a failure's beside it, to a program beside it, and to a file outside
/// it, each there, as WebKit follows a link only to what is.
static NSString *runIn(NSString *folder) {
  NSString *failed = [folder stringByAppendingPathComponent:@"S/b.flow"];
  [NSFileManager.defaultManager createDirectoryAtPath:failed withIntermediateDirectories:YES attributes:nil error:NULL];
  for (NSString *file in @[[failed stringByAppendingPathComponent:@"tree.json"], [failed stringByAppendingPathComponent:@"go.command"], [folder.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"away.json"]])
    [@"{}" writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:NULL];
  NSString *page = [folder stringByAppendingPathComponent:@"index.html"];
  [@"<!DOCTYPE html><title>run</title><h1>FAIL</h1><a id=\"tree\" href=\"S/b.flow/tree.json\">tree</a> <a id=\"go\" href=\"S/b.flow/go.command\">go</a> <a id=\"away\" href=\"../away.json\">away</a>" writeToFile:page atomically:YES encoding:NSUTF8StringEncoding error:NULL];
  return page;
}

static void record(NSString *page) {
  [@"{}" writeToFile:[page.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"run.json"] atomically:YES encoding:NSUTF8StringEncoding error:NULL];
}

/// Every word under a view that shows and is cut, or stands past its window's edge: what a command said may be cut.
static void cutIn(NSView *view, NSView *top, NSMutableArray<NSString *> *found) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  NSString *words = nil;
  CGFloat needs = 0;
  if ([view isKindOfClass:NSButton.class]) {
    words = ((NSButton *)view).title;
    needs = view.intrinsicContentSize.width;
  } else if ([view isKindOfClass:NSTextField.class] && ![[view valueForKey:@"content"] boolValue]) {
    words = ((NSTextField *)view).stringValue;
    needs = [((NSTextField *)view).cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width;
  }
  NSRect at = [view convertRect:view.bounds toView:top];
  if (words.length && (needs > NSWidth(view.frame) + 1 || NSMaxX(at) > NSWidth(top.bounds) + 0.5)) [found addObject:words];
  for (NSView *sub in view.subviews) cutIn(sub, top, found);
}

static NSString *cutOf(NSWindow *window) {
  [window setContentSize:window.contentMinSize];
  [window.contentView layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  cutIn(window.contentView, window.contentView, found);
  return [found componentsJoinedByString:@"|"];
}

/// Each word of the sheet standing on the window.
static NSString *sheetWords(NSWindow *window) {
  NSWindow *sheet = window.attachedSheet;
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  __block void (^walk)(NSView *) = nil;
  void (^each)(NSView *) = ^(NSView *view) {
    if ([view isKindOfClass:NSTextField.class]) [words addObject:((NSTextField *)view).stringValue];
    if ([view isKindOfClass:NSButton.class]) [words addObject:((NSButton *)view).title];
    for (NSView *sub in view.subviews) walk(sub);
  };
  walk = each;
  if (sheet) each(sheet.contentView);
  walk = nil;
  return [words componentsJoinedByString:@"\n"];
}

/// What the window last asked the hub to run: other parts of the app ask it things meanwhile.
static NSDictionary *lastRun(NSArray<NSDictionary *> *asked) {
  return [asked filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'run'"]].lastObject;
}

static NSDictionary *poke(NSString *name) {
  __block NSDictionary *said = nil;
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"clicked"]) said = message;
  });
  MVRunPagePoke(@{@"clickOn": name});
  MVPump(0.2);
  MVTapEmits(nil);
  return said;
}

/// A picture of the window, for a look by eye, into the folder APPDYNO_RUNPAGE_LOOK names: with none named, nothing.
static void look(NSWindow *window, NSString *name) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_RUNPAGE_LOOK"];
  if (folder.length) MVWriteWindow(window, [folder stringByAppendingPathComponent:[name stringByAppendingString:@".png"]]);
}

/// A command under way said its words with a spinner beside them, hidden for a person who asked for less motion, and no
/// time however long it ran: it stands as every wait does, its Stop with it where the hub takes one.
static void checkWaitShown(NSWindow *window, NSString *words, BOOL stops) {
  MVWaitView *wait = [MVRunPage.shown valueForKey:@"_wait"];
  NSButton *stop = MVFindControl(window.contentView, @"pageStop");
  BOOL spins = wait.indicator.style == NSProgressIndicatorStyleSpinning && !wait.indicator.hiddenOrHasHiddenAncestor;
  BOOL stopShown = stop == wait.stop && !stop.hiddenOrHasHiddenAncestor;
  MVCheck([NSString stringWithFormat:@"run page: %@ shows a spinner beside its words, %@", words, stops ? @"its Stop with them" : @"with no Stop, as the hub takes none for it"],
          spins && [wait.words isEqual:MVWord(words)] && stopShown == stops, wait.words);
  NSDate *began = wait.since;
  wait.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  NSTextField *time = [wait valueForKey:@"_time"];
  MVCheck([NSString stringWithFormat:@"run page: %@ says how long it has taken once past 3 s", words], [wait.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])] && [time.stringValue isEqual:wait.elapsed] && !time.hiddenOrHasHiddenAncestor && wait.ticking, wait.elapsed);
  wait.since = began;
}

/// What the head says of a run whose every file passed, where the run is no plain pass: never that all passed. Each as the
/// hub tells it, then what stands beside the verdict and why, in English and in Turkish.
static NSArray<NSArray *> *noPlainPasses(void) {
  return @[
    @[@"FAIL", @"Run incomplete", @"shard 2/2 did not run", @"Run incomplete · 1 of 1 flows passed.", @"Çalıştırma eksik · 1 flow'dan 1 tanesi geçti.", @"parça 2/2 çalışmadı"],
    @[@"FAIL", @"Run incomplete", @"shard 1/2 stopped before c.flow on emulator-5554 and 2 more", @"Run incomplete · 1 of 1 flows passed.", @"Çalıştırma eksik · 1 flow'dan 1 tanesi geçti.", @"parça 1/2, c.flow on emulator-5554 ve 2 dosya daha çalışmadan durdu"],
    @[@"FAIL", @"Run incomplete", @"no shard ran d.flow", @"Run incomplete · 1 of 1 flows passed.", @"Çalıştırma eksik · 1 flow'dan 1 tanesi geçti.", @"d.flow hiçbir parçada çalışmadı"],
    @[@"FAIL", @"Some passed only on a retry", @"The run was set to fail on a flaky file.", @"Some passed only on a retry · 1 of 1 flows passed.", @"Bazıları ancak yeniden denemede geçti · 1 flow'dan 1 tanesi geçti.", @"Çalıştırma, kararsız bir dosyada başarısız olacak şekilde ayarlanmış."],
    @[@"FAIL", @"Some failed", @"1 teardown failed", @"1 of 1 flows passed.", @"1 flow'dan 1 tanesi geçti.", @"1 teardown başarısız"],
    @[@"INCONCLUSIVE", @"Measurement inconclusive", @"cart.flow: launch: too few samples", @"Measurement inconclusive · 1 of 1 flows passed.", @"Ölçüm sonuçsuz · 1 flow'dan 1 tanesi geçti.", @"cart.flow: launch: too few samples"],
    @[@"PASS", @"Passed, but may be incomplete", @"shard 1/2 may have files that did not run: recorded by an earlier version, which does not say", @"Passed, but may be incomplete · 1 of 1 flows passed.", @"Geçti, ama eksik olabilir · 1 flow'dan 1 tanesi geçti.", @"parça 1/2 eksik olabilir: kaydı, bunu belirtmeyen eski bir sürüm yazmış"],
  ];
}

/// The chip of the run shown, as a person reads it: nothing where none shows.
static NSString *chipOf(MVRunPage *shown) {
  NSView *chip = [shown valueForKey:@"_verdict"];
  if (chip.hiddenOrHasHiddenAncestor) return @"";
  for (NSView *part in ((NSStackView *)chip.subviews.firstObject).arrangedSubviews)
    if ([part isKindOfClass:NSTextField.class]) return ((NSTextField *)part).stringValue;
  return @"";
}

static void checkHeads(MVRunPage *shown, NSString *page, NSString *folder) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSTextField *counted = [shown valueForKey:@"_counted"];
  void (^say)(NSDictionary *) = ^(NSDictionary *over) {
    NSMutableDictionary *facts = [factsOf(folder) mutableCopy];
    facts[@"passed"] = facts[@"all"] = @1;
    [facts addEntriesFromDictionary:over];
    MVRunPagePoke(@{@"page": page});
    MVRunPageHeard(@{@"runPage": facts});
    MVPump(0.05);
  };
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSArray<NSString *> *row in noPlainPasses()) {
      say(@{@"verdict": row[0],
            @"said": row[1],
            @"because": row[2]});
      NSString *head = turkish.boolValue ? row[4] : row[3], *why = turkish.boolValue ? row[5] : row[2], *cut = cutOf(shown.window);
      if (![counted.stringValue isEqual:head] || ![shown.status isEqual:why] || cut.length) [wrong addObject:[@[counted.stringValue, shown.status, cut] componentsJoinedByString:@" | "]];
      NSString *chip = @{@"FAIL": turkish.boolValue ? @"Başarısız" : @"Failed", @"PASS": turkish.boolValue ? @"Geçti" : @"Passed", @"INCONCLUSIVE": turkish.boolValue ? @"Karar verilemedi" : @"Undecided"}[row[0]];
      BOOL filled = !((MVAccentButton *)MVFindControl(shown.window.contentView, @"pageAgain")).quiet;
      if (![chipOf(shown) isEqual:chip] || filled == [row[0] isEqual:@"PASS"]) [wrong addObject:[NSString stringWithFormat:@"%@: %@, Run Again %@", row[1], chipOf(shown), filled ? @"filled" : @"quiet"]];
      // green is for a plain pass alone
      BOOL green = [[[[[shown valueForKey:@"_verdict"] valueForKey:@"color"] colorUsingColorSpace:NSColorSpace.sRGBColorSpace] description] isEqual:[[MVGreen() colorUsingColorSpace:NSColorSpace.sRGBColorSpace] description]];
      if (green) [wrong addObject:[row[1] stringByAppendingString:@" is green"]];
      if ([row[1] isEqual:@"Run incomplete"] || [row[0] isEqual:@"PASS"]) look(shown.window, [@[@"run-page", row[0], turkish.boolValue ? @"tr" : @"en"] componentsJoinedByString:@"-"]);
    }
    say(@{@"verdict": @"PASS", @"said": @"All passed"});
    if (![counted.stringValue isEqual:turkish.boolValue ? @"Hepsi geçti" : @"All passed"] || shown.status.length) [wrong addObject:counted.stringValue];
    say(@{@"verdict": @"PASS",
          @"said": @"No file to run",
          @"passed": @0,
          @"all": @0});
    if (![counted.stringValue isEqual:turkish.boolValue ? @"Çalıştırılacak dosya yok" : @"No file to run"]) [wrong addObject:counted.stringValue];
  }
  MVTestTurkish(NO);
  MVCheck(@"run page: its head says all passed of a whole, decided pass alone, and of any other what is missing and why, in both languages, none cut", !wrong.count, [wrong componentsJoinedByString:@"\n"]);
}

/// The window's name is its project's, whose folder keeps each kind of run under one of appdyno's own names, and the
/// folder itself is behind the title; a run kept elsewhere has its own folder's name. In both languages.
static void checkNames(NSString *root, NSString *back) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSDictionary<NSString *, NSString *> *names = @{@"Shop/appdyno-artifacts": @"Shop", @"Shop/appdyno-again": @"Shop", @"Shop/appdyno-repro/2026-12-24-0910": @"Shop", @"Shop/appdyno-test/2026-12-24-0910": @"Shop", @"nightly/run 42": @"run 42"};
  NSWindow *window = MVRunPage.shown.window;
  for (NSNumber *turkish in @[@YES, @NO]) {
    MVTestTurkish(turkish.boolValue);
    for (NSString *at in names) {
      NSString *folder = [root stringByAppendingPathComponent:at], *page = runIn(folder);
      record(page);
      MVOpenPage(page);
      NSString *want = [names[at] stringByAppendingString:turkish.boolValue ? @": Çalıştırma" : @": Run"];
      if (![window.title isEqual:want] || window.subtitle.length || ![window.representedURL.path isEqual:folder]) [wrong addObject:[NSString stringWithFormat:@"%@: %@, %@, %@", at, window.title, window.subtitle, window.representedURL.path]];
    }
  }
  MVOpenPage(back);
  MVCheck(@"run page: the window is named by the run's project, its folder behind the title, in both languages", !wrong.count, [wrong componentsJoinedByString:@"\n"]);
}

void MVCheckRunPage(void) {
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    [asked addObject:message];
  });
  NSString *root = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-run-page-%d", getpid()]];
  NSString *folder = [root stringByAppendingPathComponent:@"My Flows/appdyno-artifacts"];
  NSString *page = runIn(folder);
  MVOpenPage(page);
  MVCheck(@"run page: a page with no run's record beside it opens outside, as before", [MVLastOpened() isEqual:page] && ![MVRunPage.shown.file isEqual:page], MVLastOpened());
  record(page);
  MVOpenPage(page);
  MVRunPage *shown = MVRunPage.shown;
  NSWindow *window = shown.window;
  MVCheck(@"run page: a run's page opens in the app, kept behind with the hub", [window isKindOfClass:MVOffscreenWindow.class] && ((MVOffscreenWindow *)window).offscreen, nil);
  MVCheck(@"run page: it asks the hub what the folder holds, by its whole path, a space in it", [asked.lastObject[@"do"] isEqual:@"runPage"] && [asked.lastObject[@"folder"] isEqual:folder], asked.lastObject.description);
  for (int i = 0; i < 100 && ![shown.pageURL.path isEqual:page]; i++) MVPump(0.1);
  MVCheck(@"run page: WebKit shows the page from a folder whose name has a space", [shown.pageURL.path isEqual:page], shown.pageURL.path);
  NSString *shareStands = MVFoundAs(MVFindControl(window.contentView, @"pageShare"), window.contentView), *againStands = MVFoundAs(MVFindControl(window.contentView, @"pageAgain"), window.contentView);
  MVCheck(@"run page: Share and Run Again wait for what the hub says", [shareStands isEqual:@"waits"] && [againStands isEqual:@"waits"], [NSString stringWithFormat:@"Share %@, Run Again %@", shareStands, againStands]);
  MVRunPageHeard(@{@"runPage": factsOf(@"/another/folder")});
  MVCheck(@"run page: an answer for a folder it no longer shows changes nothing", shown.facts == nil, nil);
  MVRunPageHeard(@{@"runPage": factsOf(folder)});
  MVPump(0.1);
  NSArray<NSString *> *titles = [shown.cases.itemArray valueForKey:@"title"];
  MVCheck(@"run page: Run Again lists the file that failed first, then the rest apart", [titles isEqual:@[@"b.flow on S: failed", @"", @"a.flow on S: passed"]], titles.description);
  MVCheck(@"run page: its head says the verdict and the count", [shown.facts[@"verdict"] isEqual:@"FAIL"] && MVFindControl(window.contentView, @"pageShare").enabled, nil);
  MVAccentButton *again = (MVAccentButton *)MVFindControl(window.contentView, @"pageAgain"), *share = (MVAccentButton *)MVFindControl(window.contentView, @"pageShare");
  MVCheck(@"run page: after a failure the one filled button is Run Again, and the chip says it in a word", !again.quiet && share.quiet && [chipOf(shown) isEqual:@"Failed"], [NSString stringWithFormat:@"%@, Run Again %@, Share %@", chipOf(shown), again.quiet ? @"quiet" : @"filled", share.quiet ? @"quiet" : @"filled"]);
  // a link on the page opens outside, and the page stays
  MVOpenOutside(@"");
  // clicked once, when the page has its link, as its load may still be under way: a click sent again while one is on
  // its way opens tree.json on a slow Mac after the check below has begun
  __block BOOL linked = NO;
  for (int i = 0; i < 100 && !linked; i++) {
    [(WKWebView *)shown.web evaluateJavaScript:@"!!document.getElementById('tree')"
                             completionHandler:^(id has, __unused NSError *error) {
                               if ([has boolValue]) linked = YES;
                             }];
    MVPump(0.1);
  }
  [(WKWebView *)shown.web evaluateJavaScript:@"document.getElementById('tree').click()" completionHandler:nil];
  for (int i = 0; i < 100 && ![MVLastOpened() hasSuffix:@"tree.json"]; i++) MVPump(0.1);
  NSString *tree = [folder stringByAppendingPathComponent:@"S/b.flow/tree.json"];
  MVCheck(@"run page: what the page links to opens outside, and the page stays", [MVLastOpened() isEqual:tree] && [shown.pageURL.path isEqual:page], MVLastOpened());
  // a program in the folder, and a file out of it, are no run's evidence: a folder may have come in anyone's copy
  MVOpenOutside(@"");
  for (NSString *link in @[@"go", @"away"]) {
    [(WKWebView *)shown.web evaluateJavaScript:[NSString stringWithFormat:@"document.getElementById('%@').click()", link] completionHandler:nil];
    MVPump(0.5);
  }
  MVCheck(@"run page: a link to a program, or out of the run's folder, opens nothing", [MVLastOpened() isEqual:@""] && [shown.pageURL.path isEqual:page], MVLastOpened());

  [asked removeAllObjects];
  NSDictionary *chosen = poke(@"pageAgain:1");
  MVCheck(@"run page: a file of Run Again's list runs it again by its number in the run, in its folder", [chosen[@"found"] boolValue] && [lastRun(asked) isEqual:@{@"op": @"hub",
                                                                                                                                                                   @"action": @"clients",
                                                                                                                                                                   @"do": @"run",
                                                                                                                                                                   @"name": @"again",
                                                                                                                                                                   @"folder": folder,
                                                                                                                                                                   @"case": @1}],
          lastRun(asked).description);
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"started": @YES, @"command": @"appdyno test"}});
  MVPump(0.1);
  NSButton *stop = MVFindControl(window.contentView, @"pageStop");
  MVCheck(@"run page: a run under way says so, has Stop, and takes no other", [shown.status isEqual:@"Running again…"] && !stop.hiddenOrHasHiddenAncestor && !MVFindControl(window.contentView, @"pageShare").enabled, shown.status);
  checkWaitShown(window, @"Running again…", YES);
  NSTextField *counted = [shown valueForKey:@"_counted"];
  MVCheck(@"run page: a run under way again takes the last verdict and its count away", !chipOf(shown).length && counted.hiddenOrHasHiddenAncestor, [NSString stringWithFormat:@"%@ %@", chipOf(shown), counted.stringValue]);
  NSString *narrow = cutOf(window);
  look(window, @"run-page-running");
  MVCheck(@"run page: at its narrowest, no word of its own is cut", !narrow.length, narrow);
  [asked removeAllObjects];
  poke(@"pageStop");
  MVCheck(@"run page: Stop stops the run again", [lastRun(asked)[@"stop"] boolValue] && [lastRun(asked)[@"name"] isEqual:@"again"], lastRun(asked).description);
  // stopped, it wrote no page: the run shown is the one before it, with its verdict
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"code": @130, @"stopped": @YES}});
  MVCheck(@"run page: a run again stopped gives the last verdict and its count back", [chipOf(shown) isEqual:@"Failed"] && !counted.hiddenOrHasHiddenAncestor, chipOf(shown));
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"started": @YES, @"command": @"appdyno test"}});
  NSString *anew = runIn([root stringByAppendingPathComponent:@"My Flows/appdyno-again"]);
  record(anew);
  [asked removeAllObjects];
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"code": @1, @"file": anew}});
  MVPump(0.1);
  NSDictionary *read = [asked filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'runPage'"]].lastObject;
  MVCheck(@"run page: a run again ends in a sentence, its page shown in the page's place", [shown.status isEqual:@"Failed again."] && [shown.file isEqual:anew] && [read[@"folder"] isEqual:anew.stringByDeletingLastPathComponent], shown.status);
  MVWaitView *ended = [shown valueForKey:@"_wait"];
  MVCheck(@"run page: a run ended takes its wait away, its clock and its Stop with it", ended.hiddenOrHasHiddenAncestor && !ended.ticking && MVFindControl(window.contentView, @"pageStop").hiddenOrHasHiddenAncestor, nil);
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"code": @2, @"line": @"again: the run named a.flow by a path relative to the folder it ran in"}});
  MVCheck(@"run page: one it could not start says why, in the command's words", [shown.status hasPrefix:@"again: the run named"], shown.status);

  // as a test opens one, by the poke Run Flows' Open stands for
  MVRunPagePoke(@{@"page": page});
  MVRunPageHeard(@{@"runPage": factsOf(folder)});
  MVPump(0.1);
  MVCheck(@"run page: a page opened anew says nothing of the last run", shown.status.length == 0 && [shown.file isEqual:page], shown.status);
  poke(@"pageShare");
  NSString *said = sheetWords(window);
  MVCheck(@"run page: Share first says what the folder holds, as test share says it", [said containsString:@"1 video, NOT painted"] && [said containsString:@"Listed secrets: 1."], said);
  NSButton *video = MVFindControl(window.attachedSheet.contentView, @"pageKind:video"), *logs = MVFindControl(window.attachedSheet.contentView, @"pageKind:logs");
  MVCheck(@"run page: videos are not ticked, as no video is painted over; logs and trees are", video && video.state == NSControlStateValueOff && logs.state == NSControlStateValueOn && MVFindControl(window.attachedSheet.contentView, @"pageKind:trees").state == NSControlStateValueOn, nil);
  [asked removeAllObjects];
  poke(@"pageShareGo");
  MVCheck(@"run page: a copy as it stands leaves the videos out, said so", [lastRun(asked) isEqual:@{@"op": @"hub", @"action": @"clients", @"do": @"run", @"name": @"share", @"folder": folder, @"without": @"video"}], lastRun(asked).description);
  poke(@"pageShare");
  poke(@"pageKind:video");
  poke(@"pageKind:logs");
  [asked removeAllObjects];
  poke(@"pageShareGo");
  MVCheck(@"run page: a video ticked goes, said so, and a kind unticked stays out", [lastRun(asked)[@"with"] isEqual:@"video"] && [lastRun(asked)[@"without"] isEqual:@"logs"], lastRun(asked).description);
  poke(@"pageShare");
  [asked removeAllObjects];
  poke(@"pageShareCancel");
  MVCheck(@"run page: Cancel packs nothing", !lastRun(asked) && !window.attachedSheet, asked.description);
  // a reproduction's page goes whole, its log and screens in it: the hub names its videos alone as what may stay out
  NSMutableDictionary *repro = [factsOf(folder) mutableCopy];
  repro[@"kinds"] = @{@"video": @1};
  MVRunPageHeard(@{@"runPage": repro});
  poke(@"pageShare");
  NSView *sheet = window.attachedSheet.contentView;
  MVCheck(@"run page: a reproduction's Share ticks no logs and no screen trees, and keeps Videos", MVFindControl(sheet, @"pageKind:video") && !MVFindControl(sheet, @"pageKind:logs") && !MVFindControl(sheet, @"pageKind:trees"), sheetWords(window));
  [asked removeAllObjects];
  poke(@"pageShareGo");
  MVCheck(@"run page: a reproduction's copy as it stands leaves only its videos out", [lastRun(asked) isEqual:@{@"op": @"hub", @"action": @"clients", @"do": @"run", @"name": @"share", @"folder": folder, @"without": @"video"}], lastRun(asked).description);
  MVRunPageHeard(@{@"runPage": factsOf(folder)});
  MVRunPageHeard(@{@"run": @{@"name": @"share", @"started": @YES, @"command": @"appdyno test share"}});
  MVCheck(@"run page: packing says so", [shown.status isEqual:@"Packing…"], shown.status);
  checkWaitShown(window, @"Packing…", NO);
  MVCheck(@"run page: a copy being packed leaves the verdict", [chipOf(shown) isEqual:@"Failed"], chipOf(shown));
  MVRunPageHeard(@{@"run": @{@"name": @"share", @"code": @0, @"file": @"/tmp/appdyno-artifacts.zip"}});
  MVCheck(@"run page: the copy goes to the system's share sheet, which a window kept behind only notes", [MVLastOpened() isEqual:@"share /tmp/appdyno-artifacts.zip"], MVLastOpened());

  checkHeads(shown, page, folder);
  checkNames(root, page);
  for (NSString *name in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    window.appearance = [NSAppearance appearanceNamed:name];
    MVTestTurkish(YES);
    MVOpenPage(page);
    MVRunPageHeard(@{@"runPage": factsOf(folder)});
    MVRunPageHeard(@{@"run": @{@"name": @"again", @"started": @YES, @"command": @"appdyno test"}});
    MVPump(0.1);
    NSString *cut = cutOf(window);
    look(window, [@"run-page-tr-" stringByAppendingString:name]);
    NSString *title = MVFindControl(window.contentView, @"pageAgain").title;
    MVCheck([NSString stringWithFormat:@"run page: in Turkish, %@, its words are the Mac's language and none is cut", name], [title isEqual:@"Yeniden Çalıştır"] && [shown.status isEqual:@"Yeniden çalışıyor…"] && !cut.length, [@[title, shown.status, cut] componentsJoinedByString:@" | "]);
    MVRunPageHeard(@{@"run": @{@"name": @"again", @"code": @130, @"stopped": @YES}});
    poke(@"pageShare");
    NSString *turkish = sheetWords(window);
    NSArray *english = [holds() valueForKey:@"description"];
    BOOL left = NO;
    for (NSString *line in english) left |= [turkish containsString:[line stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]];
    MVCheck([NSString stringWithFormat:@"run page: in Turkish, %@, the sheet says what the folder holds in Turkish", name], !left && [turkish containsString:@"Videolar"], turkish);
    MVCheckAlertKeys([@"Share a run, in Turkish, " stringByAppendingString:name], window, @"pageShareGo", YES);
    MVTestTurkish(NO);
  }
  window.appearance = nil;
  [window close];
  MVTapAsks(nil);
  [NSFileManager.defaultManager removeItemAtPath:root error:NULL];
}
