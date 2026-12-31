// A row of a page that is one button, as wide as the page: a mark, a title over a sentence, and a chevron. It leads to a
// page of its own, or folds: shows what is under it in place, and puts it away.
#import "Style.h"

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVRowButton : MVBarButton
/// One that leads on, found by `name`, its chevron at its end.
- (instancetype)initWithName:(NSString *)name symbol:(NSString *)symbol title:(NSString *)title says:(NSString *)says;
/// One that folds, closed at first, its chevron before its title.
- (instancetype)initWithFold:(NSString *)name title:(NSString *)title says:(NSString *)says;
@property(nonatomic, copy, nullable) dispatch_block_t onPress;
/// What goes on behind it, before its chevron, as a run under way is; empty for nothing.
@property(nonatomic, copy) NSString *tells;
@property(nonatomic) BOOL open;
/// A fold's words beside its title, on one line.
@property(nonatomic, copy) NSString *says;
/// The two as one part of a page: the fold, and `under` where its words begin, shown while it is open.
- (NSStackView *)over:(NSView *)under;
@end

NS_ASSUME_NONNULL_END
