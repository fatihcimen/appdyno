// A device that folds, as CoreSimulator gives one: two screens, the cover's and the inner display's, which present by
// turns while a fold goes and once more as one goes dark; the display the parent names is the one the window shows.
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

void MVCheckFold(void) {
  MVFoldScreen *cover = [[MVFoldScreen alloc] initWide:1398 high:2034];
  MVFoldScreen *inner = [[MVFoldScreen alloc] initWide:2007 high:2853];
  // a window opened on a device open: the parent names the inner display, whose surface comes after the cover's
  MVShapeSink *sink = [MVShapeSink new];
  MVSourceSurface *open = [[MVSourceSurface alloc] initWithOptions:@{@"turns": @3,
                                                                     @"w": @2007,
                                                                     @"h": @2853}
                                                              sink:sink];
  [open registerScreens:@[cover, inner]];
  [cover give];
  [inner give];
  MVPump(0.4);
  MVCheck(@"fold: a window opened on a device open starts on the display named, stood up, though its surface came second", [sink.shapes isEqual:@[@"2007x2853/3"]] && sink.lastSurface == inner.surface, sink.shapes.description);
  for (int i = 0; i < 3; i++) {
    [cover present];
    [inner present];
  }
  MVCheck(@"fold: the other display's presents, as both give them while a fold goes, move nothing from the one named", [sink.shapes isEqual:@[@"2007x2853/3"]] && sink.lastSurface == inner.surface, sink.shapes.description);
  // closed: the parent's word, as Stage passes it on, turns and the display together
  [open setTurns:0];
  [open showSized:CGSizeMake(1398, 2034)];
  MVPump(0.2);
  MVCheck(@"fold: the turns and the display named with them are one change of shape, never the old display turned", [sink.shapes isEqual:@[@"2007x2853/3", @"1398x2034/0"]], sink.shapes.description);
  [inner present];
  [cover present];
  [inner present];
  MVCheck(@"fold: the inner display's present as it goes dark, after the cover took over, takes nothing", sink.lastSurface == cover.surface && sink.shapes.count == 2, sink.shapes.description);
  [open setTurns:1];
  MVPump(0.2);
  MVCheck(@"fold: turns alone are said once", [sink.shapes.lastObject isEqual:@"1398x2034/1"] && sink.shapes.count == 3, sink.shapes.description);
  [open stop];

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
