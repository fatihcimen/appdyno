#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// What the Flow pane shows, as a person reads it: for a test, and the snapshot of a walk.
@interface MVFlowPane (Shown)
/// Its line of state, what is recorded, saved or replayed and how a replay ended, and under it what the line has no room for.
- (NSString *)stateShown;
/// What its replay button says, and whether it can be pressed.
- (NSString *)replayTitle;
- (BOOL)replayEnabled;
/// The Export menu's: a save panel for the YAML, the YAML written to `file` as the panel's choice sends it, and the line
/// that runs the flow in CI copied.
- (void)openExport:(nullable id)sender;
- (void)exportYaml:(nullable id)sender;
- (void)exportTo:(NSString *)file;
- (void)copyCI:(nullable id)sender;
@end

/// A recording's line: what it records, its steps, how many of them to look at, and the time since it began, where known.
NSString *MVRecordingSaid(NSArray *steps, NSDate *_Nullable since);
/// `tick`, or a timer that calls `each` every second, or none, as `on` says: what a pane counts while it is looked at.
NSTimer *_Nullable MVEverySecond(NSTimer *_Nullable tick, BOOL on, dispatch_block_t each);
/// A step of a flow as the pane says it: the row of words the parent named, with what goes in its places.
NSString *MVStepWords(NSArray *says);
@class MVRow;
/// A step as the Flow pane lists it, the `i`th: what it does, then its outcome in a replay, else why to look at it, else
/// its number and when it was recorded.
MVRow *MVFlowRow(NSDictionary *step, NSUInteger i, BOOL replaying);
/// Seconds with one decimal, as a step's time is said.
NSString *MVFlowSeconds(id ms);
@class MVSymbolButton;
/// The Export button and its menu, which a click on it opens by `target`'s `openExport:`: Export as Maestro YAML… asks
/// `target` to `exportYaml:`, and Copy CI Command to `copyCI:`.
MVSymbolButton *MVFlowExportMenu(id target);
/// A button's menu, opened under it.
void MVFlowOpenMenu(NSButton *button);
/// A save panel on `window` for the YAML of the flow `flow`, beside it by default: `then` takes the file chosen.
void MVFlowPickYaml(NSWindow *window, NSString *flow, void (^then)(NSString *file));

/// The element under the pointer, on a card, and what a click on the device does there.
@interface MVFlowPointer : NSStackView
/// What a click does instead of touching the device; nil: it touches. `onChoose` is called as it is chosen.
@property(nonatomic, readonly, nullable) NSString *does;
@property(nonatomic, copy, nullable) void (^onChoose)(void);
- (void)choose:(NSString *)does;
/// What chooses it, which stands in the pane's row over the card.
@property(nonatomic, readonly) NSStackView *clicks;
/// The element as the parent says it; and what the card says of it now.
- (void)show:(NSDictionary *)element;
@property(nonatomic, readonly) NSString *shown;
/// Its words wrap in a pane this wide.
- (void)wrapAt:(CGFloat)wide;
@end

/// All a failed replay said, as an agent reads it, under Details: as tall as its lines at its width, which a short window
/// takes but for its first two, the rest a scroll away; a selection copies all of it.
@interface MVFlowDetail : NSScrollView
@property(nonatomic, copy) NSString *said;
@end

/// What there is to do about a replay that failed: Details, a fold over all it said, and a button that replays from the
/// step it failed at, on the screen the device was left on. Hidden where no replay failed.
@interface MVFlowFailure : NSStackView
/// Found by `replayDetails` and `replayFrom`; `again` is sent to `target`, and `folded` as the fold turns.
- (instancetype)initWithTarget:(id)target again:(SEL)again folded:(SEL)folded;
@property(nonatomic, readonly) MVFlowDetail *detail;
/// All the run said, none and nothing shows, and the step it can go on from, 0 for none. Words not seen before come folded.
- (void)say:(NSString *)said from:(NSInteger)step;
@property(nonatomic, readonly) NSInteger step;
@property(nonatomic, readonly) BOOL open;
@end

NS_ASSUME_NONNULL_END
