// A list's own parts, for the two files it is written in: its table, its rows' cells, and what one file asks of the other.
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// A row of a list: the chosen one wears the house's mark, its title weighed, and a heading held at the top has a ground.
@interface MVRowView : NSTableRowView
@end

/// Its title is its own: as a cell's `textField` the table would take over its colour.
@interface MVRowCell : NSTableCellView
@property(nonatomic) NSTextField *title;
/// A row of one line: the row itself, its mark and its figures, which all turn to the main ink where the row is chosen.
@property(nonatomic, nullable) MVRow *line;
@property(nonatomic, nullable) NSView *mark;
@property(nonatomic, nullable) NSArray<NSTextField *> *figures;
@property(nonatomic, copy, nullable) void (^onPress)(void);
/// A button that stands only where the pointer is or the row is chosen, a dot standing in its place at rest, so that the
/// row's words have the room; and what keeps the words clear of it while it stands.
@property(nonatomic, nullable) NSButton *press;
@property(nonatomic, nullable) NSView *rest;
@property(nonatomic, nullable) NSLayoutConstraint *clearOfPress;
- (void)choose:(BOOL)chosen;
- (void)hover:(BOOL)over;
@end

/// The table of a list: a key pressed while it has the keyboard is the list's to act on, and reaches nothing else.
@interface MVKeyTable : NSTableView
@property(nonatomic, copy, nullable) BOOL (^onKey)(NSString *key);
/// The row chosen as the last click began, before it chose any.
@property(nonatomic, readonly) NSInteger chosenBefore;
@end

@interface MVList () {
  NSArray<MVRow *> *_rows;
  MVKeyTable *_table;
  BOOL _arrives, _lines, _still;
}
@end

/// A list of one-line rows under headings that stay in sight.
@interface MVList (Lines)
- (void)setLines:(NSArray<MVRow *> *)rows;
- (void)lineClicked:(nullable id)sender;
- (NSView *)hostCell:(MVRow *)row;
- (NSView *)lineCell:(MVRow *)row;
@end

NS_ASSUME_NONNULL_END
