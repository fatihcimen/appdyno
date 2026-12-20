// The Design pane's checks, its sweep's states and its speed, each called from the self test's own lists by one line.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// The Design pane and the compare bar, in a window kept behind, on the sign-up frame of the repo's tests.
void MVCheckDesign(void);
void MVCheckDesignBar(MVWindow *window);
/// A row whose words wrap anew as the Inspector's edge is dragged.
void MVCheckDesignWraps(void);
/// The parent's answer of that frame compared with the screen, with `more` differences besides its own four, and the
/// frame's picture where one is given.
NSDictionary *MVDesignSaid(NSUInteger more, NSString *_Nullable picture);
/// The frame's own picture, a PNG made once in this process.
NSString *MVDesignPicture(void);
/// The screen the app draws, its three changes made, with a bar moved by `shift` points as a live screen moves.
CVPixelBufferRef MVDesignScreen(double shift) CF_RETURNS_RETAINED;
/// A window of an iPhone showing that screen, its Design pane shown.
MVWindow *MVDesignWindow(NSAppearanceName appearance, NSSize size);
/// The Design pane's states for the sweep: in English in the light look and Turkish in the dark, at its sizes.
void MVSweepDesign(NSAppearanceName appearance, NSSize size, NSString *variant);
/// How long the Design pane and the compare bar hold the main thread: 300 differences, the slider dragged, Overlay over
/// a moving picture.
void MVCheckDesignSpeed(void);

@interface MVWindow (DesignTest)
- (void)showScreen:(CVPixelBufferRef)picture;
@end

NS_ASSUME_NONNULL_END
