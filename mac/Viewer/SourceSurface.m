// A simulator's screen, with no encode: CoreSimulator hands over the IOSurface it draws into and calls back
// on each present, so the window shows the framebuffer itself. Private API, loaded at run time; selector
// names follow idb's public headers (see THIRD_PARTY_NOTICES). What fails says so, with no crash. Every call of it is
// on a queue of its own, so that a main thread at work holds back no present.
#import "FoldHold.h"
#import "Viewer.h"
#import <dlfcn.h>
#import <objc/runtime.h>

static const char *const kCoreSimulator = "/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator";
// SimDeviceState: 3 is booted
enum { kBooted = 3 };

@protocol MVSimulator
+ (id)sharedServiceContextForDeveloperDir:(NSString *)dir error:(NSError **)error;
- (id)defaultDeviceSetWithError:(NSError **)error;
- (NSDictionary *)devicesByUDID;
- (unsigned long)state;
- (id)io;
- (NSArray *)ioPorts;
- (id)descriptor;
- (void)enumerateScreensWithCompletionQueue:(dispatch_queue_t)queue completionHandler:(void (^)(NSArray *, NSError *))handler;
- (void)registerScreenCallbacksWithUUID:(NSUUID *)uuid callbackQueue:(dispatch_queue_t)queue frameCallback:(void (^)(void))frame surfacesChangedCallback:(void (^)(id, id))surfaces propertiesChangedCallback:(void (^)(id))properties;
- (void)unregisterScreenCallbacksWithUUID:(NSUUID *)uuid;
@end

@implementation MVSourceSurface {
  NSDictionary *_options;
  __weak id<MVSink> _sink;
  dispatch_queue_t _queue;
  id<MVSimulator> _device;
  NSUUID *_uuid;
  NSMutableArray *_screens;
  NSMapTable *_surfaces;
  id _chosen;
  id _surface;
  dispatch_source_t _watch;
  BOOL _stopped, _hidden, _stale, _waiting;
  int _turns;
  /// The size of the display the parent says is shown, of a device that folds; zero where it named none.
  CGSize _named;
  /// The shape last said, which a change of turns and display together says once.
  CGSize _saidSize;
  int _saidTurns;
  /// A fold appdyno sends: the picture shown as it goes, held through the wipe the device draws over it.
  MVFoldHold *_hold;
}

/// Whether this is the surface of the display of that size.
static BOOL sized(id surface, CGSize size) {
  IOSurfaceRef s = (__bridge IOSurfaceRef)surface;
  return s && size.width > 0 && IOSurfaceGetWidth(s) == (size_t)size.width && IOSurfaceGetHeight(s) == (size_t)size.height;
}

- (instancetype)initWithOptions:(NSDictionary *)options sink:(id<MVSink>)sink {
  if ((self = [super init])) {
    _options = options;
    _sink = sink;
    _queue = dispatch_queue_create("appdyno.surface", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INTERACTIVE, 0));
    _uuid = NSUUID.UUID;
    _turns = [options[@"turns"] intValue] & 3;
    // a device that folds, as a window last saw it: one opened on it open starts on the inner display, not the cover
    _named = CGSizeMake([options[@"w"] doubleValue], [options[@"h"] doubleValue]);
    _screens = [NSMutableArray array];
    _surfaces = [NSMapTable strongToStrongObjectsMapTable];
    __weak MVSourceSurface *weak = self;
    _hold = [[MVFoldHold alloc] initOnQueue:_queue
        show:^(IOSurfaceRef held) {
          [weak showHeld:held];
        }
        letGo:^{
          [weak letGo];
        }];
  }
  return self;
}

/// The parent's word that a fold it sends goes out now: what the display shown has drawn is held, copied once.
- (void)tick:(NSDictionary *)message {
  if (![message[@"fold"] boolValue]) return;
  dispatch_async(_queue, ^{
    if (!self->_stopped && self->_surface && self->_screens.count > 1) [self->_hold sent:self->_surface];
  });
}

- (void)showHeld:(IOSurfaceRef)held {
  id<MVSink> sink = _sink;
  if (!_hidden) [sink source:self surface:held];
}

/// A hold ends: the display shown says its shape, which the fold changed, and shows its picture, one change.
- (void)letGo {
  if (_stopped || !_surface) return;
  id<MVSink> sink = _sink;
  sink.stats.counters = _hold.counters;
  [self sayShape];
  [self show];
}

/// The display shown, and its surface: a new one, while a fold is held, is watched as it lights.
- (void)choose:(id)screen surface:(id)surface {
  if (screen != _chosen) [_hold chose:surface];
  _chosen = screen;
  _surface = surface;
}

- (void)lost:(NSString *)why {
  id<MVSink> sink = _sink;
  [sink source:self lost:why fatal:NO];
}

- (void)start {
  // CoreSimulator is loaded and its service asked for the device off the main thread: the first load and the service's
  // answer held a room's window for a tenth of a second as it opened
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSString *why = nil;
    id device = [self deviceFound:&why];
    dispatch_async(self->_queue, ^{
      [self attach:device why:why];
    });
  });
}

/// The booted simulator the options name, or why there is none.
- (id<MVSimulator>)deviceFound:(NSString **)why {
  dlopen(kCoreSimulator, RTLD_NOW);
  Class contextClass = objc_getClass("SimServiceContext");
  *why = contextClass ? @"simulator-off" : @"CoreSimulator is missing";
  if (!contextClass) return nil;
  NSError *error = nil;
  id<MVSimulator> context = [(id<MVSimulator>)contextClass sharedServiceContextForDeveloperDir:_options[@"developerDir"] error:&error];
  id<MVSimulator> set = [context defaultDeviceSetWithError:&error];
  NSUUID *udid = [[NSUUID alloc] initWithUUIDString:_options[@"udid"] ?: @""];
  id<MVSimulator> device = udid ? set.devicesByUDID[udid] : nil;
  return device.state == kBooted ? device : nil;
}

- (void)attach:(id<MVSimulator>)device why:(NSString *)why {
  if (_stopped) return;
  if (!device) return [self lost:why];
  _device = device;
  [self watchState];
  __weak MVSourceSurface *weak = self;
  id<MVSimulator> io = _device.io;
  for (id<MVSimulator> port in io.ioPorts) {
    id<MVSimulator> descriptor = port.descriptor;
    if (![(id)descriptor respondsToSelector:@selector(enumerateScreensWithCompletionQueue:completionHandler:)]) continue;
    [descriptor enumerateScreensWithCompletionQueue:_queue
                                  completionHandler:^(NSArray *screens, __unused NSError *e) {
                                    [weak registerScreens:screens];
                                  }];
  }
}

- (void)watchState {
  __weak MVSourceSurface *weak = self;
  _watch = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, _queue);
  dispatch_source_set_timer(_watch, dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), NSEC_PER_SEC, NSEC_PER_SEC / 4);
  dispatch_source_set_event_handler(_watch, ^{
    [weak checkState];
  });
  dispatch_resume(_watch);
}

- (void)checkState {
  if (_stopped || _device.state == kBooted) return;
  dispatch_source_cancel(_watch);
  _watch = nil;
  [self lost:@"simulator-off"];
}

/// A device may report several screens and not all draw, and a Duo draws on one at a time: the one that draws is shown.
- (void)registerScreens:(NSArray *)screens {
  if (_stopped) return;
  __weak MVSourceSurface *weak = self;
  for (id<MVSimulator> screen in screens) {
    if (![(id)screen respondsToSelector:@selector(registerScreenCallbacksWithUUID:callbackQueue:frameCallback:surfacesChangedCallback:propertiesChangedCallback:)]) continue;
    [_screens addObject:screen];
    __weak id weakScreen = screen;
    [screen registerScreenCallbacksWithUUID:_uuid
        callbackQueue:_queue
        frameCallback:^{
          [weak presented:weakScreen];
        }
        surfacesChangedCallback:^(id surface, __unused id masked) {
          [weak screen:weakScreen surface:surface];
        }
        propertiesChangedCallback:^(__unused id properties){}];
  }
}

- (void)screen:(id)screen surface:(id)surface {
  if (_stopped || !surface) return;
  [_surfaces setObject:surface forKey:screen];
  BOOL named = sized(surface, _named);
  // the screens' surfaces come a few milliseconds apart, the cover's first: the one named is waited for a moment
  if (!_chosen && !named && _named.width > 0) return [self chooseAnyLater];
  if (_chosen && !named && screen != _chosen) return;
  // a fold: a new surface, with no reconnect
  [self choose:screen surface:surface];
  [self sayShape];
  [self show];
}

/// The parent named a display whose surface has not come: the first that has one is shown, rather than none.
- (void)chooseAnyLater {
  if (_waiting) return;
  _waiting = YES;
  __weak MVSourceSurface *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 4), _queue, ^{
    MVSourceSurface *strong = weak;
    if (!strong || strong->_stopped || strong->_chosen) return;
    for (id screen in strong->_screens) {
      id surface = [strong->_surfaces objectForKey:screen];
      if (!surface) continue;
      [strong choose:screen surface:surface];
      [strong sayShape];
      [strong show];
      return;
    }
  });
}

/// A still screen presents nothing: a window opened on a foldable already open stays on the screen it found first, the
/// cover's dark one, until the parent, which knows the display shown by its size, says so.
- (void)showSized:(CGSize)size {
  dispatch_async(_queue, ^{
    [self chooseSized:size];
  });
}

- (void)chooseSized:(CGSize)size {
  _named = size;
  for (id screen in _screens) {
    id surface = [_surfaces objectForKey:screen];
    if (screen == _chosen || !sized(surface, size)) continue;
    [self choose:screen surface:surface];
    [self sayShape];
    [self show];
    return;
  }
}

/** A guest that turns draws sideways in the same surface and no callback says so: its turns come from the parent. */
- (BOOL)sayShape {
  // a fold held: its shape is said as the hold ends, with the picture that has it
  if (_hold.holding) return NO;
  IOSurfaceRef s = (__bridge IOSurfaceRef)_surface;
  CGSize size = CGSizeMake(IOSurfaceGetWidth(s), IOSurfaceGetHeight(s));
  if (CGSizeEqualToSize(size, _saidSize) && _turns == _saidTurns) return NO;
  _saidSize = size;
  _saidTurns = _turns;
  id<MVSink> sink = _sink;
  // the size first: the stage tells the window a shape as the turns come, and a fold's turns with the old size were a
  // shape the device never had
  [sink source:self size:size codec:@"surface"];
  [sink source:self turns:_turns];
  return YES;
}

- (void)setTurns:(int)turns {
  dispatch_async(_queue, ^{
    self->_turns = turns;
  });
  // said once the parent's word is done with: a fold's display comes with its turns, and the two are one change of shape
  dispatch_async(dispatch_get_main_queue(), ^{
    dispatch_async(self->_queue, ^{
      if (self->_stopped || !self->_surface) return;
      // a display named whose surface is still to come, as the inner one's as it opens: they are said as it comes
      if (self->_named.width > 0 && !sized(self->_surface, self->_named)) return [self sayTurnsLater];
      if ([self sayShape]) [self show];
    });
  });
}

/// Turns held for a display named that never comes are said on the one shown, a moment later.
- (void)sayTurnsLater {
  __weak MVSourceSurface *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 2), _queue, ^{
    MVSourceSurface *strong = weak;
    if (strong && !strong->_stopped && strong->_surface && [strong sayShape]) [strong show];
  });
}

- (void)presented:(id)screen {
  id surface = [_surfaces objectForKey:screen];
  if (_stopped || !surface) return;
  if (screen != _chosen) {
    // the two displays present by turns as a fold goes, and the one going dark once more after: with the display the
    // parent named shown, another's present is no word of a fold
    if (sized(_surface, _named)) return;
    [self choose:screen surface:surface];
    [self sayShape];
  }
  if (_hold.holding) return [_hold presented:_surface];
  [self show];
}

- (void)show {
  id<MVSink> sink = _sink;
  [sink.stats arrived:0 captureMs:-1];
  if (_hidden || _hold.holding) {
    _stale = _stale || _hidden;
    [sink.stats dropped:1];
    return;
  }
  [sink source:self surface:(__bridge IOSurfaceRef)_surface];
}

- (void)setHidden:(BOOL)hidden {
  dispatch_async(_queue, ^{
    self->_hidden = hidden;
    if (!hidden && self->_stale && self->_surface && !self->_hold.holding) {
      self->_stale = NO;
      [self show];
    }
  });
}

- (void)stop {
  dispatch_sync(_queue, ^{
    self->_stopped = YES;
    if (self->_watch) dispatch_source_cancel(self->_watch);
    self->_watch = nil;
    for (id<MVSimulator> screen in self->_screens) [screen unregisterScreenCallbacksWithUUID:self->_uuid];
    [self->_screens removeAllObjects];
    self->_surface = nil;
  });
}

@end
