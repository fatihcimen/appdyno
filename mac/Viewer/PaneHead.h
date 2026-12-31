// The head each Inspector pane wears, made once as the wait and the toast are: a line of what the pane shows and how it
// stands, Refresh where reading again means something, and one band under the line for what came of an act, or why not.
// And the row a pane's primary action stands in, at the foot of the pane.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVPaneHead : NSStackView
/// A head whose line says `words`, in the window's own words, until the pane says more; with Refresh, by the name a click
/// finds it by, sending `action` to `target`, where the pane has one. A pane with none has no button rather than a dead one.
- (instancetype)initSaying:(NSString *)words refresh:(nullable NSString *)name target:(nullable id)target action:(nullable SEL)action;
/// The same around a line the pane made in a style of its own, as Performance's sentence is.
- (instancetype)initWithLine:(NSTextField *)line refresh:(nullable NSString *)name target:(nullable id)target action:(nullable SEL)action;
/// What the pane shows and how it stands: what lasts until the pane says otherwise.
@property(nonatomic, readonly) NSTextField *line;
/// Refresh, at the end of the head's first line; none where the pane has none.
@property(nonatomic, readonly, nullable) MVSymbolButton *refresh;
/// Words over the line, the first a person reads.
- (void)lead:(NSTextField *)words;
/// Under the line: what came of an act, or why not, whole. Made the first time it says something.
@property(nonatomic, readonly) MVAnswerView *band;
/// The line says `words`, as given: words it says already take no pass of layout. Told none, it stands out of sight: a
/// line that says again what the pane's tab says tells a person nothing.
- (void)say:(NSString *)words;
@property(nonatomic, readonly) NSString *said;
/// The line says a count first, strong, and the rest after it.
- (void)say:(NSString *)count then:(NSString *)rest;
/// A symbol before the line, where how it stands has one; none, and it takes no room.
- (void)mark:(nullable NSString *)symbol color:(NSColor *)color;
/// What else stands at the line's end, before Refresh or in its place.
- (void)end:(NSArray<NSView *> *)views;
/// Stands as one row of a pane's frame: the line cut where it is longer than the row, and whole under the pointer. The
/// band is `shows`'s first, where it says something.
- (void)standIn:(NSStackView *)shows;
/// The band says it, as `MVAnswerView` does; and says nothing, where it said anything.
- (void)tell:(NSString *)words what:(NSString *)what tone:(MVAnswerTone)tone;
- (void)show:(NSDictionary *)answer;
- (void)clear;
/// The band says nothing more, where what it says is in `tone`: a read that comes takes back why the last one failed.
- (void)clearTone:(MVAnswerTone)tone;
/// Refresh stands and may be pressed now; and it pressed, as ⌘R presses it, where it may be.
@property(nonatomic, readonly) BOOL canRefresh;
- (void)refreshNow;
@end

/// The field that narrows what a pane lists: its word Filter in the panes' own quiet ink, where the system's placeholder is
/// too faint to read, and `label` what it narrows, to VoiceOver.
NSSearchField *MVPaneFilter(NSString *name, NSString *label, id target, SEL action);
/// Two parts of a pane, one over the other, 8 points apart with no rule between: a drag there gives one the other's room.
@interface MVRoomSplit : NSSplitView
@end

/// Quiet words in the middle of a card that shows nothing yet, as what to choose to see it there.
NSTextField *MVHintIn(NSView *card);
/// The room a column has to spare, taken only where nothing else in it takes it: a pane's foot stays at its foot.
NSView *MVPaneGap(void);
/// A pane's foot: `leading` at its leading edge, and `trailing` at its trailing one, the primary action last, as a Mac's
/// sheet has its default button.
NSStackView *MVPaneFoot(NSArray<NSView *> *leading, NSArray<NSView *> *trailing);

NS_ASSUME_NONNULL_END
