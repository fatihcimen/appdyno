// How wide a request list's columns stand: all eight in a wide list, as a person set them, and beside a request open in
// a narrow window those that tell requests apart.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkWidths : NSObject
/// Whether the columns stand as a narrow list has them.
@property(nonatomic, readonly) BOOL narrow;
- (instancetype)initWithTable:(NSTableView *)table;
/// A list that wide once `set` ran: its columns are set only as it passes from wide to narrow or back. Whether it did.
- (BOOL)wide:(double)wide set:(void (^)(void))set;
/// The text size chosen again: each column grown as its text was, in a list that wide, with its rows that tall.
- (void)takeTextSizeAt:(double)wide rowHeight:(CGFloat)rowHeight;
@end

NS_ASSUME_NONNULL_END
