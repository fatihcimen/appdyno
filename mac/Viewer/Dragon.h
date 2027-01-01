// The site's dragon, still: on the page that has nothing else to show, the hub's room with no device yet, and small beside
// a verdict of Tests that is good.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVDragon : NSView
/// As wide and as high as `side`, which it keeps before its picture is read.
- (instancetype)initWithSide:(CGFloat)side;
/// There is a movie to take it from, and it has shown one so far.
@property(nonatomic, readonly) BOOL stands;
/// Reads the picture, once, off the main thread.
- (void)read;
/// The movie turned out to show no dragon.
@property(nonatomic, copy, nullable) void (^onNone)(void);
/// One as high as a verdict's two lines, hidden till one is good.
+ (MVDragon *)besideVerdict;
/// Stands beside a verdict that is good, and never beside another.
- (void)standFor:(BOOL)good;
@end

NS_ASSUME_NONNULL_END
