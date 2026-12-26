// The rows of a table or a query, as a Mac's database app shows them: a column by each of their names, a row by each of
// theirs, however many, the whole of them copied as CSV, and the rows chosen as a sheet takes them.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The size of its cells' words unless it is given a font.
static const CGFloat MVDataGridFontSize = 11;

@interface MVDataGrid : NSScrollView
/// The rows told, under their columns: each cell as the parent gives it, a string, or NSNull for none.
- (void)showColumns:(NSArray<NSString *> *)columns rows:(NSArray *)rows;
@property(nonatomic, readonly) NSTableView *tableView;
/// Its cells' font, the system's with figures of one width at 11 points unless set. Set, each row is as tall as a line of
/// it with the room a line has at 11, each column as wide as its words then need, and the rows drawn again.
@property(nonatomic) NSFont *font;
@end

NS_ASSUME_NONNULL_END
