// The run page: a test run's own page in a window of the app, and what a person does with a run at its head. Share lists
// what the folder holds as `test share` says it and packs a copy of what is ticked, a video only where a person ticks it,
// as no video is painted over; the system's share sheet takes the copy from there. Run Again runs one file again on its
// device, by the command the page shows for it. What a run holds comes from the hub, which reads the folder as
// `test share` does: this window reads no record of its own.
#import "RunPage.h"
#import "Defaults.h"
#import "Place.h"
#import "Updates.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"
#import <WebKit/WebKit.h>

static const double kWide = 1000, kTall = 760, kLeastWide = 720, kLeastTall = 420, kBarHigh = 52, kBarSide = 14, kWaitWide = 360;
static NSString *const kKind = @"pageKind:";

/// The kinds a copy may leave out, by the word `test share` takes, with the tick's words and whether it starts ticked.
static NSArray<NSArray *> *shareKinds(void) {
  return @[@[@"video", @"Videos", @NO], @[@"logs", @"Logs and crash reports", @YES], @[@"trees", @"Screen trees", @YES]];
}

/// A file's outcome, as Run Again's list says it.
static NSString *outcomeWord(NSString *outcome) {
  return @{@"failed": @"failed", @"flaky": @"flaky", @"not_run": @"not run"}[outcome] ?: @"passed";
}

/// What a Run Again came to, in a sentence of the window's: its exit code is the verdict of its run, but for a file its
/// device kept from running, which did not fail, as its count says. Nil where the command could not run it, which its
/// own last line says.
static NSString *_Nullable againSaid(int code, BOOL stopped, NSString *_Nullable said) {
  if (stopped) return @"Stopped";
  if (code == 1 && [said containsString:@", 0 failed, 1 not run"]) return @"Not run: its device did not open.";
  return @{@0: @"Passed this time.",
           @1: @"Failed again.",
           @3: @"Could not judge"}[@(code)];
}

/// What the window is named by: the project's folder, where a run's own stands under one of appdyno's names in it, and any
/// other folder of a run, as a copy a person was sent, by its own name.
static NSString *projectOf(NSString *folder) {
  NSArray<NSString *> *ours = @[@"appdyno-artifacts", @"appdyno-again", @"appdyno-repro", @"appdyno-perf", @"appdyno-test"];
  for (NSString *at = folder; at.length > 1; at = at.stringByDeletingLastPathComponent)
    if ([ours containsObject:at.lastPathComponent]) return at.stringByDeletingLastPathComponent.lastPathComponent;
  return folder.lastPathComponent;
}

/// The last line a command said, as it said it.
static NSString *lastLine(NSString *_Nullable said) {
  NSArray<NSString *> *lines = [[said ?: @"" stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet] componentsSeparatedByString:@"\n"];
  return lines.lastObject ?: @"";
}

static MVRunPage *gShown;

@interface MVRunPage () <WKNavigationDelegate>
@end

@implementation MVRunPage {
  MVOffscreenWindow *_window;
  WKWebView *_web;
  NSStackView *_words;
  NSView *_verdict;
  NSTextField *_counted, *_said;
  /// A Share or a Run Again under way, as every wait is shown, with Stop for a run again.
  MVWaitView *_wait;
  NSButton *_share, *_stop;
  MVAccentButton *_again;
  NSMenu *_cases;
  /// The rule that keeps a page to its files is in: no page is loaded before it.
  BOOL _confined;
  NSString *_running;
  NSMutableString *_heard;
}

+ (MVRunPage *)shown {
  return gShown;
}

- (instancetype)init {
  if ((self = [super init])) {
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    _window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(160, 140, kWide, kTall) styleMask:style backing:NSBackingStoreBuffered defer:NO];
    _window.releasedWhenClosed = NO;
    _window.contentMinSize = NSMakeSize(kLeastWide, kLeastTall);
    // where a person left it; a test's run keeps no frame by the app's id
    if (!MVPlaceIsBehind() && !MVDefaultsAreATest()) _window.frameAutosaveName = @"run";
    // a page keeps nothing in the person's Library, and runs no script of its own: a run's folder may be anyone's copy
    WKWebViewConfiguration *look = [WKWebViewConfiguration new];
    look.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    look.defaultWebpagePreferences.allowsContentJavaScript = NO;
    _web = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:look];
    _web.navigationDelegate = self;
    // a page that came in a copy may name a picture or a style on a server, which would tell its sender who opened it and
    // when: nothing but a file is fetched, and which files is the folder's to say. The rule is compiled into a folder that
    // is not the person's Library, and with no rule there is no page
    WKUserContentController *content = look.userContentController;
    NSString *rules = @"[{\"trigger\":{\"url-filter\":\".*\"},\"action\":{\"type\":\"block\"}},"
                       "{\"trigger\":{\"url-filter\":\"^file:\"},\"action\":{\"type\":\"ignore-previous-rules\"}}]";
    NSURL *kept = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:@"appdyno-run-page"]];
    [[WKContentRuleListStore storeWithURL:kept] compileContentRuleListForIdentifier:@"files"
                                                             encodedContentRuleList:rules
                                                                  completionHandler:^(WKContentRuleList *list, __unused NSError *error) {
                                                                    if (!list) return;
                                                                    [content addContentRuleList:list];
                                                                    self->_confined = YES;
                                                                    if (self->_file) [self showPage];
                                                                  }];
    _cases = [[NSMenu alloc] initWithTitle:@""];
    NSView *bar = [self bar], *ground = [NSView new];
    for (NSView *part in @[bar, _web]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [ground addSubview:part];
    }
    [NSLayoutConstraint activateConstraints:@[
      [bar.topAnchor constraintEqualToAnchor:ground.topAnchor],
      [bar.leadingAnchor constraintEqualToAnchor:ground.leadingAnchor
                                        constant:kBarSide],
      [bar.trailingAnchor constraintEqualToAnchor:ground.trailingAnchor
                                         constant:-kBarSide],
      [bar.heightAnchor constraintEqualToConstant:kBarHigh],
      [_web.topAnchor constraintEqualToAnchor:bar.bottomAnchor],
      [_web.leadingAnchor constraintEqualToAnchor:ground.leadingAnchor],
      [_web.trailingAnchor constraintEqualToAnchor:ground.trailingAnchor],
      [_web.bottomAnchor constraintEqualToAnchor:ground.bottomAnchor],
    ]];
    _window.contentView = ground;
  }
  return self;
}

/// The verdict and its count, what a Share or a Run Again is doing, and the buttons.
- (NSView *)bar {
  _verdict = [NSView new];
  _counted = MVText(@"", MVStyleBody);
  _wait = MVNewWait(MVStyleSub, kWaitWide);
  _wait.hidden = YES;
  // Stop stands with what it stops, the run again under way
  [_wait stopWith:@"Stop" name:@"pageStop" target:self action:@selector(stopClicked:)];
  _stop = _wait.stop;
  // a sentence of the window's, put in the Mac's language before it is set, or what a command said, as it said it
  _said = MVContentText(@"", MVStyleSub);
  _words = [NSStackView stackViewWithViews:@[_verdict, _counted, _wait, _said]];
  _words.spacing = 10;
  [_said setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  // the main act after a run that did not pass, and after one that did there is none
  _again = (MVAccentButton *)MVPlaceButton(@"Run Again", @"pageAgain", self, @selector(againClicked:));
  _share = MVPlaceButton(@"Share…", @"pageShare", self, @selector(shareClicked:));
  return MVPlaceRow(_words, @[_again, _share]);
}

- (NSWindow *)window {
  return _window;
}

- (NSString *)folder {
  return _file.stringByDeletingLastPathComponent;
}

- (NSView *)web {
  return _web;
}

- (nullable NSURL *)pageURL {
  return _web.URL;
}

- (NSString *)status {
  return _running ? _wait.words : _said.stringValue;
}

- (NSMenu *)cases {
  return _cases;
}

/// The page asked for, once the rule is in: asked before it, it waits for the rule.
- (void)showPage {
  NSURL *page = [NSURL fileURLWithPath:_file];
  [_web loadFileURL:page allowingReadAccessToURL:page.URLByDeletingLastPathComponent];
}

/// A page into the window, and a question to the hub for what its folder holds.
- (void)load:(NSString *)file {
  _file = [file copy];
  _facts = nil;
  _window.title = MVFormat(@"%@: Run", @[projectOf(self.folder)]);
  // ⌘-click on the title says where it is
  _window.representedURL = [NSURL fileURLWithPath:self.folder];
  if (_confined) [self showPage];
  // in the Mac's language as it is when a page opens
  _stop.title = MVWord(@"Stop");
  _again.title = MVWord(@"Run Again");
  _share.title = MVWord(@"Share…");
  [_cases removeAllItems];
  [self showVerdict:nil];
  [self enable];
  MVAskClients(@"runPage", @{@"folder": self.folder});
}

/// What stands beside the verdict: what the run came to, by the hub's word, and how many of the files it holds passed. That
/// every one of them did is no word on the run, which may hold half of its files, or a measure nothing was decided of.
static NSString *headOf(NSDictionary *facts) {
  NSString *said = facts[@"said"], *all = [facts[@"all"] stringValue];
  if ([said isEqual:@"All passed"] || [all isEqual:@"0"]) return MVWord(said);
  NSString *count = MVFormat(@"%@ of %@ flows passed.", @[[facts[@"passed"] stringValue], all]);
  return !said || [said isEqual:@"Some failed"] ? count : [@[MVWord(said), count] componentsJoinedByString:@" · "];
}

- (void)showVerdict:(nullable NSDictionary *)facts {
  NSString *word = facts[@"verdict"];
  // a pass that may not be whole is no green one
  BOOL unsure = [facts[@"said"] isEqual:@"Passed, but may be incomplete"];
  BOOL pass = [word isEqual:@"PASS"] && !unsure, undecided = unsure || [word isEqual:@"INCONCLUSIVE"];
  NSView *chip = word ? MVChip(pass ? @"checkmark.circle.fill" : undecided ? @"exclamationmark.triangle.fill"
                                                                           : @"xmark.octagon.fill",
                               MVWord(@{@"PASS": @"Passed", @"INCONCLUSIVE": @"Undecided"}[word] ?: @"Failed"),
                               pass ? MVGreen() : undecided ? MVOrange()
                                                            : MVRed())
                      : [NSView new];
  [_words insertArrangedSubview:chip atIndex:0];
  [_verdict removeFromSuperview];
  _verdict = chip;
  _counted.stringValue = word ? headOf(facts) : @"";
  _again.quiet = !word || [word isEqual:@"PASS"];
}

/// What the hub read of the folder shown: the verdict, Run Again's list with the files to look at first, and Share.
- (void)showFacts:(NSDictionary *)facts {
  // an answer for a page this window has since left
  if (![facts[@"folder"] isEqual:self.folder]) return;
  _facts = facts;
  if (facts[@"error"]) [self tell:MVSentence(facts[@"error"])];
  // not over a Share or a Run Again under way, or what one came to
  else if (facts[@"because"] && !_running && !_said.stringValue.length) [self tell:MVSentence(facts[@"because"])];
  [self showVerdict:facts[@"error"] ? nil : facts];
  [_cases removeAllItems];
  BOOL looked = NO;
  for (NSDictionary *c in facts[@"cases"]) {
    if (looked && ![c[@"look"] boolValue]) {
      NSMenuItem *gap = NSMenuItem.separatorItem;
      gap.tag = -1;
      [_cases addItem:gap];
    }
    looked = [c[@"look"] boolValue];
    NSString *title = MVFormat(@"%@ on %@: %@", @[c[@"label"] ?: @"", c[@"device"] ?: @"", MVWord(outcomeWord(c[@"outcome"]))]);
    NSMenuItem *item = [_cases addItemWithTitle:title action:@selector(againPicked:) keyEquivalent:@""];
    item.target = self;
    item.tag = [c[@"n"] integerValue];
  }
  [self enable];
}

- (void)enable {
  BOOL ready = _facts && !_facts[@"error"] && !_running;
  _share.enabled = ready;
  _again.enabled = ready && _cases.numberOfItems > 0;
  // while it runs again, what the last run came to is no word on this one
  _verdict.hidden = _counted.hidden = [_running isEqual:@"again"];
}

- (void)tell:(NSString *)words {
  _said.stringValue = words;
  _said.toolTip = words.length ? words : nil;
  if (words.length) MVAnnounce(words);
}

/// A command under way, said as every wait is, with how long once past 3 s: Stop only for a run again, which the hub
/// takes a stop for.
- (void)waitFor:(NSString *)words stops:(BOOL)stops {
  [self tell:@""];
  _wait.words = words;
  _wait.since = [NSDate date];
  _stop.hidden = !stops;
  _wait.hidden = NO;
  MVAnnounce(words);
}

/// Run Again's list, on a click: a menu takes the screen, which a window kept behind never does.
- (void)againClicked:(NSButton *)sender {
  if (MVPlaceIsBehind() || !sender.enabled) return;
  [_cases popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, NSHeight(sender.bounds) + 6) inView:sender];
}

- (void)againPicked:(NSMenuItem *)item {
  if (_running || !_facts) return;
  MVAskClients(@"run", @{@"name": @"again", @"folder": self.folder, @"case": @(item.tag)});
}

- (void)stopClicked:(id)sender {
  MVAskClients(@"run", @{@"name": @"again", @"stop": @YES});
}

/// The sheet that says what the folder holds before a copy of it goes anywhere, with a tick for each kind it may leave out.
- (void)shareClicked:(id)sender {
  if (!_share.enabled) return;
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(@"Share This Run");
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSString *line in _facts[@"holds"]) [lines addObject:MVSentence([line stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet])];
  alert.informativeText = [lines componentsJoinedByString:@"\n"];
  NSStackView *ticks = [NSStackView new];
  ticks.orientation = NSUserInterfaceLayoutOrientationVertical;
  ticks.alignment = NSLayoutAttributeLeading;
  for (NSArray *kind in shareKinds()) {
    if ([_facts[@"kinds"][kind[0]] integerValue] == 0) continue;
    NSButton *tick = [NSButton checkboxWithTitle:MVWord(kind[1]) target:nil action:nil];
    tick.identifier = [kKind stringByAppendingString:kind[0]];
    tick.state = [kind[2] boolValue] ? NSControlStateValueOn : NSControlStateValueOff;
    [ticks addArrangedSubview:tick];
  }
  if (ticks.arrangedSubviews.count) {
    [ticks setFrameSize:ticks.fittingSize];
    alert.accessoryView = ticks;
  }
  [alert addButtonWithTitle:MVWord(@"Share…")].identifier = @"pageShareGo";
  MVAlertCancel(alert, @"pageShareCancel");
  NSString *folder = self.folder;
  [alert beginSheetModalForWindow:_window
                completionHandler:^(NSModalResponse answer) {
                  if (answer != NSAlertFirstButtonReturn) return;
                  NSMutableArray<NSString *> *with = [NSMutableArray array], *without = [NSMutableArray array];
                  for (NSButton *tick in ticks.arrangedSubviews) {
                    NSString *kind = [tick.identifier substringFromIndex:kKind.length];
                    // what is not ticked is left out; a video ticked is said to go, as `test share` packs none unasked
                    if (tick.state != NSControlStateValueOn) [without addObject:kind];
                    else if ([kind isEqual:@"video"]) [with addObject:kind];
                  }
                  NSMutableDictionary *asked = [@{@"name": @"share", @"folder": folder} mutableCopy];
                  if (with.count) asked[@"with"] = [with componentsJoinedByString:@","];
                  if (without.count) asked[@"without"] = [without componentsJoinedByString:@","];
                  MVAskClients(@"run", asked);
                }];
}

/// A copy packed, to the system's share sheet: a window kept behind only notes it.
- (void)offer:(NSString *)zip {
  if (MVPlaceIsBehind()) return MVOpenOutside([@"share " stringByAppendingString:zip]);
  NSSharingServicePicker *picker = [[NSSharingServicePicker alloc] initWithItems:@[[NSURL fileURLWithPath:zip]]];
  [picker showRelativeToRect:_share.bounds ofView:_share preferredEdge:NSRectEdgeMinY];
}

/// How a Share or a Run Again goes: a run again that wrote its page is shown in its place.
- (void)heard:(NSDictionary *)run {
  NSString *name = run[@"name"];
  if (run[@"started"]) {
    _running = name;
    _heard = [NSMutableString string];
    [self waitFor:MVWord([name isEqual:@"share"] ? @"Packing…" : @"Running again…") stops:[name isEqual:@"again"]];
    [self enable];
  }
  if ([run[@"text"] isKindOfClass:NSString.class]) [_heard appendString:run[@"text"]];
  if (!run[@"code"]) return;
  _running = nil;
  _wait.hidden = YES;
  [self enable];
  int code = [run[@"code"] intValue];
  NSString *file = run[@"file"];
  if ([name isEqual:@"share"] && code == 0 && file) {
    [self tell:@""];
    return [self offer:file];
  }
  NSString *said = [name isEqual:@"again"] ? againSaid(code, [run[@"stopped"] boolValue], _heard) : nil;
  NSString *last = run[@"line"] ?: lastLine(_heard);
  [self tell:said ? MVWord(said) : last];
  if ([name isEqual:@"again"] && file) [self load:file];
}

/// The page itself, at any place on it. A file of the run's it links to, as a log or a video, opens outside in what the Mac
/// has for it; nothing else does, as a folder that came in a copy may link to anything.
- (void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
  NSURL *to = action.request.URL;
  if (to.isFileURL && [to.path isEqual:_file]) return decide(WKNavigationActionPolicyAllow);
  decide(WKNavigationActionPolicyCancel);
  NSString *path = to.URLByStandardizingPath.path;
  BOOL evidence = [@[@"png", @"jpg", @"jpeg", @"mov", @"mp4", @"json", @"txt", @"har"] containsObject:path.pathExtension.lowercaseString];
  if (to.isFileURL && evidence && [path hasPrefix:[self.folder stringByAppendingString:@"/"]]) MVOpenOutside(path);
}

@end

void MVOpenPage(NSString *file) {
  NSString *record = [file.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"run.json"];
  if (![file.lastPathComponent isEqual:@"index.html"] || ![NSFileManager.defaultManager fileExistsAtPath:record]) return MVOpenOutside(file);
  if (!gShown) gShown = [MVRunPage new];
  [gShown tell:@""];
  [gShown load:file];
  MVPresent((MVOffscreenWindow *)gShown.window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
}

BOOL MVRunPageHeard(NSDictionary *message) {
  if ([message[@"runPage"] isKindOfClass:NSDictionary.class]) {
    [gShown showFacts:message[@"runPage"]];
    return YES;
  }
  NSDictionary *run = message[@"run"];
  if (![run isKindOfClass:NSDictionary.class] || !([run[@"name"] isEqual:@"again"] || [run[@"name"] isEqual:@"share"])) return NO;
  [gShown heard:run];
  return YES;
}

BOOL MVRunPagePoke(NSDictionary *message) {
  if ([message[@"page"] isKindOfClass:NSString.class]) {
    MVOpenPage(message[@"page"]);
    return YES;
  }
  NSString *name = message[@"clickOn"];
  if (!gShown || ![name isKindOfClass:NSString.class] || ![name hasPrefix:@"page"]) return NO;
  if ([name hasPrefix:@"pageAgain:"]) {
    // a file of Run Again's list, chosen as its menu would choose it
    NSInteger at = [gShown.cases indexOfItemWithTag:[name substringFromIndex:@"pageAgain:".length].integerValue];
    if (at >= 0) [gShown.cases performActionForItemAtIndex:at];
    MVEmit(@{@"op": @"clicked",
             @"name": name,
             @"found": at >= 0 ? @YES : @NO});
    return YES;
  }
  NSWindow *window = gShown.window.attachedSheet ?: gShown.window;
  MVEmit(MVClickControl(window, MVFindControl(window.contentView, name), name));
  return YES;
}
