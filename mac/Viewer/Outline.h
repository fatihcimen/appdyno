// A tree a person opens and closes, as a Finder list does: the Data pane's files and the Views pane's views, each row
// by its key, so that what is open and what is chosen stay as the rows are told again.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// One row of an outline: what it shows, and the rows under it.
@interface MVOutlineRow : NSObject
/// What it is known by from one telling to the next: what stands open and what is chosen are kept by it.
@property(nonatomic, copy) NSString *key;
/// Its name, then quieter after it on the same line, what it holds or where it stands.
@property(nonatomic, copy) NSString *title;
@property(nonatomic, copy, nullable) NSString *detail;
/// All there is to say of it, under the pointer, where its line has no room; else its title and its detail.
@property(nonatomic, copy, nullable) NSString *help;
@property(nonatomic, copy, nullable) NSString *symbol;
@property(nonatomic, nullable) NSColor *tint;
/// Its words are what was read, as a view's class and frame, not the window's own: its line cut short, a person reads
/// them whole under the pointer or where the row is shown when chosen.
@property(nonatomic) BOOL content;
/// The rows under it; nil for a row that holds none, as a file, and empty for one that could, as a folder of nothing.
@property(nonatomic, copy, nullable) NSArray<MVOutlineRow *> *children;
+ (instancetype)rowKeyed:(NSString *)key title:(NSString *)title detail:(nullable NSString *)detail symbol:(nullable NSString *)symbol;
@end

/// Rows every one as tall as the next, however many: a disclosure triangle opens a row, ⌥ with it opens all under it,
/// and arrow keys move the choice as on any Mac. Told new rows, it keeps open what was open and chosen what was chosen,
/// by their keys.
@interface MVOutline : NSScrollView <NSOutlineViewDataSource, NSOutlineViewDelegate>
@property(nonatomic, copy) NSArray<MVOutlineRow *> *rows;
/// As `MVList` has it.
@property(nonatomic) BOOL inColumn;
/// Only the rows whose title or detail holds these words, each whole with the rows under it and with the rows it stands
/// under, all open: a folder's name shows its files. None: every row, open as a person left them.
@property(nonatomic, copy, nullable) NSString *filter;
/// No row of it holds another, and none leaves room for a triangle.
@property(nonatomic) BOOL plain;
/// The height of every row, 22 points unless set, before its rows are given.
@property(nonatomic) CGFloat rowHeight;
/// The size of its rows' own words unless it is given a font.
extern const CGFloat MVOutlineFontSize;
/// Its rows' own lines' font, the system's at that size unless set. Set, each row is as tall as a line of it with the room
/// a line has at 12, and the rows in sight are drawn again, what stands open and chosen kept.
@property(nonatomic) NSFont *font;
/// What a row shows, where its own line of a symbol, a name and a detail will not do; nil, that line. Given the row as it
/// stands, a filter's copy under a filter, which has the key of the row it copies.
@property(nonatomic, copy, nullable) NSView * (^viewFor)(MVOutlineRow *row);
/// A row chosen, by a click or a key; nil where none is. Not told of a choice the outline keeps as rows are told again.
@property(nonatomic, copy, nullable) void (^onSelect)(MVOutlineRow *_Nullable row);
@property(nonatomic, readonly, nullable) MVOutlineRow *selected;
/// A row chosen by its key, the rows over it opened, and brought into sight; nil chooses none.
- (void)selectKey:(nullable NSString *)key;
/// The row told by this key, on its lines or not, as under a filter that does not hold it.
- (nullable MVOutlineRow *)rowKeyed:(NSString *)key;
/// One row's change where thousands stand, as a run's newest call comes, with no row read again but those: what stands
/// open and chosen stays, and `rows` holds the change. Under a filter the rows are told again, as `rows` tells them, and
/// a new row shows where it or a row over it holds the filter's words.
/// `rows` put in at `indexes` among the rows under the row keyed `parentKey`, or among the top ones for nil.
- (void)insertRows:(NSArray<MVOutlineRow *> *)rows atIndexes:(NSIndexSet *)indexes under:(nullable NSString *)parentKey;
/// The rows of these keys let go, with all under them: their keys neither open nor chosen any more.
- (void)removeRowsKeyed:(NSArray<NSString *> *)keys;
/// The row of this key drawn again as it says now, a filter's copy of it too; the rows under it stay as they are.
- (void)reloadRowKeyed:(NSString *)key;
/// The keys of the rows that stand open, as a person left them, or as `outlineView` was opened and closed straight; set,
/// as another app's rows are told, to open those alone.
@property(nonatomic, copy) NSSet<NSString *> *expanded;
/// The rows that stand on its lines now, open or not: how many, and each in its order.
@property(nonatomic, readonly) NSUInteger shown;
@property(nonatomic, readonly) NSArray<MVOutlineRow *> *shownRows;
/// The outline itself: what takes the keyboard, and where a test finds a row.
@property(nonatomic, readonly) NSOutlineView *outlineView;
@end

NS_ASSUME_NONNULL_END
