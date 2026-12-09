// A picture's own colours, and the backdrop they make behind everything in a window.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// A few cells of a picture's own colours, a surface's or a decoded stream's, for a layer to stretch into a soft mesh with no
/// blur pass; NULL for a kind of image it cannot read. Caller owns it.
CGImageRef _Nullable MVImageMood(CVImageBufferRef image, BOOL dark) CF_RETURNS_RETAINED;
/// What is behind everything in a window: the palette's ground, joined by the picture's own colours, so that glass has
/// something to show whatever the device does.
@interface MVBackdrop : NSObject
- (instancetype)initInView:(NSView *)view window:(NSWindow *)window;
/// A picture's colours, on `side` of the window: 0 or 1 of two devices, or -1 for one alone.
- (void)followImage:(CVImageBufferRef)image side:(NSInteger)side;
/// A place's colours; 0 for a device.
- (void)showPlace:(NSInteger)place;
/// The look changed.
- (void)repaint;
@end

NS_ASSUME_NONNULL_END
