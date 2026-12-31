// The welcome's dragon and its word, which stand at the head of the welcome in the hub's room.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The movie's own size: the stage is drawn at it, and made smaller as a whole where it has less room.
extern const double MVWelcomeWide, MVWelcomeTall;
/// How high it is with no movie, which its word alone stands in.
extern const double MVWelcomeLow;
/// Where in the movie its still is taken, for a person who asked for less motion: its last frame, the dragon landed.
extern const double MVWelcomeStill;
/// The movie, where the parent named it and it is there.
NSURL *_Nullable MVWelcomeMovieURL(void);

@interface MVWelcomeStage : NSView
/// It began with no movie: `MVWelcomeLow` high, where the movie's own height was empty room under the word. One whose
/// movie turns out to show no dragon keeps its height, so that the steps do not move under a pointer.
@property(nonatomic, readonly) BOOL low;
/// Plays the movie from its start, or shows its end where a person asked for less motion.
- (void)begin;
/// Stops what plays: the stage stands as it is.
- (void)end;
@end

NS_ASSUME_NONNULL_END
