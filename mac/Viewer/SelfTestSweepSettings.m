// Settings in the sweep: each pane as it stands, Figma's in each state a person meets, and the Network pane at the
// largest text size. And how long Settings keeps the main thread as it opens and as a pane is switched to.
#import "Choices.h"
#import "Figma.h"
#import "Place.h"
#import "SelfTest.h"
#import "SettingsParts.h"
#import "Window.h"
#import "Words.h"

/// Opening Settings, its window made and its first pane laid out, and a pane switched to the first time and again: the
/// slowest of three runs at -O2 and a fifth more, to the next whole millisecond. In three runs Settings opened in 66.5 to
/// 67.3 ms and a pane came again in 14.6 to 14.7; a pane came the first time, Figma's the slowest, in ten runs each begun
/// on a load under 2.2, in 41.1 to 45.6. Its text size set to Large over 5,000 requests, one open beside them, by its
/// longest pass, as each part takes the size in a pass of its own: in nine runs 26.1 to 29.7 ms, and a fifth more, to a
/// tenth; all in the one pass that chose it, as before, 43.6 to 45.5.
static const double kOpenMs = 81, kFirstPaneMs = 55, kPaneMs = 18, kSizedMs = 35.7;
/// A pass a person cannot feel as Settings stands open, for each part of Figma's pane made ahead of its first click; and
/// that click a moment after Settings opened: in ten runs with the pane made ahead, each begun on a 1-minute load under
/// 2.2, 41.9 to 59.0 ms, and a fifth more, 70.8, to the next whole millisecond. Ten made at the click, by turns with
/// those, took 57.6 to 73.8: the budget holds the click made ahead, and does not tell it from one made at the click.
static const double kAheadMs = 8, kAheadClickMs = 71;

/// How the parent says Figma stands, for a picture.
static void figmaTold(NSDictionary *figma) {
  MVSettingsHeard(@{@"op": @"hub", @"figma": figma});
}

/// Figma's pane as a person meets it: no token, one saved and tried, one refused, and an ask on its way.
static void sweepFigma(NSWindow *window) {
  [MVSettings.shared showPane:MVSettingsFigma];
  figmaTold(@{@"saved": @NO,
              @"cache": @{@"frames": @0, @"bytes": @0}});
  MVSweepLook(window, @"settings: figma, no token");
  figmaTold(@{@"saved": @YES,
              @"scopes": @[@"file_content:read", @"file_metadata:read"],
              @"cache": @{@"frames": @12, @"bytes": @3480000},
              @"answer": @{@"to": @"test", @"ok": @YES, @"said": @"Figma read the details of “Shop”"}});
  MVSweepLook(window, @"settings: figma, saved and tried");
  NSString *refused = @"Figma refused the saved token (403, \"Token expired\"): it has expired";
  figmaTold(@{@"saved": @YES,
              @"scopes": @[@"file_content:read", @"file_metadata:read", @"file_comments:write"],
              @"cache": @{@"frames": @12, @"bytes": @3480000},
              @"last": @{@"status": @403, @"said": refused, @"at": @0},
              @"answer": @{@"to": @"test", @"ok": @NO, @"said": refused}});
  MVSweepLook(window, @"settings: figma, refused");
  // an ask on its way, as a click on Test leaves it: nothing it says goes out of this sweep
  MVTapEmits(^(__unused NSDictionary *message){});
  NSTextField *link = (NSTextField *)MVSettingsShown(@"figmaLink");
  link.stringValue = @"https://www.figma.com/design/AbC123/Shop?node-id=1-2";
  // told as typing tells it, which is what turns Test on
  [(id<NSTextFieldDelegate>)link.delegate controlTextDidChange:[NSNotification notificationWithName:NSControlTextDidChangeNotification object:link]];
  [(NSButton *)MVSettingsShown(@"figmaTest") performClick:nil];
  MVSweepLook(window, @"settings: figma, asking");
  MVTapEmits(nil);
  figmaTold(@{@"saved": @NO,
              @"cache": @{@"frames": @0, @"bytes": @0}});
}

/// The Network pane's list and a request's card at Large, in a device's window of the size the sweep stands in.
static void sweepLargeNetwork(NSAppearanceName appearance, NSSize size) {
  MVSetPaneText(MVPaneTextLarge);
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  window.poses = YES;
  [window configure:@{@"title": @"emulator-5554",
                      @"look": @{@"name": @"Pixel 9 Pro XL", @"frame": @{@"model": @"Pixel 9 Pro XL", @"platform": @"android"}, @"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(1344, 2992)];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:appearance];
  // sized first, as the sweep sizes a window of its own: a window made narrow with the Inspector open gives it up
  [window.nsWindow setContentSize:size];
  [window showPane:MVPaneNetwork];
  MVNetworkPane *pane = window.inspector.network;
  NSMutableArray *entries = [NSMutableArray array];
  for (NSInteger i = 1; i <= 12; i++) [entries addObject:MVNetworkRequest(i, i % 3 ? @"GET" : @"POST", [NSString stringWithFormat:@"https://api.example.test/v1/items/%ld?page=%ld", (long)i, (long)i], i % 5 ? 200 : 503, 40 + i * 7)];
  // the pane says since when the capture began, a time of day of its own, the same in every run
  NSMutableDictionary *shown = [@{@"op": @"network",
                                  @"capturing": @"probe",
                                  @"since": @1793000000000,
                                  @"total": @(entries.count),
                                  @"entries": entries} mutableCopy];
  [pane show:shown];
  [window.nsWindow setContentSize:size];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"window: pane Network, Large text");
  // and its window the time gone: begun 90 s before the clock the sweep holds, it reads 01:30, as the other captures do
  shown[@"since"] = @(floor(MVNow().timeIntervalSince1970) * 1000 - 90000);
  [pane show:shown];
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(MAX(size.width, pane.home.contentMinSize.width), MAX(size.height, pane.home.contentMinSize.height))];
  pane.home.appearance = window.nsWindow.appearance;
  MVPump(0.05);
  MVSweepLook(pane.home, @"window: network, Large text");
  [pane openWindow:NO];
  [window.nsWindow orderOut:nil];
  MVSetPaneText(MVPaneTextSmall);
}

void MVSweepSettings(NSAppearanceName appearance, NSSize size, NSString *variant) {
  // the Network pane at Large where a pane is at its least and at the hub's own size, in English and in Turkish
  if ([@[@"en-light-520", @"en-light-1240", @"tr-dark-520", @"tr-dark-1240"] containsObject:variant]) sweepLargeNetwork(appearance, size);
  // Settings has a size of its own, which the sweep's sizes do not change: its panes at the two sizes the book lays out
  if (size.width != 520 && size.width != 1240) return;
  MVSettings *settings = MVSettings.shared;
  // made anew in each language: its words are set as it is made
  [settings.window close];
  [settings setValue:nil forKey:@"window"];
  [settings show];
  NSWindow *window = settings.window;
  window.appearance = [NSAppearance appearanceNamed:appearance];
  for (NSString *pane in @[MVSettingsGeneral, MVSettingsWindow, MVSettingsMac]) {
    [settings showPane:pane];
    MVSweepLook(window, [@"settings: " stringByAppendingString:pane]);
  }
  sweepFigma(window);
  [window orderOut:nil];
}

/// Settings opened anew and left a moment, as a person's first click comes, where the checks before click at once: Figma's
/// pane is made meanwhile, a part a pass, and its first click shows it made.
static void checkFigmaAhead(MVSettings *settings) {
  [settings.window close];
  [settings setValue:nil forKey:@"window"];
  [settings show];
  NSWindow *window = settings.window;
  MVShownMs(window, ^{});
  MVPump(0.3);
  MVFigmaSettings *figma = [settings valueForKey:@"_made"][MVSettingsFigma];
  BOOL made = figma && !figma.partsAhead.count;
  double click = MVShownMs(window, ^{
    [settings showPane:MVSettingsFigma];
  });
  [window close];
  // each part's own hold of the main thread, a pane's made anew: the moment's longest pass is Settings' own, to 15 ms with
  // no part made in it. Judged by the wall, as a person feels it, its CPU beside it
  MVFigmaSettings *fresh = [MVFigmaSettings new];
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  double step = 0;
  for (dispatch_block_t part in fresh.partsAhead) {
    double from = MVNowMs(), cpu = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6;
    part();
    double ms = MVNowMs() - from;
    cpu = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6 - cpu;
    step = MAX(step, ms);
    [parts addObject:[NSString stringWithFormat:@"%.1f (CPU %.1f)", ms, cpu]];
  }
  MVJudgeTime(@"speed: Settings' Figma pane is made as Settings stands open, a part a pass, each under 8 ms", made && step < kAheadMs, [NSString stringWithFormat:@"made %d; parts %@ ms (budget %.0f ms)", made, [parts componentsJoinedByString:@", "], kAheadMs]);
  MVJudgeTime(@"speed: Figma's first click a moment after Settings opens comes with its pane made", click < kAheadClickMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", click, kAheadClickMs]);
}

/// What `button` draws in its own size, on a ground of one colour.
static NSData *drawnAlone(NSButton *button) {
  button.frame = (NSRect){NSZeroPoint, button.intrinsicContentSize};
  NSBitmapImageRep *picture = [button bitmapImageRepForCachingDisplayInRect:button.bounds];
  [button cacheDisplayInRect:button.bounds toBitmapImageRep:picture];
  return [NSData dataWithBytes:picture.bitmapData length:(NSUInteger)(picture.bytesPerRow * picture.pixelsHigh)];
}

/// A box and a button of Settings come without a size of their own, which the page's rules give them: AppKit's makers
/// lay each out once or twice first, a fifth of what Settings took to open. They look as those do.
static void checkMadeUnsized(void) {
  NSButton *box = MVSettingsBox(@"Use other apps", @"box", NSApp, @selector(unhide:)), *button = MVSettingsButton(@"Check Now", @"button", NSApp, @selector(unhide:));
  NSSize boxed = box.frame.size, pushed = button.frame.size;
  NSButton *theirBox = [NSButton checkboxWithTitle:MVWord(@"Use other apps") target:nil action:nil], *theirs = [NSButton buttonWithTitle:MVWord(@"Check Now") target:nil action:nil];
  BOOL alike = [drawnAlone(box) isEqual:drawnAlone(theirBox)] && [drawnAlone(button) isEqual:drawnAlone(theirs)];
  MVCheck(@"settings: a box and a button are laid out by their page alone, and look as the system's own", NSEqualSizes(boxed, NSZeroSize) && NSEqualSizes(pushed, NSZeroSize) && alike, [NSString stringWithFormat:@"made %@ and %@, alike %d", NSStringFromSize(boxed), NSStringFromSize(pushed), alike]);
}

/// Every box and pop-up of the app counts its size from its words: to the point the one AppKit lays out to measure, which
/// keeps a pop-up a point wider, as a title a hair short is cut.
static void checkCounted(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *title in @[@"a", @"Use other apps", @"Keep the screen's text size", @"Uygulamanın kendi değişkenleri", @"iPhone 17 Pro Max", @"Ölçümü baştan al — şimdi"]) {
    NSSize box = MVCheckbox(title, NSApp, @selector(unhide:)).intrinsicContentSize, theirBox = [NSButton checkboxWithTitle:title target:nil action:nil].intrinsicContentSize;
    if (fabs(box.width - theirBox.width) > 0.5 || box.height != theirBox.height) [wrong addObject:[NSString stringWithFormat:@"box “%@” %@ for %@", title, NSStringFromSize(box), NSStringFromSize(theirBox)]];
    // a title of two looks, as a scope of Figma's has: its name, and what it is for
    NSMutableAttributedString *looks = [[NSMutableAttributedString alloc] initWithString:title attributes:@{NSFontAttributeName: [NSFont monospacedSystemFontOfSize:12 weight:NSFontWeightRegular]}];
    [looks appendAttributedString:[[NSAttributedString alloc] initWithString:@"  read" attributes:@{NSFontAttributeName: [NSFont systemFontOfSize:10]}]];
    NSButton *dressed = MVCheckbox(title, NSApp, @selector(unhide:)), *theirsDressed = [NSButton checkboxWithTitle:title target:nil action:nil];
    for (NSButton *each in @[dressed, theirsDressed]) each.attributedTitle = looks;
    NSSize twoLooks = dressed.intrinsicContentSize, theirTwo = theirsDressed.intrinsicContentSize;
    if (fabs(twoLooks.width - theirTwo.width) > 0.5 || twoLooks.height != theirTwo.height) [wrong addObject:[NSString stringWithFormat:@"box of two looks “%@” %@ for %@", title, NSStringFromSize(twoLooks), NSStringFromSize(theirTwo)]];
    MVTitlesPopUp *popUp = [MVTitlesPopUp new];
    NSPopUpButton *theirs = [NSPopUpButton new];
    for (NSPopUpButton *each in @[popUp, theirs]) [each addItemsWithTitles:@[@"b", title]];
    NSSize counted = popUp.intrinsicContentSize, laid = theirs.intrinsicContentSize;
    BOOL wide = counted.width >= laid.width - 0.5 && counted.width <= laid.width + 2;
    if (!wide || counted.height != laid.height || popUp.firstBaselineOffsetFromTop != theirs.firstBaselineOffsetFromTop) [wrong addObject:[NSString stringWithFormat:@"pop-up “%@” %@ at %.1f for %@ at %.1f", title, NSStringFromSize(counted), popUp.firstBaselineOffsetFromTop, NSStringFromSize(laid), theirs.firstBaselineOffsetFromTop]];
  }
  MVCheck(@"settings: a box and a pop-up count the size AppKit measures, in either language", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// Shut, Settings is not laid out again at each choice made elsewhere: it says it as it opens.
static void checkShutLeft(MVSettings *settings) {
  [settings show];
  NSWindow *window = settings.window;
  NSRect stood = window.frame;
  [window close];
  // a size only its own page would take back
  NSRect left = NSInsetRect(stood, 0, 20);
  [window setFrame:left display:NO];
  [NSNotificationCenter.defaultCenter postNotificationName:MVChoicesChanged object:nil];
  BOOL kept = NSEqualSizes(window.frame.size, left.size);
  [settings show];
  MVCheck(@"settings: shut, its window is left alone by a choice made elsewhere, and opens as its page is", kept && NSEqualSizes(window.frame.size, stood.size), [NSString stringWithFormat:@"kept %d, then %@ for %@", kept, NSStringFromSize(window.frame.size), NSStringFromSize(stood.size)]);
  [window close];
}

void MVCheckSettingsSpeed(void) {
  checkMadeUnsized();
  checkCounted();
  checkShutLeft(MVSettings.shared);
  MVSettings *settings = MVSettings.shared;
  [settings.window close];
  [settings setValue:nil forKey:@"window"];
  // from the ask to its window drawn and committed: the window is made in it
  double start = MVNowMs();
  [settings show];
  NSWindow *window = settings.window;
  MVShownMs(window, ^{});
  double opened = MVNowMs() - start;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  double first = 0, again = 0;
  for (int round = 0; round < 2; round++)
    for (NSString *pane in @[MVSettingsWindow, MVSettingsFigma, MVSettingsGeneral]) {
      double ms = MVShownMs(window, ^{
        [settings showPane:pane];
      });
      if (round) again = MAX(again, ms);
      else first = MAX(first, ms);
      [said addObject:[NSString stringWithFormat:@"%@ %.1f", pane, ms]];
    }
  [window close];
  MVJudgeTime(@"speed: Settings opens within a pass a person does not feel", opened < kOpenMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", opened, kOpenMs]);
  MVJudgeTime(@"speed: each pane of Settings comes the first time and again within a pass a person does not feel", first < kFirstPaneMs && again < kPaneMs, [NSString stringWithFormat:@"%@; first %.1f ms (budget %.0f ms), again %.1f ms (budget %.0f ms)", [said componentsJoinedByString:@", "], first, kFirstPaneMs, again, kPaneMs]);
  checkFigmaAhead(settings);
  MVCheckNetworkSized();
}

void MVJudgeSettingsSized(NSDictionary<NSString *, NSNumber *> *took) {
  MVJudgeTime(@"speed: with 5,000 requests, Settings' text size set to Large", took[@"sized"].doubleValue < kSizedMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.1f ms)", took[@"sized"].doubleValue, kSizedMs]);
}
