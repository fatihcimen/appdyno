// What the Flow pane's checks share over their two files: what the parent tells it, and its fit at its widths.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A recording of three steps, the last to look at, as the parent sends it.
NSDictionary *MVFlowRecording(BOOL on);
/// The same flow saved, replayed: `ran` for each step, and how the run stands.
NSDictionary *MVFlowReplayed(NSArray *ran, NSDictionary *run);
/// Its column fills the pane at the widths it has, and no word of its own is cut in any state, in both languages.
void MVCheckFlowFits(void);

NS_ASSUME_NONNULL_END
