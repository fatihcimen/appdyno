// What a person chose in Settings, kept for every window of the app, and what follows from it for the panes: their text's
// size. A choice made in one process reaches the windows of every other at once.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Posted on the main thread as a choice changes, here or in another of the app's processes: its key is the object.
extern NSNotificationName const MVChoicesChanged;

/// A choice by its key, as the app's own domain keeps it; for a window kept behind for a test, as this process keeps it.
id _Nullable MVChoice(NSString *key);
/// The same, set: said to this process and to the app's others, whose windows follow it.
void MVSetChoice(NSString *key, id _Nullable value);
/// A change another of the app's processes said, by its note's `key`, `value` and `pid`: what a test feeds it too.
void MVChoiceHeard(NSDictionary *info);

/// The device's frame around its screen, in every window: on unless turned off, here or, before Settings, in a window's.
extern NSString *const MVFrameShownKey;
BOOL MVFrameShown(void);
/// Where Save Screenshot saves: the folder a person chose, or nil, the Desktop, and whether it copies too. The hub takes the
/// folder only where it is one to write to, and says so where it is not.
extern NSString *const MVScreenshotFolderKey, *const MVScreenshotCopiesKey;
NSString *_Nullable MVScreenshotFolder(void);
BOOL MVScreenshotCopies(void);

/// The size of the dense panes' text, Logs, Network and Data, as a person chose it: a Mac has no text size of its own for
/// them (AX3). Small is each pane's own size.
typedef NS_ENUM(NSInteger, MVPaneText) { MVPaneTextSmall,
                                         MVPaneTextMedium,
                                         MVPaneTextLarge };
extern NSString *const MVPaneTextKey;
/// Posted on the main thread as that size changes, here or in another process: a pane sets its text and rows again.
extern NSNotificationName const MVPaneFontsChanged;
MVPaneText MVPaneTextChosen(void);
void MVSetPaneText(MVPaneText size);
/// What the chosen size multiplies a pane's own sizes by: 1, 1.5 or 2.
CGFloat MVPaneTextScale(void);

/// A pane's font at its own size, `size`, grown by the chosen scale: the system's, its monospaced one, and the system's
/// with figures of one width.
NSFont *MVPaneFont(CGFloat size, NSFontWeight weight);
NSFont *MVPaneMono(CGFloat size, NSFontWeight weight);
NSFont *MVPaneDigits(CGFloat size, NSFontWeight weight);
/// The height of a line of `font`, as the text system lays one, in whole points: a row's height is this and its padding.
CGFloat MVLineHeight(NSFont *font);

/// A view whose rows, columns or words stand at the panes' text size.
NS_SWIFT_UI_ACTOR
@protocol MVTakesTextSize <NSObject>
/// The size chosen, set again in it.
- (void)takeTextSize;
@optional
/// Whether it takes it after the others of its window: one that gives them their room as it does.
@property(nonatomic, readonly) BOOL takesTextSizeLast;
@end

/// `view` takes each size chosen from now on where a person sees it: in a pass after the one that chose it, a view a pass,
/// so that windows of thousands of rows each take a pass of their own and never all the same one. One no one sees, in no
/// window, one ordered out or covered, or hidden, keeps it until it is seen.
void MVTakeTextSizes(NSView<MVTakesTextSize> *view);
/// `view` may have come to be seen, moved into a window or shown again: a size it kept is taken, a pass later.
void MVTextSizeMaySee(NSView<MVTakesTextSize> *view);
/// What stands under `view` in a window ordered in, not hidden, and kept a size takes it now: for what reads their rows
/// or columns in the pass that shows them, as a card's room is read off the list's columns.
void MVTakeTextSizesNow(NSView *view);

NS_ASSUME_NONNULL_END
