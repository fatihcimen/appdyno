// The name of the Inspector's tab chosen, and the ground of the slot it stands on.
#import "Ground.h"
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The slot's ground, which says the name of the tab chosen in the window's bar, on the line of the device's own, where the
/// bar has nothing over the Inspector but its switch; else over the tabs: before macOS 14, whose bar has no part of the
/// Inspector's, in full screen, whose bar is a window of its own, with no bar, or with one a person put controls on there.
@interface MVSlotGround : MVPageGround
@property(nonatomic, weak, nullable) MVInspector *named;
/// Whether the name stands in the bar, for a test.
@property(nonatomic, readonly) BOOL inBar;
@end

NS_ASSUME_NONNULL_END
