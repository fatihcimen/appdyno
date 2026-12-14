// The app's own items in every window's menu, About, Check for Updates and Settings, and Settings' window. Run from the
// app, its own process looks for releases and installs one, and the hub's window shows what it found; a copy run by npm
// is updated by `appdyno update`, which the hub runs for a look.
#import "Settings.h"
#import "Defaults.h"
#import "Figma.h"
#import "HubParts.h"
#import "Place.h"
#import "ProblemReport.h"
#import "Toast.h"
#import "Updates.h"
#import "Words.h"
#import <sys/sysctl.h>

static BOOL gByItselfHere = YES;
/// Settings' width, its margins and the column its controls stand in, and how far a checkbox's title is from its edge.
static const double kWide = 480, kMargin = 20, kColumn = 320, kBoxIndent = 20;
/// The project's home, whose pages the Help menu opens.
static NSString *const kHome = @"https://github.com/fatihcimen/appdyno";
static NSMutableArray<NSArray *> *gTold;
/// The name of the toast a look or an install waits in.
static NSString *const kUpdateWait = @"updateWait";

BOOL MVInTheApp(void) {
  return NSProcessInfo.processInfo.environment[@"APPDYNO_HELPERS"] != nil;
}

BOOL MVUpdatesByItselfOn(void) {
  if (MVPlaceIsBehind()) return gByItselfHere;
  id kept = [MVAppDefaults() objectForKey:MVUpdatesByItself];
  return kept ? [kept boolValue] : YES;
}

void MVSetUpdatesByItself(BOOL on) {
  if (MVPlaceIsBehind()) gByItselfHere = on;
  else [MVAppDefaults() setBool:on forKey:MVUpdatesByItself];
}

void MVTellApp(NSString *name, NSDictionary *_Nullable info) {
  if (MVPlaceIsBehind()) {
    if (!gTold) gTold = [NSMutableArray array];
    return [gTold addObject:@[name, info ?: @{}]];
  }
  [NSDistributedNotificationCenter.defaultCenter postNotificationName:name object:nil userInfo:info deliverImmediately:YES];
}

NSArray<NSArray *> *MVToldApp(void) {
  return gTold ?: @[];
}

static NSString *version(void) {
  return NSProcessInfo.processInfo.environment[@"APPDYNO_VERSION"] ?: NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] ?
                                                                                                                                        : @"";
}

NSDictionary *MVAboutOptions(void) {
  char machine[64] = {0};
  size_t size = sizeof machine;
  sysctlbyname("hw.machine", machine, &size, NULL, 0);
  NSString *how = !MVInTheApp() ? @"Updated by appdyno update, from npm." : MVUpdatesByItselfOn() ? @"Updated from appdyno's signed releases on GitHub, looked for as it opens and once a day."
                                                                                                  : @"Updated from appdyno's signed releases on GitHub, looked for when you ask.";
  NSDictionary *look = @{NSFontAttributeName: [NSFont systemFontOfSize:11], NSForegroundColorAttributeName: NSColor.secondaryLabelColor};
  return @{NSAboutPanelOptionApplicationName: @"Appdyno",
           NSAboutPanelOptionApplicationVersion: version(),
           NSAboutPanelOptionVersion: MVFormat(MVInTheApp() ? @"The app, %@" : @"npm, %@", @[@(machine)]),
           NSAboutPanelOptionCredits: [[NSAttributedString alloc] initWithString:MVWord(how) attributes:look]};
}

@interface MVSettings ()
@property(nonatomic, readwrite) BOOL noticesOn;
@end

BOOL MVSettingsHeard(NSDictionary *message) {
  if ([message[@"figma"] isKindOfClass:NSDictionary.class]) [MVFigma.shared heard:message[@"figma"]];
  else if ([message[@"notices"] isKindOfClass:NSNumber.class]) MVSettings.shared.noticesOn = [message[@"notices"] boolValue];
  else return NO;
  return YES;
}

@implementation MVSettings {
  MVOffscreenWindow *_window;
  NSButton *_byItself;
}

+ (instancetype)shared {
  static MVSettings *one;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    one = [MVSettings new];
  });
  return one;
}

- (instancetype)init {
  if ((self = [super init])) _noticesOn = YES;
  return self;
}

- (NSWindow *)window {
  return _window;
}

- (void)show {
  if (!_window) [self make];
  _byItself.state = MVUpdatesByItselfOn() ? NSControlStateValueOn : NSControlStateValueOff;
  MVPresent(_window, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
}

/// Settings as a Mac's own are laid out: each group's name right-aligned before it, its controls in one column after,
/// and what a control does in small words under it, at the window's standard margins.
- (void)make {
  _window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, kWide, 160) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
  _window.title = MVWord(@"Settings");
  _window.identifier = @"appdynoSettings";
  _window.releasedWhenClosed = NO;
  _window.offscreen = MVPlaceIsBehind();
  _byItself = [NSButton checkboxWithTitle:MVWord(@"Check for updates automatically") target:self action:@selector(byItself:)];
  _byItself.identifier = @"updatesByItself";
  _byItself.enabled = MVInTheApp();
  NSTextField *about = [NSTextField wrappingLabelWithString:MVWord(MVInTheApp() ? @"Appdyno looks for a new release as it opens and once a day, and installs one only when you say so." : @"This copy is updated by appdyno update, in a terminal.")];
  about.font = [NSFont systemFontOfSize:NSFont.smallSystemFontSize];
  about.textColor = NSColor.secondaryLabelColor;
  about.preferredMaxLayoutWidth = kColumn - kBoxIndent;
  [about.widthAnchor constraintEqualToConstant:kColumn - kBoxIndent].active = YES;
  NSButton *now = [NSButton buttonWithTitle:MVWord(@"Check Now") target:self action:@selector(checkNow:)];
  now.identifier = @"checkNow";
  now.enabled = [MVAppItems.shared canCheck];
  NSTextField *label = [NSTextField labelWithString:MVWord(@"Updates:")];
  NSGridView *grid = [NSGridView gridViewWithViews:@[@[label, _byItself], @[NSGridCell.emptyContentView, about], @[NSGridCell.emptyContentView, now]]];
  grid.columnSpacing = 8;
  grid.rowSpacing = 6;
  grid.rowAlignment = NSGridRowAlignmentFirstBaseline;
  [grid columnAtIndex:0].xPlacement = NSGridCellPlacementTrailing;
  [grid columnAtIndex:1].width = kColumn;
  // the words under a box start where its title does, and its button a little lower
  NSGridCell *under = [grid cellForView:about];
  under.xPlacement = NSGridCellPlacementNone;
  under.customPlacementConstraints = @[[about.leadingAnchor constraintEqualToAnchor:_byItself.leadingAnchor constant:kBoxIndent]];
  [grid rowAtIndex:2].topPadding = 6;
  grid.translatesAutoresizingMaskIntoConstraints = NO;
  NSView *content = [NSView new];
  [content addSubview:grid];
  [NSLayoutConstraint activateConstraints:@[
    [grid.topAnchor constraintEqualToAnchor:content.topAnchor
                                   constant:kMargin],
    [grid.bottomAnchor constraintEqualToAnchor:content.bottomAnchor
                                      constant:-kMargin],
    [grid.centerXAnchor constraintEqualToAnchor:content.centerXAnchor],
    [content.widthAnchor constraintEqualToConstant:kWide],
  ]];
  _window.contentView = content;
  [_window setContentSize:NSMakeSize(kWide, content.fittingSize.height)];
  [_window center];
}

- (void)byItself:(NSButton *)sender {
  MVSetUpdatesByItself(sender.state == NSControlStateValueOn);
}

- (void)checkNow:(id)sender {
  [MVAppItems.shared checkForUpdates:sender];
}

@end

@implementation MVAppItems {
  __weak MVHub *_hub;
}

+ (instancetype)shared {
  static MVAppItems *one;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    one = [MVAppItems new];
  });
  return one;
}

/// The hub's window shows what the app's process found, and asks it, from its first pass, for a release it found already:
/// what comes back before the window is open waits for it.
- (void)serveHub:(MVHub *)hub {
  _hub = hub;
  if (!MVInTheApp() || MVPlaceIsBehind()) return;
  __weak MVHub *weak = hub;
  [NSDistributedNotificationCenter.defaultCenter addObserverForName:MVUpdateAnswer
                                                             object:nil
                                                              queue:NSOperationQueue.mainQueue
                                                         usingBlock:^(NSNotification *note) {
                                                           NSDictionary *found = note.userInfo;
                                                           [weak whenOpen:^{
                                                             [weak showUpdate:found];
                                                           }];
                                                         }];
  // the app's process says when it begins what it answers here, as only it knows it will
  [NSDistributedNotificationCenter.defaultCenter addObserverForName:MVUpdateBusy
                                                             object:nil
                                                              queue:NSOperationQueue.mainQueue
                                                         usingBlock:^(NSNotification *note) {
                                                           id version = note.userInfo[@"version"];
                                                           [weak whenOpen:^{
                                                             [weak updateBusy:[version isKindOfClass:NSString.class] ? version : nil];
                                                           }];
                                                         }];
  MVTellApp(MVUpdateWindowUp, nil);
}

- (BOOL)canCheck {
  return MVInTheApp() || _hub != nil;
}

- (void)about:(id)sender {
  [NSApp orderFrontStandardAboutPanelWithOptions:MVAboutOptions()];
}

- (void)checkForUpdates:(id)sender {
  if (MVInTheApp()) return MVTellApp(MVUpdateCheck, nil);
  // by npm: the hub runs `appdyno update --check`, and says what it found; asked as it opens, once it is open
  __weak MVHub *hub = _hub;
  [hub whenOpen:^{
    [hub updateBusy:nil];
  }];
  MVAskClients(@"update", @{});
}

- (void)settings:(id)sender {
  [MVSettings.shared show];
}

/// The project's pages, a Turkish one where the Mac speaks Turkish: each page has one.
static void openPage(NSString *english, NSString *turkish) {
  BOOL inTurkish = [MVWord(@"Help") isEqual:MVInTurkish(@"Help")];
  MVOpenOutside([kHome stringByAppendingString:inTurkish ? turkish : english]);
}

- (void)openDocs:(id)sender {
  openPage(@"#readme", @"/blob/main/README.tr.md");
}

- (void)openTools:(id)sender {
  openPage(@"/blob/main/docs/reference/tools.md", @"/blob/main/docs/reference/tools.tr.md");
}

- (void)reportIssue:(id)sender {
  openPage(@"/issues/new", @"/issues/new");
}

- (void)reportProblem:(id)sender {
  MVReportProblem();
}

/// What cannot be done says why, where a person points at it.
- (BOOL)validateMenuItem:(NSMenuItem *)item {
  if (item.action != @selector(checkForUpdates:)) return YES;
  item.toolTip = self.canCheck ? nil : MVWord(@"This window is updated with appdyno update, in a terminal.");
  return self.canCheck;
}

@end

@implementation MVHub (Updates)

/// Under the hub's toolbar, as a look or an install takes from seconds to a minute: the window stays a person's to use,
/// and what it came to takes its place.
- (void)updateBusy:(NSString *)version {
  NSString *words = version ? MVFormat(@"Installing Appdyno %@…", @[version]) : MVWord(@"Checking for updates…");
  MVToastView *shown = MVToastOf(_window);
  if ([shown.identifier isEqual:kUpdateWait] && [shown.words isEqual:words]) return;
  MVToastWaiting(_window, words, kUpdateWait);
}

/// On the hub's window, where a person is: an offer to install, or what a look found. What was waited on ends first,
/// even where a sheet already stands.
- (void)showUpdate:(NSDictionary *)plain {
  MVToastView *waited = MVToastOf(_window);
  if ([waited.identifier isEqual:kUpdateWait]) [waited leave];
  if (_window.attachedSheet || ![plain[@"title"] isKindOfClass:NSString.class]) return;
  NSAlert *alert = [NSAlert new];
  alert.messageText = plain[@"title"];
  alert.informativeText = plain[@"text"] ?: @"";
  // what went wrong in a person's words, and what the command said whole a click away
  MVAlertDetails(alert, [plain[@"details"] isKindOfClass:NSString.class] ? plain[@"details"] : nil);
  NSString *offer = [plain[@"offer"] isKindOfClass:NSString.class] && MVInTheApp() ? plain[@"offer"] : nil;
  [alert addButtonWithTitle:MVWord(offer ? @"Install and Restart" : @"OK")];
  if (offer) [alert addButtonWithTitle:MVWord(@"Later")];
  alert.buttons.firstObject.identifier = @"updateFirst";
  __weak MVHub *weak = self;
  [alert beginSheetModalForWindow:_window
                completionHandler:^(NSModalResponse answer) {
                  if (!offer) return;
                  BOOL yes = answer == NSAlertFirstButtonReturn;
                  // it waits from the click: the app's process says so too as it begins, which is the same wait
                  if (yes) [weak updateBusy:offer];
                  MVTellApp(yes ? MVUpdateInstall : MVUpdateLater, @{@"version": offer});
                }];
  if (!MVPlaceIsBehind()) [NSApp requestUserAttention:NSInformationalRequest];
}

/// What the hub's own `appdyno update --check` said, for a copy run by npm.
- (void)heardUpdate:(NSString *)said {
  [self showUpdate:MVUpdateWords(said)];
}

@end
