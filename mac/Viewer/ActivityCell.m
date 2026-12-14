// A row of the Activity list, drawn by itself: the system's fields cost a millisecond each the first time they are drawn,
// and a screen of rows of four held the window past a tenth of a second. Its flipped drawing, and its redrawing as it is
// chosen or the look changes, are the Network cell's.
#import "Activity.h"
#import "Choices.h"

/// A call's words stand after the room of its mark; a run's heading has none, its triangle at its left.
static const double kMarkSide = 16, kWordsFrom = 24, kHeadingFrom = 2, kEndGap = 8, kTitleSize = 13, kLineSize = 11, kLineGap = 1;

/// Its title's font by its weight, and its line's, at the size a person chose: made once for each size, as a screen of rows
/// draws with them.
static NSArray<NSFont *> *fontsOf(BOOL heading) {
  static NSMutableDictionary<NSNumber *, NSArray<NSFont *> *> *made;
  if (!made) made = [NSMutableDictionary dictionary];
  NSNumber *key = @(MVPaneTextScale() * 10 + heading);
  if (!made[key]) made[key] = @[MVPaneFont(kTitleSize, heading ? NSFontWeightSemibold : NSFontWeightRegular), MVPaneDigits(kLineSize, NSFontWeightRegular)];
  return made[key];
}

/// Its two lines and the gap between them, at the size `fonts` are.
static CGFloat linesOf(NSArray<NSFont *> *fonts) {
  return MVLineHeight(fonts[0]) + kLineGap + MVLineHeight(fonts[1]);
}

CGFloat MVActivityRowHeight(void) {
  // the room around its lines that a row of 38 points has at the panes' own size, kept at every size
  static CGFloat around;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    around = 38 - linesOf(@[[NSFont systemFontOfSize:kTitleSize], [NSFont monospacedDigitSystemFontOfSize:kLineSize weight:NSFontWeightRegular]]);
  });
  return around + linesOf(fontsOf(NO));
}

@implementation MVActivityCell {
  NSString *_title, *_line, *_end, *_says;
  NSImage *_symbol;
  BOOL _heading;
}

- (instancetype)init {
  if ((self = [super initWithKey:@"activityRow" font:[NSFont systemFontOfSize:kTitleSize] alignment:NSTextAlignmentLeft cut:NSLineBreakByTruncatingTail marked:NO])) _title = _line = _says = @"";
  return self;
}

- (void)showTitle:(NSString *)title line:(NSString *)line end:(nullable NSString *)end mark:(nullable NSImage *)mark heading:(BOOL)heading says:(NSString *)says {
  _says = [says copy];
  if ([title isEqual:_title] && [line isEqual:_line] && (end == _end || [end isEqual:_end]) && mark == _symbol && heading == _heading) return;
  _title = [title copy];
  _line = [line copy];
  _end = [end copy];
  _symbol = mark;
  _heading = heading;
  self.needsDisplay = YES;
}

- (NSString *)shownWords {
  return [NSString stringWithFormat:@"%@\n%@", _title, _line];
}

static NSDictionary *wordsIn(NSFont *font, NSColor *ink, NSTextAlignment alignment) {
  NSMutableParagraphStyle *style = [NSMutableParagraphStyle new];
  style.lineBreakMode = NSLineBreakByTruncatingTail;
  style.alignment = alignment;
  return @{NSFontAttributeName: font, NSForegroundColorAttributeName: ink, NSParagraphStyleAttributeName: style};
}

- (void)drawRect:(NSRect)dirty {
  NSRect bounds = self.bounds;
  BOOL chosen = self.backgroundStyle == NSBackgroundStyleEmphasized;
  NSColor *quiet = chosen ? MVInkColor() : MVQuietColor();
  NSArray<NSFont *> *fonts = fontsOf(_heading);
  NSFont *titleFont = fonts[0], *lineFont = fonts[1];
  CGFloat titleHigh = MVLineHeight(titleFont), lineHigh = MVLineHeight(lineFont);
  CGFloat top = floor((NSHeight(bounds) - titleHigh - kLineGap - lineHigh) / 2);
  if (_symbol.size.width > 0) {
    NSSize size = _symbol.size;
    [_symbol drawInRect:NSMakeRect(floor(4 + (kMarkSide - size.width) / 2), floor((NSHeight(bounds) - size.height) / 2), size.width, size.height) fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
  }
  CGFloat right = NSWidth(bounds) - 6;
  if (_end.length) {
    NSDictionary *end = wordsIn(lineFont, quiet, NSTextAlignmentRight);
    CGFloat wide = ceil([_end sizeWithAttributes:end].width);
    [_end drawWithRect:NSMakeRect(right - wide, top + titleHigh - lineHigh - 1, wide, lineHigh) options:NSStringDrawingUsesLineFragmentOrigin attributes:end context:nil];
    right -= wide + kEndGap;
  }
  CGFloat from = _heading ? kHeadingFrom : kWordsFrom;
  [_title drawWithRect:NSMakeRect(from, top, right - from, titleHigh) options:NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingTruncatesLastVisibleLine attributes:wordsIn(titleFont, MVInkColor(), NSTextAlignmentLeft) context:nil];
  [_line drawWithRect:NSMakeRect(from, top + titleHigh + kLineGap, NSWidth(bounds) - 6 - from, lineHigh) options:NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingTruncatesLastVisibleLine attributes:wordsIn(lineFont, quiet, NSTextAlignmentLeft) context:nil];
}

/// What a screen reader has of the row: its words whole, and a heading as a button.
- (BOOL)isAccessibilityElement {
  return YES;
}

- (NSAccessibilityRole)accessibilityRole {
  return _heading ? NSAccessibilityButtonRole : NSAccessibilityStaticTextRole;
}

- (nullable NSString *)accessibilityLabel {
  return _says;
}

- (nullable id)accessibilityValue {
  return _heading ? nil : _says;
}

- (BOOL)accessibilityPerformPress {
  if (!_heading || !_onPress) return NO;
  _onPress();
  return YES;
}

@end
