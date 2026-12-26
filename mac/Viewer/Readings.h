// The live readings, the Performance pane's and those beside a window's device: their cards, and a state's words.
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// A measure's last readings: a baseline, a line at `usual`, its readings, and a mark where a stutter fell.
@interface MVSpark : NSView
/// From its first readings it takes the whole width.
@property(nonatomic) BOOL fills;
/// It stands even while nothing has moved: a row that came and went would move all under it.
@property(nonatomic) BOOL stays;
@property(nonatomic) double usual;
/// How many readings it holds: a minute's, unless told.
@property(nonatomic) NSInteger capacity;
/// The least its top stands at, so that a reading of 2 % is drawn small: 100 for a share of a core, 60 for a frame rate.
@property(nonatomic) double least;
/// The share over its highest reading its top stands at, so that a flat line is not drawn as a full one.
@property(nonatomic) double room;
@property(nonatomic, nullable) NSColor *color;
/// A soft fall of its colour under the line, and a mark at its end.
@property(nonatomic) BOOL glows;
- (void)add:(double)value;
/// The second to come holds a stutter, or does not.
- (void)mark;
- (void)pass;
/// Its readings gone, as when another app comes to the front: one line is one app's.
- (void)clear;
@end

/// A card of the live readings, the pane's and the window's alike: a dot in its colour, its name and its figure, its chart,
/// how it stands, and what it cannot say.
NS_SWIFT_UI_ACTOR
@interface MVTrend : NSObject
/// The reading named `field`, to stand on a card `wide` points inside: every reading there is, and no two of one colour.
- (nullable instancetype)initWithField:(NSString *)field wide:(CGFloat)wide NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;
/// A reading taken into its card: how it stands, in words and a symbol, and its last minute's low, high and average.
- (void)judge:(double)value sample:(NSDictionary *)sample;
@property(nonatomic, readonly) NSTextField *now, *why, *title, *state, *minute;
@property(nonatomic, readonly) NSView *reason, *judged;
/// The colour of its dot and its line.
@property(nonatomic, readonly) NSColor *dot;
@property(nonatomic, readonly) MVSpark *line;
@property(nonatomic, readonly) NSString *field, *unit;
/// What it means to a person, under the pointer.
@property(nonatomic, readonly) NSString *about;
/// Whether it has a reading: with none, its card is one low row of its name and a dash. Set before its figure is.
@property(nonatomic) BOOL reads;
/// What stands on its card, and the card.
@property(nonatomic, readonly) NSView *body;
@property(nonatomic) NSView *view;
@end

/// The pane's three cards, a figure and its minute each: frame rate, CPU and memory.
NSArray<MVTrend *> *MVTrends(void);
/// Every reading there is, in the order the window's cards stand.
NSArray<NSString *> *MVTrendFields(void);
/// What a source says of a reading it has not, in a person's words.
NSString *MVReasonOf(NSDictionary *sample, NSString *field);

/// The width of the numbers beside the device: with room for scroll bars that always show, which else stand on their cards'.
CGFloat MVHudWide(NSScrollerStyle style);

/// A state as the window's numbers say it: words, a symbol and a colour, never a colour alone.
NSString *MVLiveWords(MVLiveState state);
NSString *_Nullable MVLiveSymbol(MVLiveState state);
NSColor *MVLiveColor(MVLiveState state);

NS_ASSUME_NONNULL_END
