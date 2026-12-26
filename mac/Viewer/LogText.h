// Text read on a card that scrolls, as a log's lines are: its size, how many places of it a search finds, and a line put
// at the top of what shows, exactly.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The size of a log's monospaced letters, and of any text read on a card.
static const CGFloat MVLogFontSize = 11;
/// How many places of `text` hold `sought`, as the marks find them: in any case, by no language.
NSUInteger MVFoundIn(NSString *text, NSString *sought);
/// The line of the character `at` at the top of what shows.
void MVLogShowAtTop(NSTextView *text, NSUInteger at);

NS_ASSUME_NONNULL_END
