// A window's title and what stands under it, drawn by the app: the system fades its own to 2:1 as soon as another
// window is in front, and which device a window is of is what a person looks for with two of them open. The window keeps
// its `title` and `subtitle`, which the Window menu, Mission Control and a screen reader go by, and these words follow.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVWindowTitle : NSStackView
/// The first item of a toolbar of `window`, whose own title goes.
- (instancetype)initOfWindow:(NSWindow *)window;
/// The most of the toolbar it takes: its words are cut at their end past that, and are whole under the pointer.
@property(nonatomic) CGFloat most;
@end

/// The same on one line in the middle of a title bar with no room of its own for one: over the tabs of a settings
/// window's toolbar, or over a panel's page.
void MVTitleInBar(NSWindow *window);

NS_ASSUME_NONNULL_END
