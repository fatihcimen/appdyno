// A Duo simulator's fold, as each present of its two displays showed it: the display going dark draws its wipe or dims
// within 15 ms, 31 to 38 ms before the other display's first present, into a surface drawn over in place; the other
// presents black for 0.3 s and lights over 0.42 s, and the parent names it as it begins to light.
#import "FoldHold.h"
#import "Viewer.h"

/// Lit: no rise for this long after one.
static const double kLitMs = 150;
/// No rise at all once named: dark content, or a display lit before it was named.
static const double kDarkMs = 600;
/// The whole of a hold, at most, so that a device that stops never looks frozen: the longest of ten on a Duo simulator,
/// five opens and five closes with an app standing up as it closed, took 2.18 s, and this is half as long again.
const double MVFoldCeilingMs = 3300;
static const double kCheckMs = 50;
/// A rise of the mean that is the display lighting, not a picture's noise.
static const int kRise = 2;

int MVLitOf(IOSurfaceRef s) {
  if (IOSurfaceGetBytesPerElement(s) != 4 || IOSurfaceLock(s, kIOSurfaceLockReadOnly, NULL) != kIOReturnSuccess) return -1;
  const uint8_t *base = IOSurfaceGetBaseAddress(s);
  size_t row = IOSurfaceGetBytesPerRow(s), w = IOSurfaceGetWidth(s), h = IOSurfaceGetHeight(s);
  long sum = 0;
  for (size_t y = 1; y < 16; y++)
    for (size_t x = 1; x < 16; x++) {
      const uint8_t *p = base + h * y / 16 * row + w * x / 16 * 4;
      sum += p[0] + p[1] + p[2];
    }
  IOSurfaceUnlock(s, kIOSurfaceLockReadOnly, NULL);
  return (int)(sum / (15 * 15 * 3));
}

/// A surface of its own with what this one shows now, or NULL for one not of 4 bytes a pixel in one plane.
CF_RETURNS_RETAINED static IOSurfaceRef _Nullable copied(IOSurfaceRef from) {
  size_t w = IOSurfaceGetWidth(from), h = IOSurfaceGetHeight(from);
  if (IOSurfaceGetBytesPerElement(from) != 4 || IOSurfaceGetPlaneCount(from) > 0) return NULL;
  IOSurfaceRef into = IOSurfaceCreate((__bridge CFDictionaryRef) @{(id)kIOSurfaceWidth: @(w),
                                                                   (id)kIOSurfaceHeight: @(h),
                                                                   (id)kIOSurfaceBytesPerElement: @4,
                                                                   (id)kIOSurfacePixelFormat: @(IOSurfaceGetPixelFormat(from))});
  if (!into) return NULL;
  if (IOSurfaceLock(from, kIOSurfaceLockReadOnly, NULL) != kIOReturnSuccess) {
    CFRelease(into);
    return NULL;
  }
  IOSurfaceLock(into, 0, NULL);
  const uint8_t *source = IOSurfaceGetBaseAddress(from);
  uint8_t *copy = IOSurfaceGetBaseAddress(into);
  size_t a = IOSurfaceGetBytesPerRow(from), b = IOSurfaceGetBytesPerRow(into);
  for (size_t y = 0; y < h; y++) memcpy(copy + y * b, source + y * a, w * 4);
  IOSurfaceUnlock(into, 0, NULL);
  IOSurfaceUnlock(from, kIOSurfaceLockReadOnly, NULL);
  return into;
}

@implementation MVFoldHold {
  dispatch_queue_t _queue;
  void (^_show)(IOSurfaceRef);
  void (^_letGo)(void);
  /// The picture held, its own, let go with the hold.
  IOSurfaceRef _held;
  /// Since when; `_named`, once the parent named another display, which is watched as it lights.
  BOOL _named, _rose;
  double _heldAt, _namedAt, _roseAt;
  int _lit;
  uint64_t _hold;
  long _copies, _holds, _cut;
  double _longest, _copyMs, _namedMs;
}

- (instancetype)initOnQueue:(dispatch_queue_t)queue show:(void (^)(IOSurfaceRef))show letGo:(void (^)(void))letGo {
  if ((self = [super init])) {
    _queue = queue;
    _show = show;
    _letGo = letGo;
  }
  return self;
}

- (void)dealloc {
  if (_held) CFRelease(_held);
}

- (NSDictionary *)counters {
  return @{@"foldCopies": @(_copies), @"foldHolds": @(_holds), @"foldHeldMs": @(round(_longest)), @"foldHoldsCut": @(_cut), @"foldCopyMs": @(round(_copyMs * 10) / 10), @"foldNamedMs": @(round(_namedMs))};
}

- (BOOL)holding {
  return _held != NULL;
}

- (void)sent:(id)shown {
  if (self.holding) return;
  double t = MVNowMs();
  _held = copied((__bridge IOSurfaceRef)shown);
  if (!_held) return;
  _copies++;
  _copyMs = MVNowMs() - t;
  _heldAt = MVNowMs();
  _named = _rose = NO;
  uint64_t hold = ++_hold;
  _show(_held);
  [self checkAfter:hold];
}

- (void)chose:(id)surface {
  if (!self.holding) return;
  _named = YES;
  _rose = NO;
  _namedAt = MVNowMs();
  _namedMs = MAX(_namedMs, _namedAt - _heldAt);
  _lit = MVLitOf((__bridge IOSurfaceRef)surface);
}

- (void)presented:(id)surface {
  if (!_named) return;
  int lit = MVLitOf((__bridge IOSurfaceRef)surface);
  if (lit > _lit + kRise) {
    _rose = YES;
    _roseAt = MVNowMs();
  }
  _lit = lit;
}

- (void)checkAfter:(uint64_t)hold {
  __weak MVFoldHold *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kCheckMs * NSEC_PER_MSEC)), _queue, ^{
    [weak check:hold];
  });
}

- (void)check:(uint64_t)hold {
  if (!self.holding || hold != _hold) return;
  double now = MVNowMs();
  if (now - _heldAt >= MVFoldCeilingMs) {
    _cut++;
    return [self end];
  }
  if (_named && (_rose ? now - _roseAt >= kLitMs : now - _namedAt >= kDarkMs)) return [self end];
  [self checkAfter:hold];
}

- (void)end {
  _longest = MAX(_longest, MVNowMs() - _heldAt);
  _holds++;
  CFRelease(_held);
  _held = NULL;
  _named = NO;
  _letGo();
}

@end
