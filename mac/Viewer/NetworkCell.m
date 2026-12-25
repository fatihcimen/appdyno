// A cell of the Network window's list that draws its words, or the mark of how a request stands, itself: no field of its
// own, so that a screen of rows is made and drawn in a few milliseconds.
#import "Network.h"
#import "Window.h"

/// What an aside takes at most of a cell whose words need the room, and what parts the two.
static const CGFloat kAsidePart = 0.45, kAsideGap = 8;
/// The least room a query is begun in.
static const CGFloat kQueryLeast = 24;
/// A chip: how high, how round, what it has at each side of its words, and how much of its hue its ground is.
static const CGFloat kChipHigh = 16, kChipRound = 4, kChipSide = 5, kChipAlpha = 0.1;

/// A mark in one ink, its shape kept.
static NSImage *inked(NSImage *mark, NSColor *ink) {
  return [NSImage imageWithSize:mark.size
                        flipped:NO
                 drawingHandler:^BOOL(NSRect box) {
                   [mark drawInRect:box];
                   [ink set];
                   NSRectFillUsingOperation(box, NSCompositingOperationSourceAtop);
                   return YES;
                 }];
}

@implementation MVNetworkRowView
- (void)setSelected:(BOOL)selected {
  super.selected = selected;
  for (NSView *cell in self.subviews) cell.needsDisplay = YES;
}
@end

@implementation MVNetworkCell {
  NSFont *_font;
  NSColor *_ink;
  NSImage *_mark;
  NSParagraphStyle *_style;
  BOOL _marked, _own, _chips;
}

- (instancetype)initWithKey:(NSString *)key font:(NSFont *)font alignment:(NSTextAlignment)alignment cut:(NSLineBreakMode)cut marked:(BOOL)marked {
  if ((self = [super initWithFrame:NSMakeRect(0, 0, 100, 22)])) {
    self.identifier = key;
    _font = font;
    _ink = NSColor.labelColor;
    _words = @"";
    _marked = marked;
    // a status, a type and the figures are the window's words; a path, a host and a method are what the app sent
    _own = [@[@"id", @"status", @"type", @"size", @"ms", @"at"] containsObject:key];
    _chips = [key isEqual:@"status"];
    NSMutableParagraphStyle *style = [NSMutableParagraphStyle new];
    style.alignment = alignment;
    style.lineBreakMode = cut;
    _style = style;
  }
  return self;
}

- (void)showWords:(NSString *)words ink:(NSColor *)ink font:(NSFont *)font mark:(nullable NSImage *)mark {
  if ([words isEqual:_words] && ink == _ink && font == _font && mark == _mark) return;
  _words = [words copy];
  _ink = ink;
  _font = font;
  _mark = mark;
  self.needsDisplay = YES;
}

- (NSString *)shownWords {
  return _words;
}

- (CGFloat)needs {
  return _words.length ? ceil([_words sizeWithAttributes:@{NSFontAttributeName: _font}].width) : 0;
}

/// What stands before the words: a mark's room, or a chip's side, which a status with none keeps so that all stand in a line.
- (CGFloat)before {
  return _chips ? kChipSide : 0;
}

- (BOOL)cut {
  return _own && !_theirs && self.needs > NSWidth(self.bounds) - self.before - (_chip ? kChipSide : 0);
}

- (void)setChip:(BOOL)chip {
  if (chip == _chip) return;
  _chip = chip;
  self.needsDisplay = YES;
}

- (BOOL)isFlipped {
  return YES;
}

/// In the selection of a window in front, the selection's own colour, as a field in a cell takes it.
- (void)setBackgroundStyle:(NSBackgroundStyle)style {
  super.backgroundStyle = style;
  self.needsDisplay = YES;
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  self.needsDisplay = YES;
}

- (void)drawRect:(NSRect)dirty {
  NSRect bounds = self.bounds;
  NSColor *over = self.over;
  if (_marked && _mark.size.width > 0) {
    NSSize size = _mark.size;
    [over ? inked(_mark, over) : _mark drawInRect:NSMakeRect(floor((NSWidth(bounds) - size.width) / 2), floor((NSHeight(bounds) - size.height) / 2), size.width, size.height) fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
  }
  if (!_words.length) return;
  CGFloat left = self.before, high = ceil(_font.ascender - _font.descender + _font.leading), wide = NSWidth(bounds) - left - (_chip ? kChipSide : 0);
  if (_chip) [self drawChip:over];
  NSRect line = NSMakeRect(left, floor((NSHeight(bounds) - high) / 2), wide, high);
  if (_aside.length) {
    // the words give way first, cut as their column cuts them, until the aside has had its part of the cell
    CGFloat asks = ceil([_aside sizeWithAttributes:@{NSFontAttributeName: _font}].width), words = self.needs;
    CGFloat takes = MIN(asks, MAX(wide * kAsidePart, wide - words - kAsideGap));
    line.size.width = MAX(0, MIN(words, wide - takes - kAsideGap));
    [self draw:_aside in:NSMakeRect(NSMaxX(line) + kAsideGap, NSMinY(line), takes, high) ink:over ?: MVQuietColor() cut:NSLineBreakByTruncatingTail];
  }
  [self draw:_words in:line ink:over ?: _ink cut:_style.lineBreakMode];
  // a query stands in no more than the words leave: cut with the path, its end stood in sight and the file's name not
  CGFloat ends = left + self.needs;
  if (_query.length && !_aside.length && left + wide - ends > kQueryLeast) [self draw:_query in:NSMakeRect(ends, NSMinY(line), left + wide - ends, high) ink:over ?: MVQuietColor() cut:NSLineBreakByTruncatingTail];
}

/// The one ink of a row chosen: the selection's own in a window in front, the main ink on the grey of one behind.
- (nullable NSColor *)over {
  if (self.backgroundStyle == NSBackgroundStyleEmphasized) return NSColor.alternateSelectedControlTextColor;
  NSView *row = self.superview;
  return [row isKindOfClass:NSTableRowView.class] && ((NSTableRowView *)row).selected ? MVInkColor() : nil;
}

- (void)drawChip:(nullable NSColor *)over {
  CGFloat high = MAX(kChipHigh, ceil(_font.ascender - _font.descender) + 2), wide = MIN(self.needs + 2 * kChipSide, NSWidth(self.bounds));
  NSRect box = NSMakeRect(0, floor((NSHeight(self.bounds) - high) / 2), wide, high);
  if (!over) {
    [[_ink colorWithAlphaComponent:kChipAlpha] setFill];
    [[NSBezierPath bezierPathWithRoundedRect:box xRadius:kChipRound yRadius:kChipRound] fill];
  }
  // on a row chosen, and for a person who asked for shapes beside colours, its edge says it
  if (!over && !MVWithoutColor() && !MVStrongContrast()) return;
  [over ?: _ink setStroke];
  [[NSBezierPath bezierPathWithRoundedRect:NSInsetRect(box, 0.5, 0.5) xRadius:kChipRound yRadius:kChipRound] stroke];
}

- (void)draw:(NSString *)words in:(NSRect)line ink:(NSColor *)ink cut:(NSLineBreakMode)cut {
  NSMutableParagraphStyle *style = [_style mutableCopy];
  style.lineBreakMode = cut;
  [words drawWithRect:line
              options:NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingTruncatesLastVisibleLine
           attributes:@{NSFontAttributeName: _font, NSForegroundColorAttributeName: ink, NSParagraphStyleAttributeName: style}
              context:nil];
}

- (void)setAside:(nullable NSString *)aside {
  if (aside == _aside || [aside isEqual:_aside]) return;
  _aside = [aside copy];
  self.needsDisplay = YES;
}

- (void)setQuery:(nullable NSString *)query {
  if (query == _query || [query isEqual:_query]) return;
  _query = [query copy];
  self.needsDisplay = YES;
}

/// What a screen reader reads of the cell: its words, as of a field.
- (BOOL)isAccessibilityElement {
  return YES;
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityStaticTextRole;
}

- (nullable id)accessibilityValue {
  return _aside.length ? [NSString stringWithFormat:@"%@, %@", _words, _aside] : [_words stringByAppendingString:_query ?: @""];
}

@end
