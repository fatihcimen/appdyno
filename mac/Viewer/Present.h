// How a window shows itself: kept off every screen for a test, in front, or with the keyboard, which only a person gives
// it, by `--focus` or a command of the app's own, or a click.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A window a test keeps off every screen, and draws as key there.
@protocol MVKeptBehind <NSObject>
@property(nonatomic) BOOL offscreen;
/// Drawn as the key window, with no keyboard: for a picture of it, or where a test's window is given the keyboard.
@property(nonatomic) BOOL poses;
@end

/// A window kept off every screen: it never shows, and the window server still composites it.
/// Where a window kept off every screen stands for `frame`: one AppKit would place on a screen or near one, as it orders
/// a panel in or brings a window on for its sheet, goes far off them at its size. A person's windows are never kept off one.
NSRect MVKeptOffFrame(NSRect frame);

/// A window's delegate that names its window's parts in the order the keyboard goes through them: Tab and ⌃Tab go
/// through each in turn, each part from its top left. With none named, its toolbar and then all it holds.
@protocol MVKeyParts <NSObject>
- (NSArray<NSView *> *)keyParts;
@end

/// The part of a window its toolbar stands in, as KeyLoop.swift goes through it.
NSView *_Nullable MVKeyBar(NSWindow *window);
/// The keyboard on to the next stop from `from`, or back to the one before, in sight: NO where the window has none.
BOOL MVKeyStep(NSWindow *window, NSView *_Nullable from, BOOL back);

@interface MVOffscreenWindow : NSWindow <MVKeptBehind>
/// Use the same minimum in a window and in Split View.
- (void)allowContentFrom:(NSSize)minimum;
/// A person's mouse came down in it since it last had the keyboard, or they asked for it with `--focus`. Being key is not
/// enough for a device to hear anything: a window may be handed the keyboard by what started it, with a person typing elsewhere.
@property(nonatomic) BOOL personHere;
@end

/// Whether what `current` is may act on a device from `window`: a shortcut lands in whatever is key, and only counts in a
/// window a person has clicked.
BOOL MVShortcutMayAct(NSEvent *_Nullable current, MVOffscreenWindow *window);

/// Kept behind, in front with no keyboard, with it as a person's `--focus` asked, the app coming forward too, or with it as
/// a person asked by a command of the app's, which is in front already.
typedef NS_ENUM(NSInteger, MVShow) { MVShowBehind,
                                     MVShowFront,
                                     MVShowFocused,
                                     MVShowAsked };

/// The window with the keyboard: AppKit's key window or, where none is, as in a test, the one kept behind that last came to
/// pose as key. Read with nothing looked up, for what reads every key.
NSWindow *_Nullable MVKeyWindow(void);

/// How a window of a device shows itself as it opens. Only a person's `--focus` gives it the keyboard; a click does the rest.
MVShow MVShowOf(BOOL focus, BOOL behind);
/// Whether a person sees `view`: not hidden, in a window ordered in and not wholly covered, minimized or on another
/// Space. One a test keeps behind, off every screen, its test sees.
BOOL MVSeen(NSView *view);
/// The one place a window is given the keyboard. One a test keeps behind comes forward for nothing, and stands as key
/// where it is.
void MVPresent(NSWindow *window, MVShow how);

NS_ASSUME_NONNULL_END
