// What a window shows past its first pass, each part in a pass of the main thread of its own so that no pass holds the
// window long, and whether one is still to come.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Each step in a pass of the main thread of its own, in order, after the one running: what a page holds past its first
/// screen, so that the pass that shows it lays out and draws what is in sight, and no pass holds the window long.
void MVInPasses(NSArray<dispatch_block_t> *steps);
/// Whether a step given to `MVInPasses` has yet to come: what a window shows stands whole once none is due.
BOOL MVPassesDue(void);

NS_ASSUME_NONNULL_END
