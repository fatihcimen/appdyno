// A result that passes, as a person sees it, the same in every window: a line under the toolbar of the window it came
// in, with at most one action, spoken to a screen reader, gone by itself after a few seconds unless the pointer rests on
// it. It takes no focus and covers nothing but itself. What lasts stays where it is: the capsule, a banner, a pane.
#import "Wait.h"

NS_ASSUME_NONNULL_BEGIN

/// A view that asks for a person under the toolbar, as the banner of a device that waits for one does, is named this: a
/// toast stands below it, never over it.
static NSString *const MVBannerName = @"banner";

@interface MVToastView : NSView
/// What it says, in the Mac's language, as its caller says it.
@property(nonatomic, readonly) NSString *words;
/// Its one action, where it was given one: taken, it goes.
@property(nonatomic, readonly, nullable) NSButton *action;
/// What its window waits on, where it shows a wait in place of words: it stands until it is told to leave.
@property(nonatomic, readonly, nullable) MVWaitView *wait;
/// When it goes by itself; nil for a wait. A test sets it near rather than wait.
@property(nonatomic, copy, nullable) NSDate *ends;
/// The pointer rests on it: it stays, and once the pointer leaves it stands the rest of its time, a few seconds at least.
@property(nonatomic, readonly) BOOL held;
/// Gone: its time ran out, its action was taken, or another took its place.
@property(nonatomic, readonly) BOOL gone;
/// Its place again: under the toolbar, below a banner that stands there now.
- (void)stand;
- (void)leave;
@end

/// Says `words` under the toolbar of `window`, with `action` where one is named, which `act` does: the one toast of the
/// window, in place of the one before. Nil where the window shows nothing, as a test's has no window.
MVToastView *_Nullable MVToast(NSWindow *_Nullable window, NSString *words, NSString *_Nullable action, dispatch_block_t _Nullable act);
/// The same for a file just written, with Show in Finder.
MVToastView *_Nullable MVToastSaved(NSWindow *_Nullable window, NSString *words, NSString *file);
/// What the window waits on that no pane or row of it holds, in the toast's place, by `name`, until it is told to leave.
MVToastView *_Nullable MVToastWaiting(NSWindow *_Nullable window, NSString *words, NSString *name);
/// The toast the window shows now.
MVToastView *_Nullable MVToastOf(NSWindow *_Nullable window);

NS_ASSUME_NONNULL_END
