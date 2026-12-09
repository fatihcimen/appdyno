// A wait as a person sees it, the same wherever it stands: a spinner while how long it takes is not known, a bar once it
// is, its words, how long it has taken once that is past 3 s, and Stop or Cancel where the parent takes a control that
// stops it.
#import "Style.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVWaitView : NSView
/// What it waits for, in the Mac's language, as its caller says it: a device's or an app's name in it stays as it is.
@property(nonatomic, copy) NSString *words;
/// How far along it is, from 0 to 1; below 0 while that is not known, which a spinner says.
@property(nonatomic) double part;
/// When it began, which its time is counted from: its owner keeps it, as a list or a pane makes its part anew, and a
/// test sets it back rather than wait.
@property(nonatomic, copy, nullable) NSDate *since;
/// What it says of its time now: nothing in its first 3 s.
@property(nonatomic, readonly) NSString *elapsed;
/// The spinner or the bar that shows, once it has words.
@property(nonatomic, readonly, nullable) NSProgressIndicator *indicator;
/// Its Stop or Cancel, where it was given one.
@property(nonatomic, readonly, nullable) NSButton *stop;
/// Its clock ticks: only while it stands in a window, unhidden, with a time to say.
@property(nonatomic, readonly) BOOL ticking;
/// Stop or Cancel at its end, found by `name` as a real click finds it: only for what the parent already takes to stop it.
- (void)stopWith:(NSString *)title name:(NSString *)name target:(id)target action:(SEL)action;
@end

/// A wait whose words stand in `style`, wrapped at `widest` points at most.
MVWaitView *MVNewWait(MVStyle style, CGFloat widest);

NS_ASSUME_NONNULL_END
