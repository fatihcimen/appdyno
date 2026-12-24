// How a log's lines are set, and any text read on a card: its font, a line's time, where wrapped words stand, and what
// a search marks; the whole log made from its lines, off the main thread where it is long; and a line put at the top.
#import "LogText.h"
#import "Place.h"
#import "Words.h"

const CGFloat MVLogFontSize = 11;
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
  MVCardView *plate = (MVCardView *)MVCardInset(scroll, 2, 2);
  plate.solid = YES;
  *card = plate;
  return text;
}

/// The next place past `from` that holds `sought`, in any case; none where nothing is sought. By no language: by Turkish's
/// rules a capital I is a dotless one's, and `info` missed `INFO`. And with its marks, where a list's search leaves them
/// aside: a text folded can be shorter than it was, and the place found would not be the place in the line.
static NSRange nextFound(NSString *s, NSString *sought, NSUInteger from) {
  if (!sought.length || from >= s.length) return NSMakeRange(NSNotFound, 0);
  return [s rangeOfString:sought options:NSCaseInsensitiveSearch range:NSMakeRange(from, s.length - from) locale:nil];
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

NSString *_Nonnull const MVLogLevels[MVLogLevelCount][3] = {{@"verbose", @"Everything", @"V"}, {@"debug", @"Debug and above", @"D"}, {@"info", @"Info and above", @"I"}, {@"warn", @"Warnings and errors", @"W"}, {@"error", @"Errors only", @"E"}};

@implementation MVLogLook

- (instancetype)initWithSize:(CGFloat)size {
  if ((self = [super init])) {
    _size = size;
    _font = [NSFont monospacedSystemFontOfSize:size weight:NSFontWeightRegular];
    _bold = [NSFont monospacedSystemFontOfSize:size weight:NSFontWeightBold];
    // a little in: under its words, past the time, they had half the Inspector's width
    NSMutableParagraphStyle *hang = [NSMutableParagraphStyle new];
    hang.headIndent = 2 * [@"0" sizeWithAttributes:@{NSFontAttributeName: _font}].width;
    _hanging = [hang copy];
    // a message's lines after its first as far in as its wrapped ones, not at the card's edge
    hang.firstLineHeadIndent = hang.headIndent;
    _continued = [hang copy];
    _ink = MVInkColor();
    _quiet = MVQuietColor();
    _red = MVRed();
    _orange = MVOrange();
  }
  return self;
}

@end

NSString *MVLogWords(NSDictionary *line) {
  return [line[@"text"] isKindOfClass:NSString.class] ? line[@"text"] : @"";
}

/// A warning and an error in their colours, their letter in bold, so that the level reads without its colour too.
NSAttributedString *MVLogLine(NSDictionary *line, MVLogLook *look, NSString *sought) {
  NSString *level = [line[@"level"] isKindOfClass:NSString.class] ? line[@"level"] : @"";
  NSString *letter = @" ";
  for (int i = 0; i < MVLogLevelCount; i++)
    if ([level isEqual:MVLogLevels[i][0]]) letter = MVLogLevels[i][2];
  BOOL loud = [level isEqual:@"error"] || [level isEqual:@"warn"];
  NSColor *ink = [level isEqual:@"error"] ? look.red : [level isEqual:@"warn"] ? look.orange
                                                                               : look.ink;
  NSString *time = [line[@"at"] isKindOfClass:NSNumber.class] ? [MVLogClock() stringFromDate:[NSDate dateWithTimeIntervalSince1970:[line[@"at"] doubleValue] / 1000]] : nil;
  NSString *head = time ? [NSString stringWithFormat:@"%@ %@  ", time, letter] : [letter stringByAppendingString:@"  "];
  NSString *text = MVLogWords(line);
  NSMutableAttributedString *all = [[NSMutableAttributedString alloc] initWithString:[head stringByAppendingFormat:@"%@\n", text]
                                                                          attributes:@{NSFontAttributeName: look.font, NSForegroundColorAttributeName: ink, NSParagraphStyleAttributeName: look.hanging}];
  [all addAttribute:NSForegroundColorAttributeName value:look.quiet range:NSMakeRange(0, head.length)];
  // logcat's lines of one time, process and tag come as one, a line each: they read as one message, as a wrapped one does
  NSRange first = [text rangeOfString:@"\n"];
  if (first.location != NSNotFound) [all addAttribute:NSParagraphStyleAttributeName value:look.continued range:NSMakeRange(head.length + NSMaxRange(first), all.length - head.length - NSMaxRange(first))];
  NSRange mark = NSMakeRange(head.length - 3, 1);
  [all addAttributes:@{NSForegroundColorAttributeName: loud ? ink : look.quiet, NSFontAttributeName: loud ? look.bold : look.font} range:mark];
  MVMarkFound(all, head.length, sought);
  return all;
}

@interface MVLogMade ()
@property(nonatomic) NSTextStorage *text;
@property(nonatomic) NSArray<NSNumber *> *shown, *hits;
@property(nonatomic) NSArray *made;
@end

@implementation MVLogMade
@end

MVLogMade *MVLogMake(NSArray<NSDictionary *> *lines, NSArray *made, NSString *sought, MVLogLook *look) {
  BOOL plain = !sought.length;
  NSTextStorage *all = [NSTextStorage new];
  [all beginEditing];
  NSMutableArray<NSNumber *> *shown = [NSMutableArray arrayWithCapacity:lines.count], *hits = [NSMutableArray arrayWithCapacity:lines.count];
  NSMutableArray *kept = [made mutableCopy];
  for (NSUInteger i = 0; i < lines.count; i++) {
    NSUInteger before = all.length, found = plain ? 0 : MVFoundIn(MVLogWords(lines[i]), sought);
    if (plain || found) {
      // a line made before with no search is taken as it is: the whole log again after a search is joined from these
      NSAttributedString *one = plain && kept[i] != NSNull.null ? kept[i] : MVLogLine(lines[i], look, sought);
      if (plain) kept[i] = one;
      [all appendAttributedString:one];
    }
    [shown addObject:@(all.length - before)];
    [hits addObject:@(found)];
  }
  [all endEditing];
  MVLogMade *done = [MVLogMade new];
  done.text = all;
  done.shown = shown;
  done.hits = hits;
  done.made = kept;
  return done;
}

static NSInteger offsetOf(NSTextContentManager *content, id<NSTextLocation> location) {
  return [content offsetFromLocation:content.documentRange.location toLocation:location];
}

/// Each pass reads where the line stands as the viewport has just laid it out, and only that: a line laid out before,
/// above what shows, keeps the place it had then, which the lines laid out since have moved.
void MVLogShowAtTop(NSTextView *text, NSUInteger at) {
  NSTextLayoutManager *layout = text.textLayoutManager;
  NSTextContentManager *content = layout.textContentManager;
  id<NSTextLocation> location = content ? [content locationFromLocation:content.documentRange.location withOffset:(NSInteger)at] : nil;
  // TextKit 1 lays out what comes before, and places a line where it stands
  if (!location) return [text scrollRangeToVisible:NSMakeRange(at, 0)];
  NSTextViewportLayoutController *viewport = layout.textViewportLayoutController;
  CGFloat y = [viewport relocateViewportToTextLocation:location], inset = text.textContainerOrigin.y;
  for (int pass = 0; pass < 8; pass++) {
    [text scrollPoint:NSMakePoint(0, y)];
    [viewport layoutViewport];
    CGFloat seen = NSMinY(text.visibleRect);
    // short of where it was sent: the end of the text shows, and the line stands as high as it can; or the text was
    // shorter than its layout has now made it, as after a change of size, and it is sent there again
    if (fabs(seen - y) > 0.5 && NSMaxY(text.visibleRect) >= NSMaxY(text.bounds) - 0.5) return;
    if (fabs(seen - y) > 0.5) continue;
    NSTextLayoutFragment *top = [layout textLayoutFragmentForPosition:CGPointMake(0, MAX(0, seen - inset) + 1)];
    NSInteger from = offsetOf(content, top.rangeInElement.location), to = offsetOf(content, top.rangeInElement.endLocation);
    if ((NSInteger)at >= from && (NSInteger)at < to) {
      // the line at the top: its first line at the very top, the card's inset over the log's first
      CGFloat stands = NSMinY(top.layoutFragmentFrame) > 0 ? NSMinY(top.layoutFragmentFrame) + inset : 0;
      if (fabs(seen - stands) < 0.5) return;
      y = stands;
    } else if ((NSInteger)at >= to) {
      // below: laid out where the viewport reaches it, else the viewport goes there anew
      BOOL laid = (NSInteger)at < offsetOf(content, viewport.viewportRange.endLocation);
      y = laid ? NSMinY([layout textLayoutFragmentForLocation:location].layoutFragmentFrame) + inset : [viewport relocateViewportToTextLocation:location];
    } else {
      // above: up by as many lines as stand between, each as high as the one at the top
      __block NSUInteger between = 0;
      [layout enumerateTextLayoutFragmentsFromLocation:location
                                               options:NSTextLayoutFragmentEnumerationOptionsNone
                                            usingBlock:^BOOL(NSTextLayoutFragment *one) {
                                              if ([one.rangeInElement.location compare:top.rangeInElement.location] != NSOrderedAscending) return NO;
                                              between++;
                                              return YES;
                                            }];
      y = MAX(0, seen - between * NSHeight(top.layoutFragmentFrame));
    }
  }
}
