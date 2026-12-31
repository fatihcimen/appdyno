// The name of the Inspector's tab chosen, and the menu of all of them by name that a click on it opens: seven symbols say
// little to a person who is new to them.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVPaneName : MVBarButton
/// Its menu is View › Inspector's, sent to `target`.
- (instancetype)initWithTarget:(id)target;
/// The name, and where it begins in the button.
@property(nonatomic, readonly) NSTextField *words;
/// As wide as the name, its chevron and the room beside them; and where the words' left edge is in that.
@property(nonatomic, readonly) double needs;
- (void)say:(NSString *)name;
@end

/// How far in from the button's left edge its words begin.
static const double MVPaneNameIn = 4;
/// As high as a button is.
static const double MVPaneNameHigh = 24;

NS_ASSUME_NONNULL_END
