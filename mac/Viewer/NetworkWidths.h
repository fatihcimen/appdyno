// The columns of a request list as a window has room for them and as a person set them: which show, in which order, and
// how wide each stands. The path has whatever the others leave.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkWidths : NSObject <NSMenuDelegate>
/// Each host's requests stand under a row of their own: its column would say it again.
@property(nonatomic) BOOL grouped;
/// The list is narrowed to one host, which the sidebar or the bar over the list says: its column has nothing to add, and
/// the path has its room.
@property(nonatomic) BOOL oneHost;
/// The list has a mark in it: with none, the column of them leaves its room to the path.
@property(nonatomic) BOOL marked;
/// A column was shown or hidden, as the list is wide or as a person chose.
@property(nonatomic, copy, nullable) void (^onShow)(void);
/// What a person chose: which columns show, their order, their widths and what the list is sorted by, to be kept and set
/// again in another window.
@property(nonatomic) NSDictionary<NSString *, id> *chosen;
/// A person changed any of it.
@property(nonatomic, copy, nullable) void (^onChoose)(void);
/// The menu of the columns' names: each shown or hidden, and all of them as they were at first.
@property(nonatomic, readonly) NSMenu *menu;
/// The columns a person added are these now, by their keys.
@property(nonatomic, copy, nullable) void (^onOwn)(NSArray<NSString *> *keys);
/// One more of them, or the one there shown again; NO where the list has as many as it takes.
- (BOOL)add:(NSString *)key;
- (instancetype)initWithTable:(NSTableView *)table;
/// A list that wide once `set` ran: a column shows or goes only as the list passes the width it comes at.
- (void)wide:(double)wide set:(void (^)(void))set;
/// The room of its rows changed with no change of the list's own width, as a scroller that takes some came or went.
- (void)roomed;
/// The text size chosen again: each column grown as its text was, in a list that wide, with its rows that tall.
- (void)takeTextSizeAt:(double)wide rowHeight:(CGFloat)rowHeight;
/// The least the narrowest list takes with every column of it in sight, the same however wide it stands as it is asked.
@property(nonatomic, readonly) double least;
/// A column shown or hidden, as its menu does; and whether it shows now.
- (void)turn:(NSString *)key;
- (BOOL)shows:(NSString *)key;
/// From the table's delegate: a column a person moved, one they made wider or narrower, and the list sorted anew.
- (void)moved;
- (void)resized:(NSTableColumn *)column;
@end

NS_ASSUME_NONNULL_END
