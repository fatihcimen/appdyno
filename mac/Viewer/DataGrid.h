// The rows of a table or a query, as a Mac's database app shows them: a column by each of their names, a row by each of
// theirs, however many, the whole of them copied as CSV, and the rows chosen as a sheet takes them.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The size of its cells' words unless it is given a font.
extern const CGFloat MVDataGridFontSize;

@interface MVDataGrid : NSScrollView <NSTableViewDataSource, NSTableViewDelegate, NSMenuItemValidation>
/// The rows told, under their columns: each cell as the parent gives it, a string, or NSNull for none.
- (void)showColumns:(NSArray<NSString *> *)columns rows:(NSArray<NSArray *> *)rows;
@property(nonatomic, readonly) NSArray<NSString *> *columns;
@property(nonatomic, readonly) NSArray<NSArray *> *rows;
/// The columns and rows as CSV, a field quoted where it holds a comma, a quote or a line's end, as RFC 4180 has it.
@property(nonatomic, readonly) NSString *csv;
/// The columns and rows a tab between each, as a person pastes them in a sheet.
@property(nonatomic, readonly) NSString *tabbed;
@property(nonatomic, readonly) NSTableView *tableView;
/// Its cells' font, the system's with figures of one width at 11 points unless set. Set, each row is as tall as a line of
/// it with the room a line has at 11, each column as wide as its words then need, and the rows drawn again.
@property(nonatomic) NSFont *font;
@end

NS_ASSUME_NONNULL_END
