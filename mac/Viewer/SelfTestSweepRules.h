// The sweep's rule on what a person who hears the window is told, in a file of its own beside the sweep.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Every control under a view that shows and that a person who hears the window would hear nothing of.
void MVSweepUnheard(NSView *view, NSMutableOrderedSet<NSString *> *found);

NS_ASSUME_NONNULL_END
