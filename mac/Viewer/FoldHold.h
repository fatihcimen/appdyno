// A fold's wipe kept out of a window: a foldable simulator's display going dark draws its wipe into the very surface the
// window shows, so as a fold appdyno sends goes out, the picture shown is copied once and held, until the display the
// parent names next has lit.
#import <Foundation/Foundation.h>
#import <IOSurface/IOSurface.h>

NS_ASSUME_NONNULL_BEGIN

/// How lit a surface is: the mean of a 15 x 15 grid of its pixels, 0 to 255; -1 for one that is not 4 bytes a pixel.
int MVLitOf(IOSurfaceRef surface);
/// How long a hold waits for the parent to name the other display, and for that display to light, before it lets go.
extern const double MVFoldCeilingMs;

/// Each call on the queue it is made with, its source's, as its timers are.
@interface MVFoldHold : NSObject
/// `show` puts the picture held in the window; `letGo` says the shape of the display shown and shows its picture.
- (instancetype)initOnQueue:(dispatch_queue_t)queue show:(void (^)(IOSurfaceRef held))show letGo:(void (^)(void))letGo;
@property(readonly) BOOL holding;
/// Copies, holds, the longest in ms, those the ceiling ended, the last copy's ms, and the longest wait for the parent to
/// name the other display: the source's own counters.
@property(readonly) NSDictionary *counters;
/// A fold the parent sent goes out: the picture of the display shown is copied, once, and held.
- (void)sent:(id)shown;
/// The parent named another display, shown from now: while holding, it is watched as it lights.
- (void)chose:(id)surface;
/// A present of the display shown, while holding: not shown.
- (void)presented:(id)surface;
@end

NS_ASSUME_NONNULL_END
