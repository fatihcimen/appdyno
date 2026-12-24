// The columns of a request list as a window has room for them and as a person set them: which show, in which order, and
// how wide each stands. The path has whatever the others leave.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkWidths : NSObject <NSMenuDelegate>
/// Whether the list has room for its wide columns: a closed card's, or one's that stands under it.
@property(nonatomic, readonly) BOOL narrow;
/// Each host's requests stand under a row of their own: its column would say it again.
@property(nonatomic) BOOL grouped;
/// What a person chose: which columns show, their order, their widths and what the list is sorted by, to be kept and set
/// again in another window.
@property(nonatomic) NSDictionary<NSString *, id> *chosen;
/// A person changed any of it.
@property(nonatomic, copy, nullable) void (^onChoose)(void);
/// The menu of the columns' names: each shown or hidden, and all of them as they were at first.
@property(nonatomic, readonly) NSMenu *menu;
- (instancetype)initWithTable:(NSTableView *)table;
/// A list that wide once `set` ran: a column shows or goes only as the list passes from wide to narrow or back. Whether
/// it did.
- (BOOL)wide:(double)wide set:(void (^)(void))set;
/// The text size chosen again: each column grown as its text was, in a list that wide, with its rows that tall.
- (void)takeTextSizeAt:(double)wide rowHeight:(CGFloat)rowHeight;
/// The least a narrow list takes with every column of it in sight, the same however wide it stands as it is asked.
@property(nonatomic, readonly) double least;
/// A column shown or hidden, as its menu does; and whether it shows now.
- (void)turn:(NSString *)key;
- (BOOL)shows:(NSString *)key;
/// From the table's delegate: a column a person moved, one they made wider or narrower, and the list sorted anew.
- (void)moved;
- (void)resized:(NSTableColumn *)column;
@end

NS_ASSUME_NONNULL_END
