// A result that passes, as a person sees it, the same in every window: a line at the foot of the column it was done in,
// with at most one action, spoken to a screen reader, gone by itself after a few seconds unless the pointer rests on
// it. It takes no focus and covers nothing but itself, and no button that stands at that foot, be it a device's own: over
// the agent's strip it would lie on an app's tab bar, and stands under the toolbar then. A file in it is said by its
// name, its path under the pointer. What lasts stays where it is: the capsule, a banner, a pane.
#import "Wait.h"

NS_ASSUME_NONNULL_BEGIN

/// A view that asks for a person under the toolbar, as the banner of a device that waits for one does, is named this.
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
/// Its place again, by what stands at the foot and at the top of its column now.
- (void)stand;
- (void)leave;
@end

/// What a person does in `column` is said at its foot, `edge` from it, while the column shows; else at the window's.
void MVToastColumn(NSView *column, CGFloat edge);
/// `foot` stands at the foot of a column or a window, with what a person reads or presses: a toast there stands above it
/// for as long as it shows.
void MVToastAbove(NSView *foot);
/// `strip` floats at the foot of a device, whose own buttons are right above it: a toast that comes while it shows comes
/// at the top, over the device's status bar, where nothing is pressed. One there before it stands above it.
void MVToastClear(NSView *strip);
/// `banner` has the top of a column while it is there: a toast keeps to the foot then, over a strip too.
void MVToastBelow(NSView *banner);
/// Says `words` where they belong, with `action` where one is named, which `act` does: the one toast of the window, in
/// place of the one before. `at`: the view it was done in, whose column takes it, or the window. Nil where the window
/// shows nothing, as a test's has no window.
MVToastView *_Nullable MVToast(NSResponder *_Nullable at, NSString *words, NSString *_Nullable action, dispatch_block_t _Nullable act);
/// The same for a file just written, with Show in Finder.
MVToastView *_Nullable MVToastSaved(NSResponder *_Nullable at, NSString *words, NSString *file);
/// What the window waits on that no pane or row of it holds, in the toast's place, by `name`, until it is told to leave.
MVToastView *_Nullable MVToastWaiting(NSResponder *_Nullable at, NSString *words, NSString *name);
/// The toast the window shows now.
MVToastView *_Nullable MVToastOf(NSWindow *_Nullable window);

NS_ASSUME_NONNULL_END
