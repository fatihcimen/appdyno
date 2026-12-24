// The app's own process: its item in the menu bar, and what starts the hub and a window. It holds no device, and no
// Node runs while it waits. The hub and each window are the command line's `appdyno`, in processes of their own, so
// the app and the npm package run one code, and a crash there costs this nothing.
//   Appdyno           the hub, and the item in the menu bar
//   Appdyno --behind  the same, kept off every screen, for a test on a Mac a person is using
//   Appdyno --menu    prints what the menu lists, and ends
//   Appdyno --said <update --check's words>   prints what a person is told of them, and ends, for a test
#import "../Viewer/Defaults.h"
#import "../Viewer/Updates.h"
#import "../Viewer/Words.h"
#import <Cocoa/Cocoa.h>
#import <libproc.h>

/// The hub's window, by its bundle in this app's Helpers.
static NSString *const kWindowBundle = @"dev.appdyno.window";

/// The release a person last said no to, which is not offered again by itself, and when a release was last looked for.
static NSString *const SaidNo = @"declinedUpdate";
static NSString *const LookedAt = @"lastUpdateCheck";
/// A look a day, by the clock on the wall: a timer of a day counts no sleep, and a laptop sleeps most of its days.
static const NSTimeInterval kDay = 24 * 60 * 60, kHour = 60 * 60;

static NSString *Command(void) {
  return [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"bin/appdyno"];
}

/// `ended` is set before it runs, so that one that ends at once is heard too.
static NSTask *Start(NSArray<NSString *> *words, id output, void (^ended)(NSTask *)) {
  NSTask *task = [NSTask new];
  task.terminationHandler = ended;
  task.executableURL = [NSURL fileURLWithPath:Command()];
  task.arguments = words;
  task.standardInput = NSFileHandle.fileHandleWithNullDevice;
  task.standardOutput = output;
  task.standardError = output;
  return [task launchAndReturnError:NULL] ? task : nil;
}

/// What a command says, whole, on the main queue, once it has ended.
static void Ask(NSArray<NSString *> *words, void (^done)(int code, NSString *said)) {
  NSPipe *pipe = NSPipe.pipe;
  NSTask *task = Start(words, pipe, nil);
  if (!task) return done(127, MVWord(@"appdyno could not be started"));
  [pipe.fileHandleForWriting closeFile];
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSData *data = [pipe.fileHandleForReading readDataToEndOfFile];
    [task waitUntilExit];
    NSString *said = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"";
    int code = task.terminationStatus;
    dispatch_async(dispatch_get_main_queue(), ^{
      done(code, [said stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]);
    });
  });
}

@interface AppMenu : NSObject <NSApplicationDelegate, NSMenuDelegate>
@end

@implementation AppMenu {
  NSStatusItem *_item;
  NSTask *_hub;
  BOOL _behind;
  NSArray<NSDictionary *> *_devices;
  /// Why each list that could not be read was not, with what to do.
  NSArray<NSDictionary *> *_failed;
  BOOL _noAdb, _noEmulator;
  /// The release offered now, which is all an Install from the window may install, and what was said of it.
  NSString *_update;
  NSDictionary *_offered;
  NSTimer *_hourly;
  /// The hub's window has said it hears the app since its process started; and what was asked of it before it had.
  BOOL _windowUp;
  NSArray *_pending;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
  [MVDefaults() registerDefaults:@{MVUpdatesByItself: @YES}];
  NSArray<NSString *> *args = NSProcessInfo.processInfo.arguments;
  _behind = [args containsObject:@"--behind"];
  if ([args containsObject:@"--menu"]) return [self printMenu];
  NSUInteger said = [args indexOfObject:@"--said"];
  if (said != NSNotFound && said + 1 < args.count) {
    NSDictionary *plain = MVUpdateWords(args[said + 1]);
    printf("%s\n%s\n%s\n", [plain[@"title"] UTF8String], [plain[@"text"] UTF8String], [plain[@"offer"] ?: @"" UTF8String]);
    return [NSApp terminate:nil];
  }
  // an app that moved: what points at it follows, and with nothing stale this writes nothing
  Ask(@[@"install", @"--moved"], ^(__unused int code, __unused NSString *words){});
  [self showItem];
  [self openHub];
  // a test's app, off every screen, asks no network
  if (_behind) return;
  [self listenToWindow];
  [self lookForUpdate];
  _hourly = [NSTimer scheduledTimerWithTimeInterval:kHour
                                            repeats:YES
                                              block:^(__unused NSTimer *timer) {
                                                [self lookIfDue];
                                              }];
  _hourly.tolerance = 10 * 60;
  [NSWorkspace.sharedWorkspace.notificationCenter addObserverForName:NSWorkspaceDidWakeNotification
                                                              object:nil
                                                               queue:NSOperationQueue.mainQueue
                                                          usingBlock:^(__unused NSNotification *note) {
                                                            [self lookIfDue];
                                                          }];
}

/// The hub's window asks by name, as it is another process: a look now, and a person's yes or no to what was offered.
- (void)listenToWindow {
  NSDistributedNotificationCenter *center = NSDistributedNotificationCenter.defaultCenter;
  [center addObserverForName:MVUpdateCheck
                      object:nil
                       queue:NSOperationQueue.mainQueue
                  usingBlock:^(__unused NSNotification *note) {
                    [self lookNow:YES];
                  }];
  [center addObserverForName:MVUpdateInstall
                      object:nil
                       queue:NSOperationQueue.mainQueue
                  usingBlock:^(NSNotification *note) {
                    // only what was offered: a word from elsewhere installs nothing else. The window waits on an
                    // answer, so one for a version no longer offered is a look again, said where it was asked
                    if (self->_update && [note.userInfo[@"version"] isEqual:self->_update]) [self installInWindow:YES];
                    else [self lookNow:YES];
                  }];
  // a window that opened after a look heard none of it: what is offered and not turned down is said again, and what was
  // asked of it from here before it heard
  [center addObserverForName:MVUpdateWindowUp
                      object:nil
                       queue:NSOperationQueue.mainQueue
                  usingBlock:^(__unused NSNotification *note) {
                    self->_windowUp = YES;
                    if (self->_offered && ![self->_update isEqual:[MVDefaults() stringForKey:SaidNo]]) [self tell:self->_offered inWindow:YES];
                    if (self->_pending) [NSDistributedNotificationCenter.defaultCenter postNotificationName:self->_pending[0] object:nil userInfo:self->_pending[1] deliverImmediately:YES];
                    self->_pending = nil;
                  }];
  [center addObserverForName:MVUpdateLater
                      object:nil
                       queue:NSOperationQueue.mainQueue
                  usingBlock:^(NSNotification *note) {
                    if ([note.userInfo[@"version"] isKindOfClass:NSString.class]) [MVDefaults() setObject:note.userInfo[@"version"] forKey:SaidNo];
                  }];
}

- (void)lookIfDue {
  NSDate *last = [MVDefaults() objectForKey:LookedAt];
  if (![last isKindOfClass:NSDate.class] || -last.timeIntervalSinceNow >= kDay) [self lookForUpdate];
}

/// On opening, then once a day while it runs: a newer release is offered once, and installed only on the person's word.
/// No answer, as offline, or a build with no update key, says nothing.
- (void)lookForUpdate {
  if (![MVDefaults() boolForKey:MVUpdatesByItself]) return;
  [MVDefaults() setObject:NSDate.date forKey:LookedAt];
  Ask(@[@"update", @"--check"], ^(__unused int code, NSString *said) {
    NSDictionary *plain = MVUpdateWords(said);
    self->_update = plain[@"offer"];
    self->_offered = self->_update ? plain : nil;
    NSString *news = self->_update ?: plain[@"latest"];
    if (!news.length || [news isEqual:[MVDefaults() stringForKey:SaidNo]]) return;
    [self tell:plain inWindow:YES];
    // what cannot be installed here is said once a release, as an offer turned down is
    if (!self->_update) [MVDefaults() setObject:news forKey:SaidNo];
  });
}

/// A look a person asked for: always answered, up to date or not, where they asked.
- (void)lookNow:(BOOL)fromWindow {
  [self busy:nil inWindow:fromWindow];
  Ask(@[@"update", @"--check"], ^(__unused int code, NSString *said) {
    NSDictionary *plain = MVUpdateWords(said);
    self->_update = plain[@"offer"];
    self->_offered = self->_update ? plain : nil;
    [self tell:plain inWindow:fromWindow];
  });
}

- (void)checkForUpdates {
  [self lookNow:NO];
}

/// A word to the hub's window, which comes forward for it: said at once, for one that hears, and again as it says it does
/// where it has not said so since its hub started here. Said twice, it is done once.
- (void)tellHub:(NSString *)name info:(nullable NSDictionary *)info {
  [NSDistributedNotificationCenter.defaultCenter postNotificationName:name object:nil userInfo:info deliverImmediately:YES];
  if (!_hub.running || !_windowUp) _pending = @[name, info ?: @{}];
  [self openHub];
}

/// Settings, in the hub's window: the app's choices are made there, for every window of it.
- (void)showSettings {
  [self tellHub:MVHubShowSettings info:nil];
}

/// The hub's sheet for a new emulator, as its own New Emulator… opens it.
- (void)newEmulator {
  [self tellHub:MVHubNewEmulator info:nil];
}

/// A device chosen here: in the hub, or in a window of its own where a person chose so in Settings.
- (void)openDevice:(NSMenuItem *)item {
  if (_behind || [[MVDefaults() stringForKey:MVMenuOpensIn] isEqual:@"window"]) return [self openWindow:item];
  [self tellHub:MVHubShowDevice info:@{@"serial": item.representedObject}];
}

/// A look or an install begins whose answer the hub's window will show: it says it waits, from now until then.
- (void)busy:(nullable NSString *)version inWindow:(BOOL)window {
  if (window && _hub.running) [NSDistributedNotificationCenter.defaultCenter postNotificationName:MVUpdateBusy object:nil userInfo:version ? @{@"version": version} : nil deliverImmediately:YES];
}

/// The hub's window is where a person is: it shows what was found. With none open, an alert of this app's says it.
- (void)tell:(NSDictionary *)plain inWindow:(BOOL)window {
  if (window && _hub.running) {
    [NSDistributedNotificationCenter.defaultCenter postNotificationName:MVUpdateAnswer object:nil userInfo:plain deliverImmediately:YES];
    return;
  }
  if (!plain[@"offer"]) return [self tell:plain[@"title"] saying:plain[@"text"] details:plain[@"details"]];
  if ([self confirm:plain[@"title"] saying:plain[@"text"] with:MVWord(@"Install and Restart")]) return [self installInWindow:NO];
  [MVDefaults() setObject:plain[@"offer"] forKey:SaidNo];
}

/// What did not finish is said where it was asked for: the hub's window waits on it from a yes there.
- (void)installInWindow:(BOOL)window {
  [self busy:_update inWindow:window];
  Ask(@[@"update"], ^(int done, NSString *result) {
    if (done != 0) return [self tell:MVUpdateFailed(result) inWindow:window];
    NSWorkspaceOpenConfiguration *config = NSWorkspaceOpenConfiguration.configuration;
    config.createsNewApplicationInstance = YES;
    [NSWorkspace.sharedWorkspace openApplicationAtURL:NSBundle.mainBundle.bundleURL
                                        configuration:config
                                    completionHandler:^(__unused NSRunningApplication *app, __unused NSError *error) {
                                      dispatch_async(dispatch_get_main_queue(), ^{
                                        [NSApp terminate:nil];
                                      });
                                    }];
  });
}

- (void)showItem {
  _item = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
  _item.button.image = [NSImage imageNamed:@"menuTemplate"];
  _item.button.image.template = YES;
  _item.button.image.accessibilityDescription = @"Appdyno";
  _item.menu = [NSMenu new];
  _item.menu.delegate = self;
  [self fill:_item.menu];
}

/// Double click while it runs: there is no window of this process to bring forward, only the hub's.
- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)visible {
  [self openHub];
  return NO;
}

- (void)applicationWillTerminate:(NSNotification *)notification {
  if (_hub.running) [_hub terminate];
}

/// The hub's window is a process this one starts, not one a person opened: from macOS 14 it comes to the front only
/// where the app in front lets it, and as this app was just opened, it is that app.
- (void)openHub {
  if (_hub.running) {
    // the hub starts more than its window: emulators, a window of one device, short calls to the tools. Slots it did
    // not fill stay 0, whatever the call says it counted
    pid_t children[256] = {0};
    proc_listchildpids(_hub.processIdentifier, children, sizeof children);
    for (size_t i = 0; i < sizeof children / sizeof children[0]; i++) {
      NSRunningApplication *window = children[i] > 0 ? [NSRunningApplication runningApplicationWithProcessIdentifier:children[i]] : nil;
      if (![window.bundleIdentifier isEqual:kWindowBundle]) continue;
      if (@available(macOS 14, *)) [NSApp yieldActivationToApplication:window];
      [window activateWithOptions:NSApplicationActivateAllWindows];
      break;
    }
    return;
  }
  if (@available(macOS 14, *))
    if (!_behind) [NSApp yieldActivationToApplicationWithBundleIdentifier:kWindowBundle];
  _windowUp = NO;
  _hub = Start(@[@"hub", _behind ? @"--behind" : @"--focus"], NSFileHandle.fileHandleWithNullDevice, nil);
}

/// A device's window; one that never showed its device says why here, where its lines went nowhere and nothing showed.
/// They go to a file, not a pipe: the window outlives this app, as through Install and Restart.
- (void)openWindow:(NSMenuItem *)item {
  NSMutableArray *words = [@[@"mirror", @"--device", item.representedObject] mutableCopy];
  if (_behind) [words addObject:@"--behind"];
  NSString *name = item.title;
  NSString *log = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-mirror-%@.log", NSUUID.UUID.UUIDString]];
  [NSFileManager.defaultManager createFileAtPath:log contents:nil attributes:nil];
  NSFileHandle *out = [NSFileHandle fileHandleForWritingAtPath:log];
  NSTask *task = Start(words, out ?: NSFileHandle.fileHandleWithNullDevice, ^(NSTask *ended) {
    NSString *said = [[NSString stringWithContentsOfFile:log encoding:NSUTF8StringEncoding error:NULL] ?: @"" stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    [NSFileManager.defaultManager removeItemAtPath:log error:NULL];
    // a window that showed its device, or one the device had already that came forward, is what was asked
    if (ended.terminationStatus == 0 || [said containsString:@": live"] || [said containsString:@"which was brought forward"]) return;
    NSArray<NSString *> *lines = [said componentsSeparatedByString:@"\n"];
    NSUInteger last = MIN(lines.count, (NSUInteger)3);
    NSString *why = [[lines subarrayWithRange:NSMakeRange(lines.count - last, last)] componentsJoinedByString:@"\n"];
    dispatch_async(dispatch_get_main_queue(), ^{
      [self tell:MVFormat(@"%@ could not be shown", @[name]) saying:why.length ? why : MVWord(@"appdyno gave no answer.")];
    });
  });
  [out closeFile];
  if (task) return;
  [NSFileManager.defaultManager removeItemAtPath:log error:NULL];
  [self tell:MVFormat(@"%@ could not be shown", @[name]) saying:MVWord(@"appdyno could not be started")];
}

- (void)read:(void (^)(void))done {
  Ask(@[@"devices", @"--json"], ^(__unused int code, NSString *said) {
    // what a tool said on stderr comes first
    NSString *last = [said componentsSeparatedByString:@"\n"].lastObject;
    NSData *data = [last dataUsingEncoding:NSUTF8StringEncoding];
    NSDictionary *read = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL] : nil;
    self->_devices = read[@"devices"] ?: @[];
    self->_failed = read[@"failed"];
    self->_noAdb = ![read[@"adb"] boolValue];
    self->_noEmulator = [read[@"emulator"] isEqual:@NO];
    done();
  });
}

- (void)menuWillOpen:(NSMenu *)menu {
  [self fill:menu];
  __weak NSMenu *open = menu;
  [self read:^{
    if (open) [self fill:open];
  }];
}

- (void)add:(NSString *)title to:(NSMenu *)menu action:(SEL)action {
  NSMenuItem *item = [menu addItemWithTitle:MVWord(title) action:action keyEquivalent:@""];
  item.target = self;
}

- (void)fill:(NSMenu *)menu {
  [menu removeAllItems];
  [self add:@"Open Hub" to:menu action:@selector(openHub)];
  [menu addItem:NSMenuItem.separatorItem];
  // none is there only where every list was read: one that was not says so, with why under the pointer
  if (!_devices.count && !_failed.count) [menu addItemWithTitle:MVWord(_devices ? @"No devices" : @"Looking for devices…") action:nil keyEquivalent:@""];
  for (NSDictionary *one in _failed) {
    NSString *said = one[@"said"], *fix = MVCapitalized(MVWord(one[@"fix"] ?: @""));
    NSRange colon = [said rangeOfString:@": "];
    NSString *head = colon.location == NSNotFound ? said : [said substringToIndex:colon.location];
    NSString *why = colon.location == NSNotFound ? @"" : [MVCapitalized(MVWord([said substringFromIndex:NSMaxRange(colon)])) stringByAppendingString:@"\n"];
    [menu addItemWithTitle:MVWord(head) action:nil keyEquivalent:@""].toolTip = [why stringByAppendingString:fix];
  }
  for (NSDictionary *device in _devices) {
    NSString *name = device[@"model"] ?: device[@"serial"];
    NSMenuItem *item = [menu addItemWithTitle:name action:@selector(openDevice:) keyEquivalent:@""];
    item.target = self;
    item.representedObject = device[@"serial"];
  }
  if (_noAdb) [self add:@"Get adb for Android…" to:menu action:@selector(getAdb)];
  // the hub's sheet says what it downloads, whose terms, and how far along it is
  if (_noEmulator) [self add:@"New Emulator…" to:menu action:@selector(newEmulator)];
  [menu addItem:NSMenuItem.separatorItem];
  [self add:@"Add to PATH…" to:menu action:@selector(putOnPath)];
  [self add:@"Add to All AI Clients…" to:menu action:@selector(addToClients)];
  [self add:_update ? @"Update Available…" : @"Check for Updates…" to:menu action:@selector(checkForUpdates)];
  [self add:@"Settings…" to:menu action:@selector(showSettings)];
  [menu addItem:NSMenuItem.separatorItem];
  [self add:@"Quit Appdyno" to:menu action:@selector(quit)];
}

- (void)printMenu {
  [self showItem];
  [self read:^{
    [self fill:self->_item.menu];
    printf("in the menu bar: %s\n", self->_item.button.window.visible ? "yes" : "no");
    for (NSMenuItem *item in self->_item.menu.itemArray)
      if (!item.separatorItem) printf("%s\n", item.title.UTF8String);
    [NSApp terminate:nil];
  }];
}

/// The person's word, or that they gave none. An app with no window of its own comes to the front for it.
- (BOOL)confirm:(NSString *)message saying:(NSString *)text with:(NSString *)button {
  [NSApp activateIgnoringOtherApps:YES];
  NSAlert *alert = [NSAlert new];
  alert.messageText = message;
  alert.informativeText = text;
  [alert addButtonWithTitle:button];
  [alert addButtonWithTitle:MVWord(@"Later")];
  return [alert runModal] == NSAlertFirstButtonReturn;
}

- (void)tell:(NSString *)message saying:(NSString *)text {
  [self tell:message saying:text details:nil];
}

/// With what a command said whole behind Show Details, where a person is told what went wrong in words of their own.
- (void)tell:(NSString *)message saying:(NSString *)text details:(nullable NSString *)details {
  [NSApp activateIgnoringOtherApps:YES];
  NSAlert *alert = [NSAlert new];
  alert.messageText = message;
  alert.informativeText = text;
  MVAlertDetails(alert, details);
  [alert runModal];
}

- (void)doing:(NSArray<NSString *> *)words title:(NSString *)title {
  Ask(words, ^(__unused int code, NSString *said) {
    [self tell:title saying:said];
  });
}

- (void)putOnPath {
  if ([self confirm:MVWord(@"Add appdyno to the PATH?")
             saying:MVWord(@"Every terminal will find appdyno. This adds a link at /usr/local/bin/appdyno, and macOS may ask for your password.")
               with:MVWord(@"Add to PATH")])
    [self doing:@[@"path"] title:MVWord(@"appdyno on the PATH")];
}

- (void)addToClients {
  Ask(@[@"install", @"--dry-run"], ^(__unused int code, NSString *said) {
    if ([self confirm:MVWord(@"Add Appdyno to these AI clients?") saying:said with:MVWord(@"Add")])
      [self doing:@[@"install", @"--yes"] title:MVWord(@"AI clients")];
  });
}

- (void)getAdb {
  if ([self confirm:MVWord(@"Download adb from Google?")
             saying:MVWord(@"Android phones need adb, and Google's terms keep it out of this app. This downloads Google's platform-tools, 16 MB, and checks it. By downloading you accept Google's terms: https://developer.android.com/studio/terms")
               with:MVWord(@"Accept and Download")])
    [self doing:@[@"tools", @"install", @"adb", @"--accept-license"] title:@"adb"];
}

- (void)quit {
  [NSApp terminate:nil];
}

@end

int main(void) {
  @autoreleasepool {
    AppMenu *delegate = [AppMenu new];
    NSApplication *application = NSApplication.sharedApplication;
    application.delegate = delegate;
    [application run];
  }
  return 0;
}
