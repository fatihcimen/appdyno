// A window's own clicks, posted to itself as the window server would send them.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// Whether macOS lets this process post events (Accessibility, for the app it runs under): asked with no alert.
BOOL MVMayClick(void);
/// A mouse's click at a point of a window, posted to this process as the window server would send it, where it may.
void MVRealClick(NSWindow *window, NSPoint at);
/// The same with keys held, as ⌥ is held to open all a row holds.
void MVRealClickHolding(NSWindow *window, NSPoint at, CGEventFlags keys);
#ifdef MV_SELFTEST
/// Lets the click `tag` names come through the window server and be handled, or tells its checks one was refused.
void MVClickHandled(int64_t tag);
/// What came of a click on a sheet's control that did nothing, `stood` ms after it was asked for: when its press came and
/// to which window, how the sheet stood, and whether a second click took it.
NSString *MVClickAgain(NSWindow *sheet, NSView *control, double stood);
void MVClickRefused(void);
#endif
/// The same on a control, wherever it is scrolled to, and what the click landed on, for the parent.
NSDictionary *MVClickControl(NSWindow *window, NSView *_Nullable button, NSString *name);

NS_ASSUME_NONNULL_END
