#import "SelfTest.h"

NS_ASSUME_NONNULL_BEGIN

/// The timeline at a device's foot, by what the parent tells, and the past screens looked at from it.
void MVCheckTimeline(void);
/// The same in a list beside the device, and the two as one.
void MVCheckEvents(void);
/// The timeline in the pictures of the sweep; and what its pictures tell a window's.
void MVSweepTimeline(NSAppearanceName appearance, NSSize size);
void MVTellTimeline(MVWindow *window);

NS_ASSUME_NONNULL_END
