// The ground of the Inspector's slot, and the tabs of the one that stands in it.
#import "Ground.h"
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The slot's ground, which has the tabs in the window's bar, in the band it leaves over the Inspector beside its switch;
/// else at the Inspector's top: before macOS 14, whose bar has no part of the Inspector's, in full screen, whose bar is a
/// window of its own, with no bar, or with one a person put controls on there.
@interface MVSlotGround : MVPageGround
@property(nonatomic, weak, nullable) MVInspector *held;
/// The tabs it shows while it holds no Inspector.
@property(nonatomic, nullable) MVPaneTabs *dim;
/// Whether the tabs stand in the bar, for a test.
@property(nonatomic, readonly) BOOL inBar;
/// Hands a tab a press on it in the window's bar, whose own empty room lies over it and would move the window; the event
/// itself where it is on none.
- (nullable NSEvent *)handOn:(NSEvent *)event;
@end

NS_ASSUME_NONNULL_END
