// What the one chosen of a few stands on, which goes under the next one as it is chosen: a section's, and an Inspector tab's.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVSlidingPlate : NSView
/// Its colour, asked again in each look, and how round it is.
- (instancetype)initWithFill:(NSColor * (^)(BOOL dark))fill round:(CGFloat)round;
/// Under what is chosen now, from where it stands: at once where it stood nowhere, and for a person who asked for less
/// motion.
- (void)slideTo:(NSRect)place;
@end

NS_ASSUME_NONNULL_END
