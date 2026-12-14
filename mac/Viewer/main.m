// The viewer's process: reads the parent's messages, keeps a stage for each device it shows, says what happens. It
// ends with its stdin, so a parent that dies, however it dies, takes its viewer with it.
//   appdyno-viewer             a window
//   appdyno-viewer --headless  the same, with no window and nothing that could raise one
//   appdyno-viewer --behind    a real window kept off every screen, for a test on a Mac a person is using
//   appdyno-viewer --behind --appearance light|dark [--not-key]   the same, drawn as in use or as behind others, to be looked at by `snapshot`
//   appdyno-viewer --hub [--focus] [--notices-off]   the window of `appdyno hub`, whose stages stand in its room
//   appdyno-viewer --selftest [fixtures dir]        a test build only, as what follows
//   appdyno-viewer --encode <h264|hevc> <frames>
#import "HubParts.h"
#ifdef MV_SELFTEST
#import "SelfTest.h"
#endif
#import "ProblemReport.h"
#import "RunPage.h"
#import "Viewer.h"
#import "Window.h"
#import <CoreGraphics/CoreGraphics.h>
#include <dlfcn.h>

static NSLock *gOut;

/// What a view stands in; one not standing anywhere yet answers to its next responder, as an Inspector's pane not shown does.
static NSView *_Nullable holderOf(NSView *view) {
  return view.superview ?: [view.nextResponder isKindOfClass:NSView.class] ? (NSView *)view.nextResponder
                                                                           : nil;
}

NSString *_Nullable MVStageOf(NSView *_Nullable view) {
  for (NSView *above = view; above; above = holderOf(above))
    if ([above conformsToProtocol:@protocol(MVStaged)]) return ((id<MVStaged>)above).stage;
  return nil;
}

void MVEmitFrom(NSView *_Nullable view, NSDictionary *message) {
  NSString *stage = MVStageOf(view);
  if (!stage) return MVEmit(message);
  NSMutableDictionary *tagged = [message mutableCopy];
  tagged[@"stage"] = stage;
  MVEmit(tagged);
}

#ifdef MV_SELFTEST
static void (^gEmitTap)(NSDictionary *message);

void MVTapEmits(void (^_Nullable tap)(NSDictionary *message)) {
  gEmitTap = tap;
}
#endif

void MVEmit(NSDictionary *message) {
#ifdef MV_SELFTEST
  MVProbeEmitted(message);
  if (gEmitTap && !message[@"check"]) return gEmitTap(message);
#endif
  NSData *line = [NSJSONSerialization dataWithJSONObject:message options:0 error:NULL];
  if (!line) return;
  [gOut lock];
  fwrite(line.bytes, 1, line.length, stdout);
  fputc('\n', stdout);
  fflush(stdout);
  [gOut unlock];
}

NSDictionary<NSString *, Class> *MVSourceClasses(void) {
  return @{@"surface": MVSourceSurface.class, @"adb": MVSourceStream.class, @"pipe": MVSourceStream.class, @"pixels": MVSourcePixels.class};
}

/// The one this process has: what ends it reaches its stages through here.
static MVApp *gApp;

@implementation MVApp {
  NSMutableDictionary<NSString *, MVStage *> *_stages;
  MVHub *_hub;
  /// The menu bar's items that go to the hub, by their actions, while it opens.
  NSSet<NSString *> *_hubActions;
  BOOL _behind, _poses;
  /// The stage that stands as its device was last seen, until the parent attaches its stream.
  NSString *_still;
}

- (instancetype)initWithWindow:(BOOL)window {
  if ((self = [super init])) {
    // a process with one device has it under no name
    _stages = [NSMutableDictionary dictionaryWithObject:[[MVStage alloc] initNamed:nil room:nil windowless:!window] forKey:@""];
  }
  return self;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
  if (!_behind && NSApp.activationPolicy == NSApplicationActivationPolicyProhibited) NSApp.activationPolicy = NSApplicationActivationPolicyAccessory;
  NSNotificationCenter *center = NSWorkspace.sharedWorkspace.notificationCenter;
  [center addObserverForName:NSWorkspaceWillSleepNotification
                      object:nil
                       queue:nil
                  usingBlock:^(__unused NSNotification *n) {
                    MVEmit(@{@"op": @"sleep"});
                  }];
  [center addObserverForName:NSWorkspaceDidWakeNotification
                      object:nil
                       queue:nil
                  usingBlock:^(__unused NSNotification *n) {
                    MVEmit(@{@"op": @"wake"});
                  }];
}

/// Quit asks what closing a window asks; the window closes, and the app with it, once the stop is answered.
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
  for (NSWindow *window in NSApp.windows)
    if (!MVCapturesClose(window)) return NSTerminateCancel;
  return NSTerminateNow;
}

- (void)applicationWillTerminate:(NSNotification *)notification {
  MVEndRecordings();
  MVEmit(@{@"op": @"closed"});
}

/// A click on its Dock tile as the hub opens brings the window forward once it is in; after that AppKit's own does.
- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)visible {
  if (_hub && !_hub.opened) [_hub comeForward];
  return YES;
}

/// A person's click brought it forward: only now has it a menu bar and a place in the Dock.
- (void)applicationDidBecomeActive:(NSNotification *)notification {
  if (!_behind) NSApp.activationPolicy = NSApplicationActivationPolicyRegular;
}

- (void)startClock {
  dispatch_source_t timer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0));
  dispatch_source_set_timer(timer, dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), NSEC_PER_SEC, NSEC_PER_SEC / 10);
  __weak MVApp *weak = self;
  dispatch_source_set_event_handler(timer, ^{
    [weak reportStages];
  });
  dispatch_resume(timer);
  // kept for the life of the process
  CFBridgingRetain(timer);
}

- (void)endRecordings {
  NSArray<MVStage *> *stages;
  @synchronized(self) {
    stages = _stages.allValues;
  }
  for (MVStage *stage in stages) [stage endRecording:nil];
}

- (void)reportStages {
  NSArray<MVStage *> *stages;
  @synchronized(self) {
    stages = _stages.allValues;
  }
  for (MVStage *stage in stages) {
    NSDictionary *report = stage.report;
    MVEmit(report);
    dispatch_async(dispatch_get_main_queue(), ^{
      [stage showReport:report];
    });
  }
}

/// A `tick` comes up to 60 times a second and needs nothing of the main thread.
- (void)receive:(NSDictionary *)message {
  NSString *op = message[@"op"];
  if ([op isEqual:@"tick"]) {
    MVStage *stage = [self stageNamed:message[@"stage"]];
    if (stage) return [stage tick:message];
    // a stage its first `attach` makes is made on the main queue, where this follows it
    return dispatch_async(dispatch_get_main_queue(), ^{
      [[self stageNamed:message[@"stage"]] tick:message];
    });
  }
  dispatch_async(dispatch_get_main_queue(), ^{
    [self handle:op message:message];
  });
}

- (nullable MVStage *)stageNamed:(nullable NSString *)name {
  @synchronized(self) {
    return _stages[name ?: @""];
  }
}

/// A device of the hub's stands in its room, and goes when it is told to; the process stays.
- (MVStage *)newStageNamed:(NSString *)name {
  MVStage *stage = [[MVStage alloc] initNamed:name room:_hub.room windowless:NO];
  stage.behind = _behind;
  stage.poses = _poses;
  __weak MVApp *weak = self;
  stage.onGone = ^{
    [weak forget:name];
  };
  @synchronized(self) {
    _stages[name] = stage;
  }
  return stage;
}

- (void)forget:(NSString *)name {
  MVStage *gone;
  @synchronized(self) {
    gone = _stages[name];
    [_stages removeObjectForKey:name];
  }
  // what it held goes from half a second on, a part a pass: the parent ends the stream chosen away from within the
  // pass of the choice, and a window whose Inspector had shown six panes, freed there, held that pass 40 to 60 ms more
  if (gone) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    MVInPasses([gone lettingGo]);
  });
}

- (void)handleHub:(NSString *)op message:(NSDictionary *)m {
  if ([op isEqual:@"hub"] && [m[@"devices"] isKindOfClass:NSArray.class]) [MVStage keepStillsOf:m[@"devices"]];
  if ([op isEqual:@"hub"]) return [_hub show:m];
  if ([op isEqual:@"clients"] && MVRunPageHeard(m)) return;
  if ([op isEqual:@"clients"] && MVProblemHeard(m)) return;
  if ([op isEqual:@"clients"]) return [_hub showClients:m];
  if ([op isEqual:@"path"]) return [_hub showPath:m];
  if ([op isEqual:@"note"]) return [_hub sayNote:m[@"text"] ?: @""];
  if ([op isEqual:@"poke"] && MVRunPagePoke(m)) return;
  if ([op isEqual:@"poke"]) return [_hub poke:m];
  if ([op isEqual:@"snapshot"]) {
    NSString *file = m[@"file"] ?: @"";
    NSWindow *window = [_hub windowNamed:[m[@"window"] isKindOfClass:NSString.class] ? m[@"window"] : nil];
    NSArray<NSDictionary *> *parts = window ? MVWindowParts(window) : @[];
    void (^said)(BOOL) = ^(BOOL ok) {
      MVEmit(@{@"op": @"snapped",
               @"file": file,
               @"ok": @(ok),
               @"parts": parts});
    };
    // with no file, only the words it shows: nothing of the screen is captured
    if (!file.length || !window) return said(NO);
    return MVWriteWindowLater(window, NSZeroRect, file, said);
  }
  if ([op isEqual:@"quit"]) {
    MVEndRecordings();
    MVEmit(@{@"op": @"closed"});
    exit(0);
  }
}

- (void)handle:(NSString *)op message:(NSDictionary *)m {
  // what the parent says as the hub opens waits for it, in the order said: a device's stage stands in its room
  if (_hub && !_hub.opened) return [_hub whenOpen:^{
    [self handle:op message:m];
  }];
  MV_PROBE(if ([op isEqual:@"poke"]) MVProbeAction(m, MVNowMs()));
  NSString *name = m[@"stage"];
  if (_hub && !name) return [self handleHub:op message:m];
  MVStage *stage = [self stageNamed:name];
  if (!stage && name && [op isEqual:@"attach"]) {
    stage = [self newStageNamed:name];
    // a device left while its stream opened comes kept ready, out of the room the device chosen stands in
    NSDictionary *look = [m[@"look"] isKindOfClass:NSDictionary.class] ? m[@"look"] : @{};
    if (_hub && ![name isEqual:_hub.chosenSerial] && !look[@"pair"]) [stage keepFromStart];
  }
  // a device held up before its first picture has no stage to say so on; one left meanwhile has nothing to say here
  if (!stage && name && [op isEqual:@"status"]) {
    if ([name isEqual:_hub.chosenSerial]) [_hub showStatus:m];
    return;
  }
  // a stream that stopped of itself goes with its stage: the room says why where the device stood, with its Try Again
  if (_hub && [op isEqual:@"status"] && [m[@"state"] isEqual:@"stopped"] && [name isEqual:_hub.chosenSerial]) [_hub showStatus:m];
  if (stage.isKept && [self wantsPerson:op message:m]) {
    // with a goal standing in the room, which a choice would end, the parent lets the device go with its question
    if (((MVRoomView *)_hub.room).path) return;
    [_hub bringForward:name];
  }
  [stage handle:op message:m];
}

/// A request or a question for a person, or a window asked for by another process: on a device kept out of sight, it
/// brings it forward, as a click on its row would.
- (BOOL)wantsPerson:(NSString *)op message:(NSDictionary *)m {
  return [op isEqual:@"raise"] || (([op isEqual:@"banner"] || [op isEqual:@"approval"]) && [m[@"id"] isKindOfClass:NSString.class]);
}

- (void)setBehind:(BOOL)behind {
  _behind = behind;
  [self stageNamed:nil].behind = behind;
  MVPlaceBehind(behind);
}

- (void)setPoses:(BOOL)poses {
  _poses = poses;
  [self stageNamed:nil].poses = poses;
}

- (void)openHub:(BOOL)focus {
  _hub = [[MVHub alloc] initWithShow:MVShowOf(focus, _behind) poses:_poses];
  NSApp.mainMenu = MVHubMenu(_hub);
  _hubActions = MVHubActions(NSApp.mainMenu, _hub);
  if (!_behind) [_hub welcomeOnce];
  [self forget:@""];
  __weak MVApp *weak = self;
  _hub.onChosen = ^(NSString *serial) {
    [weak chose:serial];
  };
}

/// A menu item for the hub chosen as it opens waits for it: the hub is in no window's chain until its window is in, and
/// AppKit asks the app's delegate last.
- (BOOL)respondsToSelector:(SEL)action {
  return [super respondsToSelector:action] || (_hub && !_hub.opened && [_hubActions containsObject:NSStringFromSelector(action)]);
}

- (NSMethodSignature *)methodSignatureForSelector:(SEL)action {
  return [super methodSignatureForSelector:action] ?: ([_hubActions containsObject:NSStringFromSelector(action)] ? [_hub methodSignatureForSelector:action] : nil);
}

- (void)forwardInvocation:(NSInvocation *)invocation {
  [invocation retainArguments];
  MVHub *hub = _hub;
  [hub whenOpen:^{
    [invocation invokeWithTarget:hub];
  }];
}

/// A device chosen in the hub stands at once: kept ready, live; else as its stream last left it, until the parent attaches
/// its stream. One chosen away from with its stream is kept out of the room, and before that it goes.
- (void)chose:(nullable NSString *)serial {
  MVStage *was = _still ? [self stageNamed:_still] : nil;
  if (was.isStill && ![_still isEqual:serial]) {
    [was putAway];
    [self forget:_still];
  }
  _still = nil;
  NSDictionary<NSString *, MVStage *> *stages;
  @synchronized(self) {
    stages = [_stages copy];
  }
  // what the parent does not keep ready it ends, as it ended every device left before
  [stages enumerateKeysAndObjectsUsingBlock:^(NSString *name, MVStage *stage, __unused BOOL *stop) {
    if (stage.stands && ![name isEqual:serial]) [stage keep];
  }];
  MVStage *chosen = serial ? stages[serial] : nil;
  if (chosen.isKept) return [chosen stand];
  if (!serial || chosen || ![MVStage hasStill:serial]) return;
  [[self newStageNamed:serial] showStill];
  _still = serial;
}

@end

void MVEndRecordings(void) {
  [gApp endRecordings];
}

/// Ctrl-C in a terminal, or a kill, ends it as closing its window does. Heard on the main queue, as ending a movie is
/// nothing a signal's own handler may do; a main thread that is wedged hears neither, and the parent's last word is a kill.
static void endOnSignals(void) {
  for (NSNumber *which in @[@(SIGINT), @(SIGTERM)]) {
    signal(which.intValue, SIG_IGN);
    dispatch_source_t heard = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, (uintptr_t)which.intValue, 0, dispatch_get_main_queue());
    dispatch_source_set_event_handler(heard, ^{
      MVEndRecordings();
      MVEmit(@{@"op": @"closed"});
      exit(0);
    });
    dispatch_resume(heard);
    // kept for the life of the process
    CFBridgingRetain(heard);
  }
}

static void readParent(MVApp *app) {
  char *line = NULL;
  size_t capacity = 0;
  while (getline(&line, &capacity, stdin) > 0) {
    @autoreleasepool {
      NSData *data = [NSData dataWithBytesNoCopy:line length:strlen(line) freeWhenDone:NO];
      id message = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
      if ([message isKindOfClass:NSDictionary.class]) [app receive:message];
    }
  }
  // the parent is gone: the sockets close with the process, and the far end sees that. A movie is a person's all the same
  MVEndRecordings();
  exit(0);
}

int main(__unused int argc, __unused char **argv) {
  @autoreleasepool {
    gOut = [NSLock new];
    signal(SIGPIPE, SIG_IGN);
    NSArray<NSString *> *args = NSProcessInfo.processInfo.arguments;
#ifdef MV_SELFTEST
    if ([args containsObject:@"--selftest"]) {
      NSUInteger at = [args indexOfObject:@"--selftest"];
      return MVSelfTest(args.count > at + 1 ? args[at + 1] : nil);
    }
    if ([args containsObject:@"--encode"] && argc == 4) return MVEncodeFixture(args[2], args[3].intValue);
#endif
    BOOL headless = [args containsObject:@"--headless"];
    MVApp *app = [[MVApp alloc] initWithWindow:!headless];
    gApp = app;
    endOnSignals();
    app.behind = [args containsObject:@"--behind"];
    // no window, so no person asked for a copy: this Mac's pasteboard is theirs
    if (headless) MVPlaceBehind(YES);
    if (!headless) {
      // a window needs a window server: a session with none is refused by its need, with no crash
      CFDictionaryRef session = CGSessionCopyCurrentDictionary();
      if (!session) {
        MVEmit(@{@"op": @"refused", @"need": @"no-display"});
        return 4;
      }
      CFRelease(session);
      // the Mac's GPUs, found off the main thread as the viewer starts: the first window found them as it was made, 10 to 12
      // ms of that pass. Metal is in the process by Core Animation's, and not linked by name
      dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        CFTypeRef (*copyAll)(void) = (CFTypeRef (*)(void))dlsym(RTLD_DEFAULT, "MTLCopyAllDevices");
        CFTypeRef all = copyAll ? copyAll() : NULL;
        if (all) CFRelease(all);
      });
    }
    MV_PROBE(MVProbeStart());
    MVEmit(@{@"op": @"ready"});
    [NSThread detachNewThreadWithBlock:^{
      readParent(app);
    }];
    [app startClock];
    if (headless) dispatch_main();
    NSApplication *application = NSApplication.sharedApplication;
    application.delegate = app;
    // not one a launch brings forward: the app in front hands that to what it starts, so a terminal a person is typing in
    // would give it their keys. It can take none until it has launched, and a window kept behind can take none ever.
    application.activationPolicy = NSApplicationActivationPolicyProhibited;
    // in the app its bundle names the Dock tile; run from a package it has no bundle to name one
    NSUInteger tile = [args indexOfObject:@"--tile"];
    if (tile != NSNotFound && args.count > tile + 1 && !NSBundle.mainBundle.infoDictionary[@"CFBundleIconFile"])
      application.applicationIconImage = [[NSImage alloc] initWithContentsOfFile:args[tile + 1]];
    NSUInteger look = [args indexOfObject:@"--appearance"];
    if (look != NSNotFound && args.count > look + 1) {
      application.appearance = [NSAppearance appearanceNamed:[args[look + 1] isEqual:@"dark"] ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
      app.poses = ![args containsObject:@"--not-key"];
    }
    if ([args containsObject:@"--hub"]) [app openHub:[args containsObject:@"--focus"]];
    // the menu bar as the process begins, as the hub's is: the first one set loads the system's text tools, which held
    // the main thread over 100 ms after the window stood with Connecting, as its attach set it. The attach sets it again
    else application.mainMenu = MVMainMenu(nil);
    MV_PROBE(MVProbeAction(@"open", MVNowMs()));
    MVKeepArrowKeys();
    [application run];
  }
  return 0;
}
