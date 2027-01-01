// A device chosen again in the hub: it stands at once as its stream last left it, and is taken for no live picture.
#import "HubParts.h"
#import "SelfTest.h"

static BOOL dimmed(MVWindow *window) {
  return ![[[window valueForKey:@"_layers"] valueForKey:@"_dim"] isHidden];
}

static NSView *rootOf(MVWindow *window) {
  return [window valueForKey:@"_root"];
}

@interface MVSourceSurface (Screens)
- (void)registerScreens:(NSArray *)screens;
@end

/// A screen as CoreSimulator gives one: the queue it is told to call back on, and the calls themselves.
@interface MVFakeScreen : NSObject
@property(nonatomic) dispatch_queue_t queue;
@property(nonatomic, copy) void (^frame)(void);
@property(nonatomic, copy) void (^surfaces)(id surface, id masked);
@end

@implementation MVFakeScreen
- (void)registerScreenCallbacksWithUUID:(NSUUID *)uuid callbackQueue:(dispatch_queue_t)queue frameCallback:(void (^)(void))frame surfacesChangedCallback:(void (^)(id, id))surfaces propertiesChangedCallback:(void (^)(id))properties {
  self.queue = queue;
  self.frame = frame;
  self.surfaces = surfaces;
}
- (void)unregisterScreenCallbacksWithUUID:(NSUUID *)uuid {
}
@end

/// A picture of one colour, BGRA as a hex number reads it: 0xff0000 is blue.
CF_RETURNS_RETAINED static CVPixelBufferRef filled(uint32_t bgr) {
  CVPixelBufferRef image = NULL;
  CVPixelBufferCreate(NULL, 108, 240, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef) @{(id)kCVPixelBufferIOSurfacePropertiesKey: @{}}, &image);
  CVPixelBufferLockBaseAddress(image, 0);
  uint8_t *row = CVPixelBufferGetBaseAddress(image);
  for (size_t y = 0; y < 240; y++, row += CVPixelBufferGetBytesPerRow(image))
    for (size_t x = 0; x < 108; x++) {
      row[x * 4] = (uint8_t)(bgr >> 16);
      row[x * 4 + 1] = (uint8_t)(bgr >> 8);
      row[x * 4 + 2] = (uint8_t)bgr;
      row[x * 4 + 3] = 255;
    }
  CVPixelBufferUnlockBaseAddress(image, 0);
  return image;
}

/// The colour in the middle of the window's picture, as the window's own image has it, once `give` has given it a picture
/// from another thread, as its sources do, with the main thread held all the while; nil if it never came back.
static NSColor *_Nullable seenHeld(MVWindow *window, void (^give)(void)) {
  NSView *screen = [window valueForKey:@"_view"];
  NSRect part = NSInsetRect([screen convertRect:screen.bounds toView:nil], screen.bounds.size.width / 3, screen.bounds.size.height / 3);
  NSString *file = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-held-%d.png", getpid()]];
  dispatch_semaphore_t given = dispatch_semaphore_create(0);
  __block BOOL written = NO;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0), ^{
    give();
    usleep(150000);
    written = MVWriteWindowPart(window.nsWindow, part, file);
    dispatch_semaphore_signal(given);
  });
  BOOL returned = dispatch_semaphore_wait(given, dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC)) == 0;
  NSBitmapImageRep *seen = returned && written ? [[NSBitmapImageRep alloc] initWithData:[NSData dataWithContentsOfFile:file]] : nil;
  [NSFileManager.defaultManager removeItemAtPath:file error:nil];
  return [[seen colorAtX:seen.pixelsWide / 2 y:seen.pixelsHigh / 2] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
}

/// Within a third of each of the channels asked for, each 0 or 1.
static BOOL near(NSColor *_Nullable color, double r, double g, double b) {
  return color && fabs(color.redComponent - r) < 0.3 && fabs(color.greenComponent - g) < 0.3 && fabs(color.blueComponent - b) < 0.3;
}

/// The picture's clock runs while pictures come and stops once none has for half a second: it woke a still window 60 times
/// a second.
static void checkPictureClock(void) {
  NSView *view = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 64, 64)];
  view.wantsLayer = YES;
  MVPictureLayers *layers = [[MVPictureLayers alloc] initInView:view];
  AVSampleBufferDisplayLayer *video = (AVSampleBufferDisplayLayer *)view.layer.sublayers.firstObject;
  CVPixelBufferRef image = NULL;
  CVPixelBufferCreate(NULL, 16, 16, kCVPixelFormatType_32BGRA, NULL, &image);
  [layers showImage:image];
  double shown = CMTimebaseGetRate(video.controlTimebase);
  // it stops half a second after the last picture, off the main thread
  MVPumpUntil(3, ^BOOL {
    return CMTimebaseGetRate(video.controlTimebase) == 0;
  });
  double still = CMTimebaseGetRate(video.controlTimebase);
  [layers showImage:image];
  double again = CMTimebaseGetRate(video.controlTimebase);
  CVPixelBufferRelease(image);
  MVCheck(@"picture: its clock runs while pictures come, and stops on a still screen", shown == 1 && still == 0 && again == 1,
          [NSString stringWithFormat:@"%g %g %g", shown, still, again]);
}

/// A device's window that quit goes, with all it held: one its bar held on to stayed, and with it every window shown, the
/// hub growing 24 to 28 MB for each two devices chosen.
static void checkFreed(MVHub *hub, NSDictionary *attach) {
  __weak MVWindow *gone;
  @autoreleasepool {
    MVStage *stage = [[MVStage alloc] initNamed:@"freed" room:hub.room windowless:NO];
    stage.behind = YES;
    stage.onGone = ^{
    };
    NSMutableDictionary *told = [attach mutableCopy];
    told[@"stage"] = @"freed";
    [stage handle:@"attach" message:told];
    MVPump(0.2);
    gone = [stage valueForKey:@"_window"];
    [stage handle:@"quit" message:@{}];
  }
  // what a pass still holds of it, as the stage's follow does for half a second
  MVPumpUntil(3, ^BOOL {
    return gone == nil;
  });
  MVCheck(@"a device's window that quit is freed, with its bar and its Inspector", gone == nil, nil);
}

/// A device that leaves the room leaves its bar for the next with the same controls: a bar made anew held a choice 28 ms
/// more, as the system laid its groups out again. The next device's clicks are its own, and nothing said for the one
/// before stays on it.
static void checkKeptBar(MVHub *hub, NSDictionary *attach, NSMutableArray<NSDictionary *> *said) {
  MVStage * (^stand)(NSString *) = ^MVStage *(NSString *name) {
    MVStage *stage = [[MVStage alloc] initNamed:name room:hub.room windowless:NO];
    stage.behind = YES;
    stage.onGone = ^{
    };
    NSMutableDictionary *told = [attach mutableCopy];
    told[@"stage"] = name;
    [stage handle:@"attach" message:told];
    return stage;
  };
  MVStage *first = stand(@"bar-1");
  MVWindow *was = [first valueForKey:@"_window"];
  MVToolbar *bar = was.bar;
  [was setRecording:YES];
  [was showFlow:@{@"on": @YES}];
  [[bar buttonNamed:@"home"] performClick:nil];
  [was leave];
  MVStage *next = stand(@"bar-2");
  MVWindow *now = [next valueForKey:@"_window"];
  // each button as on a bar made for it, its items made as a window's bar makes them; the state's capsule is said anew
  MVToolbar *made = [[MVToolbar alloc] initWithGroups:[bar valueForKey:@"groups"] kind:@"hub" target:now action:@selector(control:)];
  for (NSToolbarItemIdentifier item in [made toolbarDefaultItemIdentifiers:made.toolbar]) [made toolbar:made.toolbar itemForItemIdentifier:item willBeInsertedIntoToolbar:YES];
  NSMutableArray<NSString *> *unlike = [NSMutableArray array];
  for (NSString *name in [[bar valueForKey:@"_buttons"] allKeys]) {
    if ([name isEqual:@"status"]) continue;
    NSButton *one = [now.bar buttonNamed:name], *other = [made buttonNamed:name];
    NSMutableString *how = [NSMutableString string];
    if (one.target != other.target) [how appendString:@" target"];
    if (one.enabled != other.enabled) [how appendString:@" enabled"];
    if (one.hidden != other.hidden) [how appendString:@" hidden"];
    if (one.state != other.state) [how appendString:@" state"];
    if ((one.image == nil) != (other.image == nil) || !NSEqualSizes(one.image.size, other.image.size)) [how appendString:@" image"];
    if ((one.contentTintColor == nil) != (other.contentTintColor == nil)) [how appendString:@" tint"];
    if (![one.toolTip ?: @"" isEqual:other.toolTip ?: @""]) [how appendString:@" tip"];
    if (![one.accessibilityLabel ?: @"" isEqual:other.accessibilityLabel ?: @""]) [how appendString:@" label"];
    if (how.length) [unlike addObject:[name stringByAppendingString:how]];
  }
  [said removeAllObjects];
  [[now.bar buttonNamed:@"home"] performClick:nil];
  NSString *to = said.lastObject[@"stage"] ?: @"";
  MVCheck(@"a bar kept from a device that left is the next device's: its clicks go there, and each button is as on a bar made for it",
          now.bar == bar && hub.room.window.toolbar == bar.toolbar && [to isEqual:@"bar-2"] && !unlike.count,
          [NSString stringWithFormat:@"kept %d, shown %d, a click to %@, unlike one made: %@", now.bar == bar, hub.room.window.toolbar == bar.toolbar, to, [unlike componentsJoinedByString:@", "]]);
  [first handle:@"quit" message:@{}];
  [next handle:@"quit" message:@{}];
}

/// A device chosen away from: the parent ends its stream within the pass of the choice, and what its window held goes from
/// half a second on, a part a pass. Freed in the choice's, a window whose Inspector had shown six panes held it 110 to 190
/// ms in a hub used a while. Its window and panes go in their steps though the stage is held, as a wait on the main queue
/// held it 0.2 to 0.4 s past them.
static void checkLetGoLater(NSDictionary *attach) {
  NSMenu *menu = NSApp.mainMenu;
  MVApp *app = [[MVApp alloc] initWithWindow:YES];
  [app setBehind:YES];
  [app openHub:NO];
  MVPumpUntilOpen([app valueForKey:@"_hub"]);
  __weak MVWindow *gone;
  __weak NSView *pane;
  MVStage *held;
  // the device chosen in the hub: one the window did not choose comes kept, out of the room
  [app receive:@{@"op": @"hub",
                 @"devices": @[@{@"id": @"let-go", @"serial": @"let-go", @"name": @"Pixel 9", @"kind": @"emulator", @"state": @"running"}]}];
  MVPump(0.1);
  @autoreleasepool {
    NSMutableDictionary *told = [attach mutableCopy];
    told[@"op"] = @"attach";
    told[@"stage"] = @"let-go";
    [app receive:told];
    MVPump(0.2);
    held = [app stageNamed:@"let-go"];
    MVWindow *window = [held valueForKey:@"_window"];
    [window showPane:MVPaneLogs];
    gone = window;
    pane = [window.inspector madePane:MVPaneLogs];
    [app receive:@{@"op": @"quit", @"stage": @"let-go"}];
  }
  MVPump(0.1);
  BOOL outlived = gone != nil && pane != nil;
  MVPumpUntil(3, ^BOOL {
    return !gone && !pane && ![app stageNamed:@"let-go"];
  });
  MVCheck(@"a device chosen away from: its panes and window go from half a second on, in passes of their own and not the choice's, though its stage is held", outlived && !gone && !pane && ![app stageNamed:@"let-go"], [NSString stringWithFormat:@"outlived its quit's pass %d, window freed %d, pane freed %d", outlived, gone == nil, pane == nil]);
  held = nil;
  [[[app valueForKey:@"_hub"] room].window orderOut:nil];
  NSApp.mainMenu = menu;
}

/// An Inspector the slot holds again, a while after another took its place, stands as it was: its panes went a pass each,
/// and the one it shows is put back.
static void checkHeldAgain(void) {
  MVInspectorSlot *slot = [MVInspectorSlot new];
  MVInspector *first = [[MVInspector alloc] initWithFrame:NSMakeRect(0, 0, 320, 600) target:slot];
  MVInspector *second = [[MVInspector alloc] initWithFrame:NSMakeRect(0, 0, 320, 600) target:slot];
  [first showPane:MVPaneActivity];
  [first showPane:MVPaneLogs];
  MVPump(0.1);
  [slot hold:first onMove:nil];
  [slot hold:second onMove:nil];
  MVPump(0.9);
  BOOL out = first.superview == nil && [first madePane:MVPaneActivity].superview == nil;
  [slot hold:first onMove:nil];
  NSView *shows = [first madePane:MVPaneLogs];
  // its pane comes in the pass after it, later on a busy Mac
  for (int tries = 0; tries < 40 && shows.superview != first; tries++) MVPump(0.05);
  MVCheck(@"inspector: held again a while after another took its place, it shows its pane as it was in the pass after", out && shows.superview == first && !shows.hidden, [NSString stringWithFormat:@"taken out %d, its pane in it %d", out, shows.superview == first]);
}

/// A picture of the window: only its taking is the main thread's, and it is said once its file is written.
static void checkSnapshot(MVStage *first) {
  NSString *snap = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-snapped-%d.png", getpid()]];
  __block NSDictionary *snapped = nil;
  __block BOOL offMain = NO, there = NO;
  MVTapEmits(^(NSDictionary *message) {
    if (![message[@"op"] isEqual:@"snapped"]) return;
    offMain = !NSThread.isMainThread;
    there = [NSFileManager.defaultManager fileExistsAtPath:snap];
    snapped = message;
  });
  double began = MVNowMs();
  [first handle:@"snapshot" message:@{@"file": snap}];
  double held = MVNowMs() - began;
  for (int i = 0; i < 300 && !snapped; i++) MVPump(0.01);
  MVCheck(@"a picture of the window is written off the main thread, and said once it is", offMain && there && [snapped[@"ok"] boolValue],
          [NSString stringWithFormat:@"off the main thread %d, there %d, the main thread held %.1f ms", offMain, there, held]);
  [NSFileManager.defaultManager removeItemAtPath:snap error:nil];
}

void MVCheckStill(void) {
  checkPictureClock();
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[@{@"id": @"still-1", @"serial": @"still-1", @"name": @"Pixel 9", @"kind": @"emulator", @"state": @"running", @"platform": @"android"}],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  NSDictionary *attach = @{@"stage": @"still-1",
                           @"title": @"Pixel 9",
                           @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                           @"look": @{@"frame": @{@"platform": @"android"}, @"controls": @[@"back", @"home"]}};
  // a stream that showed one picture, then ended as another device was chosen
  MVStage *first = [[MVStage alloc] initNamed:@"still-1" room:hub.room windowless:NO];
  first.behind = YES;
  first.onGone = ^{
  };
  [first handle:@"attach" message:attach];
  MVPump(0.2);
  CVPixelBufferRef picture = filled(0xff0000);
  // the missing file's source has gone: one that never starts stands in its place, and its picture is the stage's
  MVSourcePixels *standing = [[MVSourcePixels alloc] initWithOptions:@{} sink:first];
  [first setValue:standing forKey:@"_source"];
  [first source:standing size:CGSizeMake(108, 240) codec:@"h264"];
  MVPump(0.2);
  [first source:standing image:picture];
  MVPump(0.3);
  // from the decoder's thread, as a stream's pictures come, while the main thread is held: it is on the window all the same
  MVWindow *shown = [first valueForKey:@"_window"];
  CVPixelBufferRef red = filled(0x0000ff);
  NSColor *middle = seenHeld(shown, ^{
    [first source:standing image:red];
  });
  MVCheck(@"a stream's picture reaches the window with the main thread held", near(middle, 1, 0, 0), middle.description);
  // an emulator's surface goes the same way, from the queue that copied it
  CVPixelBufferRef drawn = filled(0x00ff00);
  IOSurfaceRef surface = CVPixelBufferGetIOSurface(drawn);
  middle = seenHeld(shown, ^{
    [first source:standing surface:surface];
  });
  MVCheck(@"an emulator's surface reaches the window with the main thread held", near(middle, 0, 1, 0), middle.description);
  // a simulator's comes by CoreSimulator's calls, on the queue its source asks for them on, and each present gives the
  // layer the surface it draws into again: the compositor reads that as it is, so it is the layer's taking that is read
  MVSourceSurface *simulator = [[MVSourceSurface alloc] initWithOptions:@{} sink:first];
  [first setValue:simulator forKey:@"_source"];
  MVFakeScreen *simulated = [MVFakeScreen new];
  [simulator registerScreens:@[simulated]];
  dispatch_async(simulated.queue, ^{
    simulated.surfaces((__bridge id)surface, nil);
  });
  MVPump(0.3);
  first.stats.layer = @"";
  dispatch_semaphore_t presented = dispatch_semaphore_create(0);
  __block NSString *took = @"";
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0), ^{
    dispatch_async(simulated.queue, simulated.frame);
    usleep(150000);
    took = first.stats.layer;
    dispatch_semaphore_signal(presented);
  });
  dispatch_semaphore_wait(presented, dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC));
  MVCheck(@"a simulator's present reaches its layer with the main thread held", [took isEqual:@"ok"], took);
  [simulator stop];
  [first setValue:standing forKey:@"_source"];
  CVBufferRelease(drawn);
  CVBufferRelease(red);
  // one that comes as the source says its size, before the main thread has laid the window out for it, waits for that
  [first source:standing size:CGSizeMake(108, 240) codec:@"h264"];
  first.stats.layer = @"";
  dispatch_semaphore_t given = dispatch_semaphore_create(0);
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0), ^{
    [first source:standing image:picture];
    dispatch_semaphore_signal(given);
  });
  dispatch_semaphore_wait(given, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC));
  BOOL waited = first.stats.layer.length == 0;
  MVPump(0.2);
  MVCheck(@"a stream's picture of a new size waits for the window's layout", waited && [first.stats.layer isEqual:@"ok"], first.stats.layer);
  // and never covers one that came once the layout was done and was taken before it: a still screen would stand on the
  // older of the two
  CVPixelBufferRef older = filled(0xff0000), newer = filled(0x00ff00);
  [first source:standing size:CGSizeMake(108, 240) codec:@"h264"];
  dispatch_async(dispatch_get_main_queue(), ^{
    dispatch_sync(dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0), ^{
      [first source:standing image:newer];
    });
  });
  [first source:standing image:older];
  MVPump(0.3);
  middle = seenHeld(shown, ^{});
  MVCheck(@"a picture that waited for its layout never covers a later one", near(middle, 0, 1, 0), middle.description);
  // a new size is laid out with its first picture: until that comes, the window stands as it was, on the last picture
  // of the shape before, and never shows it letterboxed in the new layout; a turn at once, as no picture may follow it
  [first source:standing size:CGSizeMake(240, 108) codec:@"h264"];
  MVPump(0.2);
  CGSize before = [[shown valueForKey:@"_picture"] sizeValue];
  [first source:standing image:older];
  MVPump(0.2);
  CGSize after = [[shown valueForKey:@"_picture"] sizeValue];
  [first source:standing turns:1];
  MVPump(0.2);
  CGSize turned = [[shown valueForKey:@"_picture"] sizeValue];
  MVCheck(@"a new size is laid out with its first picture, and a turn at once", CGSizeEqualToSize(before, CGSizeMake(108, 240)) && CGSizeEqualToSize(after, CGSizeMake(240, 108)) && CGSizeEqualToSize(turned, CGSizeMake(108, 240)),
          [NSString stringWithFormat:@"%@, then %@, turned %@", NSStringFromSize(before), NSStringFromSize(after), NSStringFromSize(turned)]);
  [first source:standing turns:0];
  [first source:standing size:CGSizeMake(108, 240) codec:@"h264"];
  [first source:standing image:newer];
  MVPump(0.2);
  CVBufferRelease(older);
  CVBufferRelease(newer);
  CVBufferRelease(picture);
  MVPump(0.2);
  checkSnapshot(first);
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  [first handle:@"quit" message:@{}];
  [said removeAllObjects];
  MVWindow *gone = [first valueForKey:@"_window"];
  MVCheck(@"chosen again: a stream that ended leaves its room and keeps its last picture", rootOf(gone).superview == nil && [MVStage hasStill:@"still-1"] && ![MVStage hasStill:@"still-2"], nil);

  // chosen again: in its room at once, before a pass of the main thread, dimmed under the words that it connects
  // another device's stream stands in the room, and has the bar, as it is chosen away from
  MVStage *other = [[MVStage alloc] initNamed:@"still-2" room:hub.room windowless:NO];
  other.behind = YES;
  other.onGone = ^{
  };
  NSMutableDictionary *otherAttach = [attach mutableCopy];
  otherAttach[@"stage"] = @"still-2";
  [other handle:@"attach" message:otherAttach];
  MVWindow *otherWindow = [other valueForKey:@"_window"];
  BOOL otherStood = rootOf(otherWindow).superview == hub.room;
  [hub choose:nil];
  [hub choose:@"still-1"];
  [said removeAllObjects];
  MVStage *again = [[MVStage alloc] initNamed:@"still-1" room:hub.room windowless:NO];
  again.behind = YES;
  [again showStill];
  MVWindow *window = [again valueForKey:@"_window"];
  id card = [[window valueForKey:@"_overlay"] valueForKey:@"_stateCard"];
  CGSize size = [[window valueForKey:@"_picture"] sizeValue];
  MVCheck(@"chosen again: it stands at once as it was last seen, dimmed, saying it connects", again.isStill && rootOf(window).superview == hub.room && CGSizeEqualToSize(size, CGSizeMake(108, 240)) && dimmed(window) && card != nil,
          [NSString stringWithFormat:@"in the room %d, picture %.0fx%.0f, dimmed %d, said %d", rootOf(window).superview == hub.room, size.width, size.height, dimmed(window), card != nil]);
  // what the device chosen away from says as it goes is its own
  NSArray<NSDictionary *> *ofIt = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"stage != %@", @"still-2"]];
  MVCheck(@"chosen again: the parent hears nothing of it", !ofIt.count, [[ofIt valueForKey:@"op"] componentsJoinedByString:@"|"]);
  MVCheck(@"chosen again: the device chosen away from leaves the room at once, and does not share it", otherStood && rootOf(otherWindow).superview == nil, [NSString stringWithFormat:@"stood %d, stands %d", otherStood, rootOf(otherWindow).superview != nil]);
  [other handle:@"quit" message:@{}];
  [said removeAllObjects];
  // a click on it, before its stream came, takes no bar away
  NSToolbar *bar = hub.room.window.toolbar;
  void (^touched)(void) = [[window valueForKey:@"_view"] valueForKey:@"onTouched"];
  if (touched) touched();
  MVCheck(@"chosen again: a click on it leaves the hub's bar standing", bar && hub.room.window.toolbar == bar, nil);

  // the parent's stream takes it up, and its word that the stream is live takes the dimming away
  [said removeAllObjects];
  [again handle:@"attach" message:attach];
  NSArray<NSDictionary *> *reads = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'paneWatch' AND pane == 'timeline'"]];
  MVCheck(@"chosen again: as its stream comes the parent hears, once, that its timeline is read", reads.count == 1 && [reads[0][@"on"] boolValue] && [reads[0][@"stage"] isEqual:@"still-1"], reads.description);
  [again handle:@"status" message:@{@"state": @"live"}];
  MVCheck(@"chosen again: the parent's attach takes it up, and a live stream shows undimmed", !again.isStill && [again valueForKey:@"_window"] == window && !dimmed(window), nil);
  // the capsule says the picture's rate once it has moved three seconds running: a still screen's tick, or a change that
  // moved it a second or two, leaves the capsule and the bar as they were
  NSMutableArray<NSNumber *> *rates = [NSMutableArray array];
  for (NSNumber *shown in @[@21, @17, @0, @4, @0, @1, @0, @21, @15, @0, @60, @60, @60, @58, @0]) {
    [window showStats:@{@"shown": shown}];
    [rates addObject:@(window.line.rate)];
  }
  MVCheck(@"capsule: a rate once the picture has moved three seconds running, none for a change that moved it less", [rates isEqual:@[@0, @0, @0, @0, @0, @0, @0, @0, @0, @0, @0, @0, @60, @58, @0]], [rates componentsJoinedByString:@" "]);
  again.onGone = ^{
  };
  [again handle:@"quit" message:@{}];

  // chosen and left before its stream came: it goes, and nothing is said
  MVStage *left = [[MVStage alloc] initNamed:@"still-1" room:hub.room windowless:NO];
  left.behind = YES;
  [left showStill];
  MVWindow *leftWindow = [left valueForKey:@"_window"];
  [said removeAllObjects];
  [left putAway];
  MVCheck(@"chosen again: one left before its stream came goes, and nothing is said", rootOf(leftWindow).superview == nil && !said.count, [[said valueForKey:@"op"] componentsJoinedByString:@"|"]);

  // a device that stops keeps no picture: chosen again, it starts anew
  [MVStage keepStillsOf:@[@{@"id": @"still-1", @"state": @"running"}]];
  BOOL kept = [MVStage hasStill:@"still-1"];
  [MVStage keepStillsOf:@[@{@"id": @"still-1", @"state": @"stopped"}]];
  MVCheck(@"chosen again: a device that stops keeps no picture of before", kept && ![MVStage hasStill:@"still-1"], nil);
  checkFreed(hub, attach);
  checkKeptBar(hub, attach, said);
  checkLetGoLater(attach);
  checkHeldAgain();
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
  MVCheckFreed();
}
