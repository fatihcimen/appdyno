// A list's own parts, for the files it is written in and a pane that asks more of it: its table, its rows' cells, and what
// one file asks of another.
#import "Choices.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVRow ()
/// How far along its wait is, from 0 to 1, which a bar under its words shows: a download's, beside its Stop.
@property(nonatomic, copy, nullable) NSNumber *waitsPart;
/// A sidebar's row of one line, as high as the Mac's own: a place's, and one that says a kind of device has none.
@property(nonatomic) BOOL low;
/// It opens a window of its own: the arrows pass it, and a click or Return opens it.
@property(nonatomic) BOOL opens;
/// Its state is told by a shape whatever a person asked for: an agent's hand, or a need of a person.
@property(nonatomic) BOOL shaped;
@end

/// A row of a list: the chosen one has the app's one ground, its title weighed, and a heading held at the top has a ground.
@interface MVRowView : NSTableRowView
@end

/// The ground of a row chosen, a pill as far in from its row's sides: neutral, and the app's accent while the keyboard is in
/// its list, where all that stands on it is white.
void MVDrawChosen(NSTableRowView *row, CGFloat inset);

/// Its title is its own: as a cell's `textField` the table would take over its colour.
@interface MVRowCell : NSTableCellView
@property(nonatomic) NSTextField *title;
@property(nonatomic, nullable) NSTextField *subtitle;
/// A row of one line: the row itself, its mark and its figures, which all turn to the main ink where the row is chosen.
@property(nonatomic, nullable) MVRow *line;
@property(nonatomic, nullable) NSView *mark;
@property(nonatomic, nullable) NSArray<NSTextField *> *figures;
@property(nonatomic, copy, nullable) void (^onPress)(void);
/// A button that stands only where the pointer is or the row is chosen, a dot standing in its place at rest, so that the
/// row's words have the room; or one that stays.
@property(nonatomic, nullable) NSButton *press;
@property(nonatomic) BOOL pressStays;
@property(nonatomic, nullable) NSView *rest;
/// Where its words end at the most, in a row whose end may hold what is done to it.
@property(nonatomic, weak, nullable) NSLayoutConstraint *wordsEnd;
/// Its row is chosen; and the keyboard is in its list, which has all it says white on the accent's ground.
@property(nonatomic, readonly) BOOL chosen;
@property(nonatomic) BOOL keyed;
- (void)choose:(BOOL)chosen;
- (void)hover:(BOOL)over;
@end

/// What an inset row leaves at its sides, outside the ground of a chosen one.
extern const CGFloat MVRowInset;

/// The table of a list: a key pressed while it has the keyboard is the list's to act on, and reaches nothing else.
@interface MVKeyTable : NSTableView
@property(nonatomic, copy, nullable) BOOL (^onKey)(NSString *key);
/// An arrow, down or up, that no row of it takes on is past its last row or its first.
@property(nonatomic, copy, nullable) void (^onPast)(BOOL down);
/// The one the arrows go on to or come from: the two are one stop of Tab's, at the one with a row chosen. `after` is the
/// lower, which is none with no row chosen in either.
@property(nonatomic, weak, nullable) MVKeyTable *joined;
@property(nonatomic) BOOL after;
/// A row chosen as an arrow key chooses it.
- (void)chooseByKey:(NSInteger)row;
/// The row chosen as the last click began, before it chose any.
@property(nonatomic, readonly) NSInteger chosenBefore;
/// A key it was handed is moving its choice: what is chosen as it does was chosen by a key, not a click.
@property(nonatomic, readonly) BOOL keying;
@end

@interface MVList () <MVTakesTextSize> {
  NSArray<MVRow *> *_rows;
  MVKeyTable *_table;
  BOOL _arrives, _lines, _still;
  /// A wrapping row's height by the width it wraps at and its line beneath, measured once.
  NSCache<NSString *, NSNumber *> *_heights;
  /// Wrapping rows below what shows whose heights were guessed, to be measured a pass later; the guess, the last height
  /// measured; and whether a pass is on its way.
  NSMutableIndexSet *_guessed;
  CGFloat _guess;
  BOOL _measuring;
  /// Whether the heights are being told: a fit asks them, which can measure a row and tell again within it.
  BOOL _telling;
  /// How tall a list that never scrolls stands.
  NSLayoutConstraint *_whole;
  /// What is done to the row chosen, which stands at its end.
  NSView *_acts;
  /// What a row does as it is opened, where a list's rows open.
  void (^_opens)(MVRow *row);
}
/// In a pane's column a list stands out at both sides by what its rows leave there, with no card around it: the ground of
/// a chosen row is in line with the filter over it and the buttons under it.
@property(nonatomic) BOOL inColumn;
- (void)rowButton:(NSButton *)sender;
- (void)stand:(NSButton *)press of:(MVRow *)row in:(MVRowCell *)cell;
/// Told as rows' heights change after they were given: a guess measured, or their words wrapped anew at a new width. What
/// is as tall as its rows follows by it.
@property(nonatomic, copy, nullable) void (^onHeights)(void);
@end

/// How wide a row's line beneath may wrap: the column's width, less the inset style's margins and what stands before it.
CGFloat MVWrapWidth(NSTableView *table, MVRow *row);

/// Rows whose line beneath wraps: their heights, and their cells.
@interface MVList (Wraps)
/// A wrapping row's height, `lowest` the least a row of the list may have.
- (CGFloat)wrappedHeight:(NSInteger)at lowest:(CGFloat)lowest;
/// The rows up to `last` measured, where their heights were guessed: a row brought into view stands where it will stay.
- (void)measureGuessedTo:(NSUInteger)last;
/// A cell for a wrapping row with no button, dot or tile, `indent` points in; nil for any other row.
- (nullable MVRowCell *)wrapCell:(MVRow *)row in:(NSTableView *)table indent:(CGFloat)indent;
@end

/// How long rows take to come, go and move where a person sees them move.
extern const NSTimeInterval MVListChangeSeconds;
/// All a row shows: two rows alike here are drawn alike.
NSString *MVRowLooks(MVRow *row);

/// The same rows told again.
@interface MVList (Changes)
/// The rows told again, one of them brought into sight: no row that leaves for it is drawn anew first.
- (void)setRows:(NSArray<MVRow *> *)rows showing:(NSUInteger)at;
/// Each row whose looks differ from the row it was, by its identity in `was`, drawn anew and its height asked again.
- (void)redrawWhereDiffers:(NSDictionary<NSString *, MVRow *> *)was;
/// Update changed rows, moves or insertions and removals. Return NO if the table needs a full reload.
- (BOOL)changeWhereDiffers:(NSArray<MVRow *> *)rows;
@end

/// A list of one-line rows under headings that stay in sight.
@interface MVList (Lines)
- (void)setLines:(NSArray<MVRow *> *)rows;
- (void)lineClicked:(nullable id)sender;
- (NSView *)hostCell:(MVRow *)row;
- (NSView *)lineCell:(MVRow *)row;
@end

/// What is done to a row, on the row itself: one view of a pane's, at the end of the row chosen and in none while none is.
@interface MVList (Acts)
- (void)giveActs:(NSView *)acts;
/// Moved to the row chosen now, or to its cell made again.
- (void)moveActs;
@end

/// The hub's sidebar.
@interface MVList (Sidebar)
/// Its rows as a Mac's sidebar has them, and what comes or goes opens or closes, as `letRowsArrive` says.
- (void)useSidebarStyle;
/// The two as one list to the arrow keys: down from the last row of this one is the first of `under`, and up from there
/// back.
- (void)goOnTo:(MVList *)under;
/// As tall as its rows, which then never scroll.
- (void)standWhole;
/// A row that does not wrap: its height, and its cell.
- (CGFloat)sidebarHeight:(MVRow *)row;
- (MVRowCell *)sidebarCell:(MVRow *)row;
@end

/// Rows that open.
@interface MVList (Opens)
/// `open` for the row a double click is on, and for the row chosen by Return or Space with the keyboard in the list.
- (void)openRowsBy:(void (^)(MVRow *row))open;
@end

/// A list's headings: one with a key folds the rows under it.
@interface MVList (Heads)
- (NSView *)headerCell:(MVRow *)row in:(MVRowCell *)cell;
- (BOOL)headsAt:(NSInteger)row;
@end

NS_ASSUME_NONNULL_END
