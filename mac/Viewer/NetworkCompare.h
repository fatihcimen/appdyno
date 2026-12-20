// What differs between two requests as a person reads it: a row for each place, what it was and what it is beside it,
// under what it is a part of.
#import <Cocoa/Cocoa.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVCompareTable : NSView
/// The comparison as the parent gives it, in its parts.
- (instancetype)initWithCompared:(NSDictionary *)compared;
@property(nonatomic, readonly) NSOutlineView *outline;
/// Each row shown as Copy writes it.
@property(nonatomic, readonly) NSArray<NSString *> *lines;
@end

NS_ASSUME_NONNULL_END
