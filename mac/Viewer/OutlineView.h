// The outline's own view and its rows' cell, for the files it is written in.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Past the deepest a row steps in, it and its triangle stand where that one does.
@interface MVOutlineView : NSOutlineView
/// How many times its rows were all read again: a row told in, let go or drawn again reads none.
@property(nonatomic) NSUInteger reloads;
/// A plain list, no row of it holding another: each begins where a triangle would stand.
@property(nonatomic) BOOL plain;
@end

/// A row's words on its line, cut at their end where the row is short.
@interface MVOutlineLine : NSTextField
/// They are what was read, an app's, not the window's own: a cut is said whole elsewhere, and no word is put in the
/// Mac's language, as no line's is.
@property(nonatomic) BOOL content;
@end

/// Its symbol, its name, and quieter after it what it holds: the detail is told how the row is drawn, as the name is.
@interface MVOutlineCell : NSTableCellView
@property(nonatomic) NSTextField *detail;
/// Its row's words are what was read, as its lines' are.
@property(nonatomic) BOOL content;
/// Its symbol's own colour; none, the detail's.
@property(nonatomic, nullable) NSColor *tint;
/// The detail and the symbol in the colour their row stands in: quiet on the pane, or the symbol's own, and the
/// selection's on a chosen row, key or not.
- (void)shade;
@end

/// A row's cell: its symbol, its name and its detail on one line, at `font`, its symbol in step with it.
MVOutlineCell *MVNewOutlineCell(NSFont *font, NSString *identifier);
/// A row that tells its cells when it is chosen or let go, and when its selection is drawn as the keyboard's or not.
NSTableRowView *MVOutlineRowIn(NSTableView *table);

NS_ASSUME_NONNULL_END
