// The app's own items in every window's menu, About, Check for Updates and Settings, whose window is SettingsWindow.m. Run
// from the app, its own process looks for releases and installs one, and the hub's window shows what it found; a copy run
// by npm is updated by `appdyno update`, which the hub runs for a look.
#import "Settings.h"
#import "Defaults.h"
#import "HubParts.h"
#import "Place.h"
#import "ProblemReport.h"
#import "Toast.h"
#import "Updates.h"
#import "Words.h"
#import <sys/sysctl.h>

static BOOL gByItselfHere = YES;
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
  // the menu bar's item: a device chosen there, shown here, Settings, and the sheet for a new emulator
  for (NSString *name in @[MVHubShowDevice, MVHubShowSettings, MVHubNewEmulator])
    [NSDistributedNotificationCenter.defaultCenter addObserverForName:name
                                                               object:nil
                                                                queue:NSOperationQueue.mainQueue
                                                           usingBlock:^(NSNotification *note) {
                                                             [MVAppItems.shared heardMenuBar:note.name info:note.userInfo ?: @{}];
                                                           }];
  MVTellApp(MVUpdateWindowUp, nil);
}

- (void)heardMenuBar:(NSString *)name info:(NSDictionary *)info {
  if ([name isEqual:MVHubShowSettings]) return [MVSettings.shared show];
  if ([name isEqual:MVHubNewEmulator]) {
    __weak MVHub *hub = _hub;
    [hub comeForward];
    // said again to a window that has just opened, it finds the sheet standing
    return [hub whenOpen:^{
      [hub ask:@"emulator"];
    }];
  }
  // any process may post it: a serial or nothing
  id serial = info[@"serial"];
  if (![name isEqual:MVHubShowDevice] || ![serial isKindOfClass:NSString.class] || !_hub) return;
  [_hub want:serial];
  [_hub comeForward];
}

- (BOOL)canCheck {
  return MVInTheApp() || _hub != nil;
}

- (BOOL)hasHub {
  return _hub != nil;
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

- (void)openWindowHelp:(id)sender {
  openPage(@"/blob/main/docs/reference/mirror.md", @"/blob/main/docs/reference/mirror.tr.md");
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
