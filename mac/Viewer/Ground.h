// What everything in a window stands on: one flat colour.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Behind a device, and under what is read: a page of the hub's or a pane.
typedef NS_ENUM(NSInteger, MVGround) { MVGroundStage,
                                       MVGroundPage };

@interface MVBackdrop : NSObject
- (instancetype)initInView:(NSView *)view window:(NSWindow *)window;
/// Another comes in over the last in a moment, and at once for a person who asked for less motion.
@property(nonatomic) MVGround ground;
/// The look changed.
- (void)repaint;
@end

/// The page's ground, for what stands beside a device, the Inspector: in the dark look the two are near, so a line parts them.
@interface MVPageGround : NSView
@end

NS_ASSUME_NONNULL_END
