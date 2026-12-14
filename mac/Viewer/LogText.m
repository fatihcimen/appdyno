// How a log's lines are set, and any text read on a card: its font, a line's time, where wrapped words stand, and what
// a search marks.
#import "LogText.h"
#import "Place.h"
#import "Words.h"

const CGFloat MVLogFontSize = 10.5;
static const double kTextInset = 4;

/// A line's time on this Mac's clock, to the millisecond, as a log is read.
NSDateFormatter *MVLogClock(void) {
  static NSDateFormatter *format;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    format = [NSDateFormatter new];
    format.dateFormat = @"HH:mm:ss.SSS";
  });
  return format;
}

/// What a line's words wrap under: a little in, so that a message of several lines reads as one, and only a line's
/// first begins with its time; under its words, past the time, they had half the Inspector's width.
NSParagraphStyle *MVLogHanging(void) {
  static NSMutableParagraphStyle *hang;
  if (hang) return hang;
  NSFont *font = [NSFont monospacedSystemFontOfSize:MVLogFontSize weight:NSFontWeightRegular];
  hang = [NSMutableParagraphStyle new];
  hang.headIndent = 2 * [@"0" sizeWithAttributes:@{NSFontAttributeName: font}].width;
  return hang;
}

/// What a message's lines after its first stand under: as far in as its wrapped ones, not at the card's edge.
NSParagraphStyle *MVLogContinued(void) {
  static NSMutableParagraphStyle *under;
  if (under) return under;
  under = [MVLogHanging() mutableCopy];
  under.firstLineHeadIndent = under.headIndent;
  return under;
}

/// Text to read, select and copy, on a card that scrolls: a log's lines, or a crash report.
NSTextView *MVReadText(NSString *name, NSString *label, NSView *_Nullable *_Nonnull card) {
  NSScrollView *scroll = [NSTextView scrollableTextView];
  NSTextView *text = scroll.documentView;
  text.identifier = name;
  text.accessibilityLabel = MVWord(label);
  text.editable = NO;
  text.selectable = YES;
  // nobody rewrites a log or a response: Writing Tools, asked of each text view as it is laid out, held a pane's first show
  if (@available(macOS 15.0, *)) text.writingToolsBehavior = NSWritingToolsBehaviorNone;
  text.drawsBackground = NO;
  text.font = [NSFont monospacedSystemFontOfSize:MVLogFontSize weight:NSFontWeightRegular];
  text.textColor = MVInkColor();
  text.textContainerInset = NSMakeSize(kTextInset, kTextInset);
  scroll.drawsBackground = NO;
  scroll.autohidesScrollers = YES;
  *card = MVCardInset(scroll, 2, 2);
  return text;
}

/// The next place past `from` that holds `sought`, in any case and by the Mac's language, as a search field reads what
/// is typed in it; none where nothing is sought.
static NSRange nextFound(NSString *s, NSString *sought, NSUInteger from) {
  if (!sought.length || from >= s.length) return NSMakeRange(NSNotFound, 0);
  return [s rangeOfString:sought options:NSCaseInsensitiveSearch range:NSMakeRange(from, s.length - from) locale:NSLocale.currentLocale];
}

/// Each place a line's words hold what is searched, marked as a Mac's Find marks it: dark letters on its yellow.
void MVMarkFound(NSMutableAttributedString *all, NSUInteger from, NSString *sought) {
  NSString *s = all.string;
  for (NSRange at = nextFound(s, sought, from); at.location != NSNotFound; at = nextFound(s, sought, NSMaxRange(at)))
    [all addAttributes:@{NSBackgroundColorAttributeName: NSColor.findHighlightColor, NSForegroundColorAttributeName: NSColor.blackColor} range:at];
}

NSUInteger MVFoundIn(NSString *text, NSString *sought) {
  NSUInteger count = 0;
  for (NSRange at = nextFound(text, sought, 0); at.location != NSNotFound; at = nextFound(text, sought, NSMaxRange(at))) count++;
  return count;
}
