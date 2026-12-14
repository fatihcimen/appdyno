// How a log's lines are set: the font they share, a line's time, where wrapped words stand, and what a search marks.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The size of a log's monospaced letters, and of any text read on a card.
extern const CGFloat MVLogFontSize;
/// A line's time on this Mac's clock, to the millisecond, as a log is read.
NSDateFormatter *MVLogClock(void);
/// What a line's wrapped words stand under: a little in, so a message of several lines reads as one.
NSParagraphStyle *MVLogHanging(void);
/// What a message's lines after its first stand under: as far in as its wrapped ones.
NSParagraphStyle *MVLogContinued(void);
/// Each place past `from` that holds `sought`, marked as a Mac's Find marks it.
void MVMarkFound(NSMutableAttributedString *all, NSUInteger from, NSString *sought);
/// How many places of `text` hold `sought`, as the marks find them: in any case, by the Mac's language.
NSUInteger MVFoundIn(NSString *text, NSString *sought);

NS_ASSUME_NONNULL_END
