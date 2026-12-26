// How a log's lines are set: the font they share, a line's time, where wrapped words stand, and what a search marks; the
// whole log made from its lines on any thread; and a line put at the top of what shows, exactly.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The size of a log's monospaced letters, and of any text read on a card.
extern const CGFloat MVLogFontSize;
/// A line's time on this Mac's clock, to the millisecond, as a log is read.
NSDateFormatter *MVLogClock(void);
/// Each place past `from` that holds `sought`, marked as a Mac's Find marks it.
void MVMarkFound(NSMutableAttributedString *all, NSUInteger from, NSString *sought);
/// How many places of `text` hold `sought`, as the marks find them: in any case, by the Mac's language.
NSUInteger MVFoundIn(NSString *text, NSString *sought);

/// The levels a person chooses from, by what `logs` takes and what a person reads, and the letter a line of each wears.
enum { MVLogLevelCount = 5 };
extern NSString *_Nonnull const MVLogLevels[MVLogLevelCount][3];

/// How a log's lines are set at a size: made on the main thread, read on any.
@interface MVLogLook : NSObject
- (instancetype)initWithSize:(CGFloat)size;
@property(nonatomic, readonly) CGFloat size;
@property(nonatomic, readonly) NSFont *font, *bold;
/// Where a line's wrapped words stand, and a message's lines after its first: a little in, so it reads as one.
@property(nonatomic, readonly) NSParagraphStyle *hanging, *continued;
@property(nonatomic, readonly) NSColor *ink, *quiet, *red, *orange;
@end

/// A line as it reads: its time and the letter of its level, then its words, what is sought marked in them.
NSAttributedString *MVLogLine(NSDictionary *line, MVLogLook *look, NSString *sought);
/// A line's words, or none where it gives none.
NSString *MVLogWords(NSDictionary *line);

/// The log made from its lines under a search: its text, how long each line stands in it (none for one the search leaves
/// out), how many times each holds what is sought, and each line as it reads with no search, where it was made. Its text
/// is a storage of its own, held by no view, for the pane to take whole.
@interface MVLogMade : NSObject
@property(nonatomic, readonly) NSTextStorage *text;
@property(nonatomic, readonly) NSArray<NSNumber *> *shown, *hits;
@property(nonatomic, readonly) NSArray *made;
@end
/// From the lines and each one made before with no search, NSNull where none was: on any thread.
MVLogMade *MVLogMake(NSArray<NSDictionary *> *lines, NSArray *made, NSString *sought, MVLogLook *look);

/// The line that holds the character `at` at the top of what `text` shows, to the point: TextKit 2 lays out only what is in
/// sight, and a scroll to a place it had estimated came to rest ten lines off once the lines around it were laid out.
void MVLogShowAtTop(NSTextView *text, NSUInteger at);

NS_ASSUME_NONNULL_END
