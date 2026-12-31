// The head every Inspector pane wears, and the foot its primary action stands in: the same line of state, the same
// Refresh and the same band in each, where each had its own. Words of a pane, and a heading over them, are made here too.
#import "PaneHead.h"
#import "Place.h"
#import "Words.h"

/// The size of the line's words and of Refresh's symbol.
static const CGFloat kLineSize = 12, kRefreshSize = 14;

NSTextField *MVPaneNote(NSString *text) {
  return MVWrappedText(text, MVStyleNote);
}

NSTextField *MVPaneHeading(NSString *text) {
  return MVText(text, MVStyleHeading);
}

/// Room that is no height of its own, and gives itself up before anything else in its column.
@interface MVGapView : NSView
@end

@implementation MVGapView
- (NSSize)intrinsicContentSize {
  return NSMakeSize(NSViewNoIntrinsicMetric, 0);
}
@end

NSTextField *MVHintIn(NSView *card) {
  NSTextField *hint = MVPaneNote(@"");
  hint.alignment = NSTextAlignmentCenter;
  hint.translatesAutoresizingMaskIntoConstraints = NO;
  [card addSubview:hint];
  [NSLayoutConstraint activateConstraints:@[
    [hint.centerXAnchor constraintEqualToAnchor:card.centerXAnchor],
    [hint.centerYAnchor constraintEqualToAnchor:card.centerYAnchor],
    [hint.widthAnchor constraintLessThanOrEqualToAnchor:card.widthAnchor
                                               constant:-24],
  ]];
  return hint;
}

NSView *MVPaneGap(void) {
  NSView *gap = [MVGapView new];
  // a list that takes the room takes it first; with none shown, what follows still stands at the pane's foot
  [gap setContentHuggingPriority:2 forOrientation:NSLayoutConstraintOrientationVertical];
  return gap;
}

NSStackView *MVPaneFoot(NSArray<NSView *> *leading, NSArray<NSView *> *trailing) {
  NSStackView *foot = [NSStackView stackViewWithViews:@[]];
  foot.spacing = 8;
  for (NSView *view in leading) [foot addView:view inGravity:NSStackViewGravityLeading];
  for (NSView *view in trailing) [foot addView:view inGravity:NSStackViewGravityTrailing];
  // as wide as the column, each control its own width: the room between them is what is left
  [foot setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  return foot;
}

NSSearchField *MVPaneFilter(NSString *name, NSString *label, id target, SEL action) {
  NSSearchField *field = [NSSearchField new];
  field.identifier = name;
  MVFieldHint(field, MVWord(@"Filter"));
  field.accessibilityLabel = MVWord(label);
  field.target = target;
  field.action = action;
  return field;
}

@implementation MVRoomSplit
- (CGFloat)dividerThickness {
  return 8;
}

- (void)drawDividerInRect:(NSRect)rect {
}
@end

@implementation MVPaneHead {
  MVAnswerView *_band;
  /// What the pane shows, the band over it; and what stands before the line.
  __weak NSStackView *_shows;
  MVInk *_mark;
}

- (instancetype)initSaying:(NSString *)words refresh:(nullable NSString *)name target:(nullable id)target action:(nullable SEL)action {
  NSTextField *line = MVPaneNote(words);
  MVHoldContent(line);
  return [self initWithLine:line refresh:name target:target action:action];
}

- (instancetype)initWithLine:(NSTextField *)line refresh:(nullable NSString *)name target:(nullable id)target action:(nullable SEL)action {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _line = line;
    self.translatesAutoresizingMaskIntoConstraints = NO;
    self.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    self.alignment = NSLayoutAttributeCenterY;
    self.spacing = 8;
    line.font = [NSFont systemFontOfSize:kLineSize];
    line.maximumNumberOfLines = 1;
    line.usesSingleLineMode = YES;
    line.lineBreakMode = NSLineBreakByTruncatingTail;
    line.allowsExpansionToolTips = YES;
    [line setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    // what the line says never widens the Inspector, and what stands at its end keeps its own width beside it
    [line setContentCompressionResistancePriority:NSLayoutPriorityFittingSizeCompression - 1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [self addArrangedSubview:line];
    if (name) {
      _refresh = [MVSymbolButton buttonNamed:name symbol:@"arrow.clockwise" size:kRefreshSize label:@"Refresh" target:target action:action];
      [self addArrangedSubview:_refresh];
    }
  }
  return self;
}

- (void)standIn:(NSStackView *)shows {
  _shows = shows;
}

- (void)end:(NSArray<NSView *> *)views {
  NSUInteger at = [self.arrangedSubviews indexOfObject:_line];
  for (NSView *view in views) [self insertArrangedSubview:view atIndex:++at];
}

- (void)mark:(nullable NSString *)symbol color:(NSColor *)color {
  if (!symbol && !_mark) return;
  if (!_mark) {
    _mark = [[MVInk alloc] initWithSymbol:symbol color:color size:kLineSize];
    [self insertArrangedSubview:_mark atIndex:0];
    [self setCustomSpacing:4 afterView:_mark];
  }
  if (symbol) [_mark paint:symbol color:color];
  _mark.hidden = !symbol;
}

- (MVAnswerView *)band {
  if (_band) return _band;
  // made as it first says something: a pane's first show pays for no band it has nothing to say in. Hidden, it takes
  // no room under the line
  _band = [MVAnswerView new];
  [_shows insertArrangedSubview:_band atIndex:0];
  return _band;
}

- (void)say:(NSString *)words {
  if (![_line.stringValue isEqual:words]) _line.stringValue = words;
}

- (void)say:(NSString *)count then:(NSString *)rest {
  NSString *whole = [count stringByAppendingString:rest];
  if ([_line.stringValue isEqual:whole]) return;
  NSMutableParagraphStyle *cut = [NSMutableParagraphStyle new];
  cut.lineBreakMode = NSLineBreakByTruncatingTail;
  NSMutableAttributedString *said = [[NSMutableAttributedString alloc] initWithString:whole attributes:@{NSFontAttributeName: _line.font, NSForegroundColorAttributeName: MVQuietColor(), NSParagraphStyleAttributeName: cut}];
  [said addAttributes:@{NSFontAttributeName: [NSFont systemFontOfSize:kLineSize weight:NSFontWeightSemibold], NSForegroundColorAttributeName: MVInkColor()} range:NSMakeRange(0, count.length)];
  _line.attributedStringValue = said;
}

- (NSString *)said {
  return _line.stringValue;
}

- (void)tell:(NSString *)words what:(NSString *)what tone:(MVAnswerTone)tone {
  [self.band tell:words what:what tone:tone];
}

- (void)show:(NSDictionary *)answer {
  [self.band show:answer];
}

- (void)clear {
  // a band never made has said nothing to take back, and is not made to say nothing
  [_band clear];
}

- (void)clearTone:(MVAnswerTone)tone {
  if (!_band.hidden && _band.tone == tone) [_band clear];
}

- (BOOL)canRefresh {
  return _refresh && _refresh.enabled && !_refresh.hidden;
}

- (void)refreshNow {
  if (self.canRefresh) [NSApp sendAction:_refresh.action to:_refresh.target from:_refresh];
}

@end
