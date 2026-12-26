// A device that folds, as CoreSimulator gives one: two screens, the cover's and the inner display's, which present by
// turns while a fold goes and once more as one goes dark; the display the parent names is the one the window shows, and
// the wipe of the one going dark, as a fold appdyno sends goes, is never shown.
#import "FoldHold.h"
#import "SelfTest.h"

@interface MVSourceSurface (Folds)
- (void)registerScreens:(NSArray *)screens;
@end

/// One of a foldable's screens: the calls its source asked for, made as CoreSimulator makes them, on the source's queue.
@interface MVFoldScreen : NSObject
@property(nonatomic, readonly) id surface;
- (instancetype)initWide:(size_t)w high:(size_t)h;
/// Its surface, as a screen that comes or changes gives it.
- (void)give;
/// A frame drawn into it.
- (void)present;
/// Its picture, all of one level, drawn in place as the simulator draws.
- (void)paint:(uint8_t)level;
@end

@implementation MVFoldScreen {
  dispatch_queue_t _queue;
  void (^_frame)(void);
  void (^_surfaces)(id, id);
}
- (instancetype)initWide:(size_t)w high:(size_t)h {
  if ((self = [super init]))
    _surface = CFBridgingRelease(IOSurfaceCreate((__bridge CFDictionaryRef) @{(id)kIOSurfaceWidth: @(w),
                                                                              (id)kIOSurfaceHeight: @(h),
                                                                              (id)kIOSurfaceBytesPerElement: @4,
                                                                              (id)kIOSurfacePixelFormat: @(kCVPixelFormatType_32BGRA)}));
  return self;
}
- (void)registerScreenCallbacksWithUUID:(NSUUID *)uuid callbackQueue:(dispatch_queue_t)queue frameCallback:(void (^)(void))frame surfacesChangedCallback:(void (^)(id, id))surfaces propertiesChangedCallback:(void (^)(id))properties {
  _queue = queue;
  _frame = frame;
  _surfaces = surfaces;
}
- (void)unregisterScreenCallbacksWithUUID:(NSUUID *)uuid {
}
- (void)give {
  dispatch_sync(_queue, ^{
    self->_surfaces(self.surface, nil);
  });
}
- (void)present {
  dispatch_sync(_queue, ^{
    self->_frame();
  });
}
- (void)paint:(uint8_t)level {
  IOSurfaceRef s = (__bridge IOSurfaceRef)_surface;
  IOSurfaceLock(s, 0, NULL);
  memset(IOSurfaceGetBaseAddress(s), level, IOSurfaceGetAllocSize(s));
  IOSurfaceUnlock(s, 0, NULL);
}
@end

/// A sink that writes down each shape the window would be told, as the stage tells it: when turns come, with the size
/// given last, and once for each shape.
@interface MVShapeSink : MVTestSink
- (NSArray<NSString *> *)shapes;
@end

@implementation MVShapeSink {
  NSMutableArray<NSString *> *_shapes;
  CGSize _size;
}
- (instancetype)init {
  if ((self = [super init])) _shapes = [NSMutableArray array];
  return self;
}
- (NSArray<NSString *> *)shapes {
  @synchronized(self) {
    return [_shapes copy];
  }
}
- (void)source:(id)from turns:(int)turns {
  @synchronized(self) {
    NSString *shape = [NSString stringWithFormat:@"%.0fx%.0f/%d", _size.width, _size.height, turns];
    if (_size.width > 0 && ![shape isEqual:_shapes.lastObject]) [_shapes addObject:shape];
  }
}
- (void)source:(id)from size:(CGSize)size codec:(NSString *)codec {
  @synchronized(self) {
    _size = size;
  }
  [super source:from size:size codec:codec];
}
@end

/// A tick, as Stage passes one on to a source that takes them.
static void tick(id<MVSource> source, NSDictionary *message) {
  if ([source respondsToSelector:@selector(tick:)]) [source tick:message];
}

/// A window opened on a device open: the parent names the inner display, whose surface comes after the cover's.
static MVSourceSurface *openedOn(MVFoldScreen *cover, MVFoldScreen *inner, MVShapeSink *sink) {
  MVSourceSurface *open = [[MVSourceSurface alloc] initWithOptions:@{@"turns": @3,
                                                                     @"w": @2007,
                                                                     @"h": @2853}
                                                              sink:sink];
  [open registerScreens:@[cover, inner]];
  [cover give];
  [inner give];
  MVPump(0.4);
  return open;
}

/// The longest FoldHold.m waits for the display named to light, and after its last rise, both in ms: a Mac that stands
/// still for so long between two steps here ends the hold rightly, and nothing of the lighting is seen.
static const double kNamedMs = 600, kRoseMs = 150;

/// Closing, sent here, from the fold's going out to the cover shown: done again, twice at most, where this Mac stood still
/// in it, as a hosted one did for 0.6 s, and judged as it is the last time.
static void checkCloses(MVFoldScreen *cover, MVFoldScreen *inner) {
  for (int left = 2;; left--) {
    [cover paint:200];
    [inner paint:190];
    MVShapeSink *sink = [MVShapeSink new];
    MVSourceSurface *open = openedOn(cover, inner, sink);
    // the picture shown as the fold goes out is copied, once, and held through the wipe the display shown then draws in
    // place, and through the other's presents
    tick(open, @{@"op": @"tick",
                 @"fold": @YES});
    // until the copy is made, not a fixed 50 ms: a busy Mac takes longer, and a copy never made still fails below
    MVPumpUntil(2, ^BOOL {
      return sink.lastSurface && sink.lastSurface != inner.surface;
    });
    id held = sink.lastSurface;
    [inner paint:20];
    [inner present];
    for (int i = 0; i < 3; i++) {
      [inner paint:0];
      [inner present];
      [cover present];
    }
    int heldLit = held ? MVLitOf((__bridge IOSurfaceRef)held) : -1;
    BOOL wiped = held && held != inner.surface && heldLit == 190 && sink.lastSurface == held && [sink.shapes isEqual:@[@"2007x2853/3"]];
    NSString *wipe = [NSString stringWithFormat:@"%@, held %d", sink.shapes, heldLit];
    // the parent's word, as Stage passes it on, turns and the display together, as the cover begins to light: the
    // picture held stays until it has, and the cover comes with its shape, one change
    [cover paint:0];
    double at = MVNowMs(), allowed = kNamedMs;
    BOOL inTime = YES;
    [open setTurns:0];
    [open showSized:CGSizeMake(1398, 2034)];
    MVPump(0.1);
    BOOL named = sink.lastSurface == held && sink.shapes.count == 1;
    for (int level = 60; level <= 200; level += 70) {
      [cover paint:(uint8_t)level];
      [cover present];
      double now = MVNowMs();
      inTime = inTime && now - at < allowed;
      at = now;
      allowed = kRoseMs;
    }
    BOOL lighting = sink.lastSurface == held && sink.shapes.count == 1;
    inTime = inTime && MVNowMs() - at < allowed;
    if (!inTime && left > 0) {
      [open stop];
      continue;
    }
    MVCheck(@"fold: a fold sent holds the picture shown as it went out, a copy, through the wipe and the other display's presents", wiped, wipe);
    MVPump(0.35);
    NSDictionary *counted = sink.stats.counters;
    NSString *released = [NSString stringWithFormat:@"in time %d named %d lighting %d %@ %@", inTime, named, lighting, sink.shapes, counted];
    MVCheck(@"fold: the display named is shown once it has lit, with its turns, one change of shape from the picture held, one copy", named && lighting && [sink.shapes isEqual:@[@"2007x2853/3", @"1398x2034/0"]] && sink.lastSurface == cover.surface && [counted[@"foldCopies"] intValue] == 1 && [counted[@"foldHolds"] intValue] == 1, released);
    [inner present];
    [cover present];
    [inner present];
    MVCheck(@"fold: the inner display's presents as it goes dark, after the cover took over, take nothing", sink.lastSurface == cover.surface && sink.shapes.count == 2, sink.shapes.description);
    [open setTurns:1];
    MVPump(0.2);
    MVCheck(@"fold: turns alone are said once", [sink.shapes.lastObject isEqual:@"1398x2034/1"] && sink.shapes.count == 3, sink.shapes.description);
    return [open stop];
  }
}

void MVCheckFold(void) {
  MVFoldScreen *cover = [[MVFoldScreen alloc] initWide:1398 high:2034];
  MVFoldScreen *inner = [[MVFoldScreen alloc] initWide:2007 high:2853];
  [cover paint:200];
  MVShapeSink *sink = [MVShapeSink new];
  MVSourceSurface *open = openedOn(cover, inner, sink);
  MVCheck(@"fold: a window opened on a device open starts on the display named, stood up, though its surface came second", [sink.shapes isEqual:@[@"2007x2853/3"]] && sink.lastSurface == inner.surface, sink.shapes.description);
  // a picture that moves, and both displays' presents, as a fold no one sent here gives them: the display named is shown
  // as it draws, and a tick that names no fold copies nothing
  for (int i = 0; i < 3; i++) {
    [inner paint:(uint8_t)(150 + 20 * i)];
    [cover present];
    [inner present];
  }
  tick(open, @{@"op": @"tick",
               @"w": @2007,
               @"h": @2853});
  MVPump(0.05);
  MVCheck(@"fold: the other display's presents, as both give them while a fold goes, move nothing from the one named, shown live", [sink.shapes isEqual:@[@"2007x2853/3"]] && sink.lastSurface == inner.surface, sink.shapes.description);
  [open stop];
  checkCloses(cover, inner);

  // opened while the inner display's surface is still to come: its turns wait for it, and the cover is never turned
  MVFoldScreen *later = [[MVFoldScreen alloc] initWide:2007 high:2853];
  MVShapeSink *opening = [MVShapeSink new];
  MVSourceSurface *fold = [[MVSourceSurface alloc] initWithOptions:@{@"w": @1398,
                                                                     @"h": @2034}
                                                              sink:opening];
  [fold registerScreens:@[cover, later]];
  [cover give];
  [fold setTurns:3];
  [fold showSized:CGSizeMake(2007, 2853)];
  MVPump(0.2);
  NSArray *waited = opening.shapes;
  [later give];
  MVCheck(@"fold: turns that come before the named display's surface are said with it, as it comes", [waited isEqual:@[@"1398x2034/0"]] && [opening.shapes isEqual:@[@"1398x2034/0", @"2007x2853/3"]], opening.shapes.description);
  [fold stop];

  // a parent that names none, as one of a device with one display: the screen that presents is shown, as before
  MVShapeSink *plain = [MVShapeSink new];
  MVSourceSurface *any = [[MVSourceSurface alloc] initWithOptions:@{} sink:plain];
  [any registerScreens:@[cover, inner]];
  [cover give];
  [inner give];
  [inner present];
  MVCheck(@"fold: with no display named, the one that presents is shown", [plain.shapes isEqual:@[@"1398x2034/0", @"2007x2853/0"]] && plain.lastSurface == inner.surface, plain.shapes.description);
  [any stop];

  // a fold sent that nothing follows: the picture held goes after the ceiling, for the display as it is, counted
  MVShapeSink *stuck = [MVShapeSink new];
  MVSourceSurface *closed = [[MVSourceSurface alloc] initWithOptions:@{@"w": @1398,
                                                                       @"h": @2034}
                                                                sink:stuck];
  [closed registerScreens:@[cover, inner]];
  [cover give];
  [inner give];
  tick(closed, @{@"op": @"tick",
                 @"fold": @YES});
  MVPump(0.1);
  id stuckHeld = stuck.lastSurface;
  MVPump(MVFoldCeilingMs / 1000 + 0.1);
  NSString *cut = [NSString stringWithFormat:@"held %d %@", stuckHeld && stuckHeld != cover.surface, stuck.stats.counters];
  MVCheck(@"fold: a fold sent that nothing follows lets the picture held go after the ceiling, for the display as it is, counted", stuckHeld && stuckHeld != cover.surface && stuck.lastSurface == cover.surface && [stuck.stats.counters[@"foldHoldsCut"] intValue] == 1, cut);
  [closed stop];

  // a display named whose surface never comes: the first there is shown, rather than none
  MVShapeSink *stale = [MVShapeSink new];
  MVSourceSurface *gone = [[MVSourceSurface alloc] initWithOptions:@{@"w": @100,
                                                                     @"h": @100}
                                                              sink:stale];
  [gone registerScreens:@[cover]];
  [cover give];
  MVPump(0.4);
  MVCheck(@"fold: a display named that never comes leaves the window on the one there", [stale.shapes isEqual:@[@"1398x2034/0"]], stale.shapes.description);
  [gone setTurns:1];
  MVPump(0.7);
  MVCheck(@"fold: turns for a display named that never comes turn the one shown, a moment later", [stale.shapes isEqual:@[@"1398x2034/0", @"1398x2034/1"]], stale.shapes.description);
  [gone stop];

  // the window: a fold's one change of shape fades in over the old, and only for a person who left motion on
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"fold"}];
  NSView *stage = [window valueForKey:@"_stage"];
  [window setPicture:CGSizeMake(1398, 2034)];
  BOOL first = [stage.layer animationForKey:kCATransition] != nil;
  [window setPicture:CGSizeMake(2853, 2007)];
  BOOL folded = [stage.layer animationForKey:kCATransition] != nil;
  NSString *seen = [NSString stringWithFormat:@"%@ layer %p moves %d keys %@", stage.class, stage.layer, MVMoves(), stage.layer.animationKeys];
  [stage.layer removeAllAnimations];
  MVHoldStill(YES);
  [window setPicture:CGSizeMake(1398, 2034)];
  BOOL still = [stage.layer animationForKey:kCATransition] != nil;
  MVHoldStill(NO);
  MVCheck(@"fold: the window's new shape fades in over the old, not the first picture, and at once with less motion", !first && folded && !still, [NSString stringWithFormat:@"first %d folded %d still %d; %@", first, folded, still, seen]);
  [window.nsWindow orderOut:nil];
}
