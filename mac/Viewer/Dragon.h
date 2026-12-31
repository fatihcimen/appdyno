// The site's dragon, still, for the one page of the app that has nothing else to show: the hub's room with no device yet.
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
@end

NS_ASSUME_NONNULL_END
