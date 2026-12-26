// What the Performance pane adds to the window's live readings: a chart's scale and its clearing, and a state's words.
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

@class MVRow;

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
@interface MVTrend : NSObject
@property(nonatomic) NSTextField *now, *why, *title, *state, *minute;
@property(nonatomic) NSView *reason, *judged;
@property(nonatomic) MVInk *mark;
/// The colour of its dot and its line.
@property(nonatomic) NSColor *dot;
/// The last minute's readings, which its line under the chart sums up.
@property(nonatomic) NSMutableArray<NSNumber *> *seen;
@property(nonatomic) MVSpark *line;
@property(nonatomic, copy) NSString *field, *unit;
/// What it means to a person, under the pointer.
@property(nonatomic, copy) NSString *about;
/// What stands on its card, and the card.
@property(nonatomic) NSView *body, *view;
@end

/// The pane's three cards, a figure and its minute each: frame rate, CPU and memory.
NSArray<MVTrend *> *MVTrends(void);
/// The reading named `field`, to stand on a card `wide` points inside: every reading there is, and no two of one colour.
MVTrend *MVTrendOf(NSString *field, CGFloat wide);
/// Every reading there is, in the order the window's cards stand.
NSArray<NSString *> *MVTrendFields(void);
/// What a source says of a reading it has not, in a person's words.
NSString *MVReasonOf(NSDictionary *sample, NSString *field);
/// A reading taken into its card: how it stands, in words and a symbol, and its last minute's low, high and average.
void MVJudge(MVTrend *trend, double value, NSDictionary *sample);
/// Its line and its minute gone: one line is one app's.
void MVClearTrend(MVTrend *trend);

/// A row of the pane, the whole width of it: one of the measures.
NSButton *MVPerfRowButton(NSString *name, id target);
/// Rows that belong together on one card, with a hairline between them.
NSView *MVPerfGrouped(NSArray<NSView *> *rows);
/// A measure's result as the list shows it: its name and value, how it stands, and when a kept run was measured.
MVRow *MVResultRow(NSDictionary *result);
/// When a line was measured, in ms since 1970: a kept run's as the hub says it, one of this session's as it came.
double MVMeasuredAt(NSDictionary *result);

/// The width of the numbers beside the device: with room for scroll bars that always show, which else stand on their cards'.
CGFloat MVHudWide(NSScrollerStyle style);

/// A state as the window's numbers say it: words, a symbol and a colour, never a colour alone.
NSString *MVLiveWords(MVLiveState state);
NSString *_Nullable MVLiveSymbol(MVLiveState state);
NSColor *MVLiveColor(MVLiveState state);

NS_ASSUME_NONNULL_END
