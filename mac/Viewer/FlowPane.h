#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// What the Flow pane shows, as a person reads it: for a test, and the snapshot of a walk.
@interface MVFlowPane (Shown)
/// The line under its buttons: what is recorded, saved or replayed, and how a replay ended.
- (NSString *)stateShown;
/// What its replay button says, and whether it can be pressed.
- (NSString *)replayTitle;
- (BOOL)replayEnabled;
@end

/// A step of a flow as the pane says it: the row of words the parent named, with what goes in its places.
NSString *MVStepWords(NSArray *says);

NS_ASSUME_NONNULL_END
