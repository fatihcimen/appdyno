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

/// A recording's line: what it records, its steps, how many of them to look at, and the time since it began, where known.
NSString *MVRecordingSaid(NSArray *steps, NSDate *_Nullable since);
/// `tick`, or a timer that calls `each` every second, or none, as `on` says: what a pane counts while it is looked at.
NSTimer *_Nullable MVEverySecond(NSTimer *_Nullable tick, BOOL on, dispatch_block_t each);
/// A step of a flow as the pane says it: the row of words the parent named, with what goes in its places.
NSString *MVStepWords(NSArray *says);
@class MVRow;
/// A step as the Flow pane lists it, the `i`th: what it does, then its outcome in a replay, else why to look at it, else
/// its number and when it was recorded.
MVRow *MVFlowRow(NSDictionary *step, NSUInteger i, BOOL replaying);
/// Seconds with one decimal, as a step's time is said.
NSString *MVFlowSeconds(id ms);

NS_ASSUME_NONNULL_END
