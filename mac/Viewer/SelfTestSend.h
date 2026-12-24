// The Send panel's own checks and its scenes for the sweep.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// The panel as it opens: its height, its fields with the keyboard, its buttons with nothing to send.
void MVCheckSend(void);
/// The panel beside a device, on each of its panes and as a person types in it, as the device's window looks.
void MVSweepSend(MVWindow *device, NSWindow *beside, NSString *where);

NS_ASSUME_NONNULL_END
