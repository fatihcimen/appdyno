// The outline's own view and its rows' cell, for the files it is written in.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Past the deepest a row steps in, it and its triangle stand where that one does.
@interface MVOutlineView : NSOutlineView
/// How many times its rows were all read again: a row told in, let go or drawn again reads none.
@property(nonatomic) NSUInteger reloads;
@end

/// Its symbol, its name, and quieter after it what it holds: the detail is told how the row is drawn, as the name is.
@interface MVOutlineCell : NSTableCellView
@property(nonatomic) NSTextField *detail;
/// The detail in the colour its row stands in: quiet on the pane, and the selection's own on a chosen row, key or not.
- (void)shade;
@end

/// A row's cell: its symbol, its name and its detail on one line, at `font`, its symbol in step with it.
MVOutlineCell *MVNewOutlineCell(NSFont *font, NSString *identifier);
/// A row that tells its cells when it is chosen or let go, and when its selection is drawn as the keyboard's or not.
NSTableRowView *MVOutlineRowIn(NSTableView *table);

NS_ASSUME_NONNULL_END
